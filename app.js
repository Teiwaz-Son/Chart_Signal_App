{
const KST=9*3600, PIV=5, WINDOW=40;
const $=id=>document.getElementById(id);
let symbol='BTCUSDT',PD=2,plan=null,interval='1h', bars=[], daily=[], ws=null, chart, candle, stopS, entS, maS, vwS, token=0, plines=[];
interval='4h';

const ema=(a,n)=>{const k=2/(n+1),o=[];let p;a.forEach((v,i)=>{p=i?v*k+p*(1-k):v;o.push(p)});return o};
const sma=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((s,v)=>s+v,0)/n);
function rsi(c,n=14){const o=Array(c.length).fill(null);let g=0,l=0;for(let i=1;i<c.length;i++){const d=c[i]-c[i-1],up=Math.max(d,0),dn=Math.max(-d,0);if(i<=n){g+=up;l+=dn;if(i===n){g/=n;l/=n;o[i]=100-100/(1+g/(l||1e-9))}}else{g=(g*(n-1)+up)/n;l=(l*(n-1)+dn)/n;o[i]=100-100/(1+g/(l||1e-9))}}return o}

// 200일선: 4시간봉이 속한 UTC 날짜의 전날까지 마감된 일봉 200개 종가 평균 (다시 그려지지 않음)
const dayOf=t=>Math.floor((t-KST)/86400);
function ma200(B){
  const out=Array(B.length).fill(null);if(!daily.length)return out;
  const dc=daily.map(b=>b.c),dm=sma(dc,200);let k=-1;
  B.forEach((b,i)=>{const D=dayOf(b.t);while(k+1<daily.length&&dayOf(daily[k+1].t)<D)k++;if(k>=0)out[i]=dm[k]});
  return out;
}
// 일간 VWAP: UTC 0시마다 새로 시작, 대표가격 (고+저+종)/3 을 거래량으로 가중
function vwapDaily(B){
  let day=null,pv=0,vv=0;
  return B.map(b=>{const D=dayOf(b.t);if(D!==day){day=D;pv=0;vv=0}pv+=(b.h+b.l+b.c)/3*b.v;vv+=b.v;return vv?pv/vv:b.c});
}
// 순방향/역방향/중립 판정
function sideOf(d,c,ma,vw){
  if(ma==null||vw==null)return '중립';
  const above=c>ma&&c>vw,below=c<ma&&c<vw;
  // 두 선 사이면 VWAP이 200일선 위인지 아래인지로 큰 흐름을 정함
  const upTrend=above?true:below?false:vw>ma;
  if(!above&&!below&&vw===ma)return '중립';
  return (upTrend===(d==='up'))?'순방향':'역방향';
}
// 추세 강도 ADX(14, 와일더 방식)
function adx(B,n=14){
  const o=Array(B.length).fill(null);let tr=0,pd=0,md=0,ax=0,cnt=0;
  for(let i=1;i<B.length;i++){
    const up=B[i].h-B[i-1].h,dn=B[i-1].l-B[i].l,t=Math.max(B[i].h-B[i].l,Math.abs(B[i].h-B[i-1].c),Math.abs(B[i].l-B[i-1].c));
    const p=up>dn&&up>0?up:0,m=dn>up&&dn>0?dn:0;
    if(i<=n){tr+=t;pd+=p;md+=m;if(i<n)continue}else{tr=tr-tr/n+t;pd=pd-pd/n+p;md=md-md/n+m}
    const pdi=tr?100*pd/tr:0,mdi=tr?100*md/tr:0,dx=pdi+mdi?100*Math.abs(pdi-mdi)/(pdi+mdi):0;
    if(cnt<n){ax+=dx;cnt++;if(cnt===n){ax/=n;o[i]=ax}}
    else{ax=(ax*(n-1)+dx)/n;o[i]=ax}
  }
  return o;
}
function analyse(B,o={}){
  const O={early:true,vol:true,macd:true,t200:false,stop:'origin',tg:2,...o};
  const c=B.map(b=>b.c),h=B.map(b=>b.h),lo=B.map(b=>b.l),v=B.map(b=>b.v);
  const r=rsi(c),e20=ema(c,20),e50=ema(c,50),e200=ema(c,200),m200=ma200(B),vw=vwapDaily(B),e26=ema(c,26),atr=ema(B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-c[i-1]),Math.abs(b.l-c[i-1])):b.h-b.l),27),m=ema(c,12).map((x,i)=>x-e26[i]),sg=ema(m,9),va=sma(v,20),ad=O.adx?adx(B):null;
  const marks=[],log=[],trades=[];let eN=0,eHit=0,state=null,early=null,lastPH=null,lastPL=null,cur=null;
  const openTrade=(d,i,ei)=>{
    if(cur&&!cur.res){cur.res='반대 신호로 종료';cur.exit=c[i];cur.xt=B[i].t}
    if(O.t200&&(d==='up'?c[i]<e200[i]:c[i]>e200[i]))return false;
    if(O.adx&&!(ad[i]>=O.adx))return false; // 추세가 약하면(ADX 낮음) 진입 안 함
    let st=d==='up'?Infinity:-Infinity;
    if(O.stop==='swing'){const sw=d==='up'?lastPL:lastPH;if(sw&&(d==='up'?sw.p<c[i]:sw.p>c[i]))st=sw.p}
    const side=sideOf(d,c[i],m200[i],vw[i]);
    // 순방향/역방향 손절 따로: kA(순방향), kR(역방향·중립), 없으면 k
    const kk=side==='순방향'?(O.kA??O.k):(O.kR??O.k);
    if(O.stop==='atr')st=d==='up'?c[i]-kk*atr[i]:c[i]+kk*atr[i];
    if(!isFinite(st))for(let k=Math.max(0,ei-PIV*2);k<=i;k++)st=d==='up'?Math.min(st,lo[k]):Math.max(st,h[k]);
    if(O.cap){const lim=d==='up'?c[i]*(1-O.cap/100):c[i]*(1+O.cap/100);st=d==='up'?Math.max(st,lim):Math.min(st,lim)}
    const en=c[i],risk=Math.abs(en-st);if(!risk)return false;
    if(O.sideOnly&&side!=='순방향')return false; // 200일선·VWAP 순방향일 때만
    cur={t:B[i].t,d,en,st,r0:risk,ptR:O.pt||0,pt:false,side,al:side==='순방향',tg:O.tg?(d==='up'?en+O.tg*risk:en-O.tg*risk):null,res:null};trades.push(cur);return true;
  };
  for(let i=60;i<B.length;i++){
    if(state===null)state=e20[i]<e50[i]?'down':'up';
    if(cur&&!cur.res){
      if(cur.d==='up'){if(lo[i]<=cur.st)cur.res='손절';else if(cur.tg&&h[i]>=cur.tg)cur.res='목표 도달'}
      else{if(h[i]>=cur.st)cur.res='손절';else if(cur.tg&&lo[i]<=cur.tg)cur.res='목표 도달'}
      if(cur.res){cur.exit=cur.res==='손절'?cur.st:cur.tg;cur.xt=B[i].t;cur.xi=i}
      // 절반 익절: +pt R에 닿으면 절반 정리하고 나머지 손절을 본전으로 올림
      else if(O.pt&&!cur.pt&&(cur.d==='up'?h[i]>=cur.en+O.pt*cur.r0:lo[i]<=cur.en-O.pt*cur.r0)){cur.pt=true;cur.st=cur.en}
    }
    const j=i-PIV;
    const isPL=lo.slice(j-PIV,i+1).every(x=>x>=lo[j]), isPH=h.slice(j-PIV,i+1).every(x=>x<=h[j]);
    let bullDiv=false,bearDiv=false;
    if(isPL){if(lastPL&&j-lastPL.i<80&&lo[j]<lastPL.p&&r[j]>lastPL.r)bullDiv=true;lastPL={i:j,p:lo[j],r:r[j]}}
    if(isPH){if(lastPH&&j-lastPH.i<80&&h[j]>lastPH.p&&r[j]<lastPH.r)bearDiv=true;lastPH={i:j,p:h[j],r:r[j]}}
    const t=B[i].t;
    // 재진입 옵션: 손절당한 뒤 추세가 그대로면, 손절 이후 새로 생긴 스윙 고점(저점)을 다시 돌파할 때 같은 방향으로 다시 진입
    if(O.reentry&&cur&&cur.res==='손절'&&cur.d===state&&cur.xi<i){
      const up=state==='up',sw=up?lastPH:lastPL;
      if(sw&&sw.i>=cur.xi&&(up?c[i]>sw.p&&c[i]>e20[i]&&(!O.macd||m[i]>sg[i]):c[i]<sw.p&&c[i]<e20[i]&&(!O.macd||m[i]<sg[i]))&&(!O.vol||v[i]>=(va[i]||0))){
        const ok=openTrade(state,i,i-20);
        if(ok){marks.push({time:t,position:up?'belowBar':'aboveBar',color:up?'#00e5ff':'#c13cff',shape:up?'arrowUp':'arrowDown',size:2,text:(up?'롱':'숏')+' 재진입 · '+cur.side});log.push({t,k:'확정',d:state,why:'손절 후 재진입',p:c[i]})}
      }
    }
    if(state==='down'){
      const why=bullDiv?'RSI 상승 다이버전스':(r[i-1]<30&&r[i]>=30?'RSI 30 상향 돌파':null);
      if(why&&(!early||i-early.i>PIV)){early={i,dir:'up'};eN++;marks.push({time:t,position:'belowBar',color:'#f0b90b',shape:'arrowUp',size:1,text:'조짐'});log.push({t,k:'조짐',d:'up',why,p:c[i]})}
      const pre=O.early?(early&&early.dir==='up'&&i-early.i<=WINDOW):true;
      if(pre&&lastPH&&c[i]>lastPH.p&&c[i]>e20[i]&&(!O.macd||m[i]>sg[i])&&(!O.vol||v[i]>=(va[i]||0))){
        const hadE=early&&early.dir==='up';
        state='up';const ok=openTrade('up',i,hadE?early.i:i-20);marks.push({time:t,position:'belowBar',color:'#00e5ff',shape:'arrowUp',size:ok?2.4:1.4,text:ok?'롱 진입 · '+cur.side:'확정 (진입 제외)'});if(hadE)eHit++;early=null;log.push({t,k:'확정',d:'up',why:'스윙 고점 돌파',p:c[i]})}
    }else{
      const why=bearDiv?'RSI 하락 다이버전스':(r[i-1]>70&&r[i]<=70?'RSI 70 하향 이탈':null);
      if(why&&(!early||i-early.i>PIV)){early={i,dir:'down'};eN++;marks.push({time:t,position:'aboveBar',color:'#f0b90b',shape:'arrowDown',size:1,text:'조짐'});log.push({t,k:'조짐',d:'down',why,p:c[i]})}
      const pre=O.early?(early&&early.dir==='down'&&i-early.i<=WINDOW):true;
      if(pre&&lastPL&&c[i]<lastPL.p&&c[i]<e20[i]&&(!O.macd||m[i]<sg[i])&&(!O.vol||v[i]>=(va[i]||0))){
        const hadE=early&&early.dir==='down';
        state='down';const ok=openTrade('down',i,hadE?early.i:i-20);marks.push({time:t,position:'aboveBar',color:'#c13cff',shape:'arrowDown',size:ok?2.4:1.4,text:ok?'숏 진입 · '+cur.side:'확정 (진입 제외)'});if(hadE)eHit++;early=null;log.push({t,k:'확정',d:'down',why:'스윙 저점 이탈',p:c[i]})}
    }
    if(early&&i-early.i>WINDOW)early=null;
  }
  const n=B.length-1;
  return{marks,log,trades,cur,eN,eHit,state,early:early&&{dir:early.dir,left:WINDOW-(n-early.i)},r:r[n],md:m[n]-sg[n],e20:e20,e50:e50,m200,vw};
}

const fmt=x=>x.toLocaleString('en-US',{maximumFractionDigits:PD});
const NAMES={BTC:'비트코인',ETH:'이더리움',SOL:'솔라나',XRP:'리플',BNB:'바이낸스코인',DOGE:'도지코인',ADA:'에이다',AVAX:'아발란체',LINK:'체인링크'};
const base=()=>symbol.replace(/USDT$/,'');
const fmtT=t=>{const d=new Date(t*1000);const p=n=>String(n).padStart(2,'0');return `${p(d.getUTCMonth()+1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`};

function calc(){
  const num=id=>parseFloat(String($(id).value).replace(/,/g,''))||0;
  const seed=num('seed'),rp=num('riskPct'),L=Math.max(1,num('lev')||1);
  try{localStorage.setItem('btcSeed',$('seed').value);localStorage.setItem('btcRisk',$('riskPct').value);localStorage.setItem('btcLev',$('lev').value)}catch(e){}
  const set=(id,t)=>$(id).textContent=t,f=(x,d=2)=>x.toLocaleString('en-US',{maximumFractionDigits:d});
  $('cWarn').hidden=true;
  if(!plan){['cLoss','cPos','cQty','cLev','cMar','cLiq'].forEach(i=>set(i,'—'));set('cNote','확정 신호가 나오면 자동으로 계산돼요.');return}
  const sp=Math.abs(plan.en-plan.st)/plan.en;
  if(!seed||!rp){['cLoss','cPos','cQty','cLev','cMar','cLiq'].forEach(i=>set(i,'—'));set('cNote',`시드를 넣으면 계산돼요. 이번 손절 폭은 ${(sp*100).toFixed(2)}%예요.`);return}
  const erp=rp,loss=seed*erp/100,pos=loss/sp,qty=pos/plan.en,lev=pos/seed;
  set('cLoss',f(loss)+' USDT ('+(+erp.toFixed(2))+'%'+(plan.side?', '+plan.side:'')+')');set('cPos',f(pos)+' USDT');set('cQty',f(qty,qty>=100?1:4)+' '+base());
  set('cLev',lev<=1?'가능 (시드의 '+Math.round(lev*100)+'%)':Math.ceil(lev*10)/10+'배 이상 필요');
  const mar=pos/L,MMR=0.005,liq=plan.d==='up'?plan.en*(1-1/L+MMR):plan.en*(1+1/L-MMR);
  set('cMar',f(mar)+' USDT'+(mar>seed?' (시드 초과)':''));
  set('cLiq',L<=1?'없음':f(liq));
  const w=$('cWarn');
  if(L>1&&(plan.d==='up'?liq>=plan.st:liq<=plan.st)){w.hidden=false;w.textContent=`${L}배면 손절가(${f(plan.st)})보다 청산가(${f(liq)})에 먼저 닿아요. 레버리지를 낮추세요.`}
  else if(mar>seed){w.hidden=false;w.textContent=`증거금이 시드보다 커요. 레버리지를 ${Math.ceil(lev*10)/10}배 이상으로 올려야 해요.`}
  set('cNote',`${plan.d==='up'?'롱':'숏'} 진입가 ${fmt(plan.en)} · 손절가 ${fmt(plan.st)} (손절 폭 ${(sp*100).toFixed(2)}%) 기준이에요.`+(plan.res?' 이 거래는 이미 끝났어요. 다음 신호가 나오면 그 값으로 다시 계산돼요.':' 진입가는 확정 봉 종가라, 실제로 들어가는 가격이 다르면 손절가까지 거리도 달라져요.')+' 레버리지를 바꿔도 진입 금액과 BTC 수량은 그대로고, 내 돈(증거금)만 줄어요. 청산가는 바이낸스 선물 격리 기준 어림값이라 앱에 나오는 값을 꼭 확인하세요.');
}
function placeCd(txt){
  const cd=$('cd'),last=bars[bars.length-1];
  if(!chart||!last){cd.hidden=true;return}
  const y=candle.priceToCoordinate(last.c),w=chart.priceScale('right').width(),H=$('chart').clientHeight;
  if(y==null||y<0||y>H-40||!w){cd.hidden=true;return}
  if(txt)cd.textContent=txt;cd.style.top=(y+11)+'px';cd.style.width=w+'px';cd.hidden=false;
}
function tick(){
  const H=4*3600e3,now=Date.now(),next=Math.ceil((now+1)/H)*H,left=next-now;
  const d=new Date(next),p=n=>String(n).padStart(2,'0');
  const hh=Math.floor(left/3600e3),mm=Math.floor(left%3600e3/60e3),ss=Math.floor(left%60e3/1e3);
  $('close').innerHTML='';const b=document.createElement('b');
  b.textContent=`${p(d.getHours())}:00`;
  $('close').append('이번 4시간봉 마감 ',b,` · ${hh?hh+'시간 ':''}${p(mm)}분 ${p(ss)}초 남음`);
  placeCd(`${p(hh)}:${p(mm)}:${p(ss)}`);
}
function render(){
  const closed=bars.slice(0,-1);if(closed.length<80)return;
  const P=PRESET[interval],a=analyse(closed,P.o);
  $('prule').textContent=P.name;$('pwarn').hidden=!P.warn;
  // 진입이 실제로 일어난 봉만 색칠(상승 진입 하늘색, 하락 진입 보라색), 나머지는 회색
  const paint={};a.trades.forEach(x=>{paint[x.t]=x.d==='up'?'#00e5ff':'#c13cff'});
  candle.setData(bars.map(b=>{const o={time:b.t,open:b.o,high:b.h,low:b.l,close:b.c};const p=paint[b.t];if(p){o.color=p;o.wickColor=p;o.borderColor=p}return o}));
  candle.setMarkers(a.marks.filter(m=>m.text!=='조짐'));
  const sv=new Map(),ev=new Map(),first=new Set(),lastT=bars[bars.length-1].t;
  a.trades.forEach(x=>{const end=x.xt||lastT;first.add(x.t);bars.forEach(b=>{if(b.t>=x.t&&b.t<=end&&(b.t<end||!x.xt||!a.trades.some(y=>y.t===end))){sv.set(b.t,x.st);ev.set(b.t,x.en)}})});
  const seg=m=>bars.map((b,i)=>{if(!m.has(b.t))return{time:b.t};const nx=bars[i+1],o={time:b.t,value:m.get(b.t)};if(nx&&first.has(nx.t))o.color='rgba(0,0,0,0)';return o});
  stopS.setData(seg(sv));entS.setData(seg(ev));
  const cm=ma200(bars),cv=vwapDaily(bars);
  maS.setData(bars.map((b,i)=>cm[i]==null?{time:b.t}:{time:b.t,value:cm[i]}));
  vwS.setData(bars.map((b,i)=>{const o={time:b.t,value:cv[i]},nx=bars[i+1];if(nx&&dayOf(nx.t)!==dayOf(b.t))o.color='rgba(0,0,0,0)';return o}));
  {const n=bars.length-1,lp=bars[n].c,ma=cm[n],vv=cv[n],pct=x=>{const d=(lp-x)/x*100;return ` (${d>=0?'+':''}${d.toFixed(2)}%)`};
   $('rMa').textContent=ma==null?'데이터 부족':fmt(ma)+pct(ma);$('rVw').textContent=fmt(vv)+pct(vv);
   const up=ma!=null&&lp>ma&&lp>vv,dn=ma!=null&&lp<ma&&lp<vv,rp=$('rPos');
   const mid=ma!=null&&!up&&!dn,mu=mid&&vv>ma;rp.textContent=ma==null?'200일선 데이터 부족':up?'둘 다 위 · 롱이 순방향':dn?'둘 다 아래 · 숏이 순방향':mu?'사이 · VWAP이 위라 롱이 순방향':'사이 · VWAP이 아래라 숏이 순방향';rp.style.color=up||mu?'var(--up)':'var(--dn)';if(ma==null)rp.style.color='var(--mute)';}
  plines.forEach(p=>candle.removePriceLine(p));plines=[];
  const T=a.cur,live=T&&!T.res,pc=x=>{const d=(x-T.en)/T.en*100;return ` (${d>=0?'+':''}${d.toFixed(2)}%)`};
  stopS.applyOptions({lastValueVisible:!!live,title:live?'손절':''});entS.applyOptions({lastValueVisible:!!live,title:live?'진입':''});
  if(live&&T.tg!=null)plines=[candle.createPriceLine({price:T.tg,color:'#16c784',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:'목표'})];
  const pl=$('plan');
  if(T){pl.textContent=(T.d==='up'?'롱 (매수)':'숏 (매도)')+' · '+fmtT(T.t);pl.style.color=T.d==='up'?'#00e5ff':'#c13cff';
    const pa=$('pal');pa.textContent=T.side+' (위험 1배)';pa.style.color=T.al?'var(--up)':T.side==='역방향'?'var(--warn)':'var(--mute)';$('pen').textContent=fmt(T.en);$('pst').textContent=fmt(T.st)+pc(T.st);$('ptg').textContent=T.tg==null?'반대 신호가 날 때까지':fmt(T.tg)+pc(T.tg);$('pres').textContent=T.res||'진행 중';}
  else{pl.textContent='확정 신호 대기';pl.style.color='var(--mute)';['pal','pen','pst','ptg','pres'].forEach(id=>$(id).textContent='—')}
  vpReq&&vpReq();vpSchedule();
  plan=T||null;calc();
  const done=a.trades.filter(x=>x.res),win=done.filter(x=>rOf(x)>0).length,sumR=done.reduce((q,x)=>q+rOf(x),0);
  $('pstat').textContent=done.length?`${done.length}번 중 이익 ${win} · 손실 ${done.length-win} · ${sumR>=0?'+':''}${sumR.toFixed(1)}R`:'—';
  const s=$('state');s.textContent=a.state==='up'?'상승 추세':'하락 추세';s.style.color=a.state==='up'?'var(--up)':'var(--dn)';
  const L=a.log.filter(x=>x.k==='확정').slice(-12).reverse();
  $('log').innerHTML=L.length?L.map(x=>{const col=x.k==='확정'?(x.d==='up'?'#00e5ff':'#c13cff'):'var(--warn)';return `<li><span class="tag" style="background:${col};color:#0b0e11">${x.d==='up'?'▲':'▼'} ${x.k}</span><span>${fmtT(x.t)} · ${x.why}</span><span>${fmt(x.p)}</span></li>`}).join(''):'<li><span></span><span style="color:var(--mute)">이 구간엔 신호 없음</span><span></span></li>';
}

function head(){
  const b=bars[bars.length-1];if(!b)return;
  $('px').textContent='$'+fmt(b.c);
  const o=bars[Math.max(0,bars.length-25)].c,d=(b.c-o)/o*100;
  const ch=$('chg');ch.textContent=(d>=0?'+':'')+d.toFixed(2)+'% (4일)';ch.style.color=d>=0?'var(--up)':'var(--dn)';
}

const toBar=k=>({t:Math.floor(k[0]/1000)+KST,o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5]});

let loadingOld=false, oldDone=false;
async function klines(extra,iv=interval){
  for(const h of ['https://data-api.binance.vision','https://api.binance.com']){
    try{const r=await fetch(`${h}/api/v3/klines?symbol=${symbol}&interval=${iv}&limit=1000${extra}`);if(r.ok)return await r.json()}catch(e){}
  }
  return null;
}
async function loadDaily(pages=1){
  let all=[],end='';
  for(let k=0;k<pages;k++){const d=await klines(end,'1d');if(!d||!d.length)break;all=d.filter(x=>x[6]<Date.now()).map(toBar).concat(all);end=`&endTime=${d[0][0]-1}`;if(d.length<1000)break}
  return all;
}
// 왼쪽(과거)으로 끌면 예전 봉 1000개씩 이어서 불러옴. 바이낸스 상장 시점까지.
async function loadOlder(){
  if(loadingOld||oldDone||!bars.length)return;
  loadingOld=true;const my=token;$('hist').textContent='예전 봉 불러오는 중…';
  try{
    const d=await klines(`&endTime=${(bars[0].t-KST)*1000-1}`);
    if(my!==token)return;
    if(!d){$('hist').textContent='예전 봉을 못 불러왔어요. 다시 끌어 보세요.';return}
    const older=d.map(toBar).filter(b=>b.t<bars[0].t);
    if(d.length<1000)oldDone=true;
    if(older.length){
      // 200일선 계산에 필요한 일봉도 그만큼 더 확보
      if(daily.length&&dayOf(older[0].t)-200<dayOf(daily[0].t)){
        const dd=await klines(`&endTime=${(daily[0].t-KST)*1000-1}`,'1d');
        if(my!==token)return;
        if(dd&&dd.length)daily=dd.map(toBar).filter(b=>b.t<daily[0].t).concat(daily);
      }
      const ts=chart.timeScale(),r=ts.getVisibleLogicalRange();
      bars=older.concat(bars);render();
      if(r)ts.setVisibleLogicalRange({from:r.from+older.length,to:r.to+older.length});
    }
    const d0=new Date((bars[0].t-KST)*1000);
    $('hist').textContent=(oldDone?'상장 시점까지 모두 불러왔어요 · ':'')+`${d0.getUTCFullYear()}.${String(d0.getUTCMonth()+1).padStart(2,'0')}부터 ${bars.length.toLocaleString()}봉`;
  }finally{if(my===token)loadingOld=false}
}
function nav(a){if(a==='now'&&chart)chart.timeScale().scrollToRealTime();if(a==='vp'){vpOn=!vpOn;$('vpBtn').setAttribute('aria-pressed',vpOn);if(!vpOn)vpStatus(0);try{localStorage.setItem('btcVp',vpOn?'1':'0')}catch(e){}vpReq&&vpReq();vpSchedule()}}
// 캔들별 최대 거래 가격(POC): 4시간봉 하나를 5분봉 48개로 쪼개 가격 구간(24칸)마다 거래량을 나눠 담고, 가장 많은 칸에 가로선
const VP_BINS=24,VP_MIN_SPACING=3,VP_MAX=150,VP_LOOK=30,VP_BACK=300;
// 직전 30봉(5일) 중 가장 큰 거래량보다 더 크게 터진 캔들만 표시
const vpBig=i=>{if(i<VP_LOOK)return false;let m=0;for(let k=i-VP_LOOK;k<i;k++)m=Math.max(m,bars[k].v);return bars[i].v>m};
let vpOn=true,vpMap=new Map(),vpBusy=false,vpTimer=null,vpLiveAt=0,vpReq=null;
function vpCompute(B,sub){
  const lo=B.l,hi=B.h;if(!(hi>lo)||!sub.length)return null;
  const step=(hi-lo)/VP_BINS,v=Array(VP_BINS).fill(0);
  sub.forEach(b=>{const r=b.h-b.l;
    if(r<=0){v[Math.max(0,Math.min(VP_BINS-1,Math.floor((b.c-lo)/step)))]+=b.v;return}
    for(let k=0;k<VP_BINS;k++){const a=lo+k*step,ov=Math.min(a+step,b.h)-Math.max(a,b.l);if(ov>0)v[k]+=b.v*ov/r}});
  return{lo,step,v,max:Math.max(...v)};
}
async function vpFetch(list){ // list: 4시간봉들(시간순), 최대 20개씩 5분봉 한 번에
  const my=token,H=4*3600;
  const groups=[];list.forEach(B=>{const g=groups[groups.length-1];if(g&&B.t-g[0].t<20*H)g.push(B);else groups.push([B])});
  for(const grp of groups){
    const st=(grp[0].t-KST)*1000,en=(grp[grp.length-1].t+H-KST)*1000-1;
    const d=await klines(`&startTime=${st}&endTime=${en}`,'5m');if(my!==token)return;vpErr=!d;if(!d){vpReq&&vpReq();return}
    const sub=d.map(toBar);
    grp.forEach(B=>{const p=vpCompute(B,sub.filter(x=>x.t>=B.t&&x.t<B.t+H));if(p)vpMap.set(B.t,p)});
    vpReq&&vpReq();
  }
}
// 그릴 선 목록: 거래량 급증 캔들의 선 + 돌파되면 돌파 이후 거래량이 가장 큰 캔들의 선을 이어서(그것도 돌파되면 또 이어서)
function vpLines(from){
  const n=bars.length,res=[],missing=new Set(),seen=new Set(),suf=new Int32Array(n);
  for(let k=n-1;k>=0;k--)suf[k]=k===n-1||bars[k].v>=bars[suf[k+1]].v?k:suf[k+1];
  const poc=i=>{const p=vpMap.get(bars[i].t);if(!p||!p.max)return null;return p.lo+(p.v.indexOf(p.max)+0.5)*p.step};
  const brk=(i,pr)=>{let side=Math.sign(bars[i].c-pr);for(let j=i+1;j<n;j++){const s2=Math.sign(bars[j].c-pr);if(!s2)continue;if(!side){side=s2;continue}if(s2!==side)return j}return -1};
  const follow=(i,chain)=>{while(i!=null&&!seen.has(i)){seen.add(i);const pr=poc(i);if(pr==null){missing.add(i);return}
    const end=brk(i,pr);res.push({i,price:pr,end,chain});if(end<0)return;i=suf[end];chain=true}};
  for(let i=Math.max(0,from);i<n;i++)if(vpBig(i))follow(i,false);
  return{res,missing};
}
async function vpLoad(){
  if(!vpOn||vpBusy||!chart||bars.length<2)return;
  const r=chart.timeScale().getVisibleLogicalRange();if(!r)return;
  const sp=chart.timeScale().timeToCoordinate(bars[1].t)-chart.timeScale().timeToCoordinate(bars[0].t);if(!(sp>=VP_MIN_SPACING))return;
  const i0=Math.max(0,Math.floor(r.from)),i1=Math.min(bars.length-1,Math.ceil(r.to));
  const L=vpLines(i0-VP_BACK),need=[...L.missing].sort((a,b)=>b-a).slice(0,VP_MAX).map(i=>bars[i]);
  const last=bars.length-1;if(L.res.some(x=>x.i===last)&&Date.now()-vpLiveAt>60e3&&!need.includes(bars[last]))need.unshift(bars[last]);
  if(!need.length)return;
  vpBusy=true;vpReq&&vpReq();try{if(need.includes(bars[bars.length-1]))vpLiveAt=Date.now();await vpFetch(need.reverse())}finally{vpBusy=false;vpReq&&vpReq()}
  if(!vpErr&&need.some(b=>!vpMap.has(b.t))===false)vpSchedule(); // 이어지는 선에 필요한 캔들 더 불러오기
}
// 화면에 선이 몇 개인지 버튼 옆에 알려줌 (안 보일 때 원인 확인용)
let vpLast='',vpErr=false;
function vpStatus(n){const t=!vpOn?'':vpErr?'5분봉을 못 불러와 선을 그릴 수 없어요':vpBusy?'최대 거래 가격 계산 중…':n?`흰 선 ${n}개`:'지금 화면엔 거래량이 터진 캔들 선이 없어요 · 축소해서 넓게 보세요';if(t!==vpLast){vpLast=t;const e=$('vpInfo');if(e)e.textContent=t}}
const vpSchedule=()=>{clearTimeout(vpTimer);vpTimer=setTimeout(vpLoad,300)};
const vpPrim={
  attached(p){vpReq=p.requestUpdate},detached(){vpReq=null},updateAllViews(){},
  paneViews(){return[{zOrder:()=> 'top',renderer:()=>({draw:target=>{
    if(!vpOn||bars.length<2)return;
    const ts=chart.timeScale(),r=ts.getVisibleLogicalRange();if(!r)return;
    const sp=ts.timeToCoordinate(bars[1].t)-ts.timeToCoordinate(bars[0].t);if(!(sp>=VP_MIN_SPACING))return;
    target.useBitmapCoordinateSpace(({context:ctx,horizontalPixelRatio:hr,verticalPixelRatio:vr,mediaSize})=>{
      // 선은 이후 캔들 종가가 선 반대편으로 넘어갈 때(돌파)까지 오른쪽으로 연장
      const i0=Math.max(0,Math.floor(r.from)),i1=Math.min(bars.length-1,Math.ceil(r.to)),half=sp*0.45,lw=Math.max(1,Math.round(2*vr)),W=mediaSize.width;
      ctx.fillStyle='#ffffff';let shown=0;
      for(const L of vpLines(i0-VP_BACK).res){if(L.i>i1)continue;
        const y=candle.priceToCoordinate(L.price);if(y==null)continue;
        const x0=ts.logicalToCoordinate(L.i)-half,x1=L.end<0?W:ts.logicalToCoordinate(L.end);
        if(x1==null||x0==null||x1<0||x0>W)continue;
        ctx.fillRect(Math.round(x0*hr),Math.round(y*vr)-(lw>>1),Math.max(1,Math.round((x1-x0)*hr)),lw);shown++}
      vpStatus(shown);
    })}})}]}
};
const FEE=0.0008;
const PRESET={
  '15m':{o:{t200:true,tg:0},name:'200EMA 방향 + 반대 신호까지'},
  '1h':{o:{early:false,tg:0},name:'조짐 없이 확정 + 반대 신호까지'},
  '4h':{o:{early:false,tg:0,stop:'atr',k:2},name:'조짐 없이 확정 + 반대 신호까지 · 손절 ATR×2'},
  '1d':{o:{early:false,tg:0},name:'조짐 없이 확정 + 반대 신호까지'}
};
function rOf(x){const risk=x.r0||Math.abs(x.en-x.st),r=(x.d==='up'?1:-1)*(x.exit-x.en)/risk;return (x.pt?0.5*x.ptR+0.5*r:r)-x.en*FEE/risk}
function stats(a){
  const t=a.trades.filter(x=>x.res),sum=t.reduce((s,x)=>s+rOf(x),0);
  return{n:t.length,pos:t.filter(x=>rOf(x)>0).length,sum,eN:a.eN,eHit:a.eHit};
}
const VARS=[
  ['지금 규칙',{}],
  ['조짐 조건 빼기',{early:false}],
  ['거래량 조건 빼기',{vol:false}],
  ['MACD 조건 빼기',{macd:false}],
  ['200EMA 방향으로만',{t200:true}],
  ['손절을 가까운 스윙으로',{stop:'swing'}],
  ['목표 1배',{tg:1}],
  ['목표 없이 반대 신호까지',{tg:0}],
  ['200EMA + 목표 1배',{t200:true,tg:1}],
  ['조짐 빼기 + 목표 없이',{early:false,tg:0}],
  ['조짐 빼기 + 200EMA',{early:false,t200:true}],
  ['200EMA + 목표 없이',{t200:true,tg:0}],
];
const IVS=[['4h','4시간']];
let lastData=null;
function riskStats(a){
  const t=a.trades.filter(x=>x.res);let cum=0,peak=0,mdd=0,run=0,maxRun=0,worst=0;
  const sp=t.map(x=>(x.r0||Math.abs(x.en-x.st))/x.en*100);
  t.forEach(x=>{const r=rOf(x);cum+=r;peak=Math.max(peak,cum);mdd=Math.max(mdd,peak-cum);if(r<0){run++;maxRun=Math.max(maxRun,run)}else run=0;worst=Math.min(worst,r)});
  return{n:t.length,sum:cum,mdd,maxRun,worst,spMax:sp.length?Math.max(...sp):0,spAvg:sp.length?sp.reduce((a,b)=>a+b,0)/sp.length:0};
}
const STOPS=[
  ['반전 시작점',{stop:'origin'}],
  ['가까운 스윙 고·저점',{stop:'swing'}],
  ['반전 시작점, 최대 3%',{stop:'origin',cap:3}],
  ['반전 시작점, 최대 5%',{stop:'origin',cap:5}],
  ['반전 시작점, 최대 8%',{stop:'origin',cap:8}],
  ['변동성 ATR × 2',{stop:'atr',k:2}],
  ['변동성 ATR × 3',{stop:'atr',k:3}],
];
function stopTable(){
  if(!lastData)return;
  const iv=$('stIv').value,d=lastData[iv];
  if(!d||d.length<300){$('stTab').innerHTML='<tbody><tr><td>데이터 없음</td></tr></tbody>';return}
  const rows=STOPS.map(([nm,o])=>{const a=analyse(d,{...PRESET[iv].o,...o}),k=riskStats(a),t=a.trades.filter(x=>x.res);return{nm,k,win:t.length?Math.round(t.filter(x=>rOf(x)>0).length/t.length*100):0}});
  const best=Math.max(...rows.map(r=>r.k.sum)),lowDD=Math.min(...rows.map(r=>r.k.mdd));
  let html='<thead><tr><th>손절 위치</th><th>누적</th><th>승률</th><th>손절 폭<br><small>평균 / 최대</small></th><th>연속 손절</th><th>최대 낙폭</th></tr></thead><tbody>';
  const po=PRESET[iv].o,curI=STOPS.findIndex(([,o])=>o.stop===(po.stop||'origin')&&(o.k||0)===(po.k||0)&&!o.cap);
  rows.forEach(({nm,k,win},ri)=>{
    html+=`<tr${ri===curI?' class="cur"':''}><td>${nm}${ri===curI?' (지금)':''}</td><td${k.sum===best?' class="best"':''} style="color:${k.sum>=0?'var(--up)':'var(--dn)'}">${k.sum>=0?'+':''}${k.sum.toFixed(1)}R</td><td>${win}%</td><td>${k.spAvg.toFixed(1)}% / ${k.spMax.toFixed(1)}%</td><td>${k.maxRun}회</td><td${k.mdd===lowDD?' class="best"':''}>−${k.mdd.toFixed(1)}R</td></tr>`;
  });
  $('stTab').innerHTML=html+'</tbody>';
}
function tableText(id){return [...document.querySelectorAll('#'+id+' tr')].map(r=>[...r.cells].map(c=>c.innerText.replace(/\s+/g,' ').trim()).join(' | ')).join('\n')}
function summaryText(){
  const iv=$('stIv').value;
  return `[${base()} 반전 차트 검증 결과 ${new Date().toLocaleString('ko-KR')}]\n수수료 왕복 ${FEE*100}% 반영\n\n## 규칙 비교\n${tableText('btTab')}\n\n## 위험 확인 (1회 손절 금액 ${$('riskAmt').value}원)\n${tableText('rkTab')}\n\n## 복리 계산 (1회 위험 ${$('compPct').value}%)\n${tableText('compTab')}\n\n## 지표 없는 규칙 비교\n${tableText('paTab')}\n\n## 순방향/역방향 손절 따로\n${tableText('ssTab')}\n\n## 승률 올리기 후보\n${tableText('winTab')}\n\n## 손절 후 같은 방향 재진입 비교\n${tableText('reTab')}\n\n## 손절 위치 비교 (${iv})\n${tableText('stTab')}\n\n## 적용 규칙\n`+IVS.map(([k,n])=>`${n}: ${PRESET[k].name}`).join('\n');
}
function saveData(){
  if(!lastData)return;
  const out={source:'Binance '+symbol+' klines',symbol,saved:new Date().toISOString(),columns:['openTimeUTCms','open','high','low','close','volume'],fee:FEE,presets:Object.fromEntries(IVS.map(([k])=>[k,PRESET[k]])),summary:summaryText(),klines:{}};
  IVS.forEach(([k])=>{out.klines[k]=(lastData[k]||[]).map(b=>[(b.t-KST)*1000,b.o,b.h,b.l,b.c,b.v])});out.klines['1d']=daily.map(b=>[(b.t-KST)*1000,b.o,b.h,b.l,b.c,b.v]);
  const d=new Date(),p=n=>String(n).padStart(2,'0');
  const blob=new Blob([JSON.stringify(out)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${base().toLowerCase()}-data-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  $('saveMsg').textContent=`저장했어요 (${(blob.size/1048576).toFixed(1)}MB). 다운로드 폴더를 확인하세요.`;
}
async function copySummary(){
  const t=summaryText();
  try{await navigator.clipboard.writeText(t);$('saveMsg').textContent='복사했어요. 채팅에 붙여 넣으세요.';return}catch(e){}
  const ta=document.createElement('textarea');ta.value=t;ta.style.position='fixed';ta.style.opacity='0';document.body.appendChild(ta);ta.select();
  let ok=false;try{ok=document.execCommand('copy')}catch(e){}ta.remove();
  $('saveMsg').textContent=ok?'복사했어요. 채팅에 붙여 넣으세요.':'복사가 안 됐어요. 파일 저장을 이용해 주세요.';
}
// 승률 올리기 후보 비교 (모두 지금 4시간 규칙 위에 하나씩 추가)
const WINS=[
  ['지금 규칙',{}],
  ['200일선·VWAP 순방향일 때만',{sideOnly:true}],
  ['+1R에서 절반 익절, 나머지 본전',{pt:1}],
  ['+1.5R에서 절반 익절, 나머지 본전',{pt:1.5}],
  ['추세 강할 때만 (ADX 20 이상)',{adx:20}],
  ['추세 강할 때만 (ADX 25 이상)',{adx:25}],
  ['순방향만 + 1R 절반 익절',{sideOnly:true,pt:1}],
  ['ADX 20 + 1R 절반 익절',{adx:20,pt:1}],
];
function winTable(){
  if(!lastData)return;const d=lastData['4h'];
  if(!d||d.length<300){$('winTab').innerHTML='<tbody><tr><td>데이터 없음</td></tr></tbody>';return}
  const P=PRESET['4h'].o,rows=WINS.map(([nm,o])=>{const a=analyse(d,{...P,...o}),k=riskStats(a),t=a.trades.filter(x=>x.res);return{nm,k,win:t.length?Math.round(t.filter(x=>rOf(x)>0).length/t.length*100):0}});
  const bw=Math.max(...rows.map(r=>r.win)),bs=Math.max(...rows.map(r=>r.k.sum)),base=rows[0].k.sum;
  let html='<thead><tr><th>규칙</th><th>승률</th><th>누적</th><th>거래</th><th>최장 연속 손절</th><th>최대 낙폭</th></tr></thead><tbody>';
  rows.forEach(({nm,k,win},ri)=>{html+=`<tr${ri?'':' class="cur"'}><td>${nm}${ri&&base>0&&k.sum<base*0.7?'<br><small>누적이 많이 줄어요</small>':''}</td><td${win===bw?' class="best"':''}>${win}%</td><td${k.sum===bs?' class="best"':''} style="color:${k.sum>=0?'var(--up)':'var(--dn)'}">${k.sum>=0?'+':''}${k.sum.toFixed(1)}R</td><td>${k.n}회</td><td>${k.maxRun}회</td><td style="color:var(--dn)">−${k.mdd.toFixed(1)}R</td></tr>`});
  $('winTab').innerHTML=html+'</tbody>';
}
// 지표 없는 규칙: 캔들 모양·스윙 고저점·거래량만으로 진입 (손절 ATR×2, 반대 신호까지 같은 방식)
function paAnalyse(B,mode){
  const c=B.map(b=>b.c),h=B.map(b=>b.h),lo=B.map(b=>b.l),op=B.map(b=>b.o),v=B.map(b=>b.v);
  const atr=ema(B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-c[i-1]),Math.abs(b.l-c[i-1])):b.h-b.l),27),va=sma(v,20),m200=ma200(B),vw=vwapDaily(B);
  const rg=sma(B.map(b=>b.h-b.l),14);
  const trades=[],PH=[],PL=[];let cur=null,state=null,lastPH=null,lastPL=null,brk=null;
  const open=(d,i)=>{
    if(cur&&!cur.res){if(cur.d===d)return;cur.res='반대 신호로 종료';cur.exit=c[i];cur.xt=B[i].t}
    const en=c[i],st=d==='up'?en-2*atr[i]:en+2*atr[i],risk=Math.abs(en-st);if(!risk)return;
    const side=sideOf(d,en,m200[i],vw[i]);
    cur={t:B[i].t,d,en,st,r0:risk,ptR:0,pt:false,side,al:side==='순방향',tg:null,res:null};trades.push(cur);state=d;
  };
  // 근처 지지(저점)·저항(고점) 찾기: 최근 확정된 스윙 고저점 10개, 200봉 이내
  const near=(L,p,tol,i)=>L.some(x=>i-x.i<200&&Math.abs(p-x.p)<=tol);
  for(let i=60;i<B.length;i++){
    if(cur&&!cur.res){
      if(cur.d==='up'?lo[i]<=cur.st:h[i]>=cur.st){cur.res='손절';cur.exit=cur.st;cur.xt=B[i].t;cur.xi=i}
    }
    const j=i-PIV;
    if(lo.slice(j-PIV,i+1).every(x=>x>=lo[j])){lastPL={i:j,p:lo[j]};PL.push(lastPL);if(PL.length>10)PL.shift()}
    if(h.slice(j-PIV,i+1).every(x=>x<=h[j])){lastPH={i:j,p:h[j]};PH.push(lastPH);if(PH.length>10)PH.shift()}
    const tol=0.5*(rg[i]||0),body=Math.abs(c[i]-op[i]),R=h[i]-lo[i]||1e-9,volOk=v[i]>=(va[i]||0);
    const upB=c[i]>op[i],dnB=c[i]<op[i];
    const loW=Math.min(op[i],c[i])-lo[i],hiW=h[i]-Math.max(op[i],c[i]);
    // 지지 근처 = 이번 봉 저가가 이전 스윙 저점(또는 고점이 뒤집혀 지지가 된 자리) 근처
    const lv=[...PL,...PH].filter(x=>x.i<j),atSup=near(lv,lo[i],tol,i),atRes=near(lv,h[i],tol,i);
    let sig=null;
    if(mode==='bos'||mode==='bosVol'){
      const vOk=mode==='bos'||volOk;
      if(state!=='up'&&lastPH&&c[i]>lastPH.p&&vOk)sig='up';
      else if(state!=='down'&&lastPL&&c[i]<lastPL.p&&vOk)sig='down';
    }else if(mode==='wick'){
      if(atSup&&loW>=2*body&&loW>=0.5*R&&c[i]>lo[i]+0.5*R)sig='up';
      else if(atRes&&hiW>=2*body&&hiW>=0.5*R&&c[i]<h[i]-0.5*R)sig='down';
    }else if(mode==='candle'){
      const bEng=upB&&c[i-1]<op[i-1]&&c[i]>=op[i-1]&&op[i]<=c[i-1];
      const sEng=dnB&&c[i-1]>op[i-1]&&c[i]<=op[i-1]&&op[i]>=c[i-1];
      const ham=loW>=2*body&&hiW<=body&&body>0,star=hiW>=2*body&&loW<=body&&body>0;
      if(atSup&&(bEng||ham))sig='up';
      else if(atRes&&(sEng||star))sig='down';
    }else if(mode==='retest'){
      // 스윙 고점 돌파 후 20봉 안에 그 가격까지 되돌렸다가 위에서 마감하면 롱 (숏은 반대)
      if(lastPH&&c[i]>lastPH.p&&c[i-1]<=lastPH.p)brk={d:'up',p:lastPH.p,i};
      else if(lastPL&&c[i]<lastPL.p&&c[i-1]>=lastPL.p)brk={d:'down',p:lastPL.p,i};
      if(brk&&i-brk.i>20)brk=null;
      if(brk&&i>brk.i){
        if(brk.d==='up'&&lo[i]<=brk.p+tol&&c[i]>brk.p&&upB){sig='up';brk=null}
        else if(brk.d==='down'&&h[i]>=brk.p-tol&&c[i]<brk.p&&dnB){sig='down';brk=null}
        else if(brk.d==='up'?c[i]<brk.p-tol:c[i]>brk.p+tol)brk=null;
      }
    }
    if(sig&&!(cur&&!cur.res&&cur.d===sig))open(sig,i);
  }
  return{trades,cur};
}
const PAS=[
  ['구조 전환만','bos','직전 스윙 고점(저점)을 종가로 넘으면 진입'],
  ['구조 전환 + 거래량','bosVol','위 조건 + 거래량이 20봉 평균 이상'],
  ['지지·저항에서 긴 꼬리','wick','이전 고저점 근처에서 꼬리가 몸통 2배 이상'],
  ['지지·저항에서 반전 캔들','candle','장악형, 망치형·역망치형'],
  ['돌파 후 되돌림 확인','retest','돌파 뒤 20봉 안에 그 가격을 다시 지지'],
];
function paTable(){
  if(!lastData)return;const d=lastData['4h'];
  if(!d||d.length<300){$('paTab').innerHTML='<tbody><tr><td>데이터 없음</td></tr></tbody>';return}
  const pc=t=>t.length?Math.round(t.filter(x=>rOf(x)>0).length/t.length*100):0;
  const rows=[['지금 규칙 (지표 사용)',null,PRESET['4h'].name,analyse(d,PRESET['4h'].o)],...PAS.map(([nm,m,ds])=>[nm,m,ds,paAnalyse(d,m)])].map(([nm,m,ds,a])=>{const t=a.trades.filter(x=>x.res);return{nm,ds,k:riskStats(a),win:pc(t)}});
  const bs=Math.max(...rows.map(r=>r.k.sum)),bw=Math.max(...rows.map(r=>r.win));
  let html='<thead><tr><th>규칙</th><th>승률</th><th>누적</th><th>거래</th><th>최장 연속 손절</th><th>최대 낙폭</th></tr></thead><tbody>';
  rows.forEach(({nm,ds,k,win},ri)=>{html+=`<tr${ri?'':' class="cur"'}><td>${nm}<br><small>${ds}</small></td><td${win===bw?' class="best"':''}>${win}%</td><td${k.sum===bs?' class="best"':''} style="color:${k.sum>=0?'var(--up)':'var(--dn)'}">${k.sum>=0?'+':''}${k.sum.toFixed(1)}R</td><td>${k.n}회</td><td>${k.maxRun}회</td><td style="color:var(--dn)">−${k.mdd.toFixed(1)}R</td></tr>`});
  $('paTab').innerHTML=html+'</tbody>';
}
// 순방향/역방향 손절 따로 정하기 비교 (ATR 배수)
const SIDE_STOPS=[[2,2],[3,2],[2.5,1.5],[3,1.5],[2,1.5],[3,1],[2,1],[1.5,2]];
function sideStopTable(){
  if(!lastData)return;const d=lastData['4h'];
  if(!d||d.length<300){$('ssTab').innerHTML='<tbody><tr><td>데이터 없음</td></tr></tbody>';return}
  const P=PRESET['4h'].o,pc=t=>t.length?Math.round(t.filter(x=>rOf(x)>0).length/t.length*100):0,sum=t=>t.reduce((q,x)=>q+rOf(x),0),fr=x=>`<span style="color:${x>=0?'var(--up)':'var(--dn)'}">${x>=0?'+':''}${x.toFixed(1)}R</span>`;
  const rows=SIDE_STOPS.map(([a,b])=>{const an=analyse(d,{...P,stop:'atr',kA:a,kR:b}),k=riskStats(an),t=an.trades.filter(x=>x.res),ta=t.filter(x=>x.side==='순방향'),tr=t.filter(x=>x.side!=='순방향');return{a,b,k,win:pc(t),ta,tr}});
  const bs=Math.max(...rows.map(r=>r.k.sum)),bw=Math.max(...rows.map(r=>r.win));
  let html='<thead><tr><th>손절 (순방향 / 역방향)</th><th>승률</th><th>누적</th><th>최대 낙폭</th><th>순방향<br><small>거래 · 승률 · 누적</small></th><th>역방향<br><small>거래 · 승률 · 누적</small></th></tr></thead><tbody>';
  rows.forEach(({a,b,k,win,ta,tr},ri)=>{html+=`<tr${ri?'':' class="cur"'}><td>ATR×${a} / ATR×${b}${ri?'':' (지금)'}</td><td${win===bw?' class="best"':''}>${win}%</td><td${k.sum===bs?' class="best"':''}>${fr(k.sum)}</td><td style="color:var(--dn)">−${k.mdd.toFixed(1)}R</td><td>${ta.length}회 · ${pc(ta)}% · ${fr(sum(ta))}</td><td>${tr.length}회 · ${pc(tr)}% · ${fr(sum(tr))}</td></tr>`});
  $('ssTab').innerHTML=html+'</tbody>';
}
// 복리 계산: 거래 순서대로 매번 '지금 계좌의 p%'를 걸었을 때
const COMPS=[['지금 규칙',{}],['+1.5R에서 절반 익절, 나머지 본전',{pt:1.5}],['+1R에서 절반 익절, 나머지 본전',{pt:1}]];
function compTable(){
  if(!lastData)return;const d=lastData['4h'];
  if(!d||d.length<300){$('compTab').innerHTML='<tbody><tr><td>데이터 없음</td></tr></tbody>';return}
  const p=Math.max(0,parseFloat(String($('compPct').value).replace(/,/g,''))||0),seed=parseFloat(String($('seed').value).replace(/,/g,''))||0;
  try{localStorage.setItem('btcComp',$('compPct').value)}catch(e){}
  const P=PRESET['4h'].o,f=x=>x.toLocaleString('en-US',{maximumFractionDigits:0});
  let html=`<thead><tr><th>규칙</th><th>최종 배수</th>${seed?'<th>최종 금액</th>':''}<th>최대 낙폭</th><th>최장 연속 손절</th></tr></thead><tbody>`;
  COMPS.forEach(([nm,o],ri)=>{
    const t=analyse(d,{...P,...o}).trades.filter(x=>x.res);let eq=1,peak=1,mdd=0,run=0,maxRun=0;
    t.forEach(x=>{const r=rOf(x);eq*=Math.max(0,1+p/100*r);peak=Math.max(peak,eq);mdd=Math.max(mdd,1-eq/peak);if(r<0){run++;maxRun=Math.max(maxRun,run)}else run=0});
    html+=`<tr${ri?'':' class="cur"'}><td>${nm}<br><small>${t.length}회</small></td><td style="color:${eq>=1?'var(--up)':'var(--dn)'}">${eq.toFixed(2)}배</td>${seed?`<td>${f(seed*eq)} USDT</td>`:''}<td style="color:var(--dn)">−${(mdd*100).toFixed(1)}%</td><td>${maxRun}회</td></tr>`;
  });
  $('compTab').innerHTML=html+'</tbody>';
}
// 손절 후 같은 방향 재진입 허용 vs 지금 규칙
function reTable(){
  if(!lastData)return;const d=lastData['4h'];
  if(!d||d.length<300){$('reTab').innerHTML='<tbody><tr><td>데이터 없음</td></tr></tbody>';return}
  const P=PRESET['4h'].o,rows=[['지금 규칙 (반대 신호 전엔 재진입 없음)',P],['손절 후 같은 방향 재진입 허용',{...P,reentry:true}]].map(([nm,o])=>{const a=analyse(d,o),k=riskStats(a),t=a.trades.filter(x=>x.res);return{nm,k,win:t.length?Math.round(t.filter(x=>rOf(x)>0).length/t.length*100):0,re:a.log.filter(x=>x.why==='손절 후 재진입').length}});
  let html='<thead><tr><th>규칙</th><th>누적</th><th>승률</th><th>거래</th><th>최장 연속 손절</th><th>최대 낙폭</th></tr></thead><tbody>';
  rows.forEach(({nm,k,win,re})=>{html+=`<tr><td>${nm}${re?`<br><small>재진입 ${re}회 포함</small>`:''}</td><td style="color:${k.sum>=0?'var(--up)':'var(--dn)'}">${k.sum>=0?'+':''}${k.sum.toFixed(1)}R</td><td>${win}%</td><td>${k.n}회</td><td>${k.maxRun}회</td><td style="color:var(--dn)">−${k.mdd.toFixed(1)}R</td></tr>`});
  $('reTab').innerHTML=html+'</tbody>';
}
function riskTable(){
  if(!lastData)return;
  let amt=+String($('riskAmt').value).replace(/[^0-9]/g,'')||0;
  const won=r=>Math.round(r*amt).toLocaleString('ko-KR')+'원';
  let html='<thead><tr><th>간격 · 적용 규칙</th><th>거래</th><th>누적</th><th>1회 손절 폭<br><small>평균 / 최대</small></th><th>최장 연속 손절</th><th>최대 낙폭</th></tr></thead><tbody>';
  IVS.forEach(([iv,nm])=>{
    const d=lastData[iv];if(!d||d.length<300){html+=`<tr><td>${nm}</td><td colspan="5">데이터 없음</td></tr>`;return}
    const P=PRESET[iv],k=riskStats(analyse(d,P.o));
    html+=`<tr><td>${nm}<br><small>${P.name}</small></td><td>${k.n}회</td><td style="color:${k.sum>=0?'var(--up)':'var(--dn)'}">${k.sum>=0?'+':''}${k.sum.toFixed(1)}R<br><small>${won(k.sum)}</small></td><td>${k.spAvg.toFixed(1)}% / ${k.spMax.toFixed(1)}%</td><td>${k.maxRun}회<br><small>${won(-k.maxRun)}</small></td><td style="color:var(--dn)">−${k.mdd.toFixed(1)}R<br><small>−${won(k.mdd)}</small></td></tr>`;
  });
  $('rkTab').innerHTML=html+'</tbody>';$('rk').hidden=false;stopTable();reTable();winTable();compTable();sideStopTable();paTable();
}
const fmtD=t=>{const d=new Date(t*1000);return `${d.getUTCFullYear()}.${String(d.getUTCMonth()+1).padStart(2,'0')}.${String(d.getUTCDate()).padStart(2,'0')}`};
async function backtest(){
  const btn=$('btRun'),msg=$('btMsg'),tab=$('btTab');btn.disabled=true;
  const data={};
  for(const [iv,nm] of IVS){
    // 상장 시점까지 전부 (1000봉씩, 마지막 묶음이 1000개보다 적으면 끝)
    let all=[],end='';const sym=symbol;
    for(let k=0;k<100&&sym===symbol;k++){
      msg.textContent=`${nm} 데이터 불러오는 중… ${all.length.toLocaleString('en-US')}봉${all.length?' ('+fmtD(all[0].t)+'까지)':''}`;
      const d=await klines(end,iv);if(!d||!d.length)break;
      all=d.map(toBar).concat(all);end=`&endTime=${d[0][0]-1}`;if(d.length<1000)break;
    }
    if(sym!==symbol){btn.disabled=false;return}
    data[iv]=all.slice(0,-1);
  }
  msg.textContent='일봉(200일선용) 불러오는 중…';
  {const sym=symbol,d=await loadDaily(10);if(sym===symbol&&d.length>daily.length)daily=d}
  msg.textContent=`계산 중… (${IVS.map(([iv])=>data[iv].length.toLocaleString('en-US')).join(', ')}봉)`;await new Promise(r=>setTimeout(r,30));
  const ym=t=>{const d=new Date(t*1000);return `${String(d.getUTCFullYear()).slice(2)}.${String(d.getUTCMonth()+1).padStart(2,'0')}`};
  const res=VARS.map(([nm,o])=>IVS.map(([iv])=>data[iv].length>=300?stats(analyse(data[iv],o)):null));
  const best=IVS.map((_,k)=>Math.max(...res.map(r=>r[k]?r[k].sum:-1e9)));
  let html='<thead><tr><th>규칙</th>'+IVS.map(([iv,nm])=>`<th>${nm}<br><small>${data[iv].length?ym(data[iv][0].t)+'–':'—'}</small></th>`).join('')+'</tr></thead><tbody>';
  res.forEach((row,ri)=>{
    html+=`<tr><td>${VARS[ri][0]}</td>`+row.map((s,k)=>{
      if(!s)return '<td>—</td>';
      const col=s.sum>=0?'var(--up)':'var(--dn)',b=s.sum===best[k]?' class="best"':'';
      return `<td${b}><b style="color:${col}">${s.sum>=0?'+':''}${s.sum.toFixed(1)}R</b><br><small>${s.n?Math.round(s.pos/s.n*100):0}% · ${s.n}회</small></td>`}).join('')+'</tr>';
  });
  tab.innerHTML=html+'</tbody>';tab.hidden=false;
  lastData=data;riskTable();$('save').hidden=false;
  const ok=IVS.some(([iv])=>data[iv].length>=300);
  msg.textContent=ok?'완료':'바이낸스에 연결하지 못했어요';$('btNote').hidden=!ok;btn.disabled=false;btn.textContent='다시 실행';
}

function setSymbol(v){
  v=String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(!v)return;if(!/USDT$/.test(v))v+='USDT';
  symbol=v;
  const opt=[...$('sym').options].some(o=>o.value===v);$('sym').value=opt?v:'custom';$('symCustom').hidden=opt;if(!opt)$('symIn').value=base();
  $('symName').textContent=NAMES[base()]||base();$('symWarn').hidden=v==='BTCUSDT';
  document.title=(NAMES[base()]||base())+' · Chart Signal';
  lastData=null;plan=null;bars=[];daily=[];vpMap=new Map();['btTab','rk','save','btNote'].forEach(id=>$(id).hidden=true);$('btMsg').textContent='';$('btRun').textContent='원인 찾기 실행';
  ['plan','pal','pen','pst','ptg','pres','pstat','state'].forEach(id=>{$(id).textContent='—';$(id).style.color=''});$('log').innerHTML='';calc();
  $('px').textContent='—';$('chg').textContent='';candle.setData([]);candle.setMarkers([]);stopS.setData([]);entS.setData([]);maS.setData([]);vwS.setData([]);['rMa','rVw','rPos'].forEach(id=>{$(id).textContent='—';$(id).style.color=''});
  load();
}
async function load(){
  const my=++token;
  document.querySelectorAll('#tabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.i===interval));
  $('msg').hidden=false;$('msg').textContent='바이낸스에서 시세를 불러오는 중…';
  if(ws){ws.onclose=null;ws.close();ws=null}
  oldDone=false;loadingOld=false;$('hist').textContent='';
  const [data,dd]=await Promise.all([klines(''),loadDaily(1)]);
  if(my!==token)return;
  daily=dd;
  if(!data){$('msg').textContent=`${symbol} 시세를 불러오지 못했어요. 종목 이름이 맞는지, 인터넷이 연결됐는지 확인해 주세요. 인터넷 연결을 확인한 뒤 새로고침해 주세요.`;$('live').textContent='연결 안 됨';return}
  bars=data.map(toBar);$('msg').hidden=true;try{localStorage.setItem('btcSym',symbol)}catch(e){}
  const lp=bars[bars.length-1].c;PD=lp>=1000?2:lp>=10?3:lp>=1?4:lp>=0.01?5:7;
  const pf={type:'price',precision:PD,minMove:+(10**-PD).toFixed(PD)};candle.applyOptions({priceFormat:pf});stopS.applyOptions({priceFormat:pf});entS.applyOptions({priceFormat:pf});maS.applyOptions({priceFormat:pf});vwS.applyOptions({priceFormat:pf});
  render();head();chart.timeScale().scrollToRealTime();
  connect(my);
}

function connect(my){
  try{ws=new WebSocket(`wss://data-stream.binance.vision/ws/${symbol.toLowerCase()}@kline_${interval}`)}catch(e){$('live').textContent='실시간 끊김';return}
  ws.onopen=()=>{$('live').textContent='● 실시간'};
  ws.onmessage=ev=>{
    if(my!==token)return;
    const k=JSON.parse(ev.data).k;
    const b={t:Math.floor(k.t/1000)+KST,o:+k.o,h:+k.h,l:+k.l,c:+k.c,v:+k.v};
    const last=bars[bars.length-1];
    if(last&&last.t===b.t){bars[bars.length-1]=b;candle.update({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c})}
    else{const nd=last&&dayOf(b.t)!==dayOf(last.t);bars.push(b);render();if(nd)loadDaily(1).then(d=>{if(my===token&&d.length){daily=d;render()}})}
    head();
  };
  ws.onclose=()=>{if(my===token){$('live').textContent='재연결 중…';setTimeout(()=>my===token&&connect(my),3000)}};
}

function init(){
  if(!window.LightweightCharts){$('msg').textContent='차트 라이브러리를 불러오지 못했습니다.';return}
  const el=$('chart');
  chart=LightweightCharts.createChart(el,{autoSize:true,layout:{background:{color:'#151a21'},textColor:'#8a93a0',fontFamily:'Noto Sans KR, system-ui'},grid:{vertLines:{color:'#1d232b'},horzLines:{color:'#1d232b'}},rightPriceScale:{borderColor:'#262d36'},timeScale:{borderColor:'#262d36',timeVisible:true,rightOffset:6,barSpacing:8},crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:true},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true,axisDoubleClickReset:true},kineticScroll:{touch:true,mouse:false}});
  stopS=chart.addLineSeries({title:'손절',color:'#ea3943',lineWidth:2,lineStyle:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  entS=chart.addLineSeries({title:'진입',color:'rgba(234,236,239,.7)',lineWidth:1,lineStyle:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  maS=chart.addLineSeries({title:'200일',color:'rgba(79,140,255,.85)',lineWidth:1,priceLineVisible:false,lastValueVisible:true,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  vwS=chart.addLineSeries({title:'VWAP',color:'rgba(255,159,67,.85)',lineWidth:1,priceLineVisible:false,lastValueVisible:true,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  chart.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(r&&r.from<40)loadOlder()});
  try{$('seed').value=localStorage.getItem('btcSeed')||'';const r=localStorage.getItem('btcRisk');if(r)$('riskPct').value=r;const l=localStorage.getItem('btcLev');if(l)$('lev').value=l}catch(e){}
  $('seed').addEventListener('input',calc);$('riskPct').addEventListener('input',calc);$('lev').addEventListener('input',calc);
  tick();setInterval(tick,1000);
  chart.timeScale().subscribeVisibleLogicalRangeChange(()=>placeCd());
  $('sym').addEventListener('change',e=>{if(e.target.value==='custom'){$('symCustom').hidden=false;$('symIn').focus()}else setSymbol(e.target.value)});
  $('symGo').addEventListener('click',()=>setSymbol($('symIn').value));
  $('symIn').addEventListener('keydown',e=>{if(e.key==='Enter')setSymbol($('symIn').value)});
  $('btRun').addEventListener('click',backtest);
  $('riskAmt').addEventListener('input',riskTable);
  try{const cp=localStorage.getItem('btcComp');if(cp)$('compPct').value=cp}catch(e){}
  $('compPct').addEventListener('input',compTable);$('seed').addEventListener('input',compTable);
  $('stIv').addEventListener('change',stopTable);
  $('btSave').addEventListener('click',saveData);
  $('btCopy').addEventListener('click',copySummary);
  $('nav').addEventListener('click',e=>{const b=e.target.closest('button');if(b)nav(b.dataset.a)});
  candle=chart.addCandlestickSeries({upColor:'#9aa3ad',downColor:'#535b67',borderVisible:false,wickUpColor:'#9aa3ad',wickDownColor:'#535b67'});
  candle.attachPrimitive(vpPrim);
  try{vpOn=localStorage.getItem('btcVp')!=='0'}catch(e){}$('vpBtn').setAttribute('aria-pressed',vpOn);
  chart.timeScale().subscribeVisibleLogicalRangeChange(vpSchedule);
  let sv='BTCUSDT';try{sv=localStorage.getItem('btcSym')||sv}catch(e){}
  setSymbol(sv);
}
init();
}
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
