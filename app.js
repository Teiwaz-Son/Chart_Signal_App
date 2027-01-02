{
const KST=9*3600, WINDOW=40;
const $=id=>document.getElementById(id);
// 바이낸스 선물 요청: 이번 1분(시계 기준)에 쓴 양(가중치)을 세고, 25초 동안 답이 없으면 끊음 (휴대폰이 끊긴 연결을 붙잡고 끝없이 기다리지 않게)
// 바이낸스 한도는 한 인터넷 주소에서 1분에 2400. 남은 양은 브라우저가 읽을 수 없어서 직접 셈. 새로고침·다른 탭에서 쓴 것도 이어서 세려고 기기에 둠
let bnM=0,bnN=0,bnHold=0; // bnHold: 한도에 걸려 이 시각까지 쉬어야 함
const bnW=u=>{const q=u.searchParams,p=u.pathname,one=q.has('symbol');if(p.startsWith('/futures/data'))return 0;
  if(p.endsWith('/klines')){const l=+q.get('limit')||500;return l<100?1:l<500?2:l<=1000?5:10}
  return p.endsWith('/aggTrades')?20:one?1:p.endsWith('/ticker/24hr')?40:p.endsWith('/premiumIndex')?10:2};
const bnUsed=()=>{const m=Math.floor(Date.now()/6e4);if(bnM!==m){bnM=m;bnN=0}try{const[a,b]=(localStorage.getItem('bnUse')||'').split(',').map(Number);if(a===m&&b>bnN)bnN=b}catch(e){}return bnN};
const bnAdd=w=>{bnN=bnUsed()+w;try{localStorage.setItem('bnUse',bnM+','+bnN)}catch(e){}};
const fetch=async(u,o)=>{if(!String(u).startsWith('https://fapi.binance.com/'))return window.fetch(u,o);
  bnAdd(bnW(new URL(u)));
  const r=await window.fetch(u,{...(AbortSignal.timeout?{signal:AbortSignal.timeout(25e3)}:{}),...o});
  if(r.status===429||r.status===418){const ra=+r.headers.get('retry-after');bnHold=Math.max(bnHold,Date.now()+(ra>0?ra*1e3:6e4-Date.now()%6e4+1e3))}
  return r};
// 봉을 많이 받을 때 한 묶음마다 먼저 부름: 이번 1분 사용량이 max()를 넘거나 한도에 걸렸으면 풀릴 때까지 기다림
async function bnGate(max,live){while(live()&&(Date.now()<bnHold||bnUsed()+5>max()))await new Promise(z=>setTimeout(z,500))}
let symbol='BTCUSDT',viewSym='BTCUSDT',PD=2,plan=null,interval='1h', bars=[], daily=[], ws=null, chart, candle, stopS, entS, maS, weekly=[], vwS, token=0, plines=[];
interval='4h';
// 종목별 설정: 모든 종목이 아래 키(필터·보조지표·이평선·그물망·표시 켜기)를 늘 'btcP.<종목>.<키>'에 따로 저장.
// 그 종목에 아직 저장한 값이 없으면 예전 공통 값(접두어 없는 키)을 시작값으로 읽음
// 켜지 않은 종목은 지금처럼 모두 같은 공통 설정을 씀
const PK=new Set(['btcCfg','btcAdxCfg','btcMyMa','btcMyOn','btcShow','btcNetCfg','btcNet','btcAdx','btcVp','btcHm','btcMw','btcMwCfg','btcMpoc','btcMa30','btcMa30d','btcTa']);
const profHas=s=>true; // 예전 '전용 설정' 스위치는 없앰: 늘 종목별
// 봉(차트 시간대)별 설정: 화면에 그리기만 하는 보조지표 키는 'btcP.<종목>.<키>.<봉>'에 봉마다 따로 저장. 그 봉에 저장한 값이 없으면 종목 값 → 공통 값을 시작값으로 읽음
// 신호에 쓰는 값(btcCfg·btcAdxCfg·btcMa30d)은 봉과 상관없이 종목마다 하나. 스윙 신호의 트릭스는 늘 일봉(1d) 값을 씀 (swSync)
const IK=new Set(['btcMyMa','btcMyOn','btcShow','btcNetCfg','btcNet','btcAdx','btcVp','btcHm','btcMw','btcMwCfg','btcMpoc','btcTa']);
const lsKey=(k,iv=interval)=>PK.has(k)?'btcP.'+symbol+'.'+k+(IK.has(k)?'.'+iv:''):k;
function lsGetIv(k,s,iv){const g=x=>localStorage.getItem(x);return (IK.has(k)?g('btcP.'+s+'.'+k+'.'+iv):null)??g('btcP.'+s+'.'+k)??g(k)}
function lsGet(k){return PK.has(k)?lsGetIv(k,symbol,interval):localStorage.getItem(k)}
function lsSet(k,v){localStorage.setItem(lsKey(k),v)}
// 차트 시간대: 화면 봉(interval)은 자유롭게 고르고, 신호는 모드의 봉(스윙 일봉 · 단타 15분)으로 계산해서 지금 차트 봉 자리에 표시
const IVS=[['1m','1분',60],['3m','3분',180],['5m','5분',300],['15m','15분',900],['30m','30분',1800],['1h','1시간',3600],['2h','2시간',7200],['4h','4시간',14400],['6h','6시간',21600],['12h','12시간',43200],['1d','1일',86400],['3d','3일',259200],['1w','1주',604800],['1M','1달',2592000]];
const ivSec=iv=>(IVS.find(x=>x[0]===iv)||[0,0,14400])[2],ivNm=iv=>(IVS.find(x=>x[0]===iv)||[0,iv])[1];
const bEnd=(t,iv=interval)=>{if(iv!=='1M')return t+ivSec(iv);const d=new Date((t-KST)*1000);return Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)/1000+KST}; // 봉이 끝나는 시각
const modeIv=()=>dayOn?'15m':'1d',sameIv=()=>dayOn&&interval==='15m'; // 스윙은 트릭스·450일선 때문에 일봉을 상장 때부터 따로 받아 씀 (일봉 차트에서도)
let sbars=[],sigVp=new Map(); // 신호 봉 (차트 봉과 같으면 bars를 그대로 씀)
// 15분 차트의 단타도 차트에 보이는 봉 앞의 예전 신호 봉(sbars)을 이어서 계산: 약 10일 넘게 든 거래를 잊지 않게. 아직 못 받았으면 빈 값 (틀린 신호를 보이지 않음)
const SB=()=>{if(!sameIv())return sbars;if(!bars.length||!sbars.length)return [];const j=leT(sbars,bars[0].t-1);return j>=0?sbars.slice(0,j+1).concat(bars):bars};
const leT=(arr,t)=>{let lo=0,hi=arr.length-1,r=-1;while(lo<=hi){const m=(lo+hi)>>1;if(arr[m].t<=t){r=m;lo=m+1}else hi=m-1}return r};
const dispOf=t=>{const j=leT(bars,bEnd(t,modeIv())-1);return j>=0?bars[j].t:null}; // 신호 봉 → 그 봉이 마감된 순간이 들어 있는 차트 봉

const ema=(a,n)=>{const k=2/(n+1),o=[];let p;a.forEach((v,i)=>{p=i?v*k+p*(1-k):v;o.push(p)});return o};
const sma=(a,n)=>a.map((_,i)=>i<n-1?null:a.slice(i-n+1,i+1).reduce((s,v)=>s+v,0)/n);

// 200일선: 4시간봉이 속한 UTC 날짜의 전날까지 마감된 일봉 200개 종가 평균 (다시 그려지지 않음)
const dayOf=t=>Math.floor((t-KST)/86400);
function ma200(B,N=200){
  const out=Array(B.length).fill(null);if(!daily.length)return out;
  const dc=daily.map(b=>b.c),dm=sma(dc,N);let k=-1;
  B.forEach((b,i)=>{const D=dayOf(b.t);while(k+1<daily.length&&dayOf(daily[k+1].t)<D)k++;if(k>=0)out[i]=dm[k]});
  return out;
}
// 200주선: 4시간봉이 속한 주(월요일 UTC 0시 시작)의 직전까지 마감된 주봉 200개 종가 평균 (참고용, 신호와 무관)
// 선물은 2019년 9월부터라 기록이 짧아서, 현물 주봉이 있으면 현물로 계산
const weekOf=t=>Math.floor(((t-KST)/86400+3)/7); // 1970-01-01은 목요일 → 월요일 기준 주 번호
function ma200w(B){
  const out=Array(B.length).fill(null);if(weekly.length<200)return out;
  const wm=sma(weekly.map(b=>b.c),200);let k=-1;
  B.forEach((b,i)=>{const W=weekOf(b.t);while(k+1<weekly.length&&weekOf(weekly[k+1].t)<W)k++;if(k>=0)out[i]=wm[k]});
  return out;
}
// 내 이평선: 사용자가 고른 이동평균(4시간/일/주 기준, 단순/지수, 기간, 색, 굵기). 표시용이라 신호와 무관
// 일·주 기준은 4시간봉이 속한 날·주의 직전까지 마감된 봉으로만 계산 (다시 그려지지 않음)
const MY_DEF=[{tf:'1d',kind:'S',n:20,color:'#ff6b9d',w:1,on:true},{tf:'1w',kind:'S',n:200,color:'#2ecc71',w:2,on:true}],MY_MAX=10,TF_NM={'4h':'4시간','1d':'일','1w':'주'};
let myMA=[],myS=[],show200=true,showVw=true,myOn=true;try{myOn=lsGet('btcMyOn')!=='0'}catch(e){}
const MA_NMAX=100000; // 이평선 기간 최대값 (ta.js의 단순·지수 이동평균도 같은 값)
const maFn=(k,a,n)=>k==='E'?ema(a,n):smaFast(a,n);
function myCalc(d,B){
  const out=Array(B.length).fill(null);
  if(d.tf==='4h'){const rt=14400/ivSec(interval);if(rt<1)return out;const N=Math.round(d.n*rt);if(d.n>LH_N&&B===bars)return lhMa(d.kind,N);const m=maFn(d.kind,B.map(b=>b.c),N);return m.map((v,i)=>i+1<N?null:v)}
  const src=d.tf==='1d'?daily:weekly,key=d.tf==='1d'?dayOf:weekOf;if(src.length<d.n)return out;
  // 계단 없이 부드럽게: 창을 4시간씩 밀어서 계산. 진행 중인 날·주는 지난 비율(f)만큼 지금 종가를 넣고, 가장 오래된 날·주는 그만큼 빼냄
  // f=1(날·주 마감)이면 정확히 그 날·주의 이평값, 다음 봉으로 끊김 없이 이어짐. 그 봉 시점까지의 정보만 씀
  const c=src.map(b=>b.c),N=d.n,P=d.tf==='1d'?86400:604800,st=K=>(d.tf==='1d'?K:K*7-3)*86400+KST;let k=-1;
  const ps=[0];c.forEach(v=>ps.push(ps[ps.length-1]+v));const e=d.kind==='E'?ema(c,N):null,al=2/(N+1);
  B.forEach((b,i)=>{const K=key(b.t);while(k+1<src.length&&key(src[k+1].t)<K)k++;if(k<N-1)return;
    const f=Math.min(1,Math.max(0,(bEnd(b.t)-st(K))/P));
    out[i]=e?e[k]+al*f*(b.c-e[k]):((1-f)*c[k-N+1]+ps[k+1]-ps[k-N+2]+f*b.c)/N});
  return out;
}
const myName=d=>(d.tf==='4h'?`4시간 ${d.n}`:`${d.n}${TF_NM[d.tf]}`)+(d.kind==='E'?' 지수':'');
let myEd=null; // 설정 화면에 보이는 이평선 값 (고치면 myEdit이 바로 차트에 반영)
function mySave(){try{lsSet('btcMyMa',JSON.stringify(myMA));lsSet('btcShow',JSON.stringify({s200:show200,vw:showVw}))}catch(e){}}
function myFix(d){const n=Math.round(+d.n);return{tf:['4h','1d','1w'].includes(d.tf)?d.tf:'1d',kind:d.kind==='E'?'E':'S',n:isFinite(n)&&n>=2?Math.min(n,MA_NMAX):20,color:/^#[0-9a-f]{6}$/i.test(d.color)?d.color:'#ffd166',w:[1,2,3].includes(+d.w)?+d.w:1,on:d.on!==false}}
function myBuildSeries(){
  if(!chart)return;myS.forEach(x=>chart.removeSeries(x));
  myS=myMA.map(d=>chart.addLineSeries({title:myName(d),color:d.color,lineWidth:d.w,priceLineVisible:false,lastValueVisible:true,crosshairMarkerVisible:false,visible:d.on&&myOn,autoscaleInfoProvider:()=>null}));
  maS&&maS.applyOptions({visible:show200&&myOn});vwS&&vwS.applyOptions({visible:showVw&&myOn});
}
function myDraw(){
  const rows=$('rMy');if(rows)rows.replaceChildren();if(!bars.length)return;lhWarm();
  const n=bars.length-1,lp=bars[n].c,pct=x=>{const d=(lp-x)/x*100;return ` (${d>=0?'+':''}${d.toFixed(2)}%)`};
  myMA.forEach((d,j)=>{const v=myCalc(d,bars);myS[j]&&myS[j].setData(bars.map((b,i)=>v[i]==null?{time:b.t}:{time:b.t,value:v[i]}));
    if(rows&&d.on){const r=document.createElement('div');r.className='row';const a=document.createElement('span'),b=document.createElement('span');a.textContent=myName(d)+'선';a.style.color=d.color;
      const x=v[n];b.textContent=x==null?d.tf==='4h'&&d.n>LH_N&&lhWait(d.kind,Math.round(d.n*14400/ivSec(interval)))||`데이터 부족 (${TF_NM[d.tf]}봉 ${d.n}개 필요)`:fmt(x)+pct(x);r.append(a,b);rows.append(r)}});
}
function myPanel(){
  const box=$('myList');if(!box)return;box.replaceChildren();if(!myEd)myEd={l:myMA.map(d=>({...d})),s200:show200,vw:showVw};
  myEd.l.forEach((d,j)=>{const r=document.createElement('div');r.className='np myrow';r.dataset.j=j;
    r.innerHTML=`<input type="checkbox" data-f="on" aria-label="표시"><select data-f="tf" aria-label="기준"><option value="4h">4시간</option><option value="1d">일</option><option value="1w">주</option></select><select data-f="kind" aria-label="종류"><option value="S">단순</option><option value="E">지수</option></select><input data-f="n" inputmode="numeric" aria-label="기간"><input type="color" data-f="color" aria-label="색"><select data-f="w" aria-label="굵기"><option value="1">얇게</option><option value="2">보통</option><option value="3">굵게</option></select><button class="btn2 del" data-del="${j}" aria-label="삭제">✕</button>`;
    const q=f=>r.querySelector(`[data-f="${f}"]`);q('on').checked=d.on;q('tf').value=d.tf;q('kind').value=d.kind;q('n').value=d.n;q('color').value=d.color;q('w').value=d.w;box.append(r)});
  $('myAdd').disabled=myEd.l.length>=MY_MAX;$('my200').checked=myEd.s200;$('myVw').checked=myEd.vw;
}
function myApply(rebuild,keep){myMA=myMA.map(myFix);mySave();if(rebuild)myBuildSeries();else{myMA.forEach((d,j)=>myS[j]&&myS[j].applyOptions({title:myName(d),color:d.color,lineWidth:d.w,visible:d.on&&myOn}));maS.applyOptions({visible:show200&&myOn});vwS.applyOptions({visible:showVw&&myOn})}myDraw();if(!keep){myEd=null;myPanel()} // keep: 설정 칸을 다시 만들지 않음 (다음 칸을 누르는 중에 칸이 바뀌면 누른 게 사라짐)
  if(bars.length&&dyPages()>1&&daily.length<dyNeed()){const my=token;loadDaily(dyPages()).then(d=>{if(my===token&&d.length>daily.length){daily=d;render()}})}}
function myEdit(keep){myMA=myEd.l.map(d=>({...d}));show200=myEd.s200;showVw=myEd.vw;myApply(true,keep)}
async function loadWeekly(){
  for(const mk of ['spot','futures']){const d=await klines('','1w',mk);if(d&&d.length)return d.filter(x=>x[6]<Date.now()).map(toBar)}
  return [];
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
// 추세 강도 ADX (와일더 방식). n: +DI·−DI 기간, sm: ADX 평활 기간 (트레이딩뷰 'DI Length'·'ADX Smoothing'과 같음)
function adx(B,n=14,sm=n){
  const o=Array(B.length).fill(null);let tr=0,pd=0,md=0,ax=0,cnt=0;
  for(let i=1;i<B.length;i++){
    const up=B[i].h-B[i-1].h,dn=B[i-1].l-B[i].l,t=Math.max(B[i].h-B[i].l,Math.abs(B[i].h-B[i-1].c),Math.abs(B[i].l-B[i-1].c));
    const p=up>dn&&up>0?up:0,m=dn>up&&dn>0?dn:0;
    if(i<=n){tr+=t;pd+=p;md+=m;if(i<n)continue}else{tr=tr-tr/n+t;pd=pd-pd/n+p;md=md-md/n+m}
    const pdi=tr?100*pd/tr:0,mdi=tr?100*md/tr:0,dx=pdi+mdi?100*Math.abs(pdi-mdi)/(pdi+mdi):0;
    if(cnt<sm){ax+=dx;cnt++;if(cnt===sm){ax/=sm;o[i]=ax}}
    else{ax=(ax*(sm-1)+dx)/sm;o[i]=ax}
  }
  return o;
}
// 차트 아래 ADX 선: ADX(14)와 +DI·−DI (와일더 방식, 신호에 쓰는 ADX와 같은 계산). 20 기준선 = 진입 허용선
function adxDi(B,n=14,sm=n){
  const ad=adx(B,n,sm),p=Array(B.length).fill(null),q=Array(B.length).fill(null);let tr=0,pd=0,md=0;
  for(let i=1;i<B.length;i++){
    const up=B[i].h-B[i-1].h,dn=B[i-1].l-B[i].l,t=Math.max(B[i].h-B[i].l,Math.abs(B[i].h-B[i-1].c),Math.abs(B[i].l-B[i-1].c));
    const a=up>dn&&up>0?up:0,b=dn>up&&dn>0?dn:0;
    if(i<=n){tr+=t;pd+=a;md+=b;if(i<n)continue}else{tr=tr-tr/n+t;pd=pd-pd/n+a;md=md-md/n+b}
    p[i]=tr?100*pd/tr:0;q[i]=tr?100*md/tr:0}
  return{ad,p,q};
}
let adxOn=true,adxS=null,pdiS=null,mdiS=null,adxLine=null,ichart=null,scpOn=true,schart=null,scLS=null,scSS=null,scLA=null,scSA=null,scPL=null,scpAt=0,scpTm=null;
// 메인 차트 가격 눈금: 거래소 앱처럼 천 단위 쉼표 (180,811.5)
const pxAxis=p=>{const a=Math.abs(p),d=a>=10000?Math.min(1,PD):PD;return p.toLocaleString('en-US',{minimumFractionDigits:a>=1000?Math.min(1,d):d,maximumFractionDigits:d})};
// 가격 눈금 폭: 고정 90px 대신 글자에 맞춰 좁게, 메인·ADX·보조지표 칸은 가장 넓은 것에 맞춰 세로줄을 맞춤
let scW=0;function scaleSync(reset){try{const cs=[chart,ichart,schart,...[...taObj.values()].map(o=>o.pc)].filter(Boolean);if(reset){scW=0;cs.forEach(c=>c.priceScale('right').applyOptions({minimumWidth:0}));return}
  const w=Math.max(0,...cs.map(c=>c.priceScale('right').width()));if(w&&w!==scW){scW=w;cs.forEach(c=>c.priceScale('right').applyOptions({minimumWidth:w}))}}catch(e){}}
setInterval(()=>scaleSync(),700);
const CH_OPT={autoSize:true,localization:{locale:'ko-KR',timeFormatter:t=>koTime(t,ivSec(interval)<86400)},layout:{background:{color:'#0b0e11'},textColor:'#848e9c',fontFamily:'Roboto, "SF Pro Text", -apple-system, "Segoe UI", "Noto Sans KR", sans-serif',fontSize:11},grid:{vertLines:{color:'#161a1e'},horzLines:{color:'#161a1e'}}};
// 메인 차트와 보조지표 칸: 같은 봉 순서라 보이는 구간(논리 범위)과 십자선을 서로 맞춰 움직임
function paneSync(a,b){let busy=false;const link=(x,y)=>x.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(busy||!r)return;busy=true;y.timeScale().setVisibleLogicalRange(r);busy=false});link(a,b);link(b,a)}
// 십자선 자리 봉 정보 (시간·시가·고가·저가·종가·등락·거래량). 십자선이 없으면 마지막 봉
const fmtV=v=>v>=1e9?(v/1e9).toFixed(2)+'B':v>=1e6?(v/1e6).toFixed(2)+'M':v>=1e3?(v/1e3).toFixed(2)+'K':v.toFixed(2);
function ohlcFind(arr,t){let lo=0,hi=arr.length-1;while(lo<=hi){const m=(lo+hi)>>1,x=arr[m].t;if(x===t)return m;if(x<t)lo=m+1;else hi=m-1}return -1}
function ohlcShow(el,arr,t){if(!el)return;let i=t==null?arr.length-1:ohlcFind(arr,t);if(i<0)i=arr.length-1;const b=arr[i];if(!b){el.innerHTML='';return}
  const pv=arr[i-1],base=pv?pv.c:b.o,ch=base?(b.c-base)/base*100:0,cl=b.c>=b.o?'u':'d',f=x=>fmt(x);
  el.innerHTML=`<span class="t">${fmtT(b.t)}</span><b>시 <span class="${cl}">${f(b.o)}</span></b><b>고 <span class="${cl}">${f(b.h)}</span></b><b>저 <span class="${cl}">${f(b.l)}</span></b><b>종 <span class="${cl}">${f(b.c)}</span></b><b><span class="${ch>=0?'u':'d'}">${ch>=0?'+':''}${ch.toFixed(2)}%</span></b>${b.v!=null?`<b>거래량 <span class="${cl}">${fmtV(b.v)}</span></b>`:''}`}
let ohlcT=null;
function ohlcMain(){ohlcShow($('ohlc'),bars,ohlcT);xhShow()}
// 차트 왼쪽 위 봉 정보·지표 값은 십자선을 켠 동안만 보임
function xhShow(){$('chart').classList.toggle('xh',ohlcT!=null||taCross!=null)}
// ── 멀티차트: 종목·시간대를 각각 고른 작은 차트 카드를 메인 차트 아래(넓은 화면은 옆)에 같이 보기. 최대 4개, 기기에 저장 ──
const MC_IVS=[['15m','15분'],['1h','1시간'],['4h','4시간'],['1d','1일']],MC_MORE=[['1m','1분'],['5m','5분'],['30m','30분'],['2h','2시간'],['12h','12시간'],['1w','1주']];
const MC_MAX=4,MC_MA=[[7,'#f0b90b'],[14,'#5b9bd5'],[28,'#c86dd7']];
let splitOn=false,mcList=[],mcTimer=null,mcPick=null;
const mcPrec=p=>p>=100?2:p>=10?3:p>=1?4:p>=0.01?5:7;
const mcPx=(p,d)=>p.toLocaleString('en-US',{minimumFractionDigits:d,maximumFractionDigits:d});
function mcSave(){try{lsSet('btcMulti',JSON.stringify(mcList.map(x=>({s:x.s,iv:x.iv}))))}catch(e){}}
function mcCharts(){return mcList.map(x=>x.chart).filter(Boolean)}
function mcEl(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!=null)e.textContent=txt;return e}
function mcCard(x){
  const el=mcEl('div','mcard'),top=mcEl('div','mctop'),ivs=mcEl('div','mciv');ivs.setAttribute('role','group');ivs.setAttribute('aria-label','시간대');
  MC_IVS.forEach(([v,n])=>{const b=mcEl('button','',n);b.dataset.iv=v;ivs.append(b)});
  const more=mcEl('select','mcmore');more.setAttribute('aria-label','다른 시간대');more.append(new Option('더보기','')); MC_MORE.forEach(([v,n])=>more.append(new Option(n,v)));ivs.append(more);
  const x0=mcEl('button','mcx','✕');x0.dataset.x='1';x0.title='이 차트 빼기';x0.setAttribute('aria-label','이 차트 빼기');top.append(ivs,x0);
  const hd=mcEl('div','mchd'),nm=mcEl('button','mcname');nm.dataset.pick='1';nm.title='종목 바꾸기';
  const px=mcEl('b','mcpx'),ch=mcEl('span','mcch'),op=mcEl('button','mcopen','크게 보기');op.dataset.open='1';op.title='이 종목·시간대를 메인 차트로 열기';
  hd.append(nm,px,ch,op);const ma=mcEl('div','mcma'),box=mcEl('div','mcchart');
  el.append(top,hd,ma,box);x.el=el;x.box=box;x.ui={ivs,more,nm,px,ch,ma};
  el.addEventListener('click',e=>{const i=mcList.indexOf(x);if(i<0)return;const b=e.target.closest('[data-iv],[data-x],[data-pick],[data-open]');if(!b)return;
    if(b.dataset.iv){x.iv=b.dataset.iv;mcSave();mcLoad(x,true)}
    else if(b.dataset.x)mcRemove(x);
    else if(b.dataset.pick){mcPick=x;symOpen(true)}
    else if(b.dataset.open){allOff();if(IVS.some(v=>v[0]===x.iv)&&x.iv!==interval){interval=x.iv;ivKeep(x.iv);dayUi()}setSymbol(x.s);window.scrollTo({top:0,behavior:'smooth'})}});
  more.addEventListener('change',()=>{if(!more.value)return;x.iv=more.value;mcSave();mcLoad(x,true)});
  return el}
function mcInit(x){if(x.chart||!window.LightweightCharts)return;
  const c=LightweightCharts.createChart(x.box,{...CH_OPT,rightPriceScale:{borderColor:'#2b3139',minimumWidth:72},timeScale:{borderColor:'#2b3139',timeVisible:true,rightOffset:4,barSpacing:5,tickMarkFormatter:koTick},crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true,axisDoubleClickReset:true},kineticScroll:{touch:true,mouse:false}});
  x.chart=c;x.c=c.addCandlestickSeries({upColor:'#0ecb81',downColor:'#f6465d',borderVisible:false,wickUpColor:'#0ecb81',wickDownColor:'#f6465d'});
  x.ma=MC_MA.map(([,col])=>c.addLineSeries({color:col,lineWidth:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false}));
  c.subscribeDblClick(()=>c.priceScale('right').applyOptions({autoScale:true}));
  c.subscribeCrosshairMove(p=>{x.ct=p&&p.time!=null?p.time:null;mcLegend(x)});
  axisTouch(x.box,()=>x.chart)}
function mcHead(x){const u=x.ui,b=x.s.replace(/USDT$/,''),n=x.bars&&x.bars.length?x.bars[x.bars.length-1]:null;
  u.nm.textContent=`${b}/USDT ▾`;
  MC_IVS.forEach(([v])=>{const k=u.ivs.querySelector(`[data-iv="${v}"]`);k.setAttribute('aria-pressed',v===x.iv)});
  const mo=MC_MORE.some(([v])=>v===x.iv);u.more.value=mo?x.iv:'';u.more.classList.toggle('on',mo);
  u.px.textContent=n?mcPx(n.c,x.pd):'';const cp=x.chg;
  u.ch.textContent=cp==null?'':(cp>=0?'+':'')+cp.toFixed(2)+'%';u.ch.className='mcch'+(cp==null?'':cp>=0?' u':' d');u.px.className='mcpx'+(cp==null?'':cp>=0?' u':' d')}
function mcLegend(x){const u=x.ui,B=x.bars||[];if(!B.length||!x.mav){u.ma.textContent='';return}
  let i=x.ct==null?B.length-1:ohlcFind(B,x.ct);if(i<0)i=B.length-1;u.ma.replaceChildren();
  MC_MA.forEach(([n,col],k)=>{const v=x.mav[k][i],s=mcEl('span','',`MA${n}: ${v==null?'-':mcPx(v,x.pd)}`);s.style.color=col;u.ma.append(s)})}
function mcDraw(x){if(!x.c)return;const B=x.bars;x.pd=mcPrec(B.length?B[B.length-1].c:1);
  x.c.applyOptions({priceFormat:{type:'price',precision:x.pd,minMove:+(10**-x.pd).toFixed(x.pd)}});
  x.c.setData(B.map(b=>({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c})));
  const cl=B.map(b=>b.c);x.mav=MC_MA.map(([n])=>smaFast(cl,n));
  x.ma.forEach((s,k)=>s.setData(B.map((b,i)=>x.mav[k][i]==null?{time:b.t}:{time:b.t,value:x.mav[k][i]})));
  mcHead(x);mcLegend(x)}
async function mcTicker(x){try{const r=await fetch(`https://fapi.binance.com/fapi/v1/ticker/24hr?symbol=${x.s}`);if(!r.ok)return;const j=await r.json();if(j&&j.symbol===x.s){x.chg=+j.priceChangePercent;mcHead(x)}}catch(e){}}
async function mcLoad(x,full){if(!splitOn)return;mcInit(x);if(!x.chart)return;const my=x.tok=(x.tok||0)+1,s=x.s,iv=x.iv;
  x.chart.applyOptions({localization:{locale:'ko-KR',timeFormatter:t=>koTime(t,ivSec(iv)<86400)}});
  if(full||!x.bars||!x.bars.length){x.bars=[];x.chg=null;x.c.setData([]);x.ma.forEach(m=>m.setData([]));mcHead(x);x.ui.ma.textContent='불러오는 중…';
    mcTicker(x);const d=await klinesOf(s,iv,500);if(my!==x.tok)return;
    if(!d||!d.length){x.ui.ma.textContent='불러오지 못했어요 (바이낸스 선물에 없는 종목일 수 있어요)';return}
    x.bars=d.map(toBar);mcDraw(x);x.chart.timeScale().scrollToRealTime();return}
  const d=await klinesOf(s,iv,3);if(my!==x.tok||!d||!d.length)return;
  const nb=d.map(toBar);x.bars=x.bars.filter(b=>b.t<nb[0].t).concat(nb);mcDraw(x);mcTicker(x)}
function mcAddCard(){const a=$('mcAdd');a.hidden=mcList.length>=MC_MAX;$('mcAddSub').textContent=mcList.length?`여러 종목을 같이 보세요 (${mcList.length}/${MC_MAX})`:'여러 종목을 한 화면에서 같이 보세요'}
function mcAdd(s,iv){if(mcList.length>=MC_MAX)return;const x={s,iv};mcList.push(x);$('mcGrid').insertBefore(mcCard(x),$('mcAdd'));mcHead(x);mcAddCard();mcSave();mcLoad(x,true)}
function mcRemove(x){const i=mcList.indexOf(x);if(i<0)return;mcList.splice(i,1);x.tok++;if(x.chart)x.chart.remove();x.el.remove();mcAddCard();mcSave()}
function mcPicked(x,s){if(x==='new'){mcAdd(s,mcList.length?mcList[mcList.length-1].iv:(dayOn?'4h':'15m'));return}if(mcList.includes(x)&&x.s!==s){x.s=s;mcSave();mcLoad(x,true)}}
function sideSet(on){splitOn=on;$('splitBtn').setAttribute('aria-pressed',on);$('panes').classList.toggle('split',on);$('mcPane').hidden=!on;setTimeout(chartFit,0);try{lsSet('btcSplit',on?'1':'0')}catch(e){}
  clearInterval(mcTimer);if(!on)return;
  if(!mcList.length){let saved=null;try{saved=JSON.parse(lsGet('btcMulti')||'null')}catch(e){}
    if(Array.isArray(saved)&&saved.length)saved.slice(0,MC_MAX).forEach(o=>{if(o&&/^[A-Z0-9]+$/.test(o.s)&&typeof o.iv==='string')mcAdd(o.s,o.iv)});
    else if(saved==null)mcAdd(symbol,dayOn?'4h':'15m')}
  else mcList.forEach(x=>mcLoad(x,true));
  mcAddCard();mcTimer=setInterval(()=>mcList.forEach(x=>mcLoad(x,false)),15e3)}

// ── 설정 화면: 스윙·단타 규칙과 보조지표로 나눠 관리 (기본값 = 백테스트로 검증한 값). 기기에 저장 ──
// k: 저장 이름, t: 탭(f 필터 · i 보조지표), g: 묶음, l: 이름, d: 기본값, lo/hi/st: 입력 범위, u: 단위, set: 값 적용, tog: 묶음 위에 이평 필터 켜기 칸(sw 스윙 · day 단타)
let DI_SM=1,ADX_N=14,ADX_S=14,SW_N=350,SW_G=60,SW_MA=450,SW_BAND=0.08,SW_C3=false,SW_N3=30,SW_B3=0.03,SW_C4=false,SW_GO=0.05,SW_BOTH=true,SW_SX=false,SW_PB=false,SW_EL=false,SW_ELP=0.2,DAY_N=180,DAY_BUF=0.003,DAY_DEV=0.05,DAY_DEV_RL=0,DAY_DEV_RS=0,DAY_SIDE_L=0,DAY_SIDE_S=0,DAY_FAR_L=0,DAY_MA_D=30,DAY_ADX_MIN=22,
  R_E180=true,R_EVB=false,R_FADX=true,R_FDEV=true,R_FDI=true,R_FTRIX=true,TRIX_N=15,R_XSTOP=true,HS_K=2,R_FVOL=true,VOL_K=1.5,R_XHOLD=true,HOLD_E=4,R_XHR=true,HR_GAP=5,R_XAV=true,AV_T=35,AV_D=2,AV_F=0.3,AV_MIN=3,AV_R2=0,AV_F2=0.5,AV_R3=0,AV_F3=0.7,R_FS100=true,S100_N=100,DAY_SC=90,DAY_SCV=90,R_EARLY=true,R_MADD=true,VB_K=0.5,VB_SL=0.75,VB_MAX=0,VB_WIN=16,PYR_R=1,PYR_SZ=0.5,PYR_MAX=1,
  R_EBO=true,BO_D=8,BO_X=4,BO_MA=50,BO_SL=1,BO_SZ=50,BO_DEV=0,SV_P=0.6,VX_S=40,VX_L=80; // 8일 신고가 돌파 롱 (단타와 따로 포지션)
const FB='신고가 돌파 롱 (단타와 따로)',FS='트릭스·이평선 (스윙)',F15='15분 필터 (단타)',FV='변동성 돌파 · 추가 진입 (단타)',RG={e:'단타 · 진입',f:'단타 · 필터',x:'단타 · 청산 (더하기)',m:'단타 · 자금관리'};
const FR_LONG=0.0003,FR_SHORT=0,GOLD_N=20; // 시장 데이터 화면의 펀딩 과열·금 흐름 기준 (신호에는 안 씀)
// 단타 180선 선진입 점수: 조건마다 무게(2024년까지 데이터에서, 그 조건을 뺐을 때 수익÷낙폭이 얼마나 나빠지는지로 정함).
// 켜 둔 조건의 무게 합을 100으로 보고, 통과한 조건 점수 합이 DAY_SC 이상이면 진입. buf = 180선을 0.3% 넘게 돌파
const DAY_W={buf:23.4,adx:11,di:3,trix:7.2,vol:10.4,side:14.2,dev:14.1,s100:11.8};
// 설정 화면에 보여 줄 배점 (100점 만점으로 반올림, 합이 100이 되게)
const DAY_WN={buf:'0.3% 돌파',side:'일봉 이평 방향',dev:'일봉 이평 거리',adx:'ADX',s100:'숏 100일선',vol:'거래량',trix:'TRIX',di:'DI 방향'};
const dayMiss=(ch,bo,noVol)=>[...(bo?[]:[`${+(DAY_BUF*100).toFixed(2)}% 돌파`]),...ch.filter(x=>!x.ok&&!(noVol&&x.id==='vol')).map(x=>DAY_WN[x.id==='m30'?'side':x.id]||x.lab)]; // 확정까지 안 맞은 조건 이름
function dayWtxt(ks){const tot=ks.reduce((a,k)=>a+DAY_W[k],0),raw=ks.map(k=>DAY_W[k]/tot*100),fl=raw.map(Math.floor);let left=100-fl.reduce((a,b)=>a+b,0);
  raw.map((v,i)=>[v-fl[i],i]).sort((a,b)=>b[0]-a[0]).forEach(([,i])=>{if(left>0){fl[i]++;left--}});return ks.map((k,i)=>[k,fl[i]]).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${DAY_WN[k]} ${v}`).join(' · ')}
const CFG=[
  {k:'swBand',t:'f',g:FS,l:'진입 조건 2 · 이평선에서 이 거리 안',d:8,lo:0,hi:100,st:0.5,u:'%',x:'트릭스 신호가 난 뒤 일봉 종가가 아래 이평선의 위아래 이 % 안에 있으면 신호 방향으로 진입. 신호 하나에 한 번만. 0 = 거리를 안 보고 신호 즉시 진입 (이평선이 생긴 뒤부터)',set:v=>SW_BAND=v/100},
  {k:'swN3',t:'f',g:FS,l:'조건 3 · 이평선 기간 (단순 이동평균)',d:30,lo:2,hi:400,st:1,u:'일',set:v=>SW_N3=v},
  {k:'swB3',t:'f',g:FS,l:'조건 3 · 이 거리 안',d:3,lo:0.5,hi:100,st:0.5,u:'%',set:v=>SW_B3=v/100},
  {k:'swGo',t:'f',g:FS,l:'조건 4 · 신호 봉 종가에서 간 거리',d:5,lo:0.5,hi:100,st:0.5,u:'%',set:v=>SW_GO=v/100},
  {k:'swElP',t:'f',disp:1,g:FS,l:'먼저 롱 참고 · 90일 저점에서 오른 거리',d:20,lo:3,hi:100,st:1,u:'%',set:v=>SW_ELP=v/100},
  {k:'swMa',t:'f',g:FS,l:'진입·청산 이평선 (단순 이동평균)',d:450,lo:2,hi:1000,st:1,u:'일',x:'진입 거리를 재는 선. 일봉 종가가 이 선을 포지션 반대쪽으로 뚫으면 청산. 진입할 때 이미 반대쪽이면 선을 한 번 넘어온 뒤부터 적용. 값은 신호 계산에만 쓰고 차트에 선은 안 그림 (선을 보려면 보조지표에서 이평선 추가)',set:v=>SW_MA=v},
  {k:'dayMaD',t:'f',g:F15,l:'이평 필터 · 일봉 이평 기간',d:30,lo:2,hi:400,st:1,u:'일',set:v=>DAY_MA_D=v},
  {k:'dayDev',t:'f',g:F15,l:'이평 필터 · 이평선 이격거리 기준 진입 제외(롱/숏 모두)',d:5,lo:0,hi:50,st:0.5,u:'% 초과',x:'롱은 이평 위로, 숏은 이평 아래로 이 % 넘게 멀면 진입 안 함 (0 = 안 씀). 반대쪽(롱은 이평 아래, 숏은 이평 위)은 7-2·7-3이 정함',set:v=>DAY_DEV=v/100},
  {k:'dayBelowL',t:'f',g:F15,l:'이평 필터 · 이평선 아래에서 롱 진입 허용 거리',d:20,lo:0,hi:100,st:0.5,u:'% 이상',x:'이평 아래로 이 % 이상 떨어졌을 때 롱 허용 (0 = 이평 위에서만). 이평 아래 0%~이 % 사이에선 롱 안 함',set:v=>DAY_SIDE_L=-v/100},
  {k:'dayAboveS',t:'f',g:F15,l:'이평 필터 · 이평선 위에서 숏진입 허용 거리',d:20,lo:0,hi:100,st:0.5,u:'% 이상',x:'이평 위로 이 % 이상 올라갔을 때 숏 허용 (0 = 이평 아래에서만). 이평 위 0%~이 % 사이에선 숏 안 함',set:v=>DAY_SIDE_S=v/100},
  {k:'trixN',t:'f',g:F15,l:'TRIX 필터 · TRIX 기간',d:15,lo:2,hi:200,st:1,u:'봉',set:v=>TRIX_N=v},
  {k:'volK',t:'f',g:F15,l:'거래량 필터 · 돌파 봉 거래량이 직전 20봉 평균의 이만큼 이상',d:1.5,lo:0.5,hi:10,st:0.1,u:'배',set:v=>VOL_K=v},
  {k:'dayAdxMin',t:'f',g:F15,l:'ADX 진입 허용 기준선',d:22,lo:1,hi:80,st:1,u:'이상',set:v=>DAY_ADX_MIN=v},
  {k:'dayN',t:'f',g:'15분 진입·청산 (단타)',l:'기준 이평 기간',d:180,lo:10,hi:2000,st:10,u:'봉',set:v=>DAY_N=v},
  {k:'dayBuf',t:'f',g:'15분 진입·청산 (단타)',l:'돌파·이탈 여유',d:0.3,lo:0,hi:5,st:0.05,u:'%',set:v=>DAY_BUF=v/100},
  {k:'dayScore',t:'f',g:'15분 진입·청산 (단타)',l:'선진입 · 점수 기준 · 조건 점수 합이 이 값 이상이면 선진입 (100 = 모든 조건을 채울 때만)',d:90,lo:50,hi:100,st:1,u:'점',x:`조건마다 중요도만큼 점수를 줘요 (2024년까지 데이터에서 그 조건을 뺐을 때 성적이 나빠진 만큼). 롱: ${dayWtxt(['buf','side','dev','adx','vol','trix','di'])}. 숏: ${dayWtxt(['buf','side','dev','s100','adx','vol','trix','di'])}. 꺼 둔 조건은 빼고 다시 100점으로 나눠요. 90점이면 모든 조건을 켰을 때 TRIX나 DI 중 하나는 안 맞아도 들어가요`,set:v=>{DAY_SCV=v;DAY_SC=R_EARLY?v:100}},
  {k:'hsK',t:'f',g:'15분 진입·청산 (단타)',l:'고정 손절 · 진입가에서 이만큼 손실이면 정리',d:2,lo:0.5,hi:20,st:0.5,u:'R',set:v=>HS_K=v},
  {k:'holdE',t:'f',g:'15분 진입·청산 (단타)',l:'손절 보류 · 진입가에서 이만큼 밀리면 비상 손절',d:4,lo:1,hi:20,st:0.5,u:'R',set:v=>HOLD_E=v},
  {k:'hrGap',t:'f',g:'15분 진입·청산 (단타)',l:'고가 되돌림 청산 · DI 차이(진입 방향 − 반대)가 이 값보다 작으면 청산',d:5,lo:0,hi:50,st:1,u:'',set:v=>HR_GAP=v},
  {k:'avT',t:'f',g:'15분 진입·청산 (단타)',l:'ADX 꺾임 수익 보호 · ADX가 이 값을 넘은 뒤',d:35,lo:10,hi:80,st:1,u:'',set:v=>AV_T=v},
  {k:'avD',t:'f',g:'15분 진입·청산 (단타)',l:'ADX 꺾임 수익 보호 · 최고 ADX에서 이만큼 내려오면 꺾임',d:2,lo:0.5,hi:20,st:0.5,u:'',set:v=>AV_D=v},
  {k:'avF',t:'f',g:'15분 진입·청산 (단타)',l:'ADX 꺾임 수익 보호 · 최대 수익 중 지킬 몫',d:30,lo:5,hi:95,st:5,u:'% 지킴',set:v=>AV_F=v/100},
  {k:'avMin',t:'f',g:'15분 진입·청산 (단타)',l:'ADX 꺾임 수익 보호 · 최대 수익이 이만큼 넘은 거래만',d:3,lo:0,hi:20,st:0.5,u:'R 이상',set:v=>AV_MIN=v},
  {k:'avR2',t:'f',g:'15분 진입·청산 (단타)',l:'ADX 꺾임 수익 보호 · 2단계: 최대 수익이 이만큼 넘으면',d:0,lo:0,hi:200,st:0.5,u:'R 이상',x:'최대 수익이 이 R을 넘은 거래는 아래 2단계 몫만큼 지켜요 (0 = 안 씀)',set:v=>AV_R2=v},
  {k:'avF2',t:'f',g:'15분 진입·청산 (단타)',l:'ADX 꺾임 수익 보호 · 2단계: 최대 수익 중 지킬 몫',d:50,lo:5,hi:95,st:5,u:'% 지킴',set:v=>AV_F2=v/100},
  {k:'avR3',t:'f',g:'15분 진입·청산 (단타)',l:'ADX 꺾임 수익 보호 · 3단계: 최대 수익이 이만큼 넘으면',d:0,lo:0,hi:200,st:0.5,u:'R 이상',x:'최대 수익이 이 R을 넘은 거래는 아래 3단계 몫만큼 지켜요 (0 = 안 씀)',set:v=>AV_R3=v},
  {k:'avF3',t:'f',g:'15분 진입·청산 (단타)',l:'ADX 꺾임 수익 보호 · 3단계: 최대 수익 중 지킬 몫',d:70,lo:5,hi:95,st:5,u:'% 지킴',set:v=>AV_F3=v/100},
  {k:'s100N',t:'f',g:'15분 진입·청산 (단타)',l:'숏은 일봉 장기 이평 아래에서만 · 이평 기간',d:100,lo:10,hi:400,st:1,u:'일',set:v=>S100_N=v},
  {k:'sVolP',t:'f',g:'15분 진입·청산 (단타)',l:'180선 숏 · 일봉 변동성이 지난 1년 중 이 백분위 넘으면 건너뜀 (0 = 안 씀)',d:60,lo:0,hi:100,st:5,u:'% 이상',x:'전날까지 14일 일봉 평균 변동폭(ATR÷종가)이 지난 1년 중 이 백분위 이상이면 180선 숏 진입 안 함. 급락 직후 숏을 잡았다가 반등에 손절되는 자리를 걸러요. BTC 백테스트(60%, 2019~2026.12): 전체 +1,518R → +1,559R, 2025년 이후 +459R → +494R, 180선 숏 78회 +186R → 50회 +229R. 50~75% 어디로 해도 좋아짐. 롱에 걸면 오히려 손해라 숏만',set:v=>SV_P=v/100},
  {k:'vxS',t:'f',g:'15분 진입·청산 (단타)',l:'180선 숏 · 15분 변동성 (BTC 맞춤) 점수가 이 값 미만이면 건너뜀 (0 = 안 씀)',d:40,lo:0,hi:100,st:5,u:'점 미만',x:'보조지표의 변동성 (BTC 맞춤) 15분 점수(앞으로 3봉 움직임 크기 예측, 지난 500봉 중 몇 % 자리)가 이 값보다 낮으면 180선 숏 진입 안 함. 조용할 때 나온 숏은 손해가 많았어요. BTC 백테스트(40, 2019~2026.12): 180선 숏 +17R, 낙폭 36R → 32R. 봉 5·10분 밀기 · 2017~19 · 다른 코인 7개 중 6개에서도 나아지고 나빠진 곳 없음',set:v=>VX_S=v},
  {k:'vxL',t:'f',g:'15분 진입·청산 (단타)',l:'180선 롱 · 1시간 변동성 (BTC 맞춤) 점수가 이 값 넘으면 건너뜀 (0 = 안 씀)',d:80,lo:0,hi:100,st:5,u:'점 초과',x:'직전에 끝난 1시간봉의 변동성 (BTC 맞춤) 점수가 이 값보다 높으면 180선 롱 진입 안 함. 이미 크게 출렁인 뒤 들어간 롱은 손해가 많았어요. BTC 백테스트(80, 2019~2026.12): +11R, 봉 5·10분 밀기 · 2017~19 · 다른 코인 7개 중 6개에서 나아짐 (XRP −6R). 숏 규칙과 같이 켜면 BTC +1,549R → +1,577R, 11곳 모두 나아짐',set:v=>VX_L=v},
  {k:'vbK',t:'f',g:FV,l:'변동성 돌파 · 목표가 = 오늘 시가 + 어제 일봉 폭 ×',d:0.5,lo:0.1,hi:3,st:0.05,u:'배',set:v=>VB_K=v},
  {k:'vbSl',t:'f',g:FV,l:'변동성 돌파 · 손절 = 진입가 − 어제 일봉 폭 ×',d:0.75,lo:0.1,hi:5,st:0.05,u:'배',set:v=>VB_SL=v},
  {k:'vbMax',t:'f',g:FV,l:'변동성 돌파 · 손절 폭 최대 (0 = 안 씀)',d:0,lo:0,hi:20,st:0.1,u:'%',x:'어제 일봉 폭이 커서 손절이 진입가에서 이 % 넘게 멀어지면 손절을 진입가 − 이 %로 당겨요. BTC 백테스트(2019~2026)에서 2%로 두면 최대 손절 폭 8.4% → 2%, 합계 R·낙폭은 그대로였어요 (2017~19에서도 같음).',set:v=>VB_MAX=v/100},
  {k:'vbWin',t:'f',g:FV,l:'변동성 돌파 · 오전 9시부터 이 시간 안에만 진입',d:16,lo:1,hi:24,st:1,u:'시간',set:v=>VB_WIN=v},
  {k:'pyrR',t:'f',g:FV,l:'수익 중 추가 진입 · 수익이 이만큼 늘 때마다',d:1,lo:0.5,hi:20,st:0.5,u:'R',set:v=>PYR_R=v},
  {k:'pyrSz',t:'f',g:FV,l:'수익 중 추가 진입 · 1번 물량 (첫 진입 대비)',d:0.5,lo:0.05,hi:2,st:0.05,u:'배',set:v=>PYR_SZ=v},
  {k:'boD',t:'f',g:FB,l:'신고가 돌파 롱 · 직전 이 기간 최고가를 종가로 넘으면',d:8,lo:1,hi:60,st:1,u:'일',set:v=>BO_D=v},
  {k:'boX',t:'f',g:FB,l:'신고가 돌파 롱 · 종가가 직전 이 기간 최저가를 깨면 청산',d:4,lo:1,hi:60,st:1,u:'일',set:v=>BO_X=v},
  {k:'boMa',t:'f',g:FB,l:'신고가 돌파 롱 · 전날 일봉 종가가 이 이평 위일 때만 (0 = 안 씀)',d:50,lo:0,hi:400,st:1,u:'일',set:v=>BO_MA=v},
  {k:'boDev',t:'f',g:FB,l:'신고가 돌파 롱 · 일봉 이평(이평 필터 기간)에서 위로 이 % 넘게 멀면 건너뜀 (0 = 안 씀)',d:0,lo:0,hi:100,st:0.5,u:'% 초과',x:'돌파 봉 종가가 일봉 이평(기본 30일선)보다 이 % 넘게 위면 진입 안 함. 연속 손절을 줄여요. BTC 백테스트(5%, 2019~2026.12): 5연패 이상 20번 → 8번, 8연패 이상 10번 → 3번, 낙폭 36 → 31R, 2025년 이후 +459R → +458R 그대로, 전체 +1,518R → +1,337R (줄어든 건 거의 2020년 상승장). ETH는 10%가 균형 (최장 연속 손절 20 → 12번, −50R)',set:v=>BO_DEV=v/100},
  {k:'boSl',t:'f',g:FB,l:'신고가 돌파 롱 · 손절 (1R = 15분봉 ATR×1.5)',d:1,lo:0.5,hi:10,st:0.5,u:'R',set:v=>BO_SL=v},
  {k:'boSz',t:'f',g:FB,l:'신고가 돌파 롱 · 증거금 (단타 거래 대비, 복리 계산에 씀)',d:50,lo:5,hi:200,st:5,u:'%',set:v=>BO_SZ=v},
  {k:'pyrMax',t:'f',g:FV,l:'수익 중 추가 진입 · 최대 횟수',d:1,lo:1,hi:10,st:1,u:'번',set:v=>PYR_MAX=v},
  // 단타 규칙 (설정 > 단타 탭): 체크한 규칙끼리 조합. 진입은 하나 이상, 필터·청산·자금관리는 체크한 것만 더해짐
  // alt: 공통 기본값이 켬(1)인데 끔이 기본인 종목에서 직접 켠 값. 1로 저장하면 '종목 기본값을 따름'으로 읽혀서 따로 구분함
  // auto: 종목마다 기본값이 다른 켜기 칸. 저장값 −1 = 종목 기본값(SYM_CFG_DEF, 없으면 끔)을 따름, 1·0 = 직접 켬·끔
  {k:'swC3',t:'r',b:1,auto:1,g:FS,l:'진입 조건 3 · 짧은 이평선 근처',x:'일봉 종가가 아래 이평선(기본 30일선)의 위아래 이 % 안이면 진입. 조건 2까지 안 기다려서 신호 뒤 바로 달아나는 추세를 안 놓쳐요. 확인한 비트코인·리플만 기본으로 켜져 있어요',d:-1,set:v=>SW_C3=v>0},
  {k:'swC4',t:'r',b:1,auto:1,g:FS,l:'진입 조건 4 · 신호 방향으로 더 감',x:'신호 다음 봉부터, 일봉 종가가 신호 봉 종가에서 신호 방향으로(롱은 위, 숏은 아래) 이 % 이상 가면 진입. 확인한 비트코인·리플만 기본으로 켜져 있어요',d:-1,set:v=>SW_C4=v>0},
  {k:'swBoth',t:'r',b:1,g:FS,l:'이평선 이탈과 트릭스 반대가 둘 다일 때만 청산',x:'켜면 트릭스가 포지션 반대쪽이고 일봉 종가도 이평선 반대쪽인 첫 봉에서 청산. 추세를 오래 들고 가지만, 숏은 가격이 크게 올라도 트릭스가 바뀔 때까지 손절이 없어요. 끄면 둘 중 하나만 나와도 청산. 리플은 끈 쪽이 백테스트에서 나아서 기본으로 꺼져 있어요',d:1,alt:2,set:v=>SW_BOTH=!!v},
  {k:'swSx',t:'r',b:1,auto:1,g:FS,l:'숏은 트릭스 롱 신호만 나도 청산',x:'위 칸(둘 다일 때만 청산)이 켜져 있을 때만 써요. 켜면 숏은 이평선 위 마감을 안 기다리고 트릭스 롱 신호가 난 봉에서 바로 청산해서, 롱 진입이 그만큼 안 늦어져요. 롱 청산은 그대로 둘 다예요. 비트코인만 확인해서 비트코인만 기본으로 켜져 있어요',d:-1,set:v=>SW_SX=v>0},
  {k:'swEl',t:'r',b:1,auto:1,disp:1,g:FS,l:'먼저 롱 참고 신호',x:'트릭스가 아직 숏 쪽일 때, 일봉 종가가 최근 90일 저점에서 아래 % 위로 처음 올라온 봉에 연한 파란색 작은 화살표를 표시해요. 그 저점이 깨지면 손절로 봐요. 손절가와 지금 상태는 종목 분석 > 포지션 분석의 신호 준비 상태에 나와요. 비트코인은 2018년부터 끝난 9번 중 3번만 이익이고 질 때 평균 17% 손실이라 작은 물량용이에요. 참고용이라 진입·청산·알람·과거 데이터 분석에는 안 써요. 비트코인만 기본으로 켜져 있어요',d:-1,set:v=>SW_EL=v>0},
  {k:'swPb',t:'r',b:1,auto:1,disp:1,g:FS,l:'되돌림 확인 화살표',x:'스윙 포지션을 들고 있고 트릭스도 같은 방향일 때, 되돌림이 끝난 듯한 봉에 작은 화살표를 표시해요. 롱은 최저 종가에서 일봉 ATR의 3배 오른 봉, 숏은 최고 종가에서 3배 내린 봉이에요. 참고용이라 진입·청산·알람·과거 데이터 분석에는 안 써요. 비트코인만 확인해서 비트코인만 기본으로 켜져 있어요',d:-1,set:v=>SW_PB=v>0},
  {k:'rE180',t:'r',b:1,g:RG.e,l:'이평선 돌파 (롱·숏)',x:'종가가 기준 이평(180봉)을 넘고 아래 선진입 점수가 기준 이상이면 진입 (100점이면 0.3% 돌파와 켜 둔 필터를 모두 채울 때만). 반대로 0.3% 넘게 벗어나면 청산 (손절 규칙은 아래 손절 묶음에서). 승률 약 30%, 큰 추세에서 크게 버는 방식',d:1,set:v=>R_E180=!!v},
  {k:'rEarly',t:'r',b:1,g:RG.e,l:'선진입 (점수로 먼저 들어가기)',x:'켜면 아래 점수 기준(기본 90점)에 닿을 때 먼저 들어가요. 끄면 모든 조건을 채운 확정 신호(100점)에만 들어가요. 백테스트·신호·알림·알람 서버가 모두 따라요. BTC 15분봉: 켜면 176회 +921R 낙폭 31R, 끄면 115회 +844R 낙폭 19R',d:1,set:v=>{R_EARLY=!!v;DAY_SC=R_EARLY?DAY_SCV:100}},
  {k:'rEvb',t:'r',b:1,g:RG.e,l:'변동성 돌파 (롱만)',x:'15분봉 종가가 오늘 시가 + 어제 일봉 폭 × 0.5를 넘으면 롱 (오전 9시부터 16시간 안). 손절은 진입가 − 어제 폭 × 0.75, 다음날 오전 9시 일봉 마감 때 청산. 승률 약 54%',d:0,set:v=>R_EVB=!!v},
  {k:'rEbo',t:'r',b:1,g:RG.e,l:'신고가 돌파롱',x:'15분봉 종가가 직전 8일 최고가를 넘고 거래량이 20봉 평균의 1.5배 이상이면 롱. 전날 일봉 종가가 50일선 위일 때만. 손절 1R, 종가가 직전 4일 최저가를 깨고 거래량이 1.5배 이상이면 청산. 180선 단타와 따로 들고, 위 필터는 안 받아요. BTC 백테스트(2024년까지로 고르고 2025년 이후로 확인): 2025년 이후 49회 +71R 낙폭 15R, 승률 14%. 단타와 같이 쓰면 2025년 이후 +385R → +457R. 복리 계산에서는 단타 증거금의 50%로 들어가요',d:1,set:v=>R_EBO=!!v},
  {k:'rFadx',t:'r',b:1,g:RG.f,post:'maDay',l:'ADX 기준선 이상일 때만',x:'추세 힘(ADX)이 약하면 진입 안 함',d:1,set:v=>R_FADX=!!v},
  {k:'rFdev',t:'r',b:1,g:RG.f,l:'일봉 이평기준 진입 제한',x:'이평에서 너무 멀거나 반대쪽이면 진입 안 함',d:1,set:v=>R_FDEV=!!v},
  {k:'rFdi',t:'r',b:1,g:RG.f,l:'+DI·−DI 방향이 맞을 때만',x:'롱은 +DI가 −DI 이상, 숏은 −DI가 +DI 이상일 때만 진입. BTC 백테스트: 2025년 이후 +109R → +117R, 낙폭 −36R → −30R. 2020년부터 전체로는 +619R → +532R로 줄어요',d:1,set:v=>R_FDI=!!v},
  {k:'rFtrix',t:'r',b:1,g:RG.f,l:'TRIX 방향이 맞을 때만',x:'15분봉 TRIX(15)가 0 위면 롱만, 0 아래면 숏만 진입. BTC 백테스트(DI 필터와 함께): 2025년 이후 +117R → +153R, 낙폭 −30R → −26R. 2020년부터 전체로는 +532R → +497R',d:1,set:v=>R_FTRIX=!!v},
  {k:'rFvol',t:'r',b:1,g:RG.f,l:'돌파 봉 거래량이 클 때만',x:'180선을 넘은 15분봉의 거래량이 직전 20봉 평균의 1.5배 이상일 때만 진입. BTC 백테스트(DI·TRIX·2R 손절과 함께, 2025년 이후): +156R → +176R, 낙폭 −22R → −16R',d:1,set:v=>R_FVOL=!!v},
  {k:'rFs100',t:'r',b:1,g:RG.f,l:'숏은 일봉 100일선 아래에서만',x:'전날 일봉 종가가 100일선(전날까지) 아래일 때만 숏 진입. 롱은 그대로. BTC 백테스트(두 청산 규칙과 함께, 2024년까지로 고르고 2025년 이후로 확인): 낙폭 −31R → −17R, 승률 51% → 53%, 2025년 이후 수익은 +285R → +251R. 피라미딩(+2R·0.5배·1번)과 같이 쓰면 2020년부터 +560R → +766R, 낙폭 −24R',d:1,set:v=>R_FS100=!!v},
  {k:'rXstop',t:'r',b:1,g:RG.x,l:'고정 손절 (180선 거래)',x:'진입가에서 손실이 2R(1R = 15분봉 ATR×1.5)에 닿으면 바로 정리. BTC 백테스트(DI·TRIX 필터와 함께): 2025년 이후 +153R → +156R, 최근 1년 낙폭 −23R → −19R, 가장 큰 손실 −11R → −3R. 2020년부터 전체로는 +497R → +400R',d:1,set:v=>R_XSTOP=!!v},
  {k:'rXhold',t:'r',b:1,g:RG.x,l:'손절 보류 (DI가 진입 방향이면 버팀)',x:'180선 거래가 손절선(고정 손절·180선 이탈)에 닿아도, 반대 DI가 진입 봉의 순방향 DI 값을 넘기 전이면 손절을 미룸. 넘는 봉 종가에 정리. 진입가에서 4R 밀리면 비상 손절로 바로 정리. BTC 백테스트(4개 조합·2R 손절과 함께): 2025년 이후 +176R → +261R, 2020년부터 +416R → +581R. 대신 평균 손실 −2.2R → −3.2R, 최악 −4.9R',d:1,set:v=>R_XHOLD=!!v},
  {k:'rXhr',t:'r',b:1,g:RG.x,l:'고가 되돌림 청산 (DI 약하면)',x:'롱은 진입 봉 고가를 돌파한 뒤 다시 그 고가까지 내려온 첫 봉에서 DI 차이(+DI − −DI)가 5보다 작으면 그 봉 종가에 정리. 숏은 저가 기준 반대. BTC 백테스트(4개 조합·2R 손절·손절 보류와 함께): 2025년 이후 +261R → +277R, 낙폭 −46R → −39R',d:1,set:v=>R_XHR=!!v},
  {k:'rXav',t:'r',b:1,g:RG.x,l:'ADX 꺾임 때 수익 30% 지키기',x:'ADX가 35를 넘었다가 2 꺾이면, 최대 수익이 3R 이상인 거래는 최대 수익의 30% 아래로 종가가 내려올 때 정리. BTC 백테스트(같은 조합): 2025년 이후 +261R → +281R, 낙폭 −46R → −31R, 승률 39% → 51%',d:1,set:v=>R_XAV=!!v},
  {k:'rMadd',t:'r',b:1,g:RG.m,l:'수익 중 추가 진입 (피라미딩)',x:'수익이 +1R이 되면 처음 물량의 절반을 한 번 추가. 추가분도 원래 청산 때 함께 정리. 성적과 복리 계산에 포함. 간격·물량·횟수는 아래 값',d:1,set:v=>R_MADD=!!v},
  {k:'adxN',t:'i',g:'ADX',l:'+DI·−DI 기간',d:14,lo:2,hi:100,st:1,u:'봉',set:v=>ADX_N=v},
  {k:'adxS',t:'i',g:'ADX',l:'ADX 평활 기간',d:14,lo:1,hi:100,st:1,u:'봉',set:v=>ADX_S=v},
  {k:'diSm',t:'i',g:'ADX',l:'+DI·−DI 선 부드럽게 (화면 표시만, 1 = 안 함)',d:1,lo:1,hi:50,st:1,u:'봉',disp:1,set:v=>DI_SM=v}];
const adxMinNow=()=>DAY_ADX_MIN,maDNow=()=>dayOn?DAY_MA_D:SW_MA,maOnNow=()=>dayOn&&maOnD;
let cfgV={};
// 넣은 숫자가 범위를 넘거나 숫자가 아니면 바꾼 값을 알려 줌 (바뀌었으면 true)
function fixNote(nm,raw,v,lo,hi){raw=String(raw).trim();if(raw!==''&&+raw===v)return false;const f=x=>x.toLocaleString('en-US',{maximumFractionDigits:4});
  toast(`${nm}: ${raw===''||!isFinite(+raw)?`숫자가 없어서 ${f(v)}(으)로 뒀어요`:`${f(+raw)} 대신 ${f(v)}(으)로 바꿨어요`} (${f(lo)}~${f(hi)})`);return true}
const cfgFixed=new Map(); // 저장 전에 범위에 맞춰 바꾼 값 (저장할 때 한 번 더 알려 줌)
function cfgFixUi(e){const c=e.target.id&&CFG.find(x=>'cfg_'+x.k===e.target.id);if(!c||c.b)return;const raw=cfgGet(c,e.target),v=raw===''?c.d:cfgFix(c,raw);
  if(fixNote(c.l,raw,v,c.lo,c.hi)){e.target.value=v;cfgFixed.set(c.l,v)}else cfgFixed.delete(c.l)}
// 되돌릴 수 없는 버튼: 한 번 누르면 물어보고 5초 안에 한 번 더 누르면 실행
function twoTap(b,ask,go){const t0=b.textContent;let tm=null;const off=()=>{clearTimeout(tm);tm=null;b.textContent=t0};b.addEventListener('click',()=>{if(!tm){b.textContent=ask;tm=setTimeout(off,5000);return}off();go()})}
const cfgPut=(c,e,v)=>{if(c.b)e.checked=!!+v;else e.value=v},cfgGet=(c,e)=>c.b?(e.checked?1:0):String(e.value).replace(/[−–]/g,'-').replace(/\s/g,'');
function cfgFix(c,v){if(c.auto&&+v===c.d)return c.d;if(c.alt&&+v===c.alt)return c.alt;if(c.b)return +v?1:0;v=+v;if(!isFinite(v))return c.d;v=Math.min(c.hi,Math.max(c.lo,v));if(c.st>=1)v=Math.round(v);return +v.toFixed(4)}
function adxLineSet(){if(!adxS)return;const m=adxMinNow();if(adxLine)adxS.removePriceLine(adxLine);adxLine=adxS.createPriceLine({price:m,color:'rgba(240,185,11,.7)',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:String(m)})}
function cfgApply(vals,save){
  CFG.forEach(c=>{const v=cfgFix(c,vals&&vals[c.k]!=null?vals[c.k]:c.d);cfgV[c.k]=v;c.set(v)});
  if(save)try{lsSet('btcCfg',JSON.stringify(cfgV))}catch(e){}
  symCfgUse(symbol); // 종목별 기본값 (설정 칸이 공통 기본값이면)
  if(adxS){adxLineSet();adxS.applyOptions({title:`ADX(${ADX_N},${ADX_S})`});pdiS&&pdiS.applyOptions({title:`+DI(${ADX_N}${DI_SM>1?'·'+DI_SM:''})`});mdiS&&mdiS.applyOptions({title:`−DI(${ADX_N}${DI_SM>1?'·'+DI_SM:''})`})}
  const diff=CFG.filter(c=>!c.disp&&cfgEff(c)!==cfgDef(c));
  $('cfgInfo').textContent=diff.length?`기본값과 다른 항목 ${diff.length}개 · 백테스트 성적은 기본값 기준으로 검증했어요`:'모두 기본값이에요';$('cfgInfo').style.color=diff.length?'var(--warn)':'';
  cfgDotUi(diff);
  document.querySelectorAll('#setPage .cfgrow.chg').forEach(r=>r.classList.remove('chg'));CFG.forEach(c=>{const e=$('cfg_'+c.k);if(e)cfgPut(c,e,cfgEff(c));const r=e&&e.closest('.cfgrow');if(r&&cfgEff(c)!==cfgDef(c))r.classList.add('chg')});
  cfgDiffDraw(diff);
  if(save&&bars.length){render();head();btStale()}}
// 설정 버튼의 빨간 점 = 기본값과 다른 항목이 있다는 뜻. 설정 화면 맨 위에 그 항목들을 줄지어 보여 주고, 누르면 그 탭·묶음을 열어 그 칸으로 데려감
const CFG_TABNM={sw:'스윙',day:'단타',i:'보조지표',a:'알람'};
const cfgVal=(c,v)=>c.b?(+v?'켬':'끔'):`${v}${c.u||''}`;
// 빨간 점: 확인 안 한 바뀐 값이 있을 때만. 설정 화면을 열어 목록을 보면 그 값들(항목=값)을 확인한 걸로 기억 → 점이 꺼지고, 다른 항목이나 다른 값으로 바뀔 때만 다시 켜짐
let cfgDiffNow=[];
const cfgAckGet=()=>{try{return new Set(JSON.parse(lsGet('btcCfgAck')||'[]'))}catch(e){return new Set()}};
const cfgDiffKeys=d=>d.map(c=>c.k+'='+cfgEff(c));
function cfgDotUi(diff){if(diff)cfgDiffNow=diff;const ks=cfgDiffKeys(cfgDiffNow);
  if(ks.length&&!$('setPage').hidden)cfgAck(ks);
  const ack=cfgAckGet();$('setDot').hidden=$('setDotTop').hidden=!ks.some(k=>!ack.has(k))}
function cfgAck(ks){const a=cfgAckGet();ks.forEach(k=>a.add(k));try{lsSet('btcCfgAck',JSON.stringify([...a].slice(-300)))}catch(e){}}
function cfgDiffDraw(diff){const box=$('cfgDiff');if(!box)return;box.replaceChildren();box.hidden=!diff.length;
  const tabs=new Set(),secs=new Map();
  diff.forEach(c=>{const e=$('cfg_'+c.k),tb=e&&e.closest('[data-tab]'),t=tb?tb.dataset.tab:'',sec=e&&e.closest('.cfgsec');if(t)tabs.add(t);if(sec)secs.set(sec,(secs.get(sec)||0)+1);
    const no=e&&e.closest('.cfgrow')&&e.closest('.cfgrow').querySelector('.cfgno');
    const b=document.createElement('button');b.type='button';b.className='cfgdiffi';
    const w=document.createElement('span');w.textContent=`${CFG_TABNM[t]||'기타'}${no?' '+no.textContent.replace(/\.$/,''):''}`;
    const n=document.createElement('b');n.textContent=c.l;
    const v=document.createElement('small');v.textContent=`기본 ${cfgVal(c,cfgDef(c))} → 지금 ${cfgVal(c,cfgEff(c))}`;
    b.append(w,n,v);b.addEventListener('click',()=>cfgGoto(c.k));box.append(b)});
  document.querySelectorAll('#setTabs button').forEach(b=>b.classList.toggle('haschg',tabs.has(b.dataset.t)));
  document.querySelectorAll('#setPage .cfgsec').forEach(w=>{const h=w.querySelector(':scope>.cfgsech');if(!h)return;let m=h.querySelector('.secchg');const n=secs.get(w)||0;
    if(!n){m&&m.remove();return}if(!m){m=document.createElement('em');m.className='secchg';h.querySelector('b').after(m)}m.textContent=`바뀜 ${n}`})}
function cfgGoto(k){const e=$('cfg_'+k);if(!e)return;const tb=e.closest('[data-tab]');if(tb)cfgTab(tb.dataset.tab);const w=e.closest('.cfgsec');if(w&&w._f&&w.classList.contains('fold'))w._f(false);
  const o=TA_OWN.find(x=>$(x.pane).contains(e));if(o){taEdit=o.id;taG='all';$('taQ').value='';taListDraw()} // 보조지표 목록 안에 접혀 있는 값이면 펼침
  const r=e.closest('.cfgrow')||e;requestAnimationFrame(()=>{r.scrollIntoView({block:'center'});r.classList.remove('flash');void r.offsetWidth;r.classList.add('flash')})}
// 설정 화면: 스윙·단타 두 페이지. 페이지마다 규칙(켜고 끄기) 바로 아래에 그 규칙의 숫자 값을 붙여 둠
// '@maDay' = 이평 필터 켜기 칸 (차트 아래 이평 필터 버튼과 같은 값). 저장 이름(k)은 그대로라 저장된 설정·종목 전용 설정이 그대로 쓰여요
const LAY={ // 두 페이지 모두 거래 순서대로: 진입 신호 → 진입 필터 → 손절 → 청산·수익 보호 → 추가 진입·재진입 (빈 묶음은 뺌)
  sw:[['진입 조건 2·3·4 (조건 1 뒤에 하나만 맞으면 진입)',[['swBand','swMa'],['swC3','swN3','swB3'],['swC4','swGo']]],['청산',[['swBoth'],['swSx']]],['참고 표시 (매매에는 안 씀)',[['swEl','swElP'],['swPb']]]],
  day:[['진입 신호 (하나 이상)',[['rE180','dayN','dayBuf'],['rEarly','dayScore'],['rEvb','vbK','vbSl','vbMax','vbWin'],['rEbo','boD','boX','boMa','boDev','boSl','boSz']]],
    ['진입 필터 (이럴 땐 안 들어감)',[['rFadx','dayAdxMin'],['@maDay','dayMaD'],['rFdev','dayDev','dayBelowL','dayAboveS'],['rFdi'],['rFtrix','trixN'],['rFvol','volK'],['rFs100','s100N'],['sVolP'],['vxS'],['vxL']]],
    ['손절',[['rXstop','hsK'],['rXhold','holdE']]],
    ['청산·수익 보호',[['rXhr','hrGap'],['rXav','avT','avD',['avMin','avF','1단계: 최대 수익이 넘으면 → 지킬 몫'],['avR2','avF2','2단계 (0 = 안 씀)'],['avR3','avF3','3단계 (0 = 안 씀)']]]],
    ['추가 진입 (피라미딩)',[['rMadd','pyrR','pyrSz','pyrMax']]]]};
const MA_TOG={
  '@maDay':['maTog_day','일봉 이평 방향 (위 롱만·아래 숏만)','일봉 이평(기본 30일선, 전날까지) 위면 롱만, 아래면 숏만. 차트 아래 이평 필터 버튼과 같아요']};
function cfgBuild(){const boxes={sw:$('cfgSw'),day:$('cfgDay'),i:$('cfgI')};Object.values(boxes).forEach(b=>b.replaceChildren());
  const by=Object.fromEntries(CFG.map(c=>[c.k,c])),used=new Set();
  const tag=(n,no)=>{if(!no)return;const t=document.createElement('em');t.className='cfgno';t.textContent=no;n.prepend(t)}; // 항목 번호: 묶음 1, 세부 1-1
  const chk=(id,nm,ex,no)=>{const r=document.createElement('label');r.className='cfgrow cfgchk';const n=document.createElement('span');const b=document.createElement('b');b.textContent=nm;n.append(b);tag(b,no);
    if(ex){const s=document.createElement('small');s.textContent=ex;n.append(s)}const i=document.createElement('input');i.type='checkbox';i.id=id;r.append(n,i);return r};
  const num=(c,sub,no)=>{const r=document.createElement('label');r.className='cfgrow'+(sub?' cfgsub':'');const n=document.createElement('span');n.textContent=sub?c.l.replace(/^.*? · /,''):c.l;tag(n,no);
    const w=document.createElement('span');w.className='cfgin';const i=document.createElement('input');i.type='number';i.id='cfg_'+c.k;i.min=c.lo;i.max=c.hi;i.step=c.st;i.inputMode='decimal';
    if(c.lo<0){i.type='text';i.inputMode='text';i.autocomplete='off';i.spellcheck=false} // 음수 칸: 폰 숫자 키패드엔 − 키가 없어서 일반 키보드로
    const u=document.createElement('small');u.textContent=`${c.u} · 기본 ${c.d}`;
    // 폰 숫자 키패드엔 − 키가 없어서, 음수를 쓸 수 있는 칸엔 +/− 바꾸기 버튼을 둠
    if(c.lo<0){const pm=document.createElement('button');pm.type='button';pm.className='cfgpm';pm.textContent='+/−';pm.setAttribute('aria-label',c.l+' 부호 바꾸기');
      pm.addEventListener('click',e=>{e.preventDefault();const t=String(i.value).replace(/[−–]/g,'-').trim(),v=+t;
        if(!t||!isFinite(v)||v===0){i.value='-';i.focus();return} // 0이면 − 만 넣고 숫자를 이어서 치게
        i.value=+Math.min(c.hi,Math.max(c.lo,-v)).toFixed(4);['input','change'].forEach(t=>i.dispatchEvent(new Event(t,{bubbles:true})))});w.append(pm)}
    w.append(i,u);r.append(n,w);if(c.x){const x=document.createElement('small');x.className='cfgx';x.textContent=c.x;n.append(x)}return r};
  // 짝 칸: [R 칸, % 칸, 이름] 을 한 줄에 나란히 (값은 각자 저장 이름 그대로)
  const pair=(a,b,nm,no)=>{const r=document.createElement('div');r.className='cfgrow cfgsub cfgpairrow';const n=document.createElement('span');n.textContent=nm;tag(n,no);
    const w=document.createElement('span');w.className='cfgpair';[a,b].forEach(c=>{const x=num(c,true).querySelector('.cfgin'),u=x.querySelector('small');u.textContent=c.u;x.title=`기본 ${c.d}`;w.append(x)});r.append(n,w);return r};
  let fold={};try{fold=JSON.parse(lsGet('btcCfgFold2')||'{}')||{}}catch(e){}
  const gn={sw:1,day:0}; // 스윙 1번은 맨 위 트릭스 신호 칸
  for(const pg of ['sw','day'])for(const [sec,items] of LAY[pg]){const key=pg+':'+sec.replace(/ \(.*$/,''),wrap=document.createElement('section');wrap.className='cfgsec';
    const h=document.createElement('button');h.type='button';h.className='cfgsech';const nm=document.createElement('b');nm.textContent=sec;const cnt=document.createElement('small');const ar=document.createElement('i');ar.setAttribute('aria-hidden','true');h.append(ar,nm,cnt);
    const body=document.createElement('div');body.className='cfgsecb';wrap.append(h,body);boxes[pg].append(wrap);
    const setF=c=>{wrap.classList.toggle('fold',c);h.setAttribute('aria-expanded',!c);ar.textContent=c?'▸':'▾'};wrap._f=setF;wrap._k=key;setF(fold[key]!==0);
    h.addEventListener('click',()=>{const c=!wrap.classList.contains('fold');setF(c);fold[key]=c?1:0;
      if(!c)boxes[pg].querySelectorAll(':scope>.cfgsec').forEach(o=>{if(o!==wrap&&o._f){o._f(true);fold[o._k]=1}});
      try{lsSet('btcCfgFold2',JSON.stringify(fold))}catch(e){}if(!c)requestAnimationFrame(()=>{const sp=$('setPage'),y=wrap.getBoundingClientRect().top-sp.getBoundingClientRect().top;if(y<0||y>sp.clientHeight*0.5)sp.scrollTop+=y-60})});
    const box=body;
    for(const [head,...subs] of items){const grp=document.createElement('div');grp.className='cfggrp';let pid=null;const G=++gn[pg];
      if(MA_TOG[head]){const [id,nm,ex]=MA_TOG[head];grp.append(chk(id,nm,ex,G+'.'));pid=id}
      else{const c=by[head];used.add(head);if(c.b){grp.append(chk('cfg_'+c.k,c.l,c.x,G+'.'));pid='cfg_'+c.k}else grp.append(num(c,false,G+'.'))}
      subs.forEach((k,j)=>{if(Array.isArray(k)){used.add(k[0]);used.add(k[1]);grp.append(pair(by[k[0]],by[k[1]],k[2],`${G}-${j+1}`))}else{used.add(k);grp.append(num(by[k],true,`${G}-${j+1}`))}});if(pid)grp.dataset.p=pid;box.append(grp)}}
  {const r=document.createElement('div');r.className='cfgrow';const n=document.createElement('span'),t=document.createElement('b'),v=document.createElement('b'),x=document.createElement('small');t.textContent='진입 조건 1 · 트릭스 신호 ';v.id='swTrixV';v.textContent=`${SW_N} / ${SW_G}`;x.className='cfgx';x.textContent='일봉에서 보조지표 트릭스의 매수·매도 화살표가 스윙 신호예요. 값은 보조지표에서 바꿔요.';n.append(t,v,x);
    const b=document.createElement('button');b.type='button';b.className='btn2';b.textContent='보조지표에서 바꾸기';b.addEventListener('click',()=>{if(ivPick('1d'))taCfg('trix')});r.append(n,b);boxes.sw.prepend(r)}
  let g='';CFG.forEach(c=>{if(c.t!=='i'&&used.has(c.k))return;const box=c.t==='i'?boxes.i:boxes.day; // 자리를 못 정한 값은 단타 페이지 끝에라도 보여 줌
    if(c.t!=='i'&&g!=='기타'){g='기타';const h=document.createElement('h3');h.textContent=g;box.append(h)}
    box.append(c.b?chk('cfg_'+c.k,c.l,c.x):num(c,false))});
  Object.values(boxes).forEach(box=>{box.addEventListener('input',cfgMark);box.addEventListener('change',e=>{cfgFixUi(e);cfgMark();cfgSubUi()})});
  document.querySelectorAll('#setTabs button').forEach(b=>b.addEventListener('click',()=>cfgTab(b.dataset.t)));cfgTab(dayOn?'day':'sw')}
// 규칙을 끄면 그 아래 숫자 값은 흐리게 (값은 그대로 고칠 수 있음)
function cfgSubUi(){document.querySelectorAll('#setPage .cfggrp[data-p]').forEach(g=>{const e=$(g.dataset.p);g.classList.toggle('off',!!e&&!e.checked)});
  document.querySelectorAll('#setPage .cfgsec').forEach(w=>{const b=[...w.querySelectorAll('.cfgsecb .cfgchk input[type=checkbox]')].filter(x=>x.id!=='cfg_rEarly'),n=b.filter(x=>x.checked).length;w.querySelector('.cfgsech small').textContent=b.length?`켜짐 ${n}/${b.length}`:`값 ${w.querySelectorAll('.cfgsecb input').length}개`})}
// 분석·추세·시황 페이지 묶음 접기 (설정 화면 묶음과 같은 모양). 제목 줄을 누르면 접히고 펼쳐짐, 접은 상태는 기기에 기억
let pgFold={};try{pgFold=JSON.parse(lsGet('btcPgFold')||'{}')||{}}catch(e){}
function foldHead(w,key,title,sub){const h=document.createElement('button');h.type='button';h.className='cfgsech';const ar=document.createElement('i');ar.setAttribute('aria-hidden','true');
  const nm=document.createElement('b');nm.textContent=title;const sm=document.createElement('small');sm.hidden=!sub;if(sub)sm.textContent=sub;h.append(ar,nm,sm);
  const set=c=>{w.classList.toggle('fold',c);h.setAttribute('aria-expanded',!c);ar.textContent=c?'▸':'▾'};set(!!pgFold[key]);
  h.addEventListener('click',()=>{const c=!w.classList.contains('fold');set(c);pgFold[key]=c?1:0;try{lsSet('btcPgFold',JSON.stringify(pgFold))}catch(e){}
    if(!c&&w.querySelector('.anch'))requestAnimationFrame(()=>[anEqC,anMoC,tdC,tdRC,tdMC].forEach(x=>x&&x.timeScale().fitContent()))});return h}
function foldSec(key,title,nodes,sub){const w=document.createElement('section');w.className='cfgsec';const b=document.createElement('div');b.className='cfgsecb';b.append(...nodes);w.append(foldHead(w,key,title,sub),b);return w}
// 데이터 분석(제목 h2마다 한 묶음), 종목 분석(카드마다 한 묶음, 신호 준비 상태는 제목이 계속 바뀌어서 빼고)을 접히게 바꿈
function foldPages(){const rk=$('rk');if(rk&&!rk.dataset.fold){rk.dataset.fold=1;const kids=[...rk.children];let cur=null,nodes=[];const out=[];
    const flush=()=>{if(cur)out.push(foldSec('an:'+cur.textContent,cur.textContent,nodes))};
    kids.forEach(e=>{if(e.tagName==='H2'){flush();cur=e;nodes=[]}else if(cur)nodes.push(e);else out.push(e)});flush();rk.replaceChildren(...out)}
  document.querySelectorAll('#pgTrend .card:not(#prepCard):not(#nowCard):not(#infoCard):not(#psCard):not(#tkCard):not(#vbCard):not(#mktCard):not(#whCard):not(#whHCard):not(#whCCard)').forEach(c=>{if(c.dataset.fold)return;c.dataset.fold=1;const h=c.querySelector(':scope>h2');if(!h)return;
    const b=document.createElement('div');b.className='cfgsecb';b.append(...[...c.children].filter(e=>e!==h));c.classList.add('cfgsec','pgcard');c.replaceChildren(foldHead(c,'tr:'+h.textContent,h.textContent),b)})}
// ── 스크롤 줄이기 ──
// 페이지 안 탭: 묶음을 탭으로 나눠 한 번에 하나만 보여 줌 (고른 탭은 기기에 기억). data-ptab="키 키" 인 요소가 그 탭에서 보임
let ptSel={};try{ptSel=JSON.parse(lsGet('btcPgTab')||'{}')||{}}catch(e){}
function ptBuild(id,tabs){const pg=$(id);if(!pg||pg.querySelector('.ptabs'))return;const bar=document.createElement('div');bar.className='tabs ptabs';bar.setAttribute('role','group');bar.setAttribute('aria-label','묶음');
  tabs.forEach(([k,l])=>{const b=document.createElement('button');b.type='button';b.dataset.pt=k;b.textContent=l;bar.append(b)});
  bar.addEventListener('click',e=>{const b=e.target.closest('[data-pt]');if(b)ptSet(id,b.dataset.pt,true)});
  pg.querySelector('.anhead').append(bar);ptSet(id,ptSel[id]||tabs[0][0])}
function ptSet(id,k,user){const pg=$(id),bar=pg&&pg.querySelector('.ptabs');if(!bar)return;
  if(!bar.querySelector(`[data-pt="${k}"]:not([hidden])`)){const f=bar.querySelector('[data-pt]:not([hidden])');if(!f)return;k=f.dataset.pt}
  pg.dataset.pt=k;bar.querySelectorAll('[data-pt]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.pt===k));ptApply(pg);
  if(user){ptSel[id]=k;try{lsSet('btcPgTab',JSON.stringify(ptSel))}catch(e){}const top=bar.offsetTop-4;if(pg.scrollTop>top)pg.scrollTop=top}
  if(id==='pgTrend'&&k==='vp')vbLoad();if(id==='pgTrend'&&k==='pos'&&user)tkDraw();if(id==='pgTrend'){if(k==='wh'){whHDraw();whHLoad();whCLoad()}else{whHStop();whCStop()}}
  if(id==='pgTop'&&user)topTab();
  if(id==='pgJournal'&&typeof posRun==='function'){posRun();if(k==='pos')posDraw()}
  if(id==='anPage')requestAnimationFrame(()=>[anEqC,anMoC,tdC,tdRC,tdMC].forEach(x=>x&&x.timeScale().fitContent()))}
function ptApply(pg){const k=pg&&pg.dataset.pt;if(!k)return;pg.querySelectorAll('[data-ptab]').forEach(e=>e.classList.toggle('ptoff',!e.dataset.ptab.split(' ').includes(k)))}
// 과거 데이터 분석: 결과가 없으면 설정만(탭 없음), 결과가 나오면 성적 탭부터
function anTabs(go){const bar=$('anPage').querySelector('.ptabs');if(!bar)return;const has=!$('rk').hidden;bar.hidden=!has;ptSet('anPage',go?'res':has?(ptSel.anPage||'res'):'set')}
function anTabMark(){const M={'전체 성적':'res','수익금 결과':'res','자산 곡선':'eq','월별 수익':'eq','성과 추세':'td','이익·손실 거래 비교':'wl','거래 목록':'tr','연도별·월별 성적':'yr'};
  $('rk').querySelectorAll(':scope>.cfgsec').forEach(w=>{const t=w.querySelector('.cfgsech b');w.dataset.ptab=(t&&M[t.textContent])||'res'})}
function slimInit(){
  // '설명' 버튼: 규칙·페이지에 붙은 긴 설명 글을 보이거나 숨김 (기본은 숨김, 기기에 기억)
  const hs=on=>{document.body.classList.toggle('helpOn',on);document.querySelectorAll('.helpbtn').forEach(b=>b.setAttribute('aria-pressed',on))};hs(lsGet('btcHelp')==='1');
  document.querySelectorAll('.helpbtn').forEach(b=>b.addEventListener('click',()=>{const on=!document.body.classList.contains('helpOn');hs(on);try{lsSet('btcHelp',on?'1':'0')}catch(e){}}));
  // 한 줄로 줄인 긴 글(적용 규칙)은 누르면 펼침
  document.addEventListener('click',e=>{const c=e.target.closest('.clamp');if(c)c.classList.toggle('open')});
  ptBuild('pgTrend',[['info','종목 정보'],['pos','포지션 분석'],['vp','매물대'],['mk','시장 데이터'],['wh','고래 체결'],['log','최근 신호']]);vbInit();
  ptBuild('pgTop',[['hot','주목받는 종목'],['tr','추세 강한 종목']]);
  ptBuild('pgMkt',[['all','시장 전체'],['ev','경제 일정']]);
  anTabMark();ptBuild('anPage',[['set','설정'],['res','성적'],['eq','자산'],['td','추세'],['wl','손익'],['tr','거래'],['yr','연도별'],['opt','최적화']]);anTabs();
  // 최근 신호: 8개까지 보여 주고 나머지는 '더 보기'
  const lm=document.createElement('button');lm.type='button';lm.className='btn2 logmore';lm.id='logMore';lm.textContent='더 보기';lm.hidden=$('log').children.length<=8;
  lm.addEventListener('click',()=>{$('log').classList.remove('short');lm.hidden=true});$('log').after(lm)}
// 탭마다 보던 자리를 기억 (설정을 새로 열면 처음부터)
let cfgCur='sw',cfgPos={};
function cfgTab(t){const sp=$('setPage');if(!sp.hidden)cfgPos[cfgCur]=sp.scrollTop;cfgCur=t;document.querySelectorAll('#setTabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===t));document.querySelectorAll('#setPage [data-tab]').forEach(e=>e.hidden=e.dataset.tab!==t);sp.scrollTop=cfgPos[t]||0;$('cfgReset').hidden=t==='a';$('cfgReset').textContent=`${t==='i'?'ADX':CFG_TABNM[t]} 기본값`;cfgSaveUi();if(t==='i')ivSetSee()}
// 이평 필터 (단타): 차트 아래 버튼과 설정 > 단타의 칸이 같은 값
function maUi(){const b=$('ma30Btn');b.setAttribute('aria-pressed',maOnNow());b.disabled=!dayOn;const t=$('maTog_day');if(t)t.checked=maOnD;adxLineSet()}
function maSet(on){maOnD=on;try{lsSet('btcMa30d',on?'1':'0')}catch(e){}maUi();if(dayOn&&bars.length){render();head();btStale()}}
// 설정 화면의 값은 저장을 눌러야 차트에 반영. 닫기만 하면 고친 값은 버리고 지금 쓰는 값으로 되돌림 (알람 탭은 바로 반영)
let cfgDirty=false;
function cfgMark(){cfgDirty=true;cfgSaveUi()}
function cfgSaveUi(){const b=$('cfgSave');if(!b)return;b.disabled=!cfgDirty;const m=$('cfgSaveMsg');m.textContent=cfgLeave&&cfgDirty?'저장 안 한 변경이 있어요. 저장하거나, 위의 버리고 닫기를 누르세요':cfgDirty?'저장하지 않은 변경이 있어요':cfgCur==='a'?'알람 설정은 바로 저장돼요':cfgCur==='i'?'ADX 값만 저장을 눌러야 반영돼요':'바꾼 값은 저장을 눌러야 차트에 반영돼요';m.style.color=cfgLeave&&cfgDirty?'var(--warn)':'';$('setClose').textContent=cfgLeave&&cfgDirty?'버리고 닫기':'닫기'}
function cfgFill(){CFG.forEach(c=>{const e=$('cfg_'+c.k);if(e)cfgPut(c,e,cfgEff(c))});const b=$('maTog_day');if(b)b.checked=maOnD;
  cfgSubUi();cfgFixed.clear();cfgDirty=false;cfgLeave=false;cfgSaveUi()}
function cfgSave(){const o={};CFG.forEach(c=>{o[c.k]=cfgGet(c,$('cfg_'+c.k));const d=cfgDef(c);if(d!==c.d){const v=cfgFix(c,o[c.k]);if(v===d)o[c.k]=c.d;else if(c.alt&&v===c.d)o[c.k]=c.alt}}); // 종목 기본값과 같으면 공통 기본값으로 저장 (공통 설정을 쓰는 다른 종목에 안 번지게)
  if(!o.rE180&&!o.rEvb){cfgTab('day');const m=$('cfgSaveMsg');m.textContent='진입 규칙을 하나 이상 골라 주세요';m.style.color='var(--warn)';return}
  maOnD=$('maTog_day').checked;try{lsSet('btcMa30d',maOnD?'1':'0')}catch(e){}maUi();
  cfgApply(o,true);
  const fx=[...cfgFixed].map(([l,v])=>`${l} ${v}`).join(', '),fxs=fx?` · 범위에 맞춰 바꾼 값: ${fx}`:'';
  cfgFill();const m=$('cfgSaveMsg');m.textContent='저장했어요 · 차트에 반영했어요';m.style.color='';const t=$('toast');if(t){t.textContent='설정을 저장했어요 · 차트에 반영했어요'+fxs;t.hidden=false;clearTimeout(t._h);t._h=setTimeout(()=>t.hidden=true,fx?6000:3000)}}
// 닫을 때 저장 안 한 값이 있으면 바로 버리지 않고 한 번 알려 줌 (닫기 한 번 더 = 버리고 닫기). 휴대폰 뒤로 가기도 같은 방식
let cfgLeave=false;
function cfgOpen(on,fromPop){const was=!$('setPage').hidden;
  if(!on&&was&&cfgDirty&&!cfgLeave){cfgLeave=true;cfgSaveUi();if(fromPop)ovPush('set',()=>cfgOpen(false,true));return}
  if(on||cfgDirty)cfgFill();cfgLeave=false;cfgSaveUi();$('setPage').hidden=!on;document.body.classList.toggle('setOn',on||!$('anPage').hidden);if(on){cfgPos={};$('setPage').scrollTop=0}
  if(on)cfgDotUi();if(on&&!was)ovPush('set',()=>cfgOpen(false,true));if(!on&&was&&!fromPop)ovPop('set')}
// 점수선: 봉마다의 점수를 그대로 지나는 부드러운 곡선. 단조 3차 보간이라 두 봉 사이에서 두 점수 밖으로 튀지 않음
// (그래서 0·90·100 선을 실제로 넘지 않았는데 넘은 것처럼 그리지 않음)
function monoPath(c,P){const n=P.length;if(!n)return;c.moveTo(P[0][0],P[0][1]);if(n===1){c.lineTo(P[0][0]+0.01,P[0][1]);return}
  const h=[],m=[];for(let i=0;i<n-1;i++){h[i]=P[i+1][0]-P[i][0];m[i]=h[i]?(P[i+1][1]-P[i][1])/h[i]:0}
  const t=new Array(n);for(let i=1;i<n-1;i++){const a=m[i-1],b=m[i],p=(a*h[i]+b*h[i-1])/(h[i-1]+h[i]||1);t[i]=(Math.sign(a)+Math.sign(b))*Math.min(Math.abs(a),Math.abs(b),0.5*Math.abs(p))||0}
  if(n===2){t[0]=t[1]=m[0]}else{t[0]=(3*m[0]-t[1])/2;t[n-1]=(3*m[n-2]-t[n-2])/2;if(Math.sign(t[0])!==Math.sign(m[0]))t[0]=0;if(Math.sign(t[n-1])!==Math.sign(m[n-2]))t[n-1]=0}
  for(let i=0;i<n-1;i++){const d=h[i]/3;c.bezierCurveTo(P[i][0]+d,P[i][1]+d*t[i],P[i+1][0]-d,P[i+1][1]-d*t[i+1],P[i+1][0],P[i+1][1])}}
function smoothLine(){let D=null,O=null;return{
  renderer:()=>({draw(tg,pc){if(!D||!D.visibleRange||!O)return;tg.useBitmapCoordinateSpace(sc=>{const c=sc.context,hr=sc.horizontalPixelRatio,vr=sc.verticalPixelRatio;
    c.save();c.globalAlpha=O.alpha;c.strokeStyle=O.color;c.lineWidth=O.lineWidth*vr;c.lineJoin='round';c.lineCap='round';
    let P=[];const go=()=>{if(P.length){c.beginPath();if(O.curve)monoPath(c,P);else{c.moveTo(P[0][0],P[0][1]);P.forEach(q=>c.lineTo(q[0],q[1]))}c.stroke()}P=[]};
    for(let i=Math.max(0,D.visibleRange.from-1);i<Math.min(D.bars.length,D.visibleRange.to+1);i++){const b=D.bars[i],v=b.originalData&&b.originalData.value;
      if(v==null){go();continue}const y=pc(v);if(y==null)continue;P.push([b.x*hr,y*vr])}
    go();c.restore()})}}),
  update(d,o){D=d;O=o},priceValueBuilder:r=>[r.value],isWhitespace:r=>r.value==null,
  defaultOptions:()=>({color:'#00e5ff',lineWidth:2,alpha:1,curve:true}),destroy(){D=null}}}
function scpLayout(){if(!schart)return;const on=scpOn&&dayOn;$('scInd').hidden=!on;[scLS,scSS,scLA,scSA].forEach(x=>x&&x.applyOptions({visible:on}))}
const SC_AV=5;
// 신호 점수 칸: 봉마다 롱·숏 진입 점수, 마지막(만들어지는 봉)은 지금 가격으로 3초마다 다시 계산
function scpDraw(force){if(!scLS)return;const now=Date.now();
  if(!force&&now-scpAt<3000){if(!scpTm)scpTm=setTimeout(()=>{scpTm=null;scpDraw(true)},3000-(now-scpAt));return}scpAt=now;
  const clr=()=>{[scLS,scSS,scLA,scSA].forEach(x=>x.setData([]));scLS.setMarkers([]);scSS.setMarkers([])};
  scpLayout();if(!scpOn||!dayOn||bars.length<30)return clr();
  const LV=liveAn(force),A=LV&&LV.a&&LV.a.score;if(!A)return clr();
  const mp=new Map();LV.B.forEach((b,i)=>{if(A.L[i]==null&&A.S[i]==null)return;const t=dispOf(b.t);if(t!=null)mp.set(t,[A.L[i],A.S[i]])});
  const f=k=>bars.map(b=>{const v=mp.get(b.t);return v&&v[k]!=null?{time:b.t,value:v[k]}:{time:b.t}});const dL=f(0),dS=f(1);scLS.setData(dL);scSS.setData(dS);
  // RSI처럼: 5봉 평균(지수 평균)을 굵은 곡선으로. 신호는 실제 점수(옅은 선)로 판단
  const av=d=>{const k=2/(SC_AV+1);let p=null;return d.map(x=>{if(x.value==null)return{time:x.time};p=p==null?x.value:x.value*k+p*(1-k);return{time:x.time,value:+p.toFixed(1)}})};scLA.setData(av(dL));scSA.setData(av(dS));
  if(scPL)scLS.removePriceLine(scPL);scPL=DAY_SC<100?scLS.createPriceLine({price:DAY_SC,color:'#fcd535',lineWidth:1,lineStyle:2,axisLabelVisible:false,title:`선진입 ${DAY_SC}`}):null;
  // 실제 점수가 선진입 점수(초록은 100점)에 닿은 봉에 점, 마지막 봉은 지금 점수
  const lt=bars[bars.length-1].t;[[scLS,dL,'#00e5ff'],[scSS,dS,'#c13cff']].forEach(([s,d,cl])=>{const M=[];d.forEach(x=>{if(x.value!=null&&x.time!==lt&&x.value>=Math.min(DAY_SC,100))M.push({time:x.time,position:'inBar',color:x.value>=100?'#0ecb81':'#fcd535',shape:'circle',size:0.4})});M.push({time:lt,position:'inBar',color:cl,shape:'circle',size:0.5});s.setMarkers(M)})}
function adxLayout(){if(!chart)return;$('ind').hidden=!adxOn;[adxS,pdiS,mdiS].forEach(x=>x&&x.applyOptions({visible:adxOn}))}
function adxDraw(){if(!adxS)return;if(!adxOn||bars.length<30){[adxS,pdiS,mdiS].forEach(x=>x.setData([]));return}
  const D=adxDi(bars,ADX_N,ADX_S),f=a=>bars.map((b,i)=>a[i]==null?{time:b.t}:{time:b.t,value:+a[i].toFixed(1)});
  const sm=a=>{if(DI_SM<=1)return a;const k=2/(DI_SM+1),o=a.slice();let pv=null;for(let i=0;i<a.length;i++){if(a[i]==null)continue;pv=pv==null?a[i]:a[i]*k+pv*(1-k);o[i]=pv}return o};
  adxS.setData(f(D.ad));pdiS.setData(f(sm(D.p)));mdiS.setData(f(sm(D.q)))}
// 단타 종목별 기본값: TRIX 기간을 기본(15)으로 둔 종목에만 적용 (설정 칸을 다른 값으로 바꾸면 그 값을 씀)
// ZEC: TRIX 9 (2020~2026 ZEC 선물 15분봉 백테스트: 2024년까지 +23R→+144R, 2025년부터 +248R→+251R, 이웃값 8·10도 비슷)
const DAY_SYM={ZECUSDT:{trixN:9}};
// 종목별 단타 전략 켜기/끄기: e180 = 180선 단타, ebo = 8일 신고가 돌파 롱. 설정 > 단타 맨 위에서 종목마다 바꿀 수 있고, 안 바꾼 종목은 아래 기본값
// 기본값: 2020~2026.12 바이낸스 선물 15분봉 백테스트에서 2024년까지와 2025년 이후가 둘 다 플러스인 전략만 켬 (표에 없는 종목은 둘 다 켬)
// 단타(2024까지/2025~): ETH −72/+59 · XRP +46/−2 · POL +9/−21 · SOL +3/−37 · ADA +76/−28 → 끔 | DOT +61/+5 · ZEC +14/+131 · LINK +50/+38 → 켬
// 롱: DOT −6/−45 → 끔 · ZEC는 아래 종목별 설정 기본값(돌파 손절 3R·6일)으로 +3/+327이라 켬 (1R·8일일 땐 −149/+252) | ETH +283/+128 · XRP +136/+81 · SOL +197/+58 · ADA +427/+10 · POL +36/+11 · LINK +59/+71 → 켬 · RIVER는 2025년 10월부터라 2025~만 봄
// ADX 보완 CHOP: ADX가 기준 아래여도 CHOP(28)이 이 값 이하(추세가 깔끔)면 ADX 칸 통과. 0 = 끔. 기본값은 12/18 백테스트에서 2019~22·2023~ 두 기간 모두 나아진 종목만 켬
const CHOP_N=28,SYM_CHOP_DEF={ETHUSDT:55,DOGEUSDT:55};let symChopV={};try{symChopV=JSON.parse(localStorage.getItem('btcSymChop')||'{}')||{}}catch(e){}
// 거래당 위험 % (종목마다 따로): a = 분석 설정의 손절 비율, c = 진입 물량 계산기·알림의 1R %. 안 정한 종목은 예전 공통 값을 씀
let symRiskV={};try{symRiskV=JSON.parse(localStorage.getItem('btcSymRisk')||'{}')||{}}catch(e){}
const riskOf=(k,s=symbol)=>{const v=symRiskV[s]&&symRiskV[s][k];return v!=null&&String(v).trim()!==''?String(v):null};
function riskSet(k,v,s=symbol){(symRiskV[s]=symRiskV[s]||{})[k]=String(v);try{localStorage.setItem('btcSymRisk',JSON.stringify(symRiskV))}catch(e){}riskTag()}
function riskTag(){const nm=base(),t=(k,id)=>{const el=$(id);if(el)el.textContent=riskOf(k)!=null?`${nm} 전용 값 · 종목마다 따로 저장돼요`:`${nm}은(는) 아직 공통 값 · 바꾸면 ${nm}에만 저장돼요`};t('a','compPctTag');t('c','cPctTag')}
function riskLoad(){const a=riskOf('a');let cp=null;try{cp=lsGet('btcComp')}catch(e){}$('compPct').value=a!=null?a:cp||'1';
  const c=riskOf('c');let o=null;try{o=JSON.parse(lsGet('btcCalcAcct')||'null')}catch(e){}$('cPct').value=c!=null?c:o&&o.pct!=null?o.pct:$('compPct').value;riskTag()}
const chopMaxNow=(s=symbol)=>symChopV[s]!=null?symChopV[s]:SYM_CHOP_DEF[s]||0;
function chopOf(B,n){const N=B.length,o=Array(N).fill(null),qh=[],ql=[];let s=0;for(let i=0;i<N;i++){const b=B[i],tr=i?Math.max(b.h-b.l,Math.abs(b.h-B[i-1].c),Math.abs(b.l-B[i-1].c)):b.h-b.l;s+=tr;if(i>=n){const p=B[i-n];s-=i-n?Math.max(p.h-p.l,Math.abs(p.h-B[i-n-1].c),Math.abs(p.l-B[i-n-1].c)):p.h-p.l}
  while(qh.length&&B[qh[qh.length-1]].h<=b.h)qh.pop();qh.push(i);if(qh[0]<=i-n)qh.shift();while(ql.length&&B[ql[ql.length-1]].l>=b.l)ql.pop();ql.push(i);if(ql[0]<=i-n)ql.shift();
  if(i>=n){const r=B[qh[0]].h-B[ql[0]].l;o[i]=r>0?100*Math.log10(s/r)/Math.log10(n):100}}return o}
// 종목별 설정 기본값: 설정 칸이 공통 기본값 그대로면 이 종목에선 아래 값을 씀 (직접 다른 값을 넣으면 그 값). 다른 종목 알림을 계산할 때도 그 종목 값으로 바꿔서 계산
// ZEC (12/19, 2020.02~2026.12 ZEC 선물 15분봉, 돌파 롱 켬 기준): 354회 +245R 낙폭 181R → 435회 +934R 낙폭 80R. 봉 시작 5·10분 밀기에서도 +396→+720R, +316→+710R
//  돌파 손절 3R·돌파 6일이 가장 확실 (세 데이터 모두 +230~300R, 이웃값 2.5~4R·4~7일도 비슷) · DI 기간 10은 +466/+5/+76R로 들쭉날쭉 · 이평 아래 롱 10%는 효과 작음
// BTC 스윙 진입 조건 3·4 (12/23 Son 결정, 비트코인으로만 확인): 450일선 ±8%만 기다리면 2020-07-21 롱 신호를 533일 뒤에야 들어감 → 30일선 ±3% 또는 신호 방향 5%면 먼저 진입
//  선물 일봉 2019-09~2026-12, 1배: +556% 낙폭 28% → +2,937% 낙폭 53%. 신호 4번 중 달라진 건 그 롱 한 건뿐이라 수익 숫자는 믿을 만하지 않고, 추세를 안 놓치는 것이 목적
const SYM_CFG_DEF={ZECUSDT:{boSl:3,boD:6,adxN:10,dayBelowL:10},BTCUSDT:{swC3:1,swC4:1,swSx:1,swEl:1,swPb:1},XRPUSDT:{swC3:1,swC4:1,swBoth:0}};
const SYM_CFG_KEYS=[...new Set(Object.values(SYM_CFG_DEF).flatMap(Object.keys))];
const cfgDef=(c,s=symbol)=>{const o=SYM_CFG_DEF[s];return o&&o[c.k]!=null?o[c.k]:c.auto?0:c.d};
const cfgEff=(c,s=symbol)=>{const v=cfgV[c.k],d=cfgDef(c,s);return v===c.d||(c.alt&&v===c.alt&&d===c.d)?d:v};
// 다른 종목을 계산할 때(알림·신호 성공 확률 등) 그 종목에 저장한 설정 전체(btcP.<종목>.btcCfg·이평 필터 켜기)를 잠깐 씀. 지금 보는 종목이면 화면 설정으로 되돌림
let profSym=null,profKeep=null;
// 스윙의 트릭스 값은 보조지표 트릭스의 일봉 설정(btcTa, 1d) 하나만 씀 (Son 결정). 다른 봉에서 바꾼 트릭스 값은 그 봉 차트에만 쓰임: 보조지표의 매수·매도 화살표가 곧 스윙 신호. 지표를 꺼도 저장된 값은 그대로 씀. 저장한 적 없으면 지표 기본값
function swSync(s=viewSym||symbol){const x=window.TA&&TA.byId('trix');if(!x)return;let a=null;try{a=JSON.parse(lsGetIv('btcTa',s,'1d')??'null')}catch(e){}
  const p=trixFix(x,(Array.isArray(a)?a:[]).find(q=>q&&q.id==='trix'),s);SW_N=p.n;SW_G=p.g;swTrixUi()}
// 일봉 트릭스의 종목별 기본값. 리플 20/20: 2020-01~2026-12 선물 일봉 551가지 비교에서 이웃값·일봉 시각을 바꿔도 고르게 좋던 값
const SYM_TRIX_DEF={XRPUSDT:{n:20,g:20}};
// s = 일봉 값을 읽을 때의 종목 (다른 봉은 null). 저장값이 공통 기본값(350/60)이면 종목 기본값을 쓰고, 직접 입력한 값(q.u)은 그대로 둠
const trixFix=(x,q,s)=>{const p=TA.fix(x,q&&q.p&&!(q.p.g==null&&q.p.n===18)?q.p:{}),o=TA.fix(x,{}),d=SYM_TRIX_DEF[s]; // 시그널이 없던 때의 트릭스 기본값(18)은 새 기본값으로
  return d&&!(q&&q.u)&&p.n===o.n&&p.g===o.g?{...p,...d}:p};
const swTrixUi=()=>{const e=$('swTrixV');if(e)e.textContent=`${SW_N} / ${SW_G}`};
function trixChanged(){swSync();if(bars.length){render();head();btStale()}}
function symCfgUse(s){swSync(s);if(!Object.keys(cfgV).length)return;
  if(s===viewSym){if(profKeep){maOnD=profKeep.maOnD;profKeep=null}if(profSym!=null&&profSym!==viewSym)CFG.forEach(c=>c.set(cfgEff(c,s)));else SYM_CFG_KEYS.forEach(k=>{const c=CFG.find(x=>x.k===k);if(c)c.set(cfgEff(c,s))});profSym=s;return}
  if(!profKeep)profKeep={maOnD};
  const g=k=>{const v=localStorage.getItem('btcP.'+s+'.'+k);return v==null?localStorage.getItem(k):v};let o=null;
  try{o=JSON.parse(g('btcCfg')||'null');const a=JSON.parse(g('btcAdxCfg')||'null');if(a&&!o)o={adxN:a.n,adxMin:a.min};if(o){if(o.dayMaD==null&&o.maD!=null)o.dayMaD=o.maD;if(o.dayAdxMin==null&&o.adxMin!=null)o.dayAdxMin=o.adxMin}}catch(e){o=null}
  o=o||{};CFG.forEach(c=>{const v=cfgFix(c,o[c.k]!=null?o[c.k]:c.d);c.set(v===c.d?cfgDef(c,s):v)});
  try{maOnD=(g('btcMa30d')??g('btcMa30'))!=='0'}catch(e){}
  profSym=s}
const SYM_STRAT_DEF={ETHUSDT:{e180:0},XRPUSDT:{e180:0},POLUSDT:{e180:0},SOLUSDT:{e180:0},ADAUSDT:{e180:0},DOTUSDT:{ebo:0}};
let symStratV={};try{symStratV=JSON.parse(localStorage.getItem('btcSymStrat')||'{}')||{}}catch(e){}
const symStrat=(s=symbol)=>{const d=SYM_STRAT_DEF[s]||{},u=symStratV[s]||{},g=k=>u[k]!=null?!!u[k]:d[k]!=null?!!d[k]:true;return{e180:g('e180'),ebo:g('ebo'),def:{e180:d.e180!=null?!!d.e180:true,ebo:d.ebo!=null?!!d.ebo:true}}};
const e180Now=()=>R_E180&&symStrat().e180,eboNow=()=>R_EBO&&symStrat().ebo;
const dayTrixN=()=>{const o=DAY_SYM[symbol];return o&&o.trixN&&TRIX_N===15?o.trixN:TRIX_N};
let maOnD=true; // 단타 이평 필터 켜기
// 펀딩비·금(PAXG) 일봉: 시장 데이터 화면에 보여 주는 값 (신호에는 안 씀)
let fundT=[],fundR=[],goldT=[],goldC=[];
const lastLE=(a,x)=>{let lo=0,hi=a.length-1,r=-1;while(lo<=hi){const m=(lo+hi)>>1;if(a[m]<=x){r=m;lo=m+1}else hi=m-1}return r};
async function loadMacro(){
  // 지나간 값은 안 바뀌므로 기기에 저장하고 그 뒤 것만 받음
  const sym=symbol,fk=sym+'|fund',F=await kvGet(fk),f0=F.length;let st=f0?F[f0-1][0]+1:1567296000000;
  for(let k=0;k<30;k++){let d=null;try{const r=await fetch(`https://fapi.binance.com/fapi/v1/fundingRate?symbol=${sym}&startTime=${st}&limit=1000`);if(r.ok)d=await r.json()}catch(e){}
    if(!Array.isArray(d)||!d.length)break;d.forEach(x=>F.push([x.fundingTime,+x.fundingRate]));st=d[d.length-1].fundingTime+1;if(d.length<1000)break}
  if(F.length>f0)kvPut(fk,F);
  let G=await kvGet('PAXG|gold'),end=G.length?`&startTime=${G[G.length-1][0]+1}`:'';const g0=G.length;let gok=true;
  for(let k=0;k<5;k++){let d=null;for(const u of KL.spot){try{const r=await fetch(`${u}?symbol=PAXGUSDT&interval=1d&limit=1000${end}`);if(r.ok){d=await r.json();break}}catch(e){}}
    if(!Array.isArray(d)){gok=false;break}if(!d.length)break;const c=d.filter(x=>x[6]<Date.now()).map(x=>[x[0],+x[4]]);
    if(g0){G=G.concat(c);if(d.length<1000)break;end=`&startTime=${d[d.length-1][0]+1}`}else{G=c.concat(G);end=`&endTime=${d[0][0]-1}`;if(d.length<1000)break}}
  if(G.length>g0&&(g0||gok))kvPut('PAXG|gold',G); // 처음에 도중에 끊긴 것은 앞쪽이 비어 저장 안 함
  if(sym!==symbol)return;
  fundT=F.map(x=>Math.floor(x[0]/1000));fundR=F.map(x=>x[1]);goldT=G.map(x=>Math.floor(x[0]/1000));goldC=G.map(x=>x[1]);mktDraw();
}
// ── 스윙 모드 (일봉 트릭스 · 450일선) ──
// 방향: 일봉 트릭스(기본 350/60, 리플 20/20)가 시그널을 위로 뚫으면 롱 신호, 아래로 뚫으면 숏 신호 (차트에 노란 점)
// 진입: 신호(조건 1)가 난 봉부터, 아래 중 하나라도 맞는 첫 일봉 종가에서 신호 방향으로. 신호 하나에 한 번만, 반대 신호가 나면 기다리던 것은 취소
//   조건 2: 450일선 ±8%(SW_BAND) 안 · 조건 3(SW_C3): 30일선(SW_N3) ±3%(SW_B3) 안 · 조건 4(SW_C4): 신호 다음 봉부터, 신호 봉 종가에서 신호 방향으로 5%(SW_GO) 이상 감
//   조건 3·4는 450일선이 아직 없어도 진입함. 그때 450일선 청산은 선이 생긴 뒤부터
// 청산(기본, SW_BOTH): 트릭스가 포지션 반대쪽이고 일봉 종가도 450일선 반대쪽인 첫 봉 (둘이 같은 날 바뀔 필요는 없음). 한쪽만 반대면 계속 보유하고, 그동안 난 반대 신호의 진입은 청산하는 봉부터 봄
//   숏만 예외(SW_SX, 비트코인 기본 켬): 450일선을 안 보고 트릭스 롱 신호가 난 봉에서 바로 청산. 450일선 위 마감만으로는 청산 안 함
//   리플은 끔이 기본 (SYM_CFG_DEF): 둘 중 하나만 나와도 청산
//   그래서 손절선(st)은 트릭스가 반대로 돌아선 뒤부터만 있음
// 청산(SW_BOTH 끔): 트릭스 반대 신호 또는 일봉 종가가 450일 단순이동평균을 포지션 반대쪽으로 뚫을 때. 450일선으로 청산한 뒤엔 다음 트릭스 신호까지 쉼
// 진입할 때 이미 450일선 반대쪽이면 그대로 들어가고, 선을 한 번 넘어온 뒤(arm)부터 450일선 청산을 적용. 그 전엔 손절선 없음(st = null)
// 트릭스 식은 보조지표(ta.js trix)와 같음. 두 선이 교차한 모든 곳이 신호 (Son 결정, 자료 앞부분도 포함). 앞부분 교차 날짜는 자료 시작일에 따라 달라질 수 있음. 맨 처음엔 두 선이 같은 값에서 출발하므로 셋째 변화(SW_I0)부터 봄
// 1R = 진입가와 450일선 거리와 일봉 ATR×1.5 중 큰 쪽 (물량 계산·R 표시용)
const SW_I0=3,bandOf=()=>+(SW_BAND*100).toFixed(2)+'%',distOf=(p,m)=>`${p>=m?'+':'−'}${(Math.abs(p/m-1)*100).toFixed(1)}%`;
// 진입 조건 2~4를 글로 (켜진 것만).
const swCondTxt=()=>[SW_BAND?`${SW_MA}일선 ±${bandOf()} 안`:`${SW_MA}일선이 있으면 바로`,SW_C3?`${SW_N3}일선 ±${+(SW_B3*100).toFixed(2)}% 안`:'',SW_C4?`신호 봉 종가에서 신호 방향으로 ${+(SW_GO*100).toFixed(2)}%`:''].filter(Boolean).join(' 또는 ');
// 되돌림 확인 (참고용, 매매·알람에 안 씀): 최저 종가에서 ATR×SW_PBK 오르면 'up', 최고 종가에서 그만큼 내리면 'down'. 번갈아 한 번씩만 나옴
const SW_PBK=3;
function pullbacks(c,atr){const o=[];let d=0,mx=c[0],mn=c[0];
  for(let i=1;i<c.length;i++){mx=Math.max(mx,c[i]);mn=Math.min(mn,c[i]);const w=SW_PBK*atr[i];
    if(d<=0&&c[i]>=mn+w){o.push({i,d:'up'});d=1;mx=c[i]}else if(d>=0&&c[i]<=mx-w){o.push({i,d:'down'});d=-1;mn=c[i]}}
  return o}
// 이 방향 포지션의 청산 방식: 'both' 둘 다 · 'tx' 트릭스 반대 신호만 · 'any' 하나만 나와도
const swExitOf=d=>!SW_BOTH?'any':SW_SX&&d==='down'?'tx':'both';
// 먼저 롱 (참고용, 매매·알람에 안 씀): 새 90일 저점(장중)이 나온 뒤 90일 안에, 일봉 종가가 저점에서 SW_ELP 위로 처음 올라온 봉. 저점 하나에 한 번, 트릭스가 숏 쪽일 때만, 앞의 것이 살아 있으면 건너뜀
// 끝: 저점이 깨지면(장중) 손절, 트릭스가 롱으로 돌아선 뒤에는 스윙 롱 청산과 같음(트릭스 숏 쪽 + 종가가 450일선 아래). wait = 아직 안 올라온 저점
const SW_ELN=90;
function earlyLongs(B,tx,sg,ma){const o=[];let L=null,lj=0,used=true,cur=null;
  for(let i=SW_ELN;i<B.length;i++){let lo=Infinity;for(let j=i-SW_ELN+1;j<=i;j++)lo=Math.min(lo,B[j].l);
    if(B[i].l<=lo){L=B[i].l;lj=i;used=false}
    const dn=tx[i]<sg[i];
    if(cur){if(B[i].l<cur.st){cur.out='low';cur.xt=B[i].t;cur=null}else if(!dn)cur.up=true;else if(cur.up&&ma[i]!=null&&B[i].c<ma[i]){cur.out='rule';cur.xt=B[i].t;cur=null}}
    if(used)continue;if(i-lj>=SW_ELN){used=true;continue}
    if(B[i].c>=L*(1+SW_ELP)){used=true;if(!cur&&dn)o.push(cur={i,t:B[i].t,p:B[i].c,st:L,lt:B[lj].t,up:false,out:null})}}
  return{list:o,cur,wait:used?null:{st:L,lt:B[lj].t,p:L*(1+SW_ELP)}}}
function analyse(B){
  const c=B.map(b=>b.c),n=B.length-1,tx=trixOf(c,SW_N),sg=n>0?[null,...ema(tx.slice(1),SW_G)]:[null],ma=smaFast(c,SW_MA),m3=SW_C3?smaFast(c,SW_N3):null,m200=ma200(B),vw=vwapDaily(B),ad=adx(B,ADX_N,ADX_S);
  const atr=ema(B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-c[i-1]),Math.abs(b.l-c[i-1])):b.h-b.l),27);
  const marks=[],log=[],trades=[],crosses=[],LN=`${SW_MA}일선`;let cur=null;const TXR='트릭스 반대 신호',BOTH=`${LN} 이탈 + 트릭스 반대`;
  const close=(i,why)=>{cur.res=why;cur.exit=c[i];cur.xt=B[i].t;cur.xi=i;const up=cur.d==='up';
    marks.push({time:B[i].t,position:up?'aboveBar':'belowBar',color:up?'#00e5ff':'#c13cff',shape:'square',size:0.6,text:`청산 · ${why===TXR?'트릭스 반대':why===BOTH?LN+'+트릭스':LN}`});cur=null};
  let wait=null; // 트릭스 신호는 났고 450일선 근처를 기다리는 방향
  let si=0; // 마지막 트릭스 신호 봉
  // 신호 방향 d로 i봉 종가가 진입 조건 2~4 중 하나라도 맞으면 그 이유, 아니면 ''
  const hit=(i,d)=>ma[i]!=null&&(!SW_BAND||Math.abs(c[i]/ma[i]-1)<=SW_BAND)?`${LN}에서 ${distOf(c[i],ma[i])}`
    :m3&&m3[i]!=null&&Math.abs(c[i]/m3[i]-1)<=SW_B3?`${SW_N3}일선에서 ${distOf(c[i],m3[i])}`
    :SW_C4&&i>si&&(d==='up'?1:-1)*(c[i]/c[si]-1)>=SW_GO?`신호 봉 종가에서 ${distOf(c[i],c[si])}`:'';
  for(let i=SW_I0;i<=n;i++){const t=B[i].t,g0=tx[i-1]-sg[i-1],g=tx[i]-sg[i],x=g0<=0&&g>0?'up':g0>=0&&g<0?'down':null;
    if(x){const up=x==='up';si=i;if(cur&&swExitOf(cur.d)!=='both')close(i,TXR);wait=cur&&cur.d===x?null:x;crosses.push({t,d:x});
      marks.push({time:t,position:up?'belowBar':'aboveBar',color:'#ffd54a',shape:'circle',size:1,text:''});
      log.push({t,tx:true,d:x,why:`트릭스가 시그널 ${up?'위로':'아래로'} 교차${hit(i,x)?'':ma[i]==null?` · ${LN}이 아직 없어 진입은 기다림 (${swCondTxt()})`:` · ${LN}에서 ${distOf(c[i],ma[i])}라 진입은 기다림 (${swCondTxt()})`}`,p:c[i]})}
    if(SW_BOTH&&cur&&(tx[i]>sg[i])!==(cur.d==='up')){const s=cur.d==='up'?c[i]-ma[i]:ma[i]-c[i];if(ma[i]!=null){cur.st=ma[i];cur.stl[t]=ma[i];if(s<0)close(i,BOTH)}}
    else if(SW_BOTH&&cur)cur.st=null;
    const why=wait&&!cur?hit(i,wait):'';
    if(why){const d=wait,up=d==='up',right=ma[i]!=null&&(up?c[i]>ma[i]:c[i]<ma[i]),st=right&&!SW_BOTH?ma[i]:null,side=sideOf(d,c[i],m200[i],vw[i]);wait=null;
      cur={t,i,d,en:c[i],st,st0:st,r0:Math.max(ma[i]!=null?Math.abs(c[i]-ma[i]):0,1.5*atr[i]),arm:right,stl:st!=null?{[t]:st}:{},side,al:side==='순방향',res:null,adds:[]};trades.push(cur);
      marks.push({time:t,position:up?'belowBar':'aboveBar',color:up?'#00e5ff':'#c13cff',shape:up?'arrowUp':'arrowDown',size:2.4,text:(up?'롱':'숏')+' 진입'});
      log.push({t,ok:true,d,why:`트릭스 ${up?'롱':'숏'} 신호 뒤 ${why}${right||SW_BOTH?'':ma[i]==null?` · ${LN}이 생긴 뒤부터 ${LN} 청산`:` · ${LN} ${up?'아래':'위'}라 선을 넘은 뒤부터 ${LN} 청산`}`,p:c[i]});continue}
    if(!cur||SW_BOTH||ma[i]==null)continue;const s=cur.d==='up'?c[i]-ma[i]:ma[i]-c[i];
    if(s>0)cur.arm=true;
    if(cur.arm){cur.st=ma[i];cur.stl[t]=ma[i];if(s<0)close(i,`${LN} 이탈`)}}
  // 진입한 봉 뒤부터 청산 봉 전까지, 포지션·트릭스와 같은 방향인 것만
  const pb=SW_PB?pullbacks(c,atr).filter(p=>(tx[p.i]>sg[p.i])===(p.d==='up')&&trades.some(x=>x.d===p.d&&p.i>x.i&&(!x.res||p.i<x.xi))).map(p=>({t:B[p.i].t,d:p.d})):[];
  const el=SW_EL?earlyLongs(B,tx,sg,ma):null;
  const has=n>=SW_I0,up=has&&tx[n]>sg[n],next=[];
  if(!has)next.push({d:'up',p:null,lab:'일봉 자료가 모자라요'});
  else{if(cur&&wait){const u=cur.d==='up';next.push({d:wait,p:null,lab:`${u?'롱':'숏'} 청산 · 일봉 종가가 ${LN}${ma[n]==null?'':`(${fmt(ma[n])})`} ${u?'아래':'위'}일 때 (트릭스는 이미 반대)`})}
    else if(wait){const w=wait==='up'?'롱':'숏',rg=(m,b)=>`(${fmt(m*(1-b))} ~ ${fmt(m*(1+b))})`; // 맞으면 진입하는 조건을 한 줄씩
      if(ma[n]==null)next.push({d:wait,p:null,lab:`${w} 진입 · 일봉이 ${SW_MA}개 쌓여 ${LN}이 생긴 뒤 (지금 ${B.length}개)`});
      else next.push({d:wait,p:null,lab:`${w} 진입 · 일봉 종가가 ${LN} ±${bandOf()} ${rg(ma[n],SW_BAND)} 안일 때 · 지금 ${distOf(c[n],ma[n])}`});
      if(m3&&m3[n]!=null)next.push({d:wait,p:null,lab:`또는 ${SW_N3}일선 ±${+(SW_B3*100).toFixed(2)}% ${rg(m3[n],SW_B3)} 안일 때 · 지금 ${distOf(c[n],m3[n])}`});
      if(SW_C4)next.push({d:wait,p:null,lab:`또는 일봉 종가가 ${fmt(c[si]*(1+(wait==='up'?SW_GO:-SW_GO)))} ${wait==='up'?'이상':'이하'}일 때 (신호 봉 종가에서 ${+(SW_GO*100).toFixed(2)}%)`})}
    next.push({d:up?'down':'up',p:null,lab:`${up?'숏':'롱'} 신호 · 트릭스가 시그널 ${up?'아래로':'위로'} 뚫을 때`})}
  return{marks,log,trades,cur:cur||trades[trades.length-1]||null,state:has?(up?'up':'down'):null,adx:ad[n],next,m200,vw,ma180:ma,sw:{tx,sg,ma,m3,si,atr,crosses,wait,has,pb,el}};
}

// ── 단타 모드 (15분봉 180선) ──
// 진입: 15분봉 종가가 180선(15분봉 180개 평균, 약 45시간)을 0.3% 넘게 위로 벗어나면 롱, 아래로 벗어나면 숏
//       + 15분봉 ADX 22 이상 + 일봉 30일선(전날까지 30개) 위면 롱만·아래면 숏만 (30일선 필터 버튼을 따름)
// 청산: 종가가 180선을 반대쪽으로 0.3% 넘게 벗어나면 (고정 손절 없음). 보유 시간 중간값 약 8~10시간
// 2021~2026 바이낸스 선물 백테스트(수수료 왕복 0.1%): BTC 1,002회 +460R(낙폭 −54R), ETH 1,101회 +481R(낙폭 −93R). 1R = 15분봉 ATR×1.5 (가격의 약 0.5%)
// 당일 오전 9시에 강제로 정리하면 BTC +64R로 크게 줄어서 넣지 않음
const DAY_IV=900;let dayOn=false,d180S=null;
// TRIX (트레이딩뷰와 같음): log 종가의 3중 EMA 변화율 ×10000
const trixOf=(c,n)=>{const e=ema(ema(ema(c.map(Math.log),n),n),n);return e.map((v,i)=>i?(v-e[i-1])*10000:null)};
// 신호 임박: 포지션이 없고, 이번 봉에 새로 돌파할 수 있고, 거래량 말고 필터를 모두 통과하고, 진입가까지 pct% 이내면 알림.
// 한 번 알리면 신호가 나거나, 가격이 2×pct% 넘게 멀어지거나, 돌파 조건이 깨질 때까지 같은 쪽으로는 다시 안 알림 (필터가 깜빡여도 반복 안 함)
// 일봉 이평 거리 조건: g = (가격−이평)/이평. 거리 기준 이내면 통과, 다시 허용 거리(롱·숏 따로, 0 = 안 씀) 이상 벌어져도 통과
const sideOk=(g,up)=>{const sl=R_FDEV?DAY_SIDE_L:0,ss=R_FDEV?DAY_SIDE_S:0;return up?(g>0||(sl<0&&g<=sl)||(R_FDEV&&DAY_FAR_L>0&&g<=-DAY_FAR_L)):(g<0||(ss>0&&g>=ss))},sideTxt=up=>{const v=R_FDEV?(up?DAY_SIDE_L:DAY_SIDE_S):0,a=+(Math.abs(v)*100).toFixed(1);return v===0?(up?'위':'아래'):up?`위 또는 아래 ${a}% 이상`:`아래 또는 위 ${a}% 이상`};
const devRe=up=>up?DAY_DEV_RL:DAY_DEV_RS,devOk=(g,up)=>{if(up?g<0:g>0)return true; // 반대쪽(롱 이평 아래·숏 이평 위) 거리는 '이평선 아래 롱진입 허용·위 숏진입 허용' 칸이 정함
  const a=Math.abs(g),re=devRe(up);return !(a>DAY_DEV)||(re>0&&a>=re)},devTxt=up=>{const re=devRe(up);return `${+(DAY_DEV*100).toFixed(1)}% 이내${re>0?` 또는 ${+(re*100).toFixed(1)}% 이상`:''}`};
function dayScore(ch,bo,volOk){let sc=bo?DAY_W.buf:0,tot=DAY_W.buf;ch.forEach(x=>{const w=DAY_W[x.id==='m30'?'side':x.id]||0;tot+=w;if(x.ok||(volOk&&x.id==='vol'))sc+=w});return tot?sc/tot*100:100}
function nearStep(fired,x,pos,pct){const on=!pos&&x.fresh&&x.go&&x.dist<=pct/100;
  if(fired)return{fire:false,fired:!(pos||!x.fresh||x.dist>2*pct/100)};return{fire:on,fired:on}}
function dayAnalyse(B,opt){const ps=profSym??viewSym,sw=symbol!==ps;if(sw)symCfgUse(symbol);const ss=symStrat(),e=R_E180,b=R_EBO;R_E180=e&&ss.e180;R_EBO=b&&ss.ebo;try{return dayAnalyse0(B,opt)}finally{R_E180=e;R_EBO=b;if(sw)symCfgUse(ps)}}
function dayAnalyse0(B,opt){
  // opt.live: 마지막 봉은 아직 만들어지는 봉 → 거래는 그 앞 봉까지만 계산하고, 마지막 봉으로 '신호 준비 상태'(prep)를 만듦
  // opt.near: 과거 봉마다 '신호 임박'이 켜진 순간을 모음 (임박 기준 %)
  opt=opt||{};  // 설정 > 규칙에서 체크한 진입(이평선 돌파 · 변동성 돌파)·필터·청산·자금관리 규칙을 조합
  const c=B.map(b=>b.c),VA=R_FVOL?(()=>{const o=Array(B.length).fill(null);let s=0;for(let i=0;i<B.length;i++){if(i>=20)o[i]=s/20;s+=B[i].v;if(i>=20)s-=B[i-20].v}return o})():null,TX=R_FTRIX?trixOf(c,dayTrixN()):null,DX=adxDi(B,ADX_N,ADX_S),ad=DX.ad,CHM=R_FADX?chopMaxNow():0,CH=CHM>0?chopOf(B,CHOP_N):null,ma=smaFast(c,DAY_N),N=B.length;
  const atr=ema(B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-c[i-1]),Math.abs(b.l-c[i-1])):b.h-b.l),27);
  const m200=ma200(B),vw=vwapDaily(B);
  const dm=sma(daily.map(b=>b.c),DAY_MA_D),m30=Array(N).fill(null),dmS=R_FS100?smaFast(daily.map(b=>b.c),S100_N):null,bear=Array(N).fill(null);{let k=-1;B.forEach((b,i)=>{const D=dayOf(b.t);while(k+1<daily.length&&dayOf(daily[k+1].t)<D)k++;if(k>=0){m30[i]=dm[k];if(dmS&&dmS[k]!=null)bear[i]=daily[k].c<dmS[k]}})}
  // 일봉(오전 9시 시작)의 오늘 시가와 어제 폭(고가−저가)을 15분봉으로 직접 계산 · hs: 하루 시작부터 지난 시간
  const dO=Array(N).fill(null),dR=Array(N).fill(null),hs=i=>((B[i].t-KST)%86400)/3600,eod=i=>hs(i)===24-DAY_IV/3600;
  {let D=null,o=0,h=0,l=0,cn=0,pr=null;B.forEach((b,i)=>{const d=dayOf(b.t);if(d!==D){pr=D!=null&&d===D+1&&cn>=80?h-l:null;D=d;o=b.o;h=b.h;l=b.l;cn=1}else{h=Math.max(h,b.h);l=Math.min(l,b.l);cn++}dO[i]=o;dR[i]=pr})}
  // 신고가 돌파 롱: boH[i] = 직전 BO_D일(i 봉 제외) 최고가, boL[i] = 직전 BO_X일 최저가, boOk[i] = 전날 일봉 종가가 BO_MA일선 위
  const boH=Array(N).fill(null),boL=Array(N).fill(null),boOk=Array(N).fill(!BO_MA),boV=Array(N).fill(null);
  if(R_EBO){const win=(n,hi,out)=>{const q=[];for(let i=0;i<N;i++){if(i>=n&&q.length)out[i]=(hi?B[q[0]].h:B[q[0]].l);const x=hi?B[i].h:B[i].l;while(q.length&&(hi?B[q[q.length-1]].h<=x:B[q[q.length-1]].l>=x))q.pop();q.push(i);if(q[0]<=i-n)q.shift()}};
    win(Math.round(BO_D*86400/DAY_IV),true,boH);win(Math.round(BO_X*86400/DAY_IV),false,boL);
    {let s=0;for(let i=0;i<N;i++){if(i>=20)boV[i]=s/20;s+=B[i].v;if(i>=20)s-=B[i-20].v}for(let i=0;i<N;i++)if(boV[i]!=null)boV[i]=(boV[i]*20-B[i-20].v+B[i].v)/20}
    if(BO_MA){const dmB=sma(daily.map(b=>b.c),BO_MA);let k=-1;B.forEach((b,i)=>{const D=dayOf(b.t);while(k+1<daily.length&&dayOf(daily[k+1].t)<D)k++;boOk[i]=k>=0&&dmB[k]!=null&&daily[k].c>dmB[k]})}}
  // 180선 숏 변동성 필터: 전날까지 14일 일봉 ATR%가 지난 1년(365일) 중 SV_P 백분위 이상이면 숏 안 함
  const svOk=Array(N).fill(true);if(SV_P>0&&daily.length>60){const D=daily,a=D.map((b,j)=>{if(j<1)return null;const q0=Math.max(1,j-13);let s=0;for(let q=q0;q<=j;q++){const p=D[q-1].c;s+=Math.max(D[q].h,p)-Math.min(D[q].l,p)}return s/(j-q0+1)/D[j].c}),
    pc=a.map((v,j)=>{if(j<60)return null;let c=0,n=0;for(let q=Math.max(14,j-365);q<j;q++){n++;if(a[q]<v)c++}return c/n});let k=-1;
    B.forEach((b,i)=>{const d=dayOf(b.t);while(k+1<D.length&&dayOf(D[k+1].t)<d)k++;if(k>=0&&pc[k]!=null&&pc[k]>=SV_P-1e-9)svOk[i]=false})}
  // 변동성 (BTC 맞춤, ta.js cvolx) 진입 필터: 15분 점수 VX_S 미만이면 180선 숏 안 함, 직전에 끝난 1시간봉 점수 VX_L 초과면 180선 롱 안 함
  const vxS=Array(N).fill(null),vxL=Array(N).fill(null);
  if((VX_S>0||VX_L>0)&&typeof TA!=='undefined'&&TA.byId('cvolx')&&N>2){const X=TA.byId('cvolx'),sc=A=>TA.calc(X,A,{},{tz:0}).plots[0].d.map(v=>v&&typeof v==='object'?v.v:null);
    if(VX_S>0)sc(B).forEach((v,i)=>vxS[i]=v);
    if(VX_L>0){const H=[];let cur=null;for(const b of B){const g=Math.floor(b.t/3600)*3600;if(!cur||cur.t!==g){cur={t:g,o:b.o,h:b.h,l:b.l,c:b.c,v:b.v};H.push(cur)}else{cur.h=Math.max(cur.h,b.h);cur.l=Math.min(cur.l,b.l);cur.c=b.c;cur.v+=b.v}}
      const hs=sc(H),iv=N>1?B[1].t-B[0].t:900;let j=-1;B.forEach((b,i)=>{while(j+1<H.length&&H[j+1].t+3600<=b.t+iv)j++;if(j>=0)vxL[i]=hs[j]})}}
  const vxOk=(i,up)=>up?!(VX_L>0&&vxL[i]!=null&&vxL[i]>VX_L):!(VX_S>0&&vxS[i]!=null&&vxS[i]<VX_S);
  const boDevOk=(i,px)=>!BO_DEV||(m30[i]!=null&&(px-m30[i])/m30[i]<=BO_DEV);
  const useMa=maOnD,marks=[],log=[],trades=[],U=1+DAY_BUF,L=1-DAY_BUF;
  // 진입 규칙마다 포지션을 따로 둠 (180선 거래 중에도 변동성 돌파는 따로 진입 = 두 전략을 나눠 같이 돌리는 것과 같음)
  const P={'180':null,vb:null,bo:null};
  const done=(x,i,px,why)=>{x.res=why;x.exit=px;x.xt=B[i].t;x.xi=i;x.adds.forEach(a=>{a.res='함께 정리';a.exit=px;a.xt=B[i].t});P[x.k]=null};
  // 진입 필터 하나하나 (신호를 낼 때와 임박·준비 상태에서 같이 씀). px: 30일선 비교에 쓸 가격 (신호 봉은 그 봉 종가)
  const chk=(i,up,kind,px)=>{const o=[],m3=m30[i];
    if(R_FADX)o.push({id:'adx',lab:`ADX ${DAY_ADX_MIN} 이상${CH?` 또는 CHOP(${CHOP_N}) ${CHM} 이하`:''}`,ok:ad[i]>=DAY_ADX_MIN||!!CH&&CH[i]!=null&&CH[i]<=CHM,val:(ad[i]==null?'—':ad[i].toFixed(1))+(CH&&CH[i]!=null?` · CHOP ${CH[i].toFixed(1)}`:''),blk:'추세 약함'});
    if(R_FDI)o.push({id:'di',lab:`DI 방향 (${up?'+DI':'−DI'}가 위)`,ok:!(up?DX.p[i]<DX.q[i]:DX.p[i]>DX.q[i]),val:`+${(DX.p[i]||0).toFixed(1)} / −${(DX.q[i]||0).toFixed(1)}`,blk:'DI 반대'});
    if(TX)o.push({id:'trix',lab:`TRIX(${dayTrixN()}) 0 ${up?'위':'아래'}`,ok:up?TX[i]>0:TX[i]<0,val:TX[i]==null?'—':(TX[i]>0?'+':'')+(+TX[i].toPrecision(2)),blk:'TRIX 반대'});
    if(VA&&kind==='180')o.push({id:'vol',lab:`거래량 20봉 평균의 ${VOL_K}배 이상`,ok:VA[i]!=null&&B[i].v>=VOL_K*VA[i],val:VA[i]?(B[i].v/VA[i]).toFixed(1)+'배':'—',blk:'거래량 부족'});
    if(useMa&&m3==null)o.push({id:'m30',lab:`${DAY_MA_D}일선 데이터`,ok:false,val:'부족',blk:`${DAY_MA_D}일선 데이터 부족`});
    else if(useMa)o.push({id:'side',lab:`${DAY_MA_D}일선 ${sideTxt(up)} (이평 필터)`,ok:sideOk((px-m3)/m3,up),val:`${fmt(m3)} ${px>m3?'위':'아래'}`,blk:`${DAY_MA_D}일선 반대쪽`});
    if(R_FDEV&&DAY_DEV>0&&m3!=null){const g=(px-m3)/m3;o.push({id:'dev',lab:`${DAY_MA_D}일선에서 ${devTxt(up)}`,ok:devOk(g,up),val:(g>=0?'+':'−')+Math.abs(g*100).toFixed(1)+'%',blk:`${DAY_MA_D}일선에서 ${+(DAY_DEV*100).toFixed(1)}% 넘게 멂${devRe(up)>0?` (${+(devRe(up)*100).toFixed(1)}% 전)`:''}`})}
    if(R_FS100&&kind==='180'&&!up)o.push({id:'s100',lab:`일봉 ${S100_N}일선 아래 (숏만)`,ok:bear[i]===true,val:bear[i]==null?'데이터 부족':bear[i]?'아래':'위',blk:`일봉 ${S100_N}일선 위라 숏 안 함`});
    return o};
  // 180선 진입가: j번째 봉이 이 가격을 넘어 닫히면 신호 (그 봉 종가가 들어간 180선의 0.3% 위·아래). 앞 179봉 종가 합으로 바로 풂
  const cs=[0];for(let k=0;k<N;k++)cs.push(cs[k]+c[k]);
  const trig=(j,up,nb)=>{if(j<DAY_N)return null;const S0=cs[j]-cs[j-DAY_N+1],b=nb?1:up?U:L;return S0*b/(DAY_N-b)};
  // 임박 판정: j봉의 진입가와 지금 가격 px, 지표는 k봉 값. 거래량은 봉이 닫혀야 알 수 있어서 임박 판정에선 뺌
  // 안내용 (진입 판단에는 안 씀). needV: 거래량까지 맞아야 신호, stop: 켜 둔 변동성 필터가 진입을 막는 중, past: 이미 지나간 돌파가 신호가 안 된 까닭
  const prepInfo=(j,k,up,ch,go,nb,fresh)=>{const v=ch.find(x=>x.id==='vol'),o={stop:null,past:null};
    o.needV=go&&!!v&&!v.ok&&(DAY_SC>=100||dayScore(ch,!nb,false)<DAY_SC-1e-9);
    if(!up&&!svOk[k])o.stop=`일봉 변동성이 높아서 (1년 중 상위 ${Math.round(100-SV_P*100)}%) 지금은 숏 진입 안 함`;
    else if(!vxOk(k,up))o.stop=up?`1시간 변동성 점수 ${Math.round(vxL[k])} (${VX_L} 초과)라 지금은 롱 진입 안 함`:`15분 변동성 점수 ${Math.round(vxS[k])} (${VX_S} 미만)라 지금은 숏 진입 안 함`;
    if(!fresh){let q=j-1;while(q>DAY_N&&ma[q-1]!=null&&(up?c[q-1]>ma[q-1]*U:c[q-1]<ma[q-1]*L))q--;
      const z=x180[up?'up':'down'],t=B[q].t;o.past={t,p:c[q],in:trades.some(x=>x.k==='180'&&x.d===(up?'up':'down')&&x.t===t),...(z&&z.t===t?{blk:z.blk,sc:z.sc,miss:z.miss}:{})}}
    return o};
  const prepOf=(j,k,px,info)=>{const out=[];if(!R_E180||j<DAY_N||ma[j-1]==null)return out;
    for(const up of [true,false]){let tp=trig(j,up),ch=chk(k,up,'180',tp),go,sc=null,nb=false;const fresh=up?c[j-1]<=ma[j-1]*U:c[j-1]>=ma[j-1]*L;
      if(DAY_SC>=100)go=ch.every(x=>x.ok||x.id==='vol'); // 거래량은 봉이 닫혀야 알 수 있어서 통과한다고 봄
      else{sc=dayScore(ch,true,false);if(dayScore(ch,false,true)>=DAY_SC-1e-9){tp=trig(j,up,true);nb=true;go=true}else go=dayScore(ch,true,true)>=DAY_SC-1e-9} // 0.3% 돌파 없이도 점수가 되면 180선 자체가 진입가
      const dist=up?(tp-px)/px:(px-tp)/px,tb=trig(j,up),bo=tb!=null&&(up?px>tb:px<tb),bd=tb!=null?(up?(tb-px)/px:(px-tb)/px):null;
      out.push({d:up?'up':'down',tp,dist,bo,bd,fresh,checks:ch,pass:ch.filter(x=>x.ok).length,sc,go,nb,miss:DAY_SC<100?dayMiss(ch,!nb,true):[],...(info?prepInfo(j,k,up,ch,go,nb,fresh):{})})}
    return out};
  const x180={up:null,down:null}; // 180선을 넘은 봉에서 신호가 안 난 까닭 (신호 준비 상태 안내용, 신호 계산에는 안 씀)
  const NL=opt.live?N-1:N,nearEv=[],nearSt={up:false,down:false};
  for(let i=R_E180?DAY_N+20:30;i<NL;i++){
    const m=ma[i],t=B[i].t,hm=m!=null&&ma[i-1]!=null;
    for(const cur of [P['180'],P.vb,P.bo]){if(!cur)continue;const u=cur.d==='up';
      if(cur.k==='bo'){if(B[i].l<=cur.st){done(cur,i,Math.min(B[i].o,cur.st),'손절');continue}
        if(boL[i]!=null&&c[i]<boL[i]&&boV[i]&&B[i].v>=VOL_K*boV[i]){done(cur,i,c[i],`${BO_X}일 저가 이탈`);continue}
        cur.stl[t]=cur.st;continue}
      if(cur.k==='vb'&&(u?B[i].l<=cur.st:B[i].h>=cur.st)){done(cur,i,u?Math.min(B[i].o,cur.st):Math.max(B[i].o,cur.st),'손절');continue}
      const hs=R_XSTOP&&cur.k==='180'?(u?cur.en-HS_K*cur.r0:cur.en+HS_K*cur.r0):null;
      // 손절 보류: 반대 DI가 진입 봉의 순방향 DI를 넘기 전이면 손절선에 닿아도 버팀 (비상 손절은 바로)
      const hold=R_XHOLD&&cur.k==='180'&&i>cur.i,keep=hold&&(u?DX.q[i]<DX.p[cur.i]:DX.p[i]<DX.q[cur.i]);
      if(hold){const e=u?cur.en-HOLD_E*cur.r0:cur.en+HOLD_E*cur.r0;if(u?B[i].l<=e:B[i].h>=e){done(cur,i,u?Math.min(B[i].o,e):Math.max(B[i].o,e),'비상 손절');continue}}
      if(hs!=null&&i>cur.i&&(u?B[i].l<=hs:B[i].h>=hs)){if(!hold){done(cur,i,u?Math.min(B[i].o,hs):Math.max(B[i].o,hs),'고정 손절');continue}if(!keep){done(cur,i,c[i],'고정 손절 (DI 반대)');continue}}
      let st=cur.k!=='180'?cur.st:hm?(u?m*L:m*U):cur.st;if(hs!=null)st=u?Math.max(st,hs):Math.min(st,hs);
      cur.st=st;cur.stl[t]=st;
      // ADX 꺾임 수익 보호: ADX가 AV_T를 넘었다가 AV_D 꺾이고 최대 수익이 AV_MIN R 이상이면, 최대 수익의 AV_F 아래로 종가가 내려올 때 정리
      if(R_XAV&&cur.k==='180'&&i>cur.i){cur.amx=Math.max(cur.amx||0,ad[i]);cur.hh=Math.max(cur.hh??cur.en,u?B[i].h:-Infinity);cur.ll=Math.min(cur.ll??cur.en,u?Infinity:B[i].l);
        const mfe=u?(cur.hh-cur.en)/cur.r0:(cur.en-cur.ll)/cur.r0;if(!cur.avOn&&cur.amx>=AV_T&&ad[i]<=cur.amx-AV_D&&mfe>=AV_MIN)cur.avOn=true;
        if(cur.avOn){const fk=AV_R3>0&&mfe>=AV_R3?AV_F3:AV_R2>0&&mfe>=AV_R2?AV_F2:AV_F,lv=u?cur.en+fk*mfe*cur.r0:cur.en-fk*mfe*cur.r0;if(u?c[i]<lv:c[i]>lv){done(cur,i,c[i],'ADX 꺾임 수익 보호');continue}}}
      // 고가 되돌림 청산: 진입 봉 고가(숏은 저가)를 돌파한 뒤(돌파 봉 제외) 처음 되돌린 봉에서 DI 차이가 HR_GAP보다 작으면 그 봉 종가에 정리
      if(R_XHR&&cur.k==='180'&&i>cur.i&&!cur.hrDone){const lv=u?B[cur.i].h:B[cur.i].l;
        if(!cur.hrBr){if(u?B[i].h>lv:B[i].l<lv)cur.hrBr=true}
        else if(u?B[i].l<=lv:B[i].h>=lv){cur.hrDone=true;if((u?DX.p[i]-DX.q[i]:DX.q[i]-DX.p[i])<HR_GAP){done(cur,i,c[i],'고가 되돌림 청산');continue}}}
      if(cur.k==='180'&&hm&&(u?c[i]<m*L:c[i]>m*U)&&!keep){done(cur,i,c[i],'180선 이탈');continue}
      if(cur.k==='vb'&&eod(i)){done(cur,i,c[i],'일봉 마감 청산');continue}
      // 손절선(직전 봉 값)에 닿았는데 정리 안 한 봉 기록, 거래 상세 설명용: 꼬리만 / 종가가 선 밖이지만 보류 / 고정 손절선에 닿았지만 보류
      if(cur.k==='180'&&i>cur.i){const pl=cur.stl[B[i-1].t]??cur.st;if(u?B[i].l<=pl:B[i].h>=pl){if(cur.dp0==null)cur.dp0=u?DX.p[cur.i]:DX.q[cur.i];
        (cur.tch||(cur.tch=[])).push({t,w:hs!=null&&(u?B[i].l<=hs:B[i].h>=hs)?'fix':hm&&(u?c[i]<m*L:c[i]>m*U)?'close':'wick',dq:u?DX.q[i]:DX.p[i]})}}
      if(R_MADD&&cur.adds.length<PYR_MAX){const lv=cur.en+(u?1:-1)*(cur.adds.length+1)*PYR_R*cur.r0;
        if(u?c[i]>=lv:c[i]<=lv){cur.adds.push({t,en:c[i],st:cur.st,rk:cur.r0,sz:PYR_SZ,res:null});log.push({t,ok:true,d:cur.d,why:`수익 ${+(cur.adds.length*PYR_R).toFixed(1)}R · 추가 진입 ${cur.adds.length}번째 (${PYR_SZ}배)`,p:c[i]})}}}
    // 확정: 선진입한 180선 포지션을 들고 있는 동안 0.3% 돌파와 켜 둔 조건이 처음 모두 맞은 봉. 알림만 하고 새로 진입하지 않음
    {const q=P['180'];if(q&&!q.full&&!q.cf&&q.i<i&&hm){const u=q.d==='up';if((u?c[i]>m*U:c[i]<m*L)&&chk(i,u,'180',c[i]).every(x=>x.ok)){q.cf=t;q.cfp=c[i];
      marks.push({time:t,position:u?'belowBar':'aboveBar',color:'#0ecb81',shape:'circle',size:1.2,text:(u?'롱':'숏')+' 확정'});
      log.push({t,ok:true,cf:true,d:q.d,why:`확정 · 모든 조건 충족 · ${fmtT(q.t).slice(-5)} 선진입 포지션 그대로 (새 진입 아님)`,p:c[i]})}}}
    const S=[];
    // 점수 진입(DAY_SC<100)이면 180선을 넘는 것부터 후보, 0.3% 돌파는 점수 하나로 셈
    if(R_E180&&hm&&!P['180']){const sU=DAY_SC<100?1:U,sL=DAY_SC<100?1:L,d=c[i]>m*sU&&c[i-1]<=ma[i-1]*U?'up':c[i]<m*sL&&c[i-1]>=ma[i-1]*L?'down':null;if(d)S.push({d,k:'180',why:d==='up'?`${DAY_N}선 위로 ${+(DAY_BUF*100).toFixed(2)}% 돌파`:`${DAY_N}선 아래로 ${+(DAY_BUF*100).toFixed(2)}% 이탈`})}
    if(R_EBO&&!P.bo&&boH[i]!=null&&c[i]>boH[i]&&boOk[i]&&boV[i]&&B[i].v>=VOL_K*boV[i]&&boDevOk(i,c[i]))S.push({d:'up',k:'bo',why:`${BO_D}일 신고가 돌파 (${fmt(boH[i])})`});
    if(R_EVB&&!P.vb&&dR[i]!=null&&hs(i)<VB_WIN){const lv=dO[i]+VB_K*dR[i];if(c[i]>lv&&c[i-1]<=lv)S.push({d:'up',k:'vb',why:`변동성 돌파 (목표가 ${fmt(lv)})`})}
    S.forEach(({d:sig,k:kind,why})=>{
    const up=sig==='up',ch=kind==='bo'?[]:chk(i,up,kind,c[i]),fb=ch.find(x=>!x.ok);let blk=fb?fb.blk:'';
    if(kind==='180'&&DAY_SC<100){const bo=up?c[i]>m*U:c[i]<m*L,sc=dayScore(ch,bo,false);
      if(sc>=DAY_SC-1e-9){if(fb||!bo){why+=` · 점수 ${Math.round(sc)} (${[...(bo?[]:[`${+(DAY_BUF*100).toFixed(2)}% 돌파 전`]),...ch.filter(x=>!x.ok).map(x=>x.blk)].join(', ')}에도 선진입)`}blk=''}
      else if(!bo)return; // 180선은 넘었지만 0.3% 돌파 전이고 점수도 모자람: 신호 후보로 안 봄
      else blk=(fb?fb.blk:'')+` · 점수 ${Math.round(sc)}`}
    if(!blk&&kind==='180'&&!up&&!svOk[i])blk=`일봉 변동성 높음 (1년 중 상위 ${Math.round(100-SV_P*100)}%)이라 숏 안 함`;
    if(!blk&&kind==='180'&&!vxOk(i,up))blk=up?`1시간 변동성 점수 ${Math.round(vxL[i])} (${VX_L} 초과)라 롱 안 함`:`15분 변동성 점수 ${Math.round(vxS[i])} (${VX_S} 미만)라 숏 안 함`;
    const ok=!blk;if(kind==='180')x180[sig]={t,blk,sc:DAY_SC<100?Math.round(dayScore(ch,up?c[i]>m*U:c[i]<m*L,false)):null,miss:ch.filter(x=>!x.ok).map(x=>DAY_WN[x.id==='m30'?'side':x.id]||x.lab)};
    if(ok){const en=c[i],hs0=R_XSTOP&&kind==='180'?HS_K*1.5*atr[i]:null,st=kind==='vb'?(VB_MAX>0?Math.max(en-VB_SL*dR[i],en*(1-VB_MAX)):en-VB_SL*dR[i]):kind==='bo'?en-BO_SL*1.5*atr[i]:up?(hs0?Math.max(m*L,en-hs0):m*L):(hs0?Math.min(m*U,en+hs0):m*U),side=sideOf(sig,en,m200[i],vw[i]);
      P[kind]={t,i,d:sig,k:kind,en,st,r0:kind==='vb'?en-st:1.5*atr[i],ma:false,stl:{[t]:st},side,al:side==='순방향',res:null,adds:[],used:new Set(),pyr:R_MADD&&kind!=='bo'};if(kind==='180'){const bo=up?c[i]>m*U:c[i]<m*L;P[kind].full=DAY_SC>=100||(!fb&&bo);if(DAY_SC<100){P[kind].sc=Math.round(dayScore(ch,bo,false));P[kind].miss=dayMiss(ch,bo)}}trades.push(P[kind])}
    const pe=P[kind]&&P[kind].t===t?P[kind]:null,sm=kind==='180'&&DAY_SC<100&&pe,tx=kind==='vb'?'롱 돌파':kind==='bo'?`${BO_D}일 돌파 롱`:sm?(up?'롱':'숏')+(pe.full?' 확정 진입':` 선진입 ${pe.sc}점`):(up?'롱':'숏')+' 단타';
    marks.push(ok?{time:t,position:up?'belowBar':'aboveBar',color:up?'#00e5ff':'#c13cff',shape:up?'arrowUp':'arrowDown',size:sm&&pe.full?2.4:2,text:tx}:{time:t,position:up?'belowBar':'aboveBar',color:'#6b7480',shape:up?'arrowUp':'arrowDown',size:1,text:blk,pass:1});
    log.push({t,ok,d:sig,why:why+(blk?' · '+(blk==='추세 약함'?'ADX '+Math.round(ad[i]||0)+', ':'')+blk+', 진입 안 함':''),p:c[i]})});
    if(opt.near&&i+1<=N)for(const x of prepOf(i+1,i,c[i])){const r=nearStep(nearSt[x.d],x,!!P['180'],opt.near);nearSt[x.d]=r.fired;if(r.fire)nearEv.push({t,d:x.d,tp:x.tp,px:c[i]})}
  }
  const prep=opt.live&&N>DAY_N+1?{pos:P['180']?(()=>{const q=P['180'],u=q.d==='up',j=N-1,ch=ma[j]!=null?chk(j,u,'180',c[j]):[],bo=ma[j]!=null&&(u?c[j]>ma[j]*U:c[j]<ma[j]*L);return{d:q.d,en:q.en,t:q.t,full:!!q.full,cf:q.cf||null,sc:q.sc,score:DAY_SC<100,miss:q.full||q.cf?[]:[...(bo?[]:[`${+(DAY_BUF*100).toFixed(2)}% 돌파`]),...ch.filter(x=>!x.ok&&x.id!=='vol').map(x=>(DAY_WN[x.id==='m30'?'side':x.id]||x.lab)+` (지금 ${x.val})`)]}})():null,px:c[N-1],t:B[N-1].t,sides:prepOf(N-1,N-1,c[N-1],true)}:null;
  const cur=[P['180'],P.vb,P.bo].filter(Boolean).sort((x,y)=>y.t-x.t)[0]||null; // 지금 들고 있는 포지션 (둘 다면 나중에 들어간 것)
  trades.forEach(x=>{if(!x.res)return;const sl=/손절/.test(x.res); // 청산 표시: 진입 화살표와 같은 색(롱 하늘색·숏 보라), 손절은 빨강
    marks.push({time:x.xt,position:x.d==='up'?'aboveBar':'belowBar',color:sl?'#f6465d':x.d==='up'?'#00e5ff':'#c13cff',shape:'square',size:sl?0.8:0.6,text:sl?'손절':'청산'})});
  marks.sort((a,b)=>a.time-b.time);
  const n=N-1,mn=ma[n],nx=[],okD=(d,p)=>(!useMa||m30[n]!=null&&sideOk((p-m30[n])/m30[n],d==='up'))&&!(R_FDEV&&DAY_DEV>0&&m30[n]!=null&&!devOk((p-m30[n])/m30[n],d==='up'))&&!(R_FS100&&d==='down'&&bear[n]!==true)&&!(d==='down'&&!svOk[n])&&vxOk(n,d==='up');
  if(!P['180']&&R_E180&&mn!=null){if(okD('up',mn*U))nx.push({d:'up',p:mn*U});if(okD('down',mn*L))nx.push({d:'down',p:mn*L})}
  if(!P.vb&&R_EVB&&n>0){const nd=dayOf(B[n].t+DAY_IV)!==dayOf(B[n].t),o=nd?null:dO[n],r=nd?(()=>{let h=-Infinity,l=Infinity;for(let j=n;j>=0&&dayOf(B[j].t)===dayOf(B[n].t);j--){h=Math.max(h,B[j].h);l=Math.min(l,B[j].l)}return h-l})():dR[n];
    // 다음 봉이 새 날이면 시가를 아직 모름 → 목표가 대신 안내만
    if(nd)nx.push({d:'up',p:null,lab:`롱 변동성 돌파 · 오전 9시 시가 + ${fmt(VB_K*r)} 위`});
    else if(r!=null&&hs(n)+DAY_IV/3600<VB_WIN){const lv=o+VB_K*r;if(c[n]<=lv&&okD('up',lv))nx.push({d:'up',p:lv,lab:'롱 변동성 돌파'})}}
  if(!P.bo&&R_EBO&&boOk[n]){const w=Math.round(BO_D*86400/DAY_IV);if(N>w){let hx=-Infinity;for(let j=N-w;j<N;j++)hx=Math.max(hx,B[j].h);if(boDevOk(n,hx))nx.push({d:'up',p:hx,lab:`${BO_D}일 신고가 돌파 롱 (거래량 ${VOL_K}배)`})}}
  // 신호 점수: 봉마다 그 봉 종가로 본 롱·숏 진입 점수 (차트 아래 점수 칸과 게이지용, 최근 1500봉만)
  const score=opt.score?(()=>{const sL=Array(N).fill(null),sS=Array(N).fill(null);for(let i=Math.max(DAY_N+1,N-1500);i<N;i++){const m=ma[i];if(m==null)continue;
    for(const up of [true,false])(up?sL:sS)[i]=Math.round(dayScore(chk(i,up,'180',c[i]),up?c[i]>m*U:c[i]<m*L,false))}return{L:sL,S:sS}})():null;
  return{marks,log,trades,cur,prep,nearEv,score,state:mn!=null&&c[n]>mn?'up':'down',adx:ad[n],next:nx,m200,vw,ma180:ma,m30:m30[n]};
}
const fmt=x=>(fmtNF[PD]||(fmtNF[PD]=new Intl.NumberFormat('en-US',{maximumFractionDigits:PD}))).format(x),fmtNF={}; // 서식 객체 재사용 (toLocaleString은 매번 새로 만들어 느림 · 설정 최적화가 분석을 수백 번 돌림)
const NAMES={BTC:'비트코인',ETH:'이더리움',SOL:'솔라나',XRP:'리플',BNB:'바이낸스코인',DOGE:'도지코인',ADA:'에이다',AVAX:'아발란체',LINK:'체인링크'};
const base=()=>symbol.replace(/USDT$/,'');
const fmtT=t=>{const d=new Date(t*1000);const p=n=>String(n).padStart(2,'0');const y=d.getUTCFullYear();return `${!dayOn&&y!==new Date(Date.now()+KST*1000).getUTCFullYear()?y+'/':''}${p(d.getUTCMonth()+1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`}; // 스윙은 몇 년에 걸친 거래라 올해가 아니면 연도를 붙임

// 진입 물량·손절 계산기 (계산기 페이지). 물량은 백테스트(수익금 결과의 손절 비율 방식)와 같게 '1R에서 계좌의 X%를 잃도록' 정하고, 계좌×레버리지까지만.
// 진입가·1R·손절가·방향은 지금 신호(없으면 지금 가격·지금 ATR)로 채우고, 손으로 고친 칸은 그 값을 씀. 종목·모드·신호가 바뀌면 다시 자동으로
const cMan={};let cKey='',cDirV='up';
const cNum=id=>{const v=parseFloat(String($(id).value).replace(/,/g,''));return isFinite(v)?v:NaN};
const cPut=(id,v,dp)=>{const el=$(id);if(cMan[id]||document.activeElement===el)return;el.value=v==null||!isFinite(v)?'':String(+v.toFixed(dp))};
const cU=v=>v.toLocaleString('en-US',{maximumFractionDigits:Math.abs(v)<100?2:0});
const cQ=q=>q.toLocaleString('en-US',{maximumFractionDigits:q>=1000?0:q>=100?1:q>=1?3:Math.min(8,Math.max(3,3-Math.floor(Math.log10(q||1))))});
function calcAcct(fromComp){let o=null;if(!fromComp)try{o=JSON.parse(lsGet('btcCalcAcct')||'null')}catch(e){}
  const g=id=>String($(id).value).replace(/,/g,'');
  $('cSeed').value=o&&o.seed!=null?o.seed:g('compSeed');$('cLev').value=o&&o.lev!=null?o.lev:g('compLev');const c=fromComp?null:riskOf('c');$('cPct').value=c!=null?c:o&&o.pct!=null?o.pct:g('compPct')}
function calcSave(){try{let o=null;try{o=JSON.parse(lsGet('btcCalcAcct')||'null')}catch(e){}const v={seed:$('cSeed').value,lev:$('cLev').value};if(o&&o.pct!=null)v.pct=o.pct;lsSet('btcCalcAcct',JSON.stringify(v))}catch(e){}riskSet('c',$('cPct').value)}
// 지금 신호(또는 지금 가격)에서 고른 규칙의 진입가·1R·방향·손절 방법
function calcSrc(){
  const a=lastA;if(!a||!bars.length)return null;
  const T=a.cur&&!a.cur.res?a.cur:null,B=SB().slice(0,-1),n=B.length-1;if(n<30)return null;
  const ss=symStrat(),k=T?(dayOn?T.k:'sw'):dayOn?(R_E180&&ss.e180?'180':R_EBO&&ss.ebo?'bo':R_EVB?'vb':'180'):'sw';
  let en,r,d,m=null;
  if(T){en=T.en;r=T.r0||Math.abs(T.en-T.st);d=T.d}
  else{en=bars[bars.length-1].c;d=a.state==='down'?'down':'up';
    if(dayOn){const c=B.map(b=>b.c),at=ema(B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-c[i-1]),Math.abs(b.l-c[i-1])):b.h-b.l),27);r=1.5*at[n]}
    else{const X=a.sw;r=1.5*X.atr[n];m=X.ma[n];if(m!=null)r=Math.max(r,Math.abs(en-m))}}
  // 손절가: dir 방향으로 진입가·1R(손으로 고쳤으면 그 값)에서 계산
  const stOf=(dir,E,R)=>{const s=dir==='up'?1:-1,ok=p=>p!=null&&isFinite(p)&&(dir==='up'?p<E:p>E);
    if(k==='180'){if(R_XSTOP)return{p:E-s*HS_K*R,lab:`고정 손절 ${HS_K}R`};const mm=a.ma180&&a.ma180[n],p=T&&T.d===dir?T.st:mm!=null?mm*(1-s*DAY_BUF):null;return ok(p)?{p,lab:`${DAY_N}선 ${dir==='up'?'−':'+'}${+(DAY_BUF*100).toFixed(2)}% · 15분 종가 기준`}:{p:E-s*R,lab:'1R'}}
    if(k==='bo')return{p:E-s*BO_SL*R,lab:`돌파 롱 손절 ${BO_SL}R`};
    if(k==='vb')return{p:E-s*R,lab:'변동성 돌파 손절'};
    const p=T&&T.d===dir?T.st:SW_BOTH?null:m;return ok(p)?{p,lab:`${SW_MA}일선 · 일봉 종가 기준`}:{p:E-s*R,lab:swExitOf(dir)==='tx'?'1R (숏은 규칙 손절선이 없고 트릭스 롱 신호에 정리)':SW_BOTH?'1R (규칙 손절선은 트릭스가 반대로 돈 뒤부터)':`1R (${SW_MA}일선이 반대쪽이라 규칙 손절선은 아직 없음)`}};
  const lab=k==='180'?`${DAY_N}선 단타`:k==='bo'?`${BO_D}일 돌파 롱`:k==='vb'?'변동성 돌파':'스윙';
  return{T,k,lab,en,r,d,stOf,key:symbol+'|'+dayOn+'|'+(T?T.t+k:'-')};
}
// 계산기는 시드·진입 수량·진입가로 손절가·배율을 냄 (stop). size = 수량을 아직 안 정했을 때 위험 %로 수량 계산 + 알람 물량 설정. 열 때마다 stop으로 시작
let cModeV='stop';
// 수량은 코인 단위라 종목마다 따로 기억
let cQtyV={},cQtySym='';try{cQtyV=JSON.parse(localStorage.getItem('btcCalcQty')||'{}')||{}}catch(e){}
// 손절가 = 손실이 시드의 pct%가 되는 가격. 배율: min = 시드 전부를 증거금으로 쓸 때 필요한 최소 정수 배율, max = 청산이 손절보다 먼저 오지 않는 최대 정수 배율(유지증거금 0.5% 가정, 125배까지)
const LEV_MAX=125,LIQ_M=0.005;
function stopLev(seed,qty,en,pct,up){const pos=qty*en,loss=seed*pct/100,sd=loss/pos,eff=pos/seed;
  return{pos,loss,sd,eff,st:en*(1+(up?-1:1)*sd),min:Math.max(1,Math.ceil(eff-1e-9)),max:Math.min(LEV_MAX,Math.floor(1/(sd+LIQ_M)+1e-9))}}
function calcModeUI(){const q=cModeV==='stop';$('calcCard').classList.toggle('byqty',q);
  $('cMode').textContent=q?'수량을 안 정했을 때 · 위험 %로 수량 구하기':'‹ 시드·수량·진입가 입력으로 돌아가기';
  ['cR','cSt','cLev','cPct'].forEach(id=>{$(id).closest('.crow').hidden=q});$('cQtyRow').hidden=$('cLossRow').hidden=!q;$('cReset').hidden=q;$('cNow').setAttribute('aria-pressed',q&&!cMan.cEn);
  if(cQtySym!==symbol){cQtySym=symbol;$('cQty').value=cQtyV[symbol]||'';$('cQtyU').textContent=base()}}
function calcStop(S){
  const out=$('cOut'),up=cDirV==='up',en=cNum('cEn'),seed=cNum('cSeed'),qty=cNum('cQty'),p=cNum('cLoss'),row=(a,b)=>`<div class="row"><span>${a}</span><span>${b}</span></div>`,cm=base();
  $('cSrc').textContent=cMan.cEn?'직접 넣은 진입가로 계산해요. 현재가를 누르면 차트 가격으로 돌아가요.':'진입가는 차트의 현재가를 따라가요. 직접 넣으면 그 값으로 계산해요.';
  $('cQtySub').textContent=en>0&&qty>0?`= ${cU(qty*en)} USDT`:'코인 개수';$('cLossSub').textContent='시드의 %'+(seed>0&&p>0?` = ${cU(seed*p/100)} USDT`:'');$('cNote').textContent='';
  if(!(en>0&&seed>0&&qty>0&&p>0)){out.innerHTML=row('결과',!(qty>0)?'진입 수량을 넣어 주세요':'시드 · 진입가 · 잃을 돈을 넣어 주세요');return}
  const X=stopLev(seed,qty,en,p,up),c=(v,t)=>`<span style="color:var(--${v})">${t}</span>`,far=X.sd>=0.99,over=X.min>LEV_MAX,bad=!far&&X.max<X.min;
  let h=row('손절가',far?'<b>필요 없음</b><small>수량이 적어서 가격이 99% 반대로 가도 정한 손실보다 적어요</small>':`<b>${fmt(X.st)}</b><small>진입가 ${up?'−':'+'}${(X.sd*100).toFixed(2)}%</small>`)
    +row('배율',over?c('dn',`${cU(X.eff)}배 필요`)+`<small>거래소 최대(보통 ${LEV_MAX}배)를 넘어요. 수량을 줄여 주세요</small>`:`<b>${X.min}배</b><small>${X.eff<1?'시드 안에서 들어갈 수 있어요':`최소 배율 (시드의 ${+X.eff.toFixed(2)}배 물량)`}</small>`)
    +row('손절되면 잃는 돈',far?`최대 ${cU(X.pos*0.99)} USDT`:c('dn',`${cU(X.loss)} USDT`)+`<small>시드의 ${+p.toFixed(2)}%</small>`);
  if(!over){const liqD=1/X.min-LIQ_M;
    h+=row(`증거금 (${X.min}배)`,`${cU(X.pos/X.min)} USDT<small>시드의 ${Math.round(X.pos/X.min/seed*100)}%</small>`);
    if(!far)h+=row('올려도 되는 배율',bad?c('dn','없음')+'<small>손절 전에 청산돼요. 수량이나 잃을 돈을 줄여 주세요</small>':`${X.max}배까지<small>더 높이면 손절 전에 청산될 수 있어요</small>`);
    if(X.min>1)h+=row('청산가 (대략)',fmt(en*(1+(up?-1:1)*liqD))+`<small>${X.min}배 격리 기준</small>`)}
  const rr=X.sd/(S.r/S.en);
  if(!far&&rr<1)h+=row('손절 폭',c('warn',`좁은 편 · ${rr.toFixed(2)}R`)+`<small>지금 1R은 ${(S.r/S.en*100).toFixed(2)}%예요. 평소 흔들림에도 손절될 수 있어요</small>`).replace('"row"','"row wide"');
  out.innerHTML=h;
  $('cNote').textContent=`손절가는 손실이 시드의 ${+p.toFixed(2)}%가 되는 가격이에요. 배율은 시드를 전부 증거금으로 쓸 때 필요한 최소 정수 배율이고, 배율을 바꿔도 수량이 같으면 손절가와 잃는 돈은 그대로예요. 청산가는 유지증거금 ${LIQ_M*100}%로 어림한 값이라 거래소와 조금 달라요. 수수료(왕복 0.1%)는 빼지 않은 금액이에요. ${cm} 수량은 종목마다 따로 기억해요.`;
}
function calc(){
  if(!$('calcCard'))return;calcModeUI();const S=calcSrc(),out=$('cOut');
  if(!S){$('cSrc').textContent='시세를 불러오면 지금 가격으로 채워져요.';out.replaceChildren();$('cNote').textContent='';return}
  if(S.key!==cKey){cKey=S.key;['cEn','cR','cSt','dir'].forEach(k=>delete cMan[k])}
  if(!cMan.dir)cDirV=S.d;
  $('cDir').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.d===cDirV));
  if(cModeV==='stop'){cPut('cEn',bars[bars.length-1].c,PD);return calcStop(S)}
  cPut('cEn',S.en,PD);cPut('cR',S.r/S.en*100,3);
  const up=cDirV==='up',s=up?1:-1,en=cNum('cEn'),rp=cNum('cR')/100,sa=en>0&&rp>0?S.stOf(cDirV,en,en*rp):null;
  if(sa)cPut('cSt',sa.p,PD);
  $('cSrc').textContent=(S.T?`지금 ${S.T.d==='up'?'롱':'숏'} 신호 (${S.lab}, ${fmtT(S.T.t)} 진입) 기준이에요.`:`확정 신호가 없어서 지금 가격과 지금 ${dayOn?'15분봉':'일봉'} ATR로 채웠어요 (${S.lab} 기준).`)+(cMan.cEn||cMan.cR||cMan.cSt||cMan.dir?' 고친 칸은 그 값으로 계산해요.':'');
  $('cRSub').textContent=(dayOn?'15분봉 ATR×1.5':`${SW_MA}일선 거리와 일봉 ATR×1.5 중 큰 쪽`)+(en>0&&rp>0?` = ${fmt(en*rp)} USDT`:'');
  $('cStSub').textContent=cMan.cSt?'직접 입력':sa?sa.lab:'';
  const acct=cNum('cSeed'),L=Math.max(1,cNum('cLev')||1),p=cNum('cPct'),st=cNum('cSt'),row=(a,b)=>`<div class="row"><span>${a}</span><span>${b}</span></div>`;
  if(!(en>0&&rp>0&&acct>0&&p>0)){out.innerHTML=row('결과','진입가 · 1R · 계좌 · 거는 돈을 넣어 주세요');$('cNote').textContent='';return}
  const kz=dayOn&&S.k==='bo'?BO_SZ/100:1,want=acct*p/100*kz/rp,cap=acct*L,pos=Math.min(want,cap),cut=want>cap,qty=pos/en,mar=pos/L,r1=pos*rp;
  const sd=isFinite(st)?(up?en-st:st-en)/en:NaN,liqD=1/L-0.005,liq=L>1?en*(1-s*liqD):null,cm=base();
  let h=row('진입 금액',`<b>${cU(pos)} USDT</b>`)+row('수량',`<b>${cQ(qty)} ${cm}</b>`)+row(`증거금 (${+L.toFixed(2)}배)`,`${cU(mar)} USDT<small>계좌의 ${Math.round(mar/acct*100)}%</small>`)
    +row('1R에서 잃는 돈',`${cU(r1)} USDT<small>계좌의 ${(r1/acct*100).toFixed(2)}%</small>`);
  if(!(sd>0))h+=row('손절가',`<span style="color:var(--dn)">진입가보다 ${up?'아래':'위'}에 있어야 해요</span>`);
  else h+=row('손절되면 잃는 돈',`<span style="color:var(--dn)">${cU(pos*sd)} USDT</span><small>${up?'−':'+'}${(sd*100).toFixed(2)}% · ${(sd/rp).toFixed(1)}R · 계좌의 ${(pos*sd/acct*100).toFixed(2)}%</small>`);
  h+=row('레버리지 상한',cut?`<span style="color:var(--warn)">걸림 · ${cU(cap)} USDT로 줄임</span><small>1R이 ${(p/100*kz/L*100).toFixed(2)}%보다 좁으면 줄여요</small>`:`안 걸림<small>최대 ${cU(cap)} USDT · 1R이 ${(p/100*kz/L*100).toFixed(2)}%보다 좁으면 줄여요</small>`);
  if(liq)h+=row('청산가 (대략)',(sd>0&&sd>=liqD?`<span style="color:var(--dn)">${fmt(liq)} · 손절가보다 먼저 청산돼요</span>`:fmt(liq)));
  out.innerHTML=h;
  const N=[`물량은 과거 데이터 분석과 같게 1R에서 계좌의 ${+p.toFixed(2)}%${kz<1?` × ${BO_SZ}%`:''}를 잃도록 정해요. 손절가가 1R보다 멀면 손절될 때 그만큼 더 잃어요.`];
  if(dayOn&&S.k==='180'&&R_XHOLD){const e=en-s*HOLD_E*en*rp,ed=HOLD_E*rp;N.push(`손절 보류가 켜져 있어서 DI가 반대로 넘기 전엔 고정 손절을 버티고 비상 손절 ${HOLD_E}R(${fmt(e)})에서 정리해요. 거기서 정리되면 ${cU(pos*ed)} USDT를 잃어요.`)}
  if(dayOn&&S.k==='180')N.push(`15분 종가가 ${DAY_N}선 ${up?'−':'+'}${+(DAY_BUF*100).toFixed(2)}% 밖으로 닫혀도 정리해요.`);
  if(kz<1)N.push(`${BO_D}일 돌파 롱은 단타 물량의 ${BO_SZ}%로 들어가요.`);
  if(!dayOn&&S.k==='sw')N.push(swExitOf(cDirV)==='tx'?'숏은 트릭스 롱 신호가 나오면 정리해요. 그 전에는 규칙에 손절이 없어서, 위 손절가는 1R로 계산한 참고값이에요.':SW_BOTH?`트릭스가 반대로 돌고 일봉 종가도 ${SW_MA}일선 반대쪽일 때만 정리해요. 그 전에는 규칙에 손절이 없어서, 위 손절가는 1R로 계산한 참고값이에요.`:`일봉 종가가 ${SW_MA}일선을 반대쪽으로 뚫거나 트릭스 반대 신호가 나오면 정리해요.`);
  N.push('수수료(왕복 0.1%)는 빼지 않은 금액이에요.');
  $('cNote').textContent=N.join(' ');
}
// 손절가·배율 화면이 열려 있고 진입가가 현재가를 따라갈 때만, 시세가 바뀌면 1초에 한 번까지 다시 계산
let cTick=0;
function calcSoon(){if(cTick||cModeV!=='stop'||cMan.cEn||$('pgCalc').hidden)return;cTick=setTimeout(()=>{cTick=0;calc()},1000)}
function calcInit(){
  calcAcct(false);
  ['cEn','cR','cSt'].forEach(id=>$(id).addEventListener('input',()=>{if(String($(id).value).trim())cMan[id]=1;else delete cMan[id];if(id!=='cSt'&&!String($('cSt').value).trim())delete cMan.cSt;calc()}));
  ['cSeed','cLev','cPct'].forEach(id=>$(id).addEventListener('input',()=>{calcSave();calc()}));
  ['cEn','cR','cSt','cSeed','cLev','cPct'].forEach(id=>$(id).addEventListener('blur',calc));
  $('cDir').addEventListener('click',e=>{const b=e.target.closest('button[data-d]');if(!b)return;cDirV=b.dataset.d;cMan.dir=1;delete cMan.cSt;calc()});
  $('cMode').addEventListener('click',()=>{cModeV=cModeV==='stop'?'size':'stop';calc();$('pgCalc').scrollTop=0});
  // 현재가: 손절가·배율에서는 다시 실시간으로 따라가고, 진입 물량에서는 신호 진입가 대신 지금 가격을 넣음
  $('cNow').addEventListener('click',e=>{e.preventDefault();if(!bars.length)return;$('cEn').value=String(+bars[bars.length-1].c.toFixed(PD));if(cModeV==='stop')delete cMan.cEn;else cMan.cEn=1;delete cMan.cSt;calc()});
  // 잃을 돈 %는 알람 물량에 쓰는 '1R에 거는 돈'과 따로 저장 (여기서 바꿔 봐도 알람 물량은 그대로). 처음엔 그 값으로 시작
  {let v=null;try{v=localStorage.getItem('btcCalcLoss')}catch(e){}$('cLoss').value=v||$('cPct').value}
  $('cLoss').addEventListener('input',()=>{try{localStorage.setItem('btcCalcLoss',$('cLoss').value)}catch(e){}calc()});
  $('cQty').addEventListener('input',()=>{cQtyV[symbol]=$('cQty').value;try{localStorage.setItem('btcCalcQty',JSON.stringify(cQtyV))}catch(e){}calc()});
  $('cReset').addEventListener('click',()=>{['cEn','cR','cSt','dir'].forEach(k=>delete cMan[k]);calcAcct(true);calcSave();calc()});
  calc();
}
function placeCd(txt){
  const cd=$('cd'),last=bars[bars.length-1];
  if(!chart||!last){cd.hidden=true;return}
  const y=candle.priceToCoordinate(last.c),w=chart.priceScale('right').width(),H=$('chart').clientHeight;
  if(y==null||y<0||y>H-40||!w){cd.hidden=true;return}
  if(txt)cd.textContent=txt;cd.style.top=(y+11)+'px';cd.style.width=w+'px';cd.hidden=false;
}
function tick(){
  const H=ivSec(interval)*1e3,now=Date.now(),last=bars[bars.length-1];let next=last?(bEnd(last.t)-KST)*1000:0;
  if(!(next>now))next=Math.ceil((now+1)/H)*H;const left=next-now;
  const d=new Date(next),p=n=>String(n).padStart(2,'0'),hm=x=>`${p(x.getHours())}:${p(x.getMinutes())}`;
  const dd=Math.floor(left/86400e3),hh=Math.floor(left%86400e3/3600e3),mm=Math.floor(left%3600e3/60e3),ss=Math.floor(left%60e3/1e3);
  $('close').innerHTML='';const b=document.createElement('b');
  b.textContent=(left>=86400e3?`${d.getMonth()+1}/${d.getDate()} `:'')+hm(d);
  $('close').append(`이번 ${ivNm(interval)}봉 마감 `,b,` · ${dd?dd+'일 ':''}${dd||hh?hh+'시간 ':''}${p(mm)}분 ${p(ss)}초 남음`);
  if(!sameIv()){const S=ivSec(modeIv())*1e3,sn=new Date(Math.ceil((now+1)/S)*S),e=document.createElement('b');e.textContent=hm(sn);$('close').append(` · ${dayOn?'단타 15분':'스윙 일봉'} 신호 봉 마감 `,e)}
  placeCd(`${dd?dd+'일 ':''}${p(hh)}:${p(mm)}:${p(ss)}`);
}
function render(){
  taSoon();mwPaint={};mwKey=symbol+interval;mwLayout();mwHot=mwCalc();
  const sb=SB(),closed=sb.slice(0,-1);
  if(closed.length<80){candle.setData(bars.map(mwRow));ohlcMain();return}
  const a=dayOn?dayAnalyse(closed):analyse(closed);lastAn=a;try{jnSync(a)}catch(e){}
  try{const lt=a.trades.length?a.trades[a.trades.length-1].t:0;if(closed.length&&closed[closed.length-1].t-lt<3*86400)ssQueue(symbol,dayOn)}catch(e){} // 최근 3일 안에 신호가 있으면 과거 성적 준비
  $('prule').textContent=ruleOf();
  {const ax=$('rAdx'),v=a.adx;ax.textContent=v==null?'—':v.toFixed(1)+(dayOn?v>=adxMinNow()?' · 충분 (신호 대기)':' · 약함 (진입 안 함)':'');
   const nt=$('rNext');nt.replaceChildren();if(!a.next.length)nt.textContent='—';a.next.forEach(N=>{const d=document.createElement('div');d.style.color=N.d==='up'?'#00e5ff':'#c13cff';const nm=N.lab||(N.d==='up'?'롱':'숏')+(N.re?' 재진입':'');d.textContent=N.p==null&&N.lab?N.lab:N.p==null?`${nm} · 새 ${N.d==='up'?'고점':'저점'}이 생긴 뒤`:`${nm} · 종가 ${fmt(N.p)} ${N.d==='up'?'위':'아래'}`;nt.append(d)});ax.style.color=!dayOn?'':v>=20?'var(--up)':'var(--warn)'}
  // 진입이 실제로 일어난 봉만 색칠(상승 진입 하늘색, 하락 진입 보라색), 나머지는 회색
  const paint={};a.trades.forEach(x=>{const k=dispOf(x.t);if(k!=null)paint[k]=x.d==='up'?'#00e5ff':'#c13cff'});
  // 차트 봉마다 그 봉이 끝날 때까지 마감된 마지막 신호 봉 (차트 시간대 = 모드 봉이면 자기 자신)
  const SS=ivSec(modeIv()),ki=bars.map(b=>leT(sb,bEnd(b.t)-SS)),kt=ki.map(j=>j>=0?sb[j].t:null);
  mwPaint=paint;candle.setData(bars.map(mwRow));
  ohlcMain();
  // 스윙 이평선(SW_MA)은 신호·청산 계산에만 쓰고 안 그림. 그 선을 따라가는 손절선도 마찬가지 (선은 보조지표에서 켠 것만)
  {const M=dayOn?a.ma180:null;d180S.applyOptions({title:`${DAY_N}선`});d180S.setData(M?bars.map((b,i)=>M[ki[i]]==null?{time:b.t}:{time:b.t,value:M[ki[i]]}):[])}
  adxDraw();scpDraw(true);
  lastA=a;markDraw();nowCard(a,closed);posScore(closed);ciLoad();mktDraw();
  const sv=new Map(),ev=new Map(),first=new Set();
  a.trades.forEach(x=>{const end=x.xt||Infinity,ft=dispOf(x.t);if(ft!=null)first.add(ft);bars.forEach((b,i)=>{const k=kt[i];if(k!=null&&k>=x.t&&k<=end&&(k<end||!x.xt||!a.trades.some(y=>y.t===end))){const q=!dayOn?null:x.stl&&x.stl[k]!=null?x.stl[k]:x.st;if(q!=null)sv.set(b.t,q);ev.set(b.t,x.en)}})});
  // 선 시리즈는 빈 칸을 건너뛰고 다음 점과 이어 그리므로, 다음 거래 시작 점으로 이어지는 구간은 투명하게 (대각선 방지)
  const seg=m=>{const out=bars.map(b=>m.has(b.t)?{time:b.t,value:m.get(b.t)}:{time:b.t});let nextFirst=false;
    for(let i=out.length-1;i>=0;i--){const o=out[i];if(o.value===undefined)continue;if(nextFirst)o.color='rgba(0,0,0,0)';nextFirst=first.has(o.time)}return out};
  stopS.setData(seg(sv));entS.setData(seg(ev));
  const cm=ma200(bars),cv=vwapDaily(bars);
  {const sm=myCalc({tf:'1d',kind:'S',n:200},bars);maS.setData(bars.map((b,i)=>sm[i]==null?{time:b.t}:{time:b.t,value:sm[i]}))} // 화면용은 부드럽게, 신호·카드 값은 마감 일봉 기준 그대로
  myDraw();mpDraw();mpLoad();
  vwS.setData(bars.map((b,i)=>{const o={time:b.t,value:cv[i]},nx=bars[i+1];if(nx&&dayOf(nx.t)!==dayOf(b.t))o.color='rgba(0,0,0,0)';return o}));
  {const n=bars.length-1,lp=bars[n].c,ma=cm[n],vv=cv[n],pct=x=>{const d=(lp-x)/x*100;return ` (${d>=0?'+':''}${d.toFixed(2)}%)`};
   $('rMa').textContent=ma==null?'데이터 부족':fmt(ma)+pct(ma);$('rVw').textContent=fmt(vv)+pct(vv);
   const up=ma!=null&&lp>ma&&lp>vv,dn=ma!=null&&lp<ma&&lp<vv,rp=$('rPos');
   const mid=ma!=null&&!up&&!dn,mu=mid&&vv>ma;rp.textContent=ma==null?'200일선 데이터 부족':up?'둘 다 위 · 롱이 순방향':dn?'둘 다 아래 · 숏이 순방향':mu?'사이 · VWAP이 위라 롱이 순방향':'사이 · VWAP이 아래라 숏이 순방향';rp.style.color=up||mu?'var(--up)':'var(--dn)';if(ma==null)rp.style.color='var(--mute)';}
  plines.forEach(p=>candle.removePriceLine(p));plines=[];
  const T=a.cur,live=T&&!T.res,pc=x=>{const d=(x-T.en)/T.en*100;return ` (${d>=0?'+':''}${d.toFixed(2)}%)`};
  {const sl=dayOn&&!!live&&T.st!=null;stopS.applyOptions({lastValueVisible:sl,title:sl?'손절':''})};entS.applyOptions({lastValueVisible:!!live,title:live?'진입':''});
  const pl=$('plan');
  if(T){pl.textContent=(T.d==='up'?'롱 (매수)':'숏 (매도)')+' · '+fmtT(T.t);pl.style.color=T.d==='up'?'#00e5ff':'#c13cff';
    const pa=$('pal');pa.textContent=T.side+' (위험 1배)';pa.style.color=T.al?'var(--up)':T.side==='역방향'?'var(--warn)':'var(--mute)';$('pen').textContent=fmt(T.en);$('pst').textContent=!dayOn?(T.st==null&&swExitOf(T.d)==='tx'?'없음 · 트릭스 롱 신호에 정리':T.st==null?`${SW_BOTH?'트릭스가 반대로 돈 뒤부터 '+SW_MA+'일선':SW_MA+'일선을 넘은 뒤부터'} (지금 ${fmt(a.sw.ma[a.sw.ma.length-1])})`:`${SW_MA}일선 ${fmt(T.st)}${pc(T.st)}${T.res?'':' · 일봉 종가 이탈 시'}`):(DAY_N+'선 '+(T.d==='up'?'−':'+')+(+(DAY_BUF*100).toFixed(2))+'% ')+fmt(T.st)+pc(T.st)+(!T.res?' · 종가 이탈 시':'');$('pres').textContent=T.res?T.res+(T.why?' ('+T.why+')':''):'진행 중';}
  else{pl.textContent='확정 신호 대기';pl.style.color='var(--mute)';['pal','pen','pst','pres'].forEach(id=>$(id).textContent='—')}
  vpReq&&vpReq();vpSchedule();
  plan=T||null;calc();
  sigCard();sigLoad();
  const done=a.trades.filter(x=>x.res),win=done.filter(x=>rOf(x)>0).length,sumR=done.reduce((q,x)=>q+rOf(x),0);
  $('pstat').textContent=done.length?`${done.length}번 중 이익 ${win} · 손실 ${done.length-win} · ${sumR>=0?'+':''}${sumR.toFixed(1)}R`:'—';
  const s=$('state');s.textContent=a.state==null?'자료 부족':a.state==='up'?'상승 추세':'하락 추세';s.style.color=a.state==null?'var(--mute)':a.state==='up'?'var(--up)':'var(--dn)';
  sigLog(a,closed);
  try{vfChip()}catch(e){}
}

// ── 지금 상황 분석: 마감된 봉 기준으로 추세·필터·돌파 힘·보유 중 거래 상태를 한눈에 (봉이 닫힐 때마다 갱신) ──
// 기준은 BTC 2019.09~ 백테스트에서 찾은 것: 약한 돌파(A 패턴)는 DI 차이·거래량·180선 거리가 모두 작았고,
// 손절 거래는 진입 4시간 뒤에도 손실인 경우가 많았음(손절 68%, 수익 19%). 단타 숏은 7년 합계가 거의 0R.
// 최근 신호: 줄을 누르면 그 신호 봉 기준으로 '지금 상황 분석'처럼 자세히 (추세 위치 · 돌파 힘 · 그 뒤 흐름). 연 신호는 다시 그려도 열린 채로
const sigOpen=new Set();let sigCtx=null;
function sigLog(a,B){sigCtx={a,B,S:null};const L=a.log.slice(-12).reverse(),ul=$('log');
  $('logMore')&&($('logMore').hidden=L.length<=8||!ul.classList.contains('short'));ul.replaceChildren();
  if(!L.length){ul.innerHTML='<li><span></span><span style="color:var(--mute)">이 구간엔 신호 없음</span><span></span></li>';return}
  L.forEach(x=>{const li=document.createElement('li'),k=x.t+'|'+x.d+'|'+(x.cf?1:0)+'|'+x.why;li.className='sigli';li.dataset.k=k;
    const col=x.cf?'#0ecb81':x.tx?'#ffd54a':x.ok?(x.d==='up'?'#00e5ff':'#c13cff'):'#6b7480',tg=document.createElement('span');tg.className='tag';tg.style.background=col;tg.style.color='#0b0e11';
    tg.textContent=x.tx?`● 트릭스 ${x.d==='up'?'롱':'숏'}`:x.cf?(x.d==='up'?'● 롱 확정':'● 숏 확정'):(x.d==='up'?'▲ 롱':'▼ 숏')+(x.ok?'':' 패스');
    const m=document.createElement('span');m.textContent=`${fmtT(x.t)} · ${x.why}`;const p=document.createElement('span');p.className='sigp';p.textContent=fmt(x.p);
    const ar=document.createElement('i');ar.className='sigar';ar.textContent=sigOpen.has(k)?'▾':'▸';p.append(ar);li.append(tg,m,p);
    if(sigOpen.has(k))li.append(sigDetail(x));ul.append(li)})}
function sigSeries(){const c=sigCtx;if(c.S)return c.S;const B=c.B,cl=B.map(b=>b.c),N=dayOn?DAY_N:SW_MA;
  c.S={D:adxDi(B,ADX_N,ADX_S),atr:ema(B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-cl[i-1]),Math.abs(b.l-cl[i-1])):b.h-b.l),27),ma:smaFast(cl,N),N};return c.S}
function sigDetail(x){const box=document.createElement('div');box.className='sigd';const {a,B}=sigCtx,i=B.findIndex(b=>b.t===x.t);
  if(i<30){box.textContent='이 신호 봉의 데이터가 모자라요.';return box}
  const {D,atr,ma,N}=sigSeries(),n=B.length-1,lp=B[i].c,at=atr[i],m=ma[i],mOld=ma[Math.max(0,i-16)],ad=D.ad[i],adP=D.ad[Math.max(0,i-8)],pd=D.p[i],md=D.q[i];
  const fs=x.d==='up'?1:-1,C={up:'var(--up)',dn:'var(--dn)',w:'var(--warn)',m:'var(--mute)'},pct=v=>(v>=0?'+':'')+v.toFixed(2)+'%';
  const T=x.tx?null:a.trades.find(q=>q.t===x.t&&q.d===x.d)||(x.cf?a.trades.find(q=>q.cf===x.t&&q.d===x.d):null);
  const G=[];let cur;const grp=t=>{cur=[];G.push([t,cur])};
  const row=(k,v,col,sub)=>{const r=document.createElement('div');r.className='row';const s1=document.createElement('span'),s2=document.createElement('span');s1.textContent=k;
    if(sub){const sm=document.createElement('small');sm.textContent=sub;s1.append(sm)}s2.textContent=v;if(col)s2.style.color=col;r.append(s1,s2);cur.push(r)};
  let va=0;for(let j=Math.max(0,i-20);j<i;j++)va+=B[j].v;va/=Math.min(20,i)||1;const vr=va?B[i].v/va:0;
  // 신호
  grp('신호');
  row('종류',x.why,x.ok||x.tx?'':C.m);
  row('신호 봉 종가',fmt(x.p));
  if(T){const r0=T.r0||Math.abs(T.en-T.st);row('진입가',fmt(T.en)+(T.sc!=null?(T.full?' · 확정 진입':' · 선진입'):''));
    row('손절가',T.st==null?(swExitOf(T.d)==='tx'?'없음 · 트릭스 롱 신호에 정리':SW_BOTH?`트릭스가 반대로 돈 뒤부터 ${SW_MA}일선`:`${SW_MA}일선을 넘은 뒤부터`):`${fmt(T.st)} (${pct((T.st-T.en)/T.en*100)})`,'',`1R = ${fmt(r0)} (${(r0/T.en*100).toFixed(2)}%)`)}
  else if(x.tx){const nx=a.log.find(q=>q.tx&&q.t>x.t),en=a.trades.find(q=>q.t>=x.t&&(!nx||q.t<nx.t));row('진입',en?`${fmtT(en.t)} · ${fmt(en.en)}`:nx?`없음 (다음 트릭스 신호까지 진입 조건이 안 맞음)`:`기다리는 중 · ${swCondTxt()}`,en?'':C.m)}
  else if(!x.ok)row('진입','안 함 (필터에 걸림)',C.m);
  // 같은 종류 신호의 과거 성적 (신호 성공 확률)
  if(T){const G=ssGet(symbol,dayOn,T);grp(G?`과거 성적 · ${G.name}`:'과거 성적 (같은 종류 신호)');
    if(!G){row('계산 중','이 종목 전체 기간으로 계산하고 있어요',C.m);ssQueue(symbol,dayOn)}
    else if(!G.o||!G.o.n)row('같은 신호','과거에 없음',C.m);
    else{const o=G.o,av=o.r/o.n,f=v=>fmtD(v);
      row('표본',`${o.n}회${o.n<SS_MIN?' · 적어서 참고만':''}`,o.n<SS_MIN?C.w:'',`${f(G.S.from)} ~ ${f(G.S.to)}`);
      row('승률 (이익으로 끝남)',`${ssPct(o.w,o.n)}% · ${o.w}승 ${o.n-o.w}패`,'','추세 전략이라 승률보다 평균 R이 중요');
      row('평균 결과 (기대값)',`${fS(av,2,'R')} · 합계 ${fS(o.r,1,'R')}`,av>0?C.up:C.dn,'수수료 반영 · 1R = 처음 손절 폭');
      if(o.n2)row('2025년 이후',`${o.n2}회 · 승률 ${ssPct(o.w2,o.n2)}% · 평균 ${fS(o.r2/o.n2,2,'R')}`,o.r2>0?C.up:C.dn);
      row('가장 좋음 / 나쁨',`${fS(o.best,1,'R')} / ${fS(o.worst,1,'R')}`);
      row('최장 연속 손실',`${o.mr}번`,o.mr>=10?C.w:'');
      if(G.stale){row('설정','분석 뒤에 바뀌었거나 오래돼서 다시 계산 중',C.w);ssQueue(symbol,dayOn)}}}
  // 추세 위치
  grp('추세 위치 (신호 봉 기준)');
  if(m!=null&&at){const dA=(lp-m)/at,sl=mOld?(m-mOld)/mOld*100:0;row(dayOn?`${N}선 위치`:`${N}일선 위치`,`${lp>=m?'위':'아래'} ${Math.abs(dA).toFixed(1)}ATR · 선 ${sl>0.02?'오르는 중':sl<-0.02?'내리는 중':'평평'}`,lp>=m?C.up:C.dn)}
  if(dayOn){const MD=maDNow(),dd=daily.filter(b=>b.t+86400<=x.t).map(b=>b.c);if(dd.length>=MD){const m30=dd.slice(-MD).reduce((p,q)=>p+q,0)/MD,g=(lp-m30)/m30;
    row(`일봉 ${MD}일선`,`${g>=0?'위':'아래'} ${Math.abs(g*100).toFixed(1)}%`,g>=0?C.up:C.dn)}}
  if(ad!=null)row('추세 힘 (ADX)',`${ad.toFixed(1)} · ${ad>=adxMinNow()?'충분':'약함'} · ${adP!=null&&ad>adP+0.5?'커지는 중':adP!=null&&ad<adP-0.5?'줄어드는 중':'그대로'}`,ad>=adxMinNow()?'':C.w,`기준 ${adxMinNow()}`);
  // 돌파 힘 (단타)
  let weak=0;const why=[];
  if(!dayOn){const X=a.sw;grp('트릭스 (일봉)');row(`트릭스 (${SW_N}) / 시그널 (${SW_G})`,`${X.tx[i].toFixed(2)} / ${X.sg[i].toFixed(2)}`,X.tx[i]>X.sg[i]?C.up:C.dn)}
  else{grp('돌파 힘 (DI·거래량)');
  if(pd!=null&&md!=null){row('+DI / −DI',`${pd.toFixed(1)} / ${md.toFixed(1)} · ${pd>=md?'매수':'매도'} 쪽이 ${Math.abs(pd-md).toFixed(1)} 앞섬`,pd>=md?C.up:C.dn);if((pd-md)*fs<5){weak++;why.push('DI 차이 작음')}}
  row('거래량',`20봉 평균의 ${vr.toFixed(1)}배`,vr<1.2?C.m:'');if(vr<1.2){weak++;why.push('거래량 적음')}
  if(m!=null&&at&&(lp-m)*fs<1.1*at){weak++;why.push(`${N}선에 붙어 있음`)}
  row(`${x.d==='up'?'롱':'숏'} 쪽 돌파 힘`,weak>=2?`약함 · ${why.join(', ')}`:weak===1?`보통 · ${why.join(', ')}`:'강함',weak>=2?C.w:weak===1?'':C.up)}
  // 그 뒤 흐름
  grp('그 뒤 흐름');
  const hrs=h=>h<48?`${Math.floor(h)?Math.floor(h)+'시간':''}${h%1?' '+Math.round(h%1*60)+'분':''}`.trim()||'0분':(h/24).toFixed(1)+'일',bh=dayOn?0.25:24;
  if(T){const r0=T.r0||Math.abs(T.en-T.st),k=B.findIndex(b=>b.t===T.t),e=T.res&&T.xt?B.findIndex(b=>b.t>=T.xt):n,end=e<0?n:e;let mf=0,ma2=0;
    for(let j=k+1;j<=end;j++){const f=(T.d==='up'?B[j].h-T.en:T.en-B[j].l)/r0,g=(T.d==='up'?B[j].l-T.en:T.en-B[j].h)/r0;if(f>mf)mf=f;if(g<ma2)ma2=g}
    if(T.res){const r=rOf(T);row('결과',`${T.res}${T.why?' ('+T.why+')':''} · ${r>=0?'+':''}${r.toFixed(2)}R`,r>=0?C.up:C.dn,`청산 ${fmt(T.exit)} · ${fmtT(T.xt)}`)}
    else{const R=fs*(B[n].c-T.en)/r0;row('지금',`보유 중 · ${R>=0?'+':''}${R.toFixed(2)}R (${pct(fs*(B[n].c-T.en)/T.en*100)})`,R>=0?C.up:C.dn)}
    row('최대 수익 / 최대 손실',`+${mf.toFixed(1)}R / ${ma2.toFixed(1)}R`,'',`보유 ${hrs((end-k)*bh)}`)}
  else{const H=dayOn?16:6,e=Math.min(n,i+H);if(e>i){let hi=-1e9,lo=1e9;for(let j=i+1;j<=e;j++){hi=Math.max(hi,B[j].h);lo=Math.min(lo,B[j].l)}
      const up=fs*((x.d==='up'?hi:lo)-lp)/lp*100,dn=fs*((x.d==='up'?lo:hi)-lp)/lp*100;
      row(`${hrs((e-i)*bh)} 뒤`,`${pct(fs*(B[e].c-lp)/lp*100)} (신호 방향)`,(B[e].c-lp)*fs>=0?C.up:C.dn,'신호 봉 종가 기준');
      row('그 사이 최대 / 최소',`${pct(up)} / ${pct(dn)}`,'','신호 방향으로 가장 유리·불리했던 폭')}
    else row('아직','신호 뒤에 닫힌 봉이 없어요',C.m)}
  // 한 줄 요약
  const s=document.createElement('div');s.className='state sigsum';
  const res=T&&T.res?rOf(T):null;
  s.textContent=x.tx?`트릭스 ${x.d==='up'?'롱':'숏'} 신호`:x.cf?`${x.d==='up'?'롱':'숏'} 확정 · 선진입 포지션 그대로`:!x.ok?`패스 · ${x.d==='up'?'롱':'숏'} 진입 안 함`:`${x.d==='up'?'롱':'숏'} 진입${dayOn?` · 돌파 힘 ${weak>=2?'약함':weak===1?'보통':'강함'}`:''}${res!=null?` · ${res>=0?'+':''}${res.toFixed(1)}R`:T?' · 보유 중':''}`;
  s.style.color=x.tx?'#ffd54a':!x.ok?C.m:res!=null?(res>=0?C.up:C.dn):x.d==='up'?'#00e5ff':'#c13cff';box.append(s);
  G.forEach(([t,rows])=>{if(!rows.length)return;const h=document.createElement('div');h.className='sigh';h.textContent=t;box.append(h,...rows)});
  return box}
function sigInit(){$('log').addEventListener('click',e=>{if(e.target.closest('.sigd'))return;const li=e.target.closest('.sigli');if(!li||!sigCtx)return;const k=li.dataset.k;
  if(sigOpen.has(k)){sigOpen.delete(k);const d=li.querySelector('.sigd');d&&d.remove();li.querySelector('.sigar').textContent='▸';return}
  sigOpen.add(k);const x=sigCtx.a.log.find(q=>q.t+'|'+q.d+'|'+(q.cf?1:0)+'|'+q.why===k);if(!x)return;li.append(sigDetail(x));li.querySelector('.sigar').textContent='▾'})}
function nowCard(a,B){
  const box=$('nowRows'),sum=$('nowSum'),note=$('nowNote');if(!box||!sum)return;box.replaceChildren();
  const n=B.length-1;if(n<200){sum.textContent='데이터 부족';sum.style.color='var(--mute)';return}
  const c=B.map(b=>b.c),D=adxDi(B,ADX_N,ADX_S),ad=D.ad[n],adP=D.ad[Math.max(0,n-8)],pd=D.p[n],md=D.q[n];
  const atr=ema(B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-c[i-1]),Math.abs(b.l-c[i-1])):b.h-b.l),27)[n];
  const N=dayOn?DAY_N:SW_MA,ma=smaFast(c,N),m=ma[n],mOld=ma[Math.max(0,n-16)];
  let va=0;for(let i=n-20;i<n;i++)va+=B[i].v;va/=20;const vr=va?B[n].v/va:0;
  const MD=maDNow(),dc=daily.map(b=>b.c),m30=dc.length>=MD?dc.slice(-MD).reduce((x,y)=>x+y,0)/MD:null;
  const dev=DAY_DEV,lp=c[n];
  const dir=m==null?null:lp>=m?'up':'down',sg=dir==='up'?1:-1,T=a.cur&&!a.cur.res?a.cur:null,fd=T?T.d:dir,fs=fd==='up'?1:-1;
  const C={up:'var(--up)',dn:'var(--dn)',w:'var(--warn)',m:'var(--mute)'};
  const row=(k,v,col)=>{const r=document.createElement('div');r.className='row';const x=document.createElement('span'),y=document.createElement('span');x.textContent=k;x.style.whiteSpace='nowrap';y.textContent=v;y.style.whiteSpace='normal';y.style.textAlign='right';if(col)y.style.color=col;r.append(x,y);cur.push(r)};
  const G={a:[],b:[],c:[]};let cur=G.a; // 묶음: 추세 위치 · 추세 힘·돌파 · 보유 중 거래
  const pct=x=>(x>=0?'+':'')+x.toFixed(2)+'%';
  // 추세
  if(m!=null){const dA=(lp-m)/atr,sl=mOld?(m-mOld)/mOld*100:0;
    row(dayOn?`${N}선 위치`:`${N}일선 위치`,`${dir==='up'?'위':'아래'} ${Math.abs(dA).toFixed(1)}ATR · 선 ${sl>0.02?'오르는 중':sl<-0.02?'내리는 중':'평평'}`,dir==='up'?C.up:C.dn)}
  // 일봉 30일선 거리
  let farMa=false,wrongSide=false;
  if(maOnNow()&&m30){const d=(lp-m30)/m30;const re=dayOn&&fd?devRe(fd==='up'):0;farMa=dev>0&&Math.abs(d)>dev&&!(re>0&&Math.abs(d)>=re);wrongSide=dayOn&&fd&&!sideOk(d,fd==='up');
    row(`일봉 ${MD}일선`,`${d>=0?'위':'아래'} ${Math.abs(d*100).toFixed(1)}%${dev>0?(farMa?` · ${+(dev*100).toFixed(1)}% 넘게 멂, 진입 건너뜀${re>0?` (${+(re*100).toFixed(1)}%부터 다시 진입)`:''}`:re>0&&Math.abs(d)>=re?` · ${+(re*100).toFixed(1)}% 넘게 멂, 다시 진입 허용`:` · ${+(dev*100).toFixed(1)}% 이내`):''}`,farMa?C.w:d>=0?C.up:C.dn)}
  // ADX·DI
  cur=G.b;
  const adUp=ad!=null&&adP!=null&&ad>adP+0.5,adDn=ad!=null&&adP!=null&&ad<adP-0.5,spread=(pd-md)*fs;
  let weak=0;const why=[],X=a.sw;
  if(!dayOn){if(X.has){const q=X.crosses[X.crosses.length-1];row(`트릭스 (${SW_N}) / 시그널 (${SW_G})`,`${X.tx[n].toFixed(2)} / ${X.sg[n].toFixed(2)} · ${X.tx[n]>X.sg[n]?'시그널 위 (롱 쪽)':'시그널 아래 (숏 쪽)'}`,X.tx[n]>X.sg[n]?C.up:C.dn);if(q)row('마지막 트릭스 신호',`${q.d==='up'?'롱':'숏'} · ${fmtD(q.t)}`,q.d==='up'?C.up:C.dn)}
    else row('트릭스','일봉 자료가 모자라요',C.w)}
  else{row('+DI / −DI',`${pd.toFixed(1)} / ${md.toFixed(1)} · ${pd>=md?'매수':'매도'} 쪽이 ${Math.abs(pd-md).toFixed(1)} 앞섬`,pd>=md?C.up:C.dn);
  row('거래량',`20봉 평균의 ${vr.toFixed(1)}배`,vr<1.2?C.m:'');
  // 돌파 힘: 약한 돌파(A 패턴) 표시 3가지
  if(fd){if(spread<5){weak++;why.push('DI 차이 작음')}if(vr<1.2){weak++;why.push('거래량 적음')}if(m!=null&&(lp-m)*fs<1.1*atr){weak++;why.push(`${N}선에 붙어 있음`)}
    row(`${fd==='up'?'롱':'숏'} 쪽 돌파 힘`,weak>=2?`약함 · ${why.join(', ')} (바로 되돌림 패턴과 비슷)`:weak===1?`보통 · ${why.join(', ')}`:'강함',weak>=2?C.w:weak===1?'':C.up)}}
  // 보유 중 거래
  cur=G.c;let tip='';
  if(T){const r0=T.r0||Math.abs(T.en-T.st),R=(T.d==='up'?1:-1)*(lp-T.en)/r0,k=B.findIndex(b=>b.t===T.t),held=k>=0?n-k:0;
    let mf=0;for(let i=Math.max(k+1,0);i<=n;i++){const f=(T.d==='up'?B[i].h-T.en:T.en-B[i].l)/r0;if(f>mf)mf=f}
    const hrs=held*(dayOn?0.25:24);
    row('보유 중',`${T.d==='up'?'롱':'숏'} · ${R>=0?'+':''}${R.toFixed(2)}R (${pct((lp-T.en)/T.en*100)}) · ${hrs<48?(Math.floor(hrs)?Math.floor(hrs)+'시간':'')+(hrs%1?' '+Math.round(hrs%1*60)+'분':''):(hrs/24).toFixed(1)+'일'} · 최대 +${mf.toFixed(1)}R`,R>=0?C.up:C.dn);
    if(dayOn){
      if(held<=8&&mf<0.5&&R<0)tip='진입 직후 되돌림 중이에요. 손절 거래 중 가장 흔한 시작 모양이에요.';
      else if(held>=16&&R<0)tip='진입 4시간이 지났는데 손실이에요. 과거에 이런 거래는 손절로 끝난 비율이 높았어요(손절 68%, 수익 19%).';
      else if(mf>=1.5&&R<0.5)tip=`최대 +${mf.toFixed(1)}R까지 갔다가 많이 반납했어요. 손절의 43%가 이 모양이었지만, 큰 수익 거래도 중간에 흔들려서 규칙상 ${N}선 이탈까지 들고 가요.`;
      else if(R>=3)tip='수익이 크게 난 상태예요. 이 전략 수익의 대부분이 이런 거래에서 나와요.';
    }}
  // 한 줄 요약
  let txt,col;
  if(T){txt=`${T.d==='up'?'롱':'숏'} 보유 중`;col=T.d==='up'?'#00e5ff':'#c13cff'}
  else if(!dayOn){txt=!X.has?'일봉 자료가 모자라 신호 없음':X.wait?`트릭스 ${X.wait==='up'?'롱':'숏'} 신호 · 진입 조건이 맞길 기다리는 중 (${swCondTxt()})`:'포지션 없음 · 다음 트릭스 신호 기다리는 중';col=X.wait?C.w:C.m}
  else if(ad!=null&&ad<adxMinNow()){txt='추세 약함 · 쉬어갈 때';col=C.m}
  else if(farMa){txt=`${MD}일선에서 너무 멂 · 진입 건너뛸 구간`;col=C.w}
  else if(wrongSide){txt=`${MD}일선 반대쪽 · ${fd==='up'?'롱':'숏'} 신호 안 나옴`;col=C.m}
  else if(fd){txt=`${fd==='up'?'상승':'하락'} 쪽 · 돌파 힘 ${weak>=2?'약함':weak===1?'보통':'강함'}`;col=weak>=2?C.w:fd==='up'?C.up:C.dn}
  else{txt='—';col=C.m}
  sum.textContent=txt;sum.style.color=col;
  [['a','추세 위치'],['b',dayOn?'돌파 힘 (DI·거래량)':'트릭스 (일봉)'],['c','보유 중 거래']].forEach(([k,t])=>{if(G[k].length)box.append(foldSec('mk:'+k,t,G[k]))});
  if(!tip&&dayOn&&!T&&fd==='down')tip='단타 숏은 과거 7년 합계가 거의 0R이었어요(롱 +687R). 숏 신호는 더 조심해서 보세요.';
  if(!tip&&dayOn&&weak>=2&&!T)tip='지금 신호가 나오면 힘없는 돌파일 가능성이 있어요. 과거 이런 진입은 2시간 안에 되돌려진 경우가 많았어요.';
  note.textContent=tip;note.hidden=!tip;
}

// ── 종목 분석 > 포지션 분석: 롱/숏 점수 ──
// 여덟 가지를 롱 쪽(+)·숏 쪽(−)·애매(반씩)로 보고 무게만큼 나눔. 롱 + 숏 = 100. 진입 신호 조건과는 따로인 참고 점수
function posScore(B){const box=$('psRows'),sum=$('psSum');if(!box||!sum)return;box.replaceChildren();
  const bar=(l)=>{$('psL').textContent=l==null?'롱 —':`롱 ${l}`;$('psS').textContent=l==null?'숏 —':`숏 ${100-l}`;$('psBL').style.width=(l==null?0:l)+'%';$('psBS').style.width=(l==null?0:100-l)+'%'};
  const n=B.length-1;$('psSub').textContent='봉이 닫힐 때마다 갱신';$('psNote').hidden=!dayOn;
  if(n<220){sum.textContent='데이터 부족';sum.style.color='var(--mute)';bar(null);return}
  const c=B.map(b=>b.c),lp=c[n],N=dayOn?DAY_N:SW_MA,ma=smaFast(c,N),m=ma[n],mOld=ma[Math.max(0,n-16)];
  const D=adxDi(B,ADX_N,ADX_S),ad=D.ad[n],pd=D.p[n],md=D.q[n],tx=trixOf(c,TRIX_N)[n];
  const e12=ema(c,12),e26=ema(c,26),mc=e12.map((x,i)=>x-e26[i]),sg=ema(mc,9),rsi=mkRsi(c.slice(-400));
  const MD=maDNow(),dc=daily.map(b=>b.c),avg=k=>dc.length>=k?dc.slice(-k).reduce((x,y)=>x+y,0)/k:null,m30=avg(MD),m200=avg(200);
  const sgn=(x,eps=0)=>x>eps?1:x<-eps?-1:0,pct=x=>(x>=0?'+':'')+x.toFixed(2)+'%';
  const F=[];const f=(lab,w,s,val,sub)=>F.push({lab,w,s,val,sub});
  if(m!=null){f(dayOn?`${N}선 위치`:`${N}일선 위치`,20,sgn(lp-m),`${lp>=m?'위':'아래'} ${pct((lp-m)/m*100)}`,'기준선 위면 롱, 아래면 숏');
    const sl=mOld?(m-mOld)/mOld*100:0;f('기준선 기울기',10,sgn(sl,0.02),sl>0.02?'오르는 중':sl<-0.02?'내리는 중':'평평',`16봉 동안 ${pct(sl)}`)}
  if(dayOn&&m30!=null)f(`일봉 ${MD}일선`,15,sgn(lp-m30),`${lp>=m30?'위':'아래'} ${pct((lp-m30)/m30*100)}`,'중간 추세');
  if(m200!=null)f('200일선',10,sgn(lp-m200),`${lp>=m200?'위':'아래'} ${pct((lp-m200)/m200*100)}`,'큰 추세');
  if(pd!=null&&md!=null)f('+DI / −DI',15,sgn(pd-md,2),`${pd.toFixed(1)} / ${md.toFixed(1)}`,Math.abs(pd-md)<2?'차이 2 미만이라 애매':`${pd>=md?'매수':'매도'} 쪽이 ${Math.abs(pd-md).toFixed(1)} 앞섬`);
  if(!dayOn){const X=lastA&&lastA.sw;if(X&&X.has){const g=X.tx[n]-X.sg[n];f(`트릭스 (${SW_N}·${SW_G})`,25,sgn(g),`${X.tx[n].toFixed(2)} / ${X.sg[n].toFixed(2)}`,g>0?'시그널 위 · 스윙 신호가 롱 쪽':'시그널 아래 · 스윙 신호가 숏 쪽')}}
  else if(tx!=null)f(`TRIX (${TRIX_N})`,10,sgn(tx,0.05),tx.toFixed(2),tx>0.05?'오르는 쪽':tx<-0.05?'내리는 쪽':'0 근처라 애매');
  if(mc[n]!=null)f('MACD',10,sgn(mc[n]-sg[n]),mc[n]>=sg[n]?'시그널 위':'시그널 아래',`히스토그램 ${fmt(mc[n]-sg[n])}`);
  if(rsi!=null)f('RSI (14)',10,rsi>75||rsi<25?0:sgn(rsi-50,5),rsi.toFixed(1),rsi>75?'과열 · 롱 늦을 수 있어 애매':rsi<25?'과매도 · 숏 늦을 수 있어 애매':rsi>55?'매수 쪽 힘':rsi<45?'매도 쪽 힘':'45~55 애매');
  const W=F.reduce((a,x)=>a+x.w,0);if(!W){sum.textContent='데이터 부족';sum.style.color='var(--mute)';bar(null);return}
  const Lr=F.reduce((a,x)=>a+(x.s>0?x.w:x.s<0?0:x.w/2),0)/W*100,L=Math.round(Lr),S=100-L;bar(L);
  const weak=dayOn&&ad!=null&&ad<adxMinNow();
  let txt,col;if(L>=70){txt='롱 우세';col='#00e5ff'}else if(L>=58){txt='롱 약간 우세';col='#00e5ff'}else if(S>=70){txt='숏 우세';col='#c13cff'}else if(S>=58){txt='숏 약간 우세';col='#c13cff'}else{txt='중립 · 방향 애매';col='var(--mute)'}
  if(weak){txt+=' · 추세 약함';if(L<70&&S<70)col='var(--mute)'}
  sum.textContent=txt;sum.style.color=col;
  const C={up:'#00e5ff',dn:'#c13cff',m:'var(--mute)'};
  const rows=F.map(x=>{const r=document.createElement('div');r.className='row psrow';const a=document.createElement('span'),b=document.createElement('span');a.textContent=x.lab;a.style.whiteSpace='nowrap';
    const sm=document.createElement('small');sm.textContent=`${x.sub} · ${Math.round(x.w/W*100)}점`;a.append(sm);b.style.textAlign='right';b.textContent=x.val;
    const t=document.createElement('span');t.className='pt';const p=Math.round(x.w/W*100);t.textContent=x.s>0?`롱 +${p}`:x.s<0?`숏 +${p}`:`반반`;t.style.color=x.s>0?C.up:x.s<0?C.dn:C.m;b.append(t);r.append(a,b);return r});
  box.append(foldSec('ps:f','점수 내역',rows,`${F.length}가지`));
  const ex=[];const row=(k,v,col)=>{const r=document.createElement('div');r.className='row';const a=document.createElement('span'),b=document.createElement('span');a.textContent=k;b.textContent=v;b.style.textAlign='right';b.style.whiteSpace='normal';if(col)b.style.color=col;r.append(a,b);ex.push(r)};
  if(ad!=null)row('추세 힘 (ADX)',`${ad.toFixed(1)} · ${weak?`기준 ${adxMinNow()} 미만, 점수 믿음 낮음`:'충분'}`,weak?'var(--warn)':'');
  if(dayOn){const LV=liveAn(),A=LV&&LV.a&&LV.a.score;if(A){const k=A.L.length-1;if(A.L[k]!=null)row('180선 진입 점수 (지금 가격)',`롱 ${A.L[k]} · 숏 ${A.S[k]} (선진입 ${DAY_SC}점)`)}}
  {const T=lastA&&lastA.cur&&!lastA.cur.res?lastA.cur:null;row('지금 포지션',T?`${T.d==='up'?'롱':'숏'} 보유 중 (신호 기준)`:'없음',T?(T.d==='up'?C.up:C.dn):C.m)}
  if(ex.length)box.append(foldSec('ps:x','함께 볼 것',ex));
}

// ── 종목 분석 > 포지션 분석: 추세 유지 확률 ──
// 추세 = 20봉·50봉 지수이평 중 어느 쪽이 위인지. 확률 = 정한 기간 안에 두 선이 한 번도 안 뒤집힐 가능성
// BTC 2017~2022로 만든 식(로지스틱). BTC 2023~2026.12와 코인 7개에서 예상과 실제 차이가 대부분 5%p 안. 가격 방향은 못 맞혀서(46~51%) up 칸으로 같이 보여 줌
// w: 상수, 두 선 간격, 가격−20봉선, 간격 변화×10, ln(1+이어진 봉 수), ADX/10, 200봉선 거리/10, 간격², 간격×가격 거리, √간격 (거리는 모두 ATR 단위, 추세 쪽이 +)
// up: 확률 50% 미만 · 50~80% · 80% 이상일 때 그 기간 뒤 가격이 추세 쪽으로 더 가 있던 비율 (코인 7개)
const TK={'15m':{l:'15분',h:16,ht:'4시간',up:[50,49,47],w:[-1.142,.6467,.6156,.8183,-.1204,.1343,.1995,.143,-.3992,2.418]},
  '1h':{l:'1시간',h:24,ht:'24시간',up:[51,48,46],w:[-1.127,-.05392,.4122,.7531,-.1427,.06671,.5809,.1313,-.3456,2.328]},
  '4h':{l:'4시간',h:18,ht:'3일',up:[51,50,49],w:[-.8802,.2844,.5108,.8358,-.1668,.007462,.5868,.2519,-.4144,2.265]},
  '1d':{l:'일',h:7,ht:'7일',up:[48,50,50],w:[-1.221,1.736,1.067,1.379,.1865,-.08758,-.3033,.3356,-.03423,3.898]}};
let tkD=null,tkBusy='';
function tkProb(B,k){const n=B.length-1;if(n<260)return null;const c=B.map(b=>b.c),a=ema(c,20),z=ema(c,50),m=smaFast(c,200)[n],ad=adx(B,14)[n];
  let A=0;for(let i=0;i<=n;i++){const q=c[Math.max(0,i-1)],t=Math.max(B[i].h-B[i].l,Math.abs(B[i].h-q),Math.abs(B[i].l-q));A=i?A+(t-A)/14:t}
  if(!(A>0)||ad==null)return null;const s=a[n]>=z[n]?1:-1;let i=n;while(i>0&&(a[i-1]>=z[i-1]?1:-1)===s)i--;
  const g=(a[n]-z[n])/A*s,x=(c[n]-a[n])/A*s,d=((a[n]-z[n])-(a[n-1]-z[n-1]))/A*s*10,F=[1,g,x,d,Math.log1p(n-i),ad/10,s*(c[n]-m)/A/10,g*g,g*x,Math.sqrt(Math.max(g,0))];
  const p=1/(1+Math.exp(-TK[k].w.reduce((q,w,j)=>q+w*F[j],0)));return Number.isFinite(p)?{s,p,age:n-i}:null}
async function tkLoad(){const S=symbol,K=dayOn?['15m','1h','4h']:['1d','4h'],key=S+'|'+dayOn;if(tkBusy===key||(tkD&&tkD.key===key&&Date.now()-tkD.at<60000))return;tkBusy=key;
  try{const R=await Promise.all(K.map(k=>klinesOf(S,k,900).catch(()=>null))),now=Date.now();if(symbol+'|'+dayOn!==key)return;
    tkD={key,at:now,r:K.map((k,i)=>({k,err:!Array.isArray(R[i])||!R[i].length,v:Array.isArray(R[i])?tkProb(R[i].filter(q=>q[6]<now).map(toBar),k):null}))}}
  finally{if(tkBusy===key)tkBusy=''}tkDraw()}
function tkDraw(){const box=$('tkRows'),sum=$('tkSum');if(!box||$('pgTrend').hidden||$('pgTrend').dataset.pt!=='pos')return;tkLoad();
  $('tkSub').textContent=`${base()} · 닫힌 봉 기준`;const D=tkD&&tkD.key===symbol+'|'+dayOn?tkD:null;
  if(!D){sum.hidden=false;sum.textContent='계산 중…';sum.style.color='var(--mute)';box.replaceChildren();return}
  const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e},pc=p=>p>.95?'95% 이상':p<.05?'5% 이하':Math.round(p*100)+'%',nm=v=>v.s>0?'상승':'하락',col=v=>v.s>0?'var(--up)':'var(--dn)';
  sum.hidden=true;
  box.replaceChildren(...D.r.map(({k,v,err})=>{const T=TK[k],w=el('div','tkrow'),h=el('div','tkh'),b=el('b',null,`${T.l}봉 ${v?nm(v)+' 추세':''}`);h.append(b,el('span',null,v?`${T.ht} 동안 유지 ${pc(v.p)}`:err?'자료를 못 받음':'자료 부족'));w.append(h);if(!v)return w;b.style.color=col(v);
    const g=el('div','psbar'),i=el('i');i.style.width=Math.round(v.p*100)+'%';i.style.background=col(v);g.append(i);
    w.append(g,el('small',null,`${T.ht} 뒤 가격이 지금보다 ${v.s>0?'위':'아래'}일 확률은 ${T.up[v.p<.5?0:v.p<.8?1:2]}%`));return w}))}

// ── 종목 분석 > 종목 정보: 코인게코(안 되면 코인파프리카)의 기본 정보·시가총액·공급량·상장 거래소, 바이낸스 선물 시세, cryptocurrency.cv 뉴스 ──
// 시가총액·공급량은 기기에 30분, 뉴스는 10분 저장. 종목 분석이 열려 있을 때만 받음
const CG_ID={BTC:'bitcoin',ETH:'ethereum',SOL:'solana',XRP:'ripple',BNB:'binancecoin',DOGE:'dogecoin',ADA:'cardano',AVAX:'avalanche-2',LINK:'chainlink',TRX:'tron',DOT:'polkadot',LTC:'litecoin',BCH:'bitcoin-cash',SUI:'sui',TON:'the-open-network',PEPE:'pepe',SHIB:'shiba-inu',UNI:'uniswap',NEAR:'near',APT:'aptos',ARB:'arbitrum',OP:'optimism',ETC:'ethereum-classic',FIL:'filecoin',ATOM:'cosmos',XLM:'stellar',HBAR:'hedera-hashgraph',WIF:'dogwifcoin',BONK:'bonk',FLOKI:'floki',INJ:'injective-protocol',SEI:'sei-network',TIA:'celestia',AAVE:'aave',ENA:'ethena',ONDO:'ondo-finance',WLD:'worldcoin-wld',TAO:'bittensor',HYPE:'hyperliquid',RENDER:'render-token',FET:'fetch-ai',ICP:'internet-computer'};
const PP_ID={BTC:'btc-bitcoin',ETH:'eth-ethereum',SOL:'sol-solana',XRP:'xrp-xrp',BNB:'bnb-binance-coin',DOGE:'doge-dogecoin',ADA:'ada-cardano'};
let ciD=null,ciSym='',ciBusy=false,ciTk=null,ciNw=null,ciNwSym='',ciTkAt=0;
const ciBase=()=>base().replace(/^(1000000|100000|10000|1000|1M)(?=[A-Z])/,'');
const ciGet=(k,ms)=>{try{const o=JSON.parse(lsGet(k)||'null');return o&&Date.now()-o.at<ms?o.v:null}catch(e){return null}};
const ciPut=(k,v)=>{try{lsSet(k,JSON.stringify({at:Date.now(),v}))}catch(e){}};
const ciTxt=h=>{if(!h)return'';try{const d=new DOMParser().parseFromString(String(h).replace(/<br\s*\/?>/gi,'\n'),'text/html');return(d.body.textContent||'').replace(/\r/g,'').replace(/\n{3,}/g,'\n\n').trim()}catch(e){return''}};
const ciUrl=u=>typeof u==='string'&&/^https:\/\/[^\s]+$/i.test(u.trim())?u.trim():null;
async function ciCg(S){let id=CG_ID[S];
  if(!id){const q=await jGet(`https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(S)}`);if(!q||!Array.isArray(q.coins))return null;
    const c=q.coins.filter(x=>String(x.symbol).toUpperCase()===S).sort((a,b)=>(a.market_cap_rank||1e9)-(b.market_cap_rank||1e9))[0];if(!c)return null;id=c.id}
  const j=await jGet(`https://api.coingecko.com/api/v3/coins/${encodeURIComponent(id)}?localization=true&tickers=true&market_data=true&community_data=false&developer_data=false&sparkline=false`);if(!j||!j.market_data)return null;
  const M=j.market_data,u=o=>o&&typeof o.usd==='number'?o.usd:null,ex=new Map();
  (j.tickers||[]).forEach(t=>{const nm=t.market&&t.market.name;if(!nm)return;ex.set(nm,(ex.get(nm)||0)+((t.converted_volume&&t.converted_volume.usd)||0))});
  const L=j.links||{},home=(L.homepage||[]).map(ciUrl).find(Boolean),expl=(L.blockchain_site||[]).map(ciUrl).find(Boolean);
  return{src:'코인게코',id,name:j.name,ko:j.localization&&j.localization.ko&&j.localization.ko!==j.name?j.localization.ko:'',sym:String(j.symbol||S).toUpperCase(),rank:j.market_cap_rank||null,logo:ciUrl(j.image&&(j.image.small||j.image.thumb)),
    cats:(j.categories||[]).filter(Boolean).slice(0,5),start:j.genesis_date||null,algo:j.hashing_algorithm||null,desc:ciTxt((j.description&&(j.description.ko||j.description.en))||'').slice(0,3000),
    home,wp:ciUrl(L.whitepaper),expl,page:`https://www.coingecko.com/ko/coins/${id}`,
    mcap:u(M.market_cap),fdv:u(M.fully_diluted_valuation),vol:u(M.total_volume),tot:M.total_supply,max:M.max_supply,circ:M.circulating_supply,
    ch7:M.price_change_percentage_7d,ch30:M.price_change_percentage_30d,ch1y:M.price_change_percentage_1y,
    ath:u(M.ath),athP:u(M.ath_change_percentage),athD:M.ath_date&&M.ath_date.usd,atl:u(M.atl),atlD:M.atl_date&&M.atl_date.usd,
    ex:[...ex].sort((a,b)=>b[1]-a[1]).map(([n,v])=>({n,v})),exN:ex.size}}
async function ciPp(S){let id=PP_ID[S];
  if(!id){const q=await jGet(`https://api.coinpaprika.com/v1/search?q=${encodeURIComponent(S)}&c=currencies&limit=10`);const c=q&&Array.isArray(q.currencies)&&q.currencies.filter(x=>String(x.symbol).toUpperCase()===S).sort((a,b)=>(a.rank||1e9)-(b.rank||1e9))[0];if(!c)return null;id=c.id}
  const [co,tk,xs]=await Promise.all([jGet(`https://api.coinpaprika.com/v1/coins/${id}`),jGet(`https://api.coinpaprika.com/v1/tickers/${id}`),jGet(`https://api.coinpaprika.com/v1/coins/${id}/exchanges`)]);if(!co&&!tk)return null;
  const Q=tk&&tk.quotes&&tk.quotes.USD||{},ex=Array.isArray(xs)?xs.map(x=>({n:x.name,v:x.adjusted_volume_24h_share||0})).sort((a,b)=>b.v-a.v):[];
  return{src:'코인파프리카',id,name:(co&&co.name)||(tk&&tk.name)||S,ko:'',sym:S,rank:(tk&&tk.rank)||(co&&co.rank)||null,logo:null,cats:co&&Array.isArray(co.tags)?co.tags.map(t=>t.name).slice(0,5):[],
    start:co&&co.started_at?co.started_at.slice(0,10):null,algo:co&&co.hash_algorithm||null,desc:ciTxt(co&&co.description||'').slice(0,3000),
    home:co&&co.links&&(co.links.website||[]).map(ciUrl).find(Boolean),wp:co&&co.whitepaper&&ciUrl(co.whitepaper.link),expl:co&&co.links&&(co.links.explorer||[]).map(ciUrl).find(Boolean),page:`https://coinpaprika.com/coin/${id}/`,
    mcap:Q.market_cap||null,fdv:null,vol:Q.volume_24h||null,tot:tk&&tk.total_supply,max:tk&&tk.max_supply||null,circ:tk&&tk.circulating_supply,
    ch7:Q.percent_change_7d,ch30:Q.percent_change_30d,ch1y:Q.percent_change_1y,ath:Q.ath_price||null,athP:Q.percent_from_price_ath,athD:Q.ath_date,atl:null,atlD:null,
    ex:ex.map(x=>({n:x.n,v:x.v,share:true})),exN:ex.length}}
async function ciNews(S,name){const k='ciNews:'+S,c=ciGet(k,600000);if(c)return c;
  const pick=j=>{const a=j&&(j.articles||j.results||j.data);return Array.isArray(a)?a:[]};
  const re=new RegExp(`(^|[^A-Za-z0-9])(${S}|${String(name||S).replace(/[.*+?^${}()|[\]\\]/g,'\\$&')})([^A-Za-z0-9]|$)`,'i');
  let A=pick(await jGet(`https://cryptocurrency.cv/api/search?q=${encodeURIComponent(name||S)}&limit=15`));
  if(!A.length)A=pick(await jGet('https://cryptocurrency.cv/api/news?limit=50')).filter(x=>re.test(x.title||''));
  const out=A.map(x=>({t:String(x.title||'').slice(0,200),u:ciUrl(x.link||x.url),s:String(x.source||'').slice(0,40),d:x.pubDate||x.published_at||x.date||null})).filter(x=>x.t&&x.u).slice(0,10);
  if(out.length)ciPut(k,out);return out}
async function ciLoad(force){if($('pgTrend').hidden)return;vbLoad();const S=ciBase();
  // 24시간 시세는 1분에 한 번
  if(Date.now()-ciTkAt>60000||ciSym!==S){ciTkAt=Date.now();const sym=symbol;mkJ(`/fapi/v1/ticker/24hr?symbol=${sym}`).then(t=>{if(sym!==symbol)return;ciTk=t;ciDraw()})}
  if(ciBusy||(!force&&S===ciSym&&ciD))return ciDraw();
  if(S!==ciSym){ciD=null;ciNw=null}ciSym=S;
  const k='ciInfo:'+S,c=ciGet(k,1800000);if(c){ciD=c;ciDraw()}else{ciBusy=true;ciDraw();let d=null;try{d=await ciCg(S);if(!d)d=await ciPp(S)}catch(e){d=null}ciBusy=false;if(S!==ciBase())return;ciD=d||{none:true};if(d)ciPut(k,d);ciDraw()}
  if(ciNwSym!==S||!ciNw){ciNwSym=S;const nm=ciD&&!ciD.none?ciD.name:S;ciNw='loading';ciDraw();let n=[];try{n=await ciNews(S,nm)}catch(e){}if(S!==ciBase())return;ciNw=n;ciDraw()}}
function ciDraw(){const box=$('ciRows');if(!box||$('pgTrend').hidden)return;const S=ciBase(),D=ciD&&!ciD.none?ciD:null;
  $('ciName').textContent=D?`${D.name}${D.ko?' · '+D.ko:NAMES[S]&&NAMES[S]!==D.name?' · '+NAMES[S]:''}`:(NAMES[S]||S);
  $('ciSub').textContent=`${S}${D&&D.sym!==S?' ('+D.sym+')':''} · 바이낸스 선물 ${symbol}`;
  const rk=$('ciRank');rk.hidden=!(D&&D.rank);if(D&&D.rank)rk.textContent=`시가총액 ${D.rank}위`;
  const lg=$('ciLogo');if(D&&D.logo){if(lg.dataset.src!==D.logo){lg.dataset.src=D.logo;lg.onerror=()=>{lg.hidden=true};lg.src=D.logo;lg.hidden=false}}else{lg.hidden=true;lg.dataset.src=''}
  $('ciMsg').textContent=ciBusy?'종목 정보를 불러오는 중이에요…':ciD&&ciD.none?'코인게코·코인파프리카에서 이 종목 정보를 못 찾았어요 (잠시 뒤 다시 시도해요). 시세는 아래에 있어요.':'';
  box.replaceChildren();const lp=bars.length?bars[bars.length-1].c:null;
  const mk=()=>{const L=[];const row=(k,v,col,sub,href)=>{if(v==null||v==='')return;const r=document.createElement('div');r.className='row';const a=document.createElement('span'),b=document.createElement('span');a.textContent=k;a.style.whiteSpace='nowrap';
      if(sub){const sm=document.createElement('small');sm.textContent=sub;sm.style.cssText='display:block;color:var(--mute);font-size:11px';a.append(sm)}
      b.style.textAlign='right';b.style.whiteSpace='normal';if(href){const l=document.createElement('a');l.href=href;l.target='_blank';l.rel='noopener noreferrer';l.className='cilink';l.textContent=v;b.append(l)}else b.textContent=v;if(col)b.style.color=col;r.append(a,b);L.push(r)};return{L,row}};
  const pc=x=>x==null||!isFinite(x)?null:(x>=0?'+':'')+(+x).toFixed(2)+'%',pcol=x=>x==null?'':x>=0?'var(--up)':'var(--dn)';
  const qty=v=>v==null||!isFinite(v)||v<=0?null:v>=1e12?`${(v/1e12).toFixed(2)}조 개`:v>=1e8?`${(v/1e8).toFixed(2)}억 개`:v>=1e4?`${(v/1e4).toLocaleString('en-US',{maximumFractionDigits:v>=1e6?0:1})}만 개`:`${Math.round(v).toLocaleString('en-US')}개`;
  const usd=v=>v==null||!isFinite(v)||v<=0?null:v>=1e12?`${(v/1e12).toFixed(2)}조 달러`:v>=1e8?mkUsd(v):`${Math.round(v).toLocaleString('en-US')} 달러`;
  const day=s=>{if(!s)return null;const d=new Date(s);return isNaN(d)?null:`${d.getFullYear()}.${String(d.getMonth()+1).padStart(2,'0')}.${String(d.getDate()).padStart(2,'0')}`};
  // 기본 정보
  if(D){const {L,row}=mk();row('이름',`${D.name} (${D.sym})`);row('분류',D.cats.length?D.cats.join(', '):null);row('출시일',day(D.start));row('합의·해시 방식',D.algo);
    row('홈페이지',D.home?D.home.replace(/^https:\/\//,'').replace(/\/$/,''):null,'','',D.home);row('백서',D.wp?'열기':null,'','',D.wp);row('블록 탐색기',D.expl?'열기':null,'','',D.expl);row('자세히',D.src+'에서 보기','','',D.page);
    if(D.desc){const p=document.createElement('p');p.className='cidesc clamp';p.title='눌러서 전체 보기';p.textContent=D.desc;L.push(p)}
    box.append(foldSec('ci:a','코인 기본 정보',L))}
  // 시가총액·공급량
  if(D){const {L,row}=mk();row('시가총액',usd(D.mcap),'',D.rank?`전체 ${D.rank}위`:'');row('완전 희석 시가총액',usd(D.fdv),'','최대 공급량이 다 풀렸을 때');row('24시간 거래대금 (전체 거래소)',usd(D.vol));
    row('발행 수량',qty(D.tot),'','지금까지 만들어진 총 공급량');row('최대 공급량',D.max?qty(D.max):'상한 없음','','앞으로 나올 수 있는 최대');
    const cap=D.max||D.tot,r=D.circ&&cap?D.circ/cap:null;row('유통량',qty(D.circ),'',r?`${D.max?'최대':'발행'} 공급량의 ${(r*100).toFixed(1)}% 유통`:'');
    if(r){const b=document.createElement('div');b.className='cisup';const i=document.createElement('i');i.style.width=Math.min(100,r*100).toFixed(1)+'%';b.append(i);L.push(b);
      if(r<0.5){const n=document.createElement('p');n.className='btd';n.style.margin='2px 0 4px';n.style.color='var(--warn)';n.textContent='유통량이 절반이 안 돼요. 앞으로 풀릴 물량(언락)이 가격을 누를 수 있어요.';L.push(n)}}
    box.append(foldSec('ci:b','시가총액 · 발행량 · 유통량',L))}
  // 시세
  {const {L,row}=mk(),T=ciTk,dc=daily.map(b=>b.c),chg=k=>dc.length>k&&lp?(lp-dc[dc.length-1-k])/dc[dc.length-1-k]*100:null;
    row('현재가 (바이낸스 선물)',lp!=null?fmt(lp)+' USDT':null);
    if(T){row('24시간 등락',pc(+T.priceChangePercent),pcol(+T.priceChangePercent));row('24시간 고가 / 저가',`${fmt(+T.highPrice)} / ${fmt(+T.lowPrice)}`);row('24시간 선물 거래대금',usd(+T.quoteVolume))}
    const c7=D&&D.ch7!=null?D.ch7:chg(7),c30=D&&D.ch30!=null?D.ch30:chg(30),c1=D&&D.ch1y!=null?D.ch1y:chg(365);
    row('7일 등락',pc(c7),pcol(c7));row('30일 등락',pc(c30),pcol(c30));row('1년 등락',pc(c1),pcol(c1));
    if(D&&D.ath){const p=lp?(lp-D.ath)/D.ath*100:D.athP;row('사상 최고가',`${fmt(D.ath)} · 지금 ${pc(p)}`,pcol(p),day(D.athD)||'')}
    if(D&&D.atl){const p=lp?(lp-D.atl)/D.atl*100:null;row('사상 최저가',`${fmt(D.atl)}${p!=null?' · 지금 '+pc(p):''}`,'',day(D.atlD)||'')}
    if(L.length)box.append(foldSec('ci:c','시세 정보',L))}
  // 뉴스
  {const L=[];if(ciNw==='loading'){const p=document.createElement('p');p.className='btd';p.textContent='뉴스를 불러오는 중이에요…';L.push(p)}
    else if(Array.isArray(ciNw)&&ciNw.length){const ul=document.createElement('ul');ul.className='cinews';const now=Date.now();
      ciNw.forEach(x=>{const li=document.createElement('li'),a=document.createElement('a');a.href=x.u;a.target='_blank';a.rel='noopener noreferrer';a.textContent=x.t;
        const sm=document.createElement('small'),d=x.d?new Date(x.d):null,h=d&&!isNaN(d)?(now-d)/3600000:null;sm.textContent=[x.s,h==null?'':h<1?`${Math.max(1,Math.round(h*60))}분 전`:h<48?`${Math.round(h)}시간 전`:`${Math.round(h/24)}일 전`].filter(Boolean).join(' · ');li.append(a,sm);ul.append(li)});L.push(ul)}
    else{const p=document.createElement('p');p.className='btd';p.textContent='지금 받아 온 뉴스 중에 이 종목 기사가 없어요.';L.push(p)}
    const nm=D?D.name:S,a=document.createElement('a');a.className='cilink';a.href=`https://news.google.com/search?q=${encodeURIComponent(nm+' 코인')}&hl=ko&gl=KR&ceid=KR:ko`;a.target='_blank';a.rel='noopener noreferrer';a.textContent='구글 뉴스에서 더 보기 ›';
    const pp=document.createElement('p');pp.style.margin='6px 0 2px';pp.style.fontSize='13px';pp.append(a);L.push(pp);
    box.append(foldSec('ci:d','뉴스',L,Array.isArray(ciNw)&&ciNw.length?`${ciNw.length}개`:''))}
  // 상장 거래소
  if(D){const L=[],w=document.createElement('div');w.className='ciex';const me=document.createElement('span');me.className='me';me.textContent='바이낸스 선물 (지금 차트)';w.append(me);
    const tot=D.ex.reduce((a,x)=>a+(x.v||0),0);D.ex.slice(0,20).forEach(x=>{const s=document.createElement('span');s.textContent=x.n;if(tot>0&&x.v>0){const sm=document.createElement('small');const p=x.share?x.v:x.v/tot*100;sm.textContent=p>=0.1?p.toFixed(1)+'%':'';s.append(sm)}w.append(s)});L.push(w);
    const p=document.createElement('p');p.className='btd';p.style.margin='2px 0 4px';p.textContent=D.exN?`${D.src} 기준 ${D.exN}곳${D.exN>20?' 중 거래가 많은 20곳':''} · 숫자는 거래대금 비중${D.src==='코인게코'?' (코인게코가 보여 주는 거래쌍 기준)':''}`:'거래소 목록을 못 받았어요.';L.push(p);
    box.append(foldSec('ci:e','상장 거래소',L,D.exN?`${D.exN}곳`:''))}
}

// ── 종목 분석 > 매물대: 기간(7·30·90일·전체) 동안 거래량을 가격 칸에 나눠 담은 분포 + 주요 매물대(POC · 가치 영역 70% · 거래가 몰린 봉우리 · 지금 가격 위아래 가장 가까운 매물대) ──
// 봉 하나의 거래량은 고가~저가에 고르게 퍼졌다고 보고 나눔(차트 매물대와 같은 방식). 시장가 매수 거래량(테이커)으로 매수·매도 비중도 나눔
// 전체: 상장(바이낸스 선물 시작) 이후 모든 일봉(swingK, 폰에 저장해 둔 것 + 새 봉). 값이 몇십 배 오르내린 종목도 고르게 보이게 칸을 같은 비율(%)로 120칸 나누고, 목록은 지금 가격 위·아래를 따로 보여 줌
// (BTC 2020~2026: 일봉으로 나눈 것과 1시간봉으로 나눈 것의 차이는 거래량의 약 2%, 큰 매물대 위치는 같음)
const VB_P={'7':{iv:'15m',n:672,l:'7일'},'30':{iv:'1h',n:720,l:'30일'},'90':{iv:'4h',n:540,l:'90일'},all:{iv:'1d',l:'전체',N:120}},VB_N=32;
let vbPer=(()=>{const v=lsGet('btcVbPer');return VB_P[v]?v:'30'})(),vbC=new Map(),vbBusy=false;
// 닿을 확률: 지금 가격에서 매물대 가까운 끝까지의 거리를 하루 변동폭(σ, 최근 30일과 1년을 반씩)×√날수로 나눈 값 z → 그 기간 안에 한 번이라도 닿은 비율 (z 0.25 간격)
// 코인 12개 ~2022 일봉으로 만들고 2023~2026.12의 실제 매물대로 확인: 예상과 실제 차이가 대부분 5%p 안 (30일은 실제가 조금 낮음, BTC 90일은 최대 13%p 낮음)
const VB_TD=[7,30,90],VB_TP={7:[1,.793,.569,.404,.281,.197,.139,.097,.077,.056,.04,.027,.02],30:[1,.797,.602,.437,.317,.221,.167,.135,.097,.072,.047,.043,.035],90:[1,.803,.606,.455,.351,.255,.18,.165,.129,.1,.082,.06,.04]};
// 닿은 뒤: 하루 평균 변동폭(ATR14)만큼 되돌아가는 게 먼저면 버팀, 그만큼 더 가는 게 먼저면 뚫림. [버팀 %, 매물대가 아닌 가격대의 버팀 %] (코인 8개 2020~2026.12 1시간봉, s 지지 r 저항)
// 매물대라고 더 잘 버티지 않았고, 거래가 더 몰린 곳도 마찬가지(52~55%)라 매물대마다 따로 내지 않음
const VB_HD={7:{s:[55,59],r:[54,55]},30:{s:[56,58],r:[53,55]},90:{s:[52,58],r:[52,56]},all:{s:[51,54],r:[52,52]}};
function vbSig(H){const c=(H||[]).filter(x=>x[6]<Date.now()).map(x=>+x[4]),n=c.length;if(n<120)return null; // 닫힌 일봉만
  const r=c.map((x,i)=>i?Math.min(Math.log(x/c[i-1])**2,.04):0);let e=r[0];for(let i=1;i<n;i++)e+=2/31*(r[i]-e);const y=r.slice(-365),s=Math.sqrt(.5*e+.5*y.reduce((p,q)=>p+q,0)/y.length);return s>0?s:null}
const vbTouch=(lp,lv,sg,d)=>{const z=Math.abs(Math.log(lv/lp))/sg/Math.sqrt(d)*4,T=VB_TP[d],i=Math.floor(z);return i>=T.length-1?T[T.length-1]:T[i]+(T[i+1]-T[i])*(z-i)};
async function vbLoad(force){const pg=$('pgTrend');if(!pg||pg.hidden||pg.dataset.pt!=='vp')return;
  const P=VB_P[vbPer],k=symbol+'|'+vbPer,c=vbC.get(k);if(!force&&c&&Date.now()-c.at<300000)return vbDraw();
  if(vbBusy)return;vbBusy=true;vbDraw();const sym=symbol,per=vbPer;let d=null;let iv=P.iv,sg=null;try{const mk=market,H=swingK(sym,mk).catch(()=>null);if(per==='all')[d,iv]=await vbAll(sym,mk);else d=await klines('',P.iv);sg=vbSig(await H)}catch(e){}vbBusy=false;
  if(sym!==symbol||per!==vbPer)return vbLoad();
  if(Array.isArray(d)&&d.length>20){const B=(P.n?d.slice(-P.n):d).map(x=>({h:+x[2],l:+x[3],c:+x[4],v:+x[5],bv:+x[9]||0}));vbC.set(k,{at:Date.now(),B,iv,sg,t0:d[0][0]})}else vbC.set(k,{at:Date.now()-240000,B:null});vbDraw()}
// 상장한 지 얼마 안 된 종목은 일봉이 적어 대략적이므로, 1000개 안에 다 들어오는 더 짧은 봉으로 받음
async function vbAll(sym,mk){const H=await swingK(sym,mk);if(!H)return[null,'1d'];
  if(H.length<160){const iv=H.length<40?'1h':'4h',d=await klinesR('',iv,3,sym,mk);if(d&&d.length)return[d,iv]}
  return[H.map(x=>{const y=x.slice();y[9]=x[9]||x[5]*(x[7]>0?x[10]/x[7]:0.5);return y}),'1d']} // 저장한 일봉에는 매수 거래량(9번)이 없어 매수 거래금액 비율로 채움
function vbCalc(B,VB_N=32,log=false){let lo=Infinity,hi=-Infinity;B.forEach(b=>{if(b.l<lo)lo=b.l;if(b.h>hi)hi=b.h});if(!(hi>lo))return null;
  if(log&&!(lo>0))return null;const st=log?Math.log(hi/lo)/VB_N:(hi-lo)/VB_N,at=log?k=>lo*Math.exp(k*st):k=>lo+k*st,ix=p=>Math.max(0,Math.min(VB_N-1,Math.floor(log?Math.log(p/lo)/st:(p-lo)/st))),v=Array(VB_N).fill(0),bv=Array(VB_N).fill(0);
  B.forEach(b=>{const r=b.h-b.l,f=b.v?b.bv/b.v:0.5;if(r<=0){const k=ix(b.c);v[k]+=b.v;bv[k]+=b.v*f;return}
    const k0=ix(b.l),k1=ix(b.h);for(let k=k0;k<=k1;k++){const ov=Math.min(at(k+1),b.h)-Math.max(at(k),b.l);if(ov>0){const x=b.v*ov/r;v[k]+=x;bv[k]+=x*f}}});
  const tot=v.reduce((a,x)=>a+x,0),poc=v.indexOf(Math.max(...v));
  // 가치 영역: POC에서 위아래로 더 많은 쪽을 붙여 가며 70%까지
  let a=poc,b=poc,s=v[poc];while(s<tot*0.7&&(a>0||b<VB_N-1)){const up=b<VB_N-1?v[b+1]:-1,dn=a>0?v[a-1]:-1;if(up>=dn){b++;s+=v[b]}else{a--;s+=v[a]}}
  // 봉우리: 양옆 2칸보다 크고 평균 이상인 칸
  const avg=tot/VB_N,pk=[];for(let k=0;k<VB_N;k++){let ok=v[k]>=avg;for(let j=k-2;j<=k+2&&ok;j++)if(j!==k&&j>=0&&j<VB_N&&v[j]>v[k])ok=false;if(ok)pk.push(k)}
  return{at,ix,v,bv,tot,poc,va:[a,b],pk:pk.sort((x,y)=>v[y]-v[x])}}
function vbDraw(){const box=$('vbRows');if(!box||$('pgTrend').hidden)return;box.replaceChildren();
  $('vbPer').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.p===vbPer));
  const P=VB_P[vbPer],all=vbPer==='all',VB_N=P.N||32,c=vbC.get(symbol+'|'+vbPer),msg=$('vbMsg');
  if(!c||!c.B){msg.textContent=vbBusy||!c?'매물대를 계산하는 중이에요…':'봉을 못 불러왔어요. 잠시 뒤 다시 시도해요.';$('vbSum').textContent='—';return}
  const R=vbCalc(c.B,VB_N,all);if(!R){msg.textContent='계산할 봉이 모자라요.';return}msg.textContent='';
  const lp=bars.length?bars[bars.length-1].c:c.B[c.B.length-1].c,mid=k=>(R.at(k)+R.at(k+1))/2,rng=k=>`${fmt(R.at(k))} ~ ${fmt(R.at(k+1))}`,pc=x=>(x>=0?'+':'')+x.toFixed(2)+'%',sh=k=>R.v[k]/R.tot*100;
  const cur=R.ix(lp),pocP=mid(R.poc),vah=R.at(R.va[1]+1),val=R.at(R.va[0]);
  const tp=k=>{if(!c.sg||k===cur)return'';const lv=k>cur?R.at(k):R.at(k+1);return'닿을 확률 '+VB_TD.map(d=>{const p=vbTouch(lp,lv,c.sg,d);return`${d}일 ${p<.05?'5% 이하':p>.95?'95% 이상':Math.round(p*100)+'%'}`}).join(' · ')};
  let above=0,below=0;for(let k=0;k<VB_N;k++){if(k>cur)above+=R.v[k];else if(k<cur)below+=R.v[k]}
  // 요약
  const pos=lp>vah?'가치 영역 위 (매물 적은 위쪽, 강세)':lp<val?'가치 영역 아래 (매물 적은 아래쪽, 약세)':'가치 영역 안 (거래가 몰린 박스권)';
  $('vbSum').textContent=pos;$('vbSum').style.color=lp>vah?'var(--up)':lp<val?'var(--dn)':'var(--ink)';
  $('vbSub').textContent=`${base()} · ${all?new Date(c.t0).toISOString().slice(0,10).replace(/-/g,'.')+'부터 전체':'최근 '+P.l} · ${c.iv} 봉 ${c.B.length}개 · 가격 ${VB_N}칸`;
  // 분포 그림
  const mx=Math.max(...R.v),g=document.createElement('div');g.className='vbg'+(all?' all':'');const gp=all?8:4,nr=all?3:1;
  for(let k=VB_N-1;k>=0;k--){const r=document.createElement('div');r.className='vbr'+(k===R.poc?' poc':'')+(k>=R.va[0]&&k<=R.va[1]?' va':'')+(k===cur?' cur':'');
    const p=document.createElement('span');p.className='vbp';p.textContent=k===R.poc||k===cur||(k%gp===0&&Math.abs(k-R.poc)>nr&&Math.abs(k-cur)>nr)?fmt(mid(k)):'';
    const w=document.createElement('span');w.className='vbw';const bw=R.v[k]/mx*100,bf=R.v[k]?R.bv[k]/R.v[k]:0.5;
    const i1=document.createElement('i');i1.className='b';i1.style.width=(bw*bf).toFixed(1)+'%';const i2=document.createElement('i');i2.className='s';i2.style.width=(bw*(1-bf)).toFixed(1)+'%';w.append(i1,i2);
    const t=document.createElement('span');t.className='vbt';t.textContent=k===R.poc?'POC':k===cur?'◀ 지금':'';r.append(p,w,t);g.append(r)}
  const lg=document.createElement('p');lg.className='btd vblg';lg.innerHTML='<i class="b"></i>시장가 매수 <i class="s"></i>시장가 매도 <i class="va"></i>가치 영역 70% <i class="poc"></i>POC';
  box.append(foldSec('vb:g','매물대 분포',[g,lg],P.l));
  // 주요 매물대 정보
  const L=[];const row=(k,v,col,sub)=>{const r=document.createElement('div');r.className='row';const a=document.createElement('span'),b=document.createElement('span');a.textContent=k;a.style.whiteSpace='nowrap';
    if(sub){const sm=document.createElement('small');sm.textContent=sub;sm.style.cssText='display:block;color:var(--mute);font-size:11px';a.append(sm)}b.textContent=v;b.style.textAlign='right';b.style.whiteSpace='normal';if(col)b.style.color=col;r.append(a,b);L.push(r)};
  row('지금 가격',fmt(lp));
  row('POC (최대 매물대)',`${fmt(pocP)} · 지금 ${pc((pocP-lp)/lp*100)}`,'',`거래량 ${sh(R.poc).toFixed(1)}% · 가장 많이 거래된 가격`);
  row('가치 영역 위 (VAH)',`${fmt(vah)} · 지금 ${pc((vah-lp)/lp*100)}`,'','거래량 70%가 몰린 구간의 위끝');
  row('가치 영역 아래 (VAL)',`${fmt(val)} · 지금 ${pc((val-lp)/lp*100)}`,'','거래량 70%가 몰린 구간의 아래끝');
  row('지금 가격 위 / 아래 매물',`${(above/R.tot*100).toFixed(0)}% / ${(below/R.tot*100).toFixed(0)}%`,above>below*1.5?'var(--dn)':below>above*1.5?'var(--up)':'','위 매물이 많으면 오를 때 팔려는 물량이 많아요');
  const tpEl=k=>{const t=tp(k);if(!t)return null;const e=document.createElement('small');e.className='vbtp';e.textContent=t;return e},tpAdd=(r,e)=>{r.style.flexWrap='wrap';r.style.rowGap='1px';r.lastChild.style.flex='1 1 0';r.append(e)},tpRow=k=>{const e=k!=null&&tpEl(k);if(e)tpAdd(L[L.length-1],e)};
  const res=R.pk.filter(k=>k>cur).sort((a,b)=>a-b)[0],sup=R.pk.filter(k=>k<cur).sort((a,b)=>b-a)[0];
  row('가장 가까운 위 매물대 (저항)',res!=null?`${fmt(mid(res))} · ${pc((mid(res)-lp)/lp*100)}`:'위에 큰 매물대 없음',res!=null?'var(--dn)':'var(--up)',res!=null?`거래량 ${sh(res).toFixed(1)}%`:'');tpRow(res);
  row('가장 가까운 아래 매물대 (지지)',sup!=null?`${fmt(mid(sup))} · ${pc((mid(sup)-lp)/lp*100)}`:'아래에 큰 매물대 없음',sup!=null?'var(--up)':'var(--dn)',sup!=null?`거래량 ${sh(sup).toFixed(1)}%`:'');tpRow(sup);
  box.append(foldSec('vb:i','주요 매물대 정보',L));
  // 큰 매물대 목록 (전체는 아주 오래된 싼 가격대가 목록을 다 차지하지 않게, 지금 가격 위·아래로 나눠 5곳씩)
  const list=(id,ttl,K)=>{const T=[];K.slice(0,5).forEach((k,i)=>{const r=document.createElement('div');r.className='row';const a=document.createElement('span'),b=document.createElement('span');
    const up=k>cur,on=k===cur,bf=R.v[k]?R.bv[k]/R.v[k]*100:50;a.textContent=`${i+1}. ${rng(k)}`;a.style.whiteSpace='normal';
    const sm=document.createElement('small');sm.textContent=`거래량 ${sh(k).toFixed(1)}% · 시장가 매수 ${bf.toFixed(0)}%`;sm.style.cssText='display:block;color:var(--mute);font-size:11px';a.append(sm);
    b.textContent=on?'지금 가격대':up?`저항 · ${pc((mid(k)-lp)/lp*100)}`:`지지 · ${pc((mid(k)-lp)/lp*100)}`;b.style.textAlign='right';b.style.whiteSpace='nowrap';b.style.color=on?'var(--brand)':up?'var(--dn)':'var(--up)';r.append(a,b);const e=tpEl(k);if(e)tpAdd(r,e);T.push(r)});
  if(T.length)box.append(foldSec(id,ttl,T,`${T.length}곳`))};
  if(all){list('vb:tu','지금 가격 위 큰 매물대 (거래 많은 순)',R.pk.filter(k=>k>=cur));list('vb:td','지금 가격 아래 큰 매물대 (거래 많은 순)',R.pk.filter(k=>k<cur))}else list('vb:t','큰 매물대 (거래 많은 순)',R.pk);
  // 닿은 뒤 버틸지 뚫을지 (이 기간 매물대의 과거 비율)
  const X=VB_HD[vbPer],W=[['s','아래 매물대 (지지)'],['r','위 매물대 (저항)']].map(([q,n])=>{const r=document.createElement('div');r.className='row';const a=document.createElement('span'),b=document.createElement('span'),sm=document.createElement('small');a.textContent=n;sm.textContent=`매물대가 아닌 가격대는 버팀 ${X[q][1]}%`;sm.style.cssText='display:block;color:var(--mute);font-size:11px';a.append(sm);b.textContent=`버팀 ${X[q][0]}% · 뚫림 ${100-X[q][0]}%`;b.style.whiteSpace='nowrap';r.append(a,b);return r});
  const nt=document.createElement('p');nt.className='btd';nt.style.margin='6px 0 0';nt.textContent='거의 반반이고, 매물대라고 더 잘 버티지도 않았어요. 이 숫자만 보고 진입하지는 마세요.'+(c.sg?'':' 닿을 확률은 일봉이 120개보다 적거나 일봉을 못 받아서 계산하지 못했어요.');
  box.append(foldSec('vb:h','닿은 뒤 버틸까, 뚫을까',[...W,nt],P.l));
}
function vbInit(){$('vbPer').addEventListener('click',e=>{const b=e.target.closest('[data-p]');if(!b||b.dataset.p===vbPer)return;vbPer=b.dataset.p;try{lsSet('btcVbPer',vbPer)}catch(x){}vbDraw();vbLoad()})}

// ── 시황 분석 > 시장 데이터: 가격 변화·위치, 변동성·과열, 선물 심리(펀딩·미결제약정·롱숏 비율·테이커 매수 비율), 금 흐름 ──
// 선물 심리 숫자는 바이낸스 공개 API에서 받음(시황 분석이 열려 있을 때만, 1분에 한 번). 나머지는 이미 불러온 일봉·신호 봉으로 계산
let mkD={},mkAt=0,mkSym='',mkBusy=false,mkTm=null;
const mkJ=async u=>{try{const r=await fetch('https://fapi.binance.com'+u);return r.ok?await r.json():null}catch(e){return null}};
const mkOpen=()=>!$('pgMkt').hidden||!$('pgTrend').hidden;
async function mktLoad(force){if(!mkOpen()){clearTimeout(mkTm);mkTm=null;whStop();whHStop();whCStop();return}
  if(!$('pgMkt').hidden){if(typeof evDraw==='function')evDraw();mkGLoad()}if(!$('pgTrend').hidden){whStart();whHLoad();whCLoad()}else{whStop();whHStop();whCStop()}
  clearTimeout(mkTm);mkTm=setTimeout(()=>mktLoad(true),60000);
  const sym=symbol;if(mkBusy||(!force&&sym===mkSym&&Date.now()-mkAt<55000)){mktDraw();return}
  mkBusy=true;if(sym!==mkSym){mkD={};mktDraw()}
  const q=`symbol=${sym}`,[pi,tk,oi,ls,tp,tb]=await Promise.all([mkJ(`/fapi/v1/premiumIndex?${q}`),mkJ(`/fapi/v1/ticker/24hr?${q}`),mkJ(`/futures/data/openInterestHist?${q}&period=1h&limit=25`),
    mkJ(`/futures/data/globalLongShortAccountRatio?${q}&period=1h&limit=1`),mkJ(`/futures/data/topLongShortPositionRatio?${q}&period=1h&limit=1`),mkJ(`/futures/data/takerlongshortRatio?${q}&period=1h&limit=24`)]);
  mkBusy=false;if(sym!==symbol)return;mkSym=sym;mkAt=Date.now();mkD={pi,tk,oi:Array.isArray(oi)?oi:null,ls:Array.isArray(ls)&&ls[0],tp:Array.isArray(tp)&&tp[0],tb:Array.isArray(tb)?tb:null};mktDraw()}
function mkRsi(c,n=14){if(c.length<=n)return null;let u=0,d=0;for(let i=1;i<=n;i++){const x=c[i]-c[i-1];x>0?u+=x:d-=x}u/=n;d/=n;
  for(let i=n+1;i<c.length;i++){const x=c[i]-c[i-1];u=(u*(n-1)+Math.max(x,0))/n;d=(d*(n-1)+Math.max(-x,0))/n}return d===0?100:100-100/(1+u/d)}
const mkUsd=v=>v>=1e8?`${(v/1e8).toFixed(v>=1e10?0:1)}억 달러`:`${Math.round(v/1e4).toLocaleString('en-US')}만 달러`;
function mktDraw(){const box=$('mkRows'),sum=$('mkSum'),note=$('mkNote');if(!box||!mkOpen())return;
  const lb=bars[bars.length-1],D=daily;if(!lb||D.length<35){sum.textContent='일봉을 불러오는 중이에요';sum.style.color='var(--mute)';box.replaceChildren();return}
  const lp=lb.c,C={up:'var(--up)',dn:'var(--dn)',w:'var(--warn)',m:'var(--mute)'},pct=x=>(x>=0?'+':'')+x.toFixed(2)+'%',dc=D.map(b=>b.c).concat(lp),n=dc.length-1;
  const G={a:[],b:[],c:[],d:[],e:[]};let cur=G.a;const tags=[],tips=[],tagsM=[],tipsM=[];
  const row=(k,v,col,sub)=>{const r=document.createElement('div');r.className='row';const x=document.createElement('span'),y=document.createElement('span');x.textContent=k;x.style.whiteSpace='nowrap';
    if(sub){const sm=document.createElement('small');sm.textContent=sub;sm.style.cssText='display:block;color:var(--mute);font-size:11px';x.append(sm)}
    y.textContent=v;y.style.whiteSpace='normal';y.style.textAlign='right';if(col)y.style.color=col;r.append(x,y);cur.push(r)};
  if(mkSym!==symbol&&!mkBusy)setTimeout(()=>mktLoad(true));
  const {pi,tk,oi,ls,tp,tb}=mkSym===symbol?mkD:{};
  // 가격 변화·위치
  const ch=k=>n-k>=0?(lp-dc[n-k])/dc[n-k]*100:null;
  {const c24=tk&&tk.priceChangePercent!=null?+tk.priceChangePercent:ch(1);const P=[['24시간',c24],['7일',ch(7)],['30일',ch(30)],['90일',ch(90)]].filter(x=>x[1]!=null);
    row('가격 변화',P.map(([k,v])=>`${k} ${pct(v)}`).join(' · '),c24>=0?C.up:C.dn)}
  {const y=new Date((lb.t)*1000).getUTCFullYear(),k=D.findIndex(b=>new Date(b.t*1000).getUTCFullYear()===y);if(k>0){const v=(lp-D[k-1].c)/D[k-1].c*100;row('올해 들어',pct(v),v>=0?C.up:C.dn)}}
  {const y=D[D.length-1];row('어제 고가·저가',`${fmt(y.h)} / ${fmt(y.l)} · ${lp>y.h?'어제 고가 위':lp<y.l?'어제 저가 아래':'어제 범위 안'}`,lp>y.h?C.up:lp<y.l?C.dn:'')}
  {const W=D.slice(-30),hi=Math.max(...W.map(b=>b.h),lp),lo=Math.min(...W.map(b=>b.l),lp),ps=hi>lo?(lp-lo)/(hi-lo):0.5;
    row('30일 범위 위치',`${Math.round(ps*100)}% · 고점 ${pct((lp-hi)/hi*100)} · 저점 ${pct((lp-lo)/lo*100)}`,ps>0.8?C.up:ps<0.2?C.dn:'',`${fmt(lo)} ~ ${fmt(hi)}`)}
  if(D.length>=365){const W=D.slice(-365),hi=Math.max(...W.map(b=>b.h),lp),lo=Math.min(...W.map(b=>b.l),lp);row('1년 최고·최저 대비',`최고 ${pct((lp-hi)/hi*100)} · 최저 ${pct((lp-lo)/lo*100)}`,'',`${fmt(lo)} ~ ${fmt(hi)}`)}
  {let k=0,s=0;for(let i=n;i>0;i--){const d=Math.sign(dc[i]-dc[i-1]);if(!d)break;if(!s)s=d;if(d!==s)break;k++}if(k>=2)row('연속',`${k}일째 ${s>0?'상승':'하락'} (오늘 포함)`,s>0?C.up:C.dn)}
  // 변동성·과열
  cur=G.b;
  {const tr=D.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-D[i-1].c),Math.abs(b.l-D[i-1].c))/b.c:(b.h-b.l)/b.c),a=ema(tr,14),m=a.length-1;
    if(m>=100){const now=a[m],avg=a.slice(m-90,m).reduce((x,y)=>x+y,0)/90,r=now/avg;row('하루 변동폭 (ATR)',`${(now*100).toFixed(2)}% · 90일 평균의 ${r.toFixed(1)}배 · ${r>1.3?'큼':r<0.75?'조용함':'보통'}`,r>1.3?C.w:r<0.75?C.m:'');if(r>1.3)tags.push('변동성 큼');}}
  {const bw=[];for(let i=19;i<=n;i++){const w=dc.slice(i-19,i+1),m=w.reduce((x,y)=>x+y,0)/20,sd=Math.sqrt(w.reduce((x,y)=>x+(y-m)**2,0)/20);bw.push(4*sd/m)}
    if(bw.length>=121){const v=bw[bw.length-1],W=bw.slice(-121,-1),rk=W.filter(x=>x<v).length/W.length;
      row('볼린저 밴드 폭 (일봉)',`${(v*100).toFixed(1)}% · 최근 120일 중 ${rk<0.5?'좁은 쪽 '+Math.max(1,Math.round(rk*100))+'%':'넓은 쪽 '+Math.max(1,Math.round((1-rk)*100))+'%'}`,rk<=0.1?C.w:'');
      if(rk<=0.1){tags.push('밴드 수축');tips.push('일봉 볼린저 밴드가 최근 120일 중 가장 좁은 편이에요. 이렇게 조용한 뒤엔 한쪽으로 크게 움직이는 일이 많아요.')}}}
  {const r1=mkRsi(dc),sb=SB(),r2=sb.length>30?mkRsi(sb.map(b=>b.c).slice(0,-1).concat(lp)):null,lab=v=>v>=70?'과매수':v<=30?'과매도':v>=55?'강세':v<=45?'약세':'중립',col=v=>v>=70||v<=30?C.w:'';
    if(r1!=null){row('RSI(14) 일봉',`${r1.toFixed(0)} · ${lab(r1)}`,col(r1));if(r1>=70)tags.push('일봉 과매수');if(r1<=30)tags.push('일봉 과매도')}
    if(r2!=null)row(`RSI(14) ${dayOn?'15분봉':'일봉 (지금 가격)'}`,`${r2.toFixed(0)} · ${lab(r2)}`,col(r2))}
  // 선물 심리
  cur=G.c;
  if(pi&&pi.lastFundingRate!=null){const f=+pi.lastFundingRate,left=Math.max(0,(+pi.nextFundingTime-Date.now())/60000),hot=f>FR_LONG?'롱 과열':f<FR_SHORT?'숏 쏠림':'';
    row('펀딩비 (지금)',`${(f*100).toFixed(4)}% · 연 ${(f*3*365*100).toFixed(0)}%${hot?' · '+hot:''}`,hot?C.w:f>=0?'':C.dn,`다음 정산까지 ${Math.floor(left/60)}시간 ${Math.round(left%60)}분`);if(hot)tags.push('펀딩 '+hot);
    const mk=+pi.markPrice,ix=+pi.indexPrice;if(mk&&ix){const b=(mk-ix)/ix*100;row('선물·현물 가격 차이',`${b>=0?'+':''}${b.toFixed(3)}% (${b>=0?'선물이 비쌈':'선물이 쌈'})`,Math.abs(b)>0.1?C.w:'')}}
  if(fundR.length>=21&&symbol===mkSym){const W=fundR.slice(-21),m=W.reduce((x,y)=>x+y,0)/W.length;row('펀딩비 7일 평균',`${(m*100).toFixed(4)}% · ${m>0.0002?'롱이 꾸준히 비용 냄':m<0?'숏이 비용 냄':'보통'}`,m>0.0002||m<0?C.w:'')}
  if(oi&&oi.length>=5){const v=x=>+x.sumOpenInterestValue,L=oi[oi.length-1],c4=(v(L)-v(oi[oi.length-5]))/v(oi[oi.length-5])*100,c24=oi.length>=25?(v(L)-v(oi[0]))/v(oi[0])*100:null;
    row('미결제약정',`${mkUsd(v(L))} · 4시간 ${pct(c4)}${c24!=null?' · 24시간 '+pct(c24):''}`,'');
    const pc=ch(1),oc=c24!=null?c24:c4;if(pc!=null){const t=Math.abs(oc)<1?'포지션 변화 적음':pc>=0?(oc>0?'새 롱이 들어오며 상승':'숏 청산으로 상승 (숏 스퀴즈 쪽)'):(oc>0?'새 숏이 들어오며 하락':'롱 청산으로 하락');row('가격 + 미결제약정',t,Math.abs(oc)<1?C.m:pc>=0?C.up:C.dn,'24시간 기준 해석');if(Math.abs(oc)>=1)tags.push(pc>=0?(oc>0?'롱 유입':'숏 청산'):(oc>0?'숏 유입':'롱 청산'))}}
  if(ls){const l=+ls.longAccount*100;row('롱·숏 계정 비율',`롱 ${l.toFixed(0)}% · 숏 ${(100-l).toFixed(0)}%`,l>=65||l<=35?C.w:'','바이낸스 전체 계정 수 기준');if(l>=70)tips.push('계정 수로 보면 롱이 크게 몰려 있어요. 이럴 땐 롱 청산으로 급락하는 일이 종종 있어요.')}
  if(tp){const l=+tp.longAccount*100;row('상위 트레이더 롱 비중',`롱 ${l.toFixed(0)}% · 숏 ${(100-l).toFixed(0)}%`,'','포지션 크기 기준 상위 20%')}
  if(tb&&tb.length){const L=tb[tb.length-1],r1=+L.buySellRatio,bs=tb.reduce((a,x)=>a+ +x.buyVol,0),ss=tb.reduce((a,x)=>a+ +x.sellVol,0),r24=ss?bs/ss:1;
    row('시장가 매수 / 매도',`1시간 ${r1.toFixed(2)}배 · ${tb.length}시간 ${r24.toFixed(2)}배`,r1>=1.1?C.up:r1<=0.9?C.dn:'','1보다 크면 시장가로 사는 쪽이 많음')}
  if(!pi&&!oi&&!ls&&!tb)row('선물 데이터',mkAt||mkBusy?(mkBusy?'불러오는 중…':'불러오지 못했어요 (잠시 뒤 다시 시도)'):'불러오는 중…',C.m);
  // 거래대금
  cur=G.d;
  if(tk&&tk.quoteVolume){const q=+tk.quoteVolume,W=D.slice(-30),avg=W.reduce((a,b)=>a+b.v*b.c,0)/W.length,r=avg?q/avg:0;row('24시간 거래대금',`${mkUsd(q)}${r?` · 30일 평균의 ${r.toFixed(1)}배`:''}`,r>=1.5?C.w:r&&r<0.6?C.m:'');if(r>=1.5)tags.push('거래 많음')}
  // 시장 전체: 도미넌스·공포탐욕·코인베이스 프리미엄 · 금 흐름
  cur=G.e;mkGRows(row,C,pct,tagsM,tipsM);
  if(goldC.length>GOLD_N){const k=goldC.length-1,g=(goldC[k]-goldC[k-GOLD_N])/goldC[k-GOLD_N]*100;row(`금(PAXG) ${GOLD_N}일 흐름`,`${pct(g)} · ${g>=0?'오르는 중':'내리는 중'}`,g>=0?C.up:C.dn,'달러 대비 금 흐름')}
  // 종목 분석 > 시장 데이터: 이 종목 묶음 / 시황 분석 > 시장 전체: 시장 묶음
  box.replaceChildren();[['a','가격 변화·위치'],['b','변동성·과열'],['c','선물 시장 심리'],['d','거래대금']].forEach(([k,t])=>{if(G[k].length)box.append(foldSec('mk2:'+k,t,G[k]))});
  sum.textContent=tags.length?tags.slice(0,4).join(' · '):'눈에 띄는 쏠림 없음';sum.style.color=tags.length?C.w:C.m;
  $('mkSub').textContent=`${base()} · 바이낸스 선물${mkAt?' · '+new Date(mkAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})+' 갱신':''}`;
  note.textContent=tips.join(' ');note.hidden=!tips.length;
  const ab=$('mkAllRows');if(ab){ab.replaceChildren(...G.e);const as=$('mkAllSum');as.textContent=tagsM.length?tagsM.slice(0,4).join(' · '):'눈에 띄는 쏠림 없음';as.style.color=tagsM.length?C.w:C.m;
    $('mkAllSub').textContent=mkGAt?new Date(mkGAt).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})+' 갱신 · 5분마다':'5분마다 갱신';const an=$('mkAllNote');an.textContent=tipsM.join(' ');an.hidden=!tipsM.length}}

// ── 시황 분석 > 시장 전체: 비트코인 도미넌스(코인게코, 안 되면 코인파프리카) · 공포·탐욕 지수(alternative.me) · 코인베이스 프리미엄
// 코인베이스 프리미엄 = 코인베이스 현물(USD) ÷ (바이낸스 현물(USDT) × USDT 달러 환율) − 1. 코인베이스에 없는 코인은 BTC로 봄. 5분에 한 번
let mkG={},mkGAt=0,mkGSym='',mkGBusy=false;
const jGet=async u=>{try{const r=await fetch(u);return r.ok?await r.json():null}catch(e){return null}};
const CBX='https://api.exchange.coinbase.com/products/',BNS='https://data-api.binance.vision/api/v3/';
async function mkGLoad(force){const sym=symbol;if(mkGBusy||(!force&&sym===mkGSym&&Date.now()-mkGAt<240000))return;mkGBusy=true;
  const cbT=async p=>{const t=await jGet(CBX+p+'/ticker');return t&&+t.price?+t.price:null};
  let pb=base(),[g,fg,usd,cb,bt]=await Promise.all([jGet('https://api.coingecko.com/api/v3/global'),jGet('https://api.alternative.me/fng/?limit=8'),cbT('USDT-USD'),cbT(pb+'-USD'),mkJ('/fapi/v1/ticker/24hr?symbol=BTCUSDT')]);
  if(cb==null&&pb!=='BTC'){pb='BTC';cb=await cbT('BTC-USD')}
  let dom=null;const d=g&&g.data;
  if(d&&d.market_cap_percentage){const p=d.market_cap_percentage;dom={btc:p.btc,eth:p.eth,st:(p.usdt||0)+(p.usdc||0),tot:d.total_market_cap&&d.total_market_cap.usd,tc:d.market_cap_change_percentage_24h_usd,src:'코인게코'}}
  else{const q=await jGet('https://api.coinpaprika.com/v1/global');if(q&&q.bitcoin_dominance_percentage)dom={btc:+q.bitcoin_dominance_percentage,tot:+q.market_cap_usd,tc:+q.market_cap_change_24h,src:'코인파프리카'}}
  let pr=null;
  if(cb!=null){const u=usd||1,[bn,cc,bk]=await Promise.all([jGet(`${BNS}ticker/price?symbol=${pb}USDT`),jGet(`${CBX}${pb}-USD/candles?granularity=3600`),jGet(`${BNS}klines?symbol=${pb}USDT&interval=1h&limit=24`)]);
    if(bn&&+bn.price){const b=+bn.price*u,H=[];
      if(Array.isArray(cc)&&Array.isArray(bk)){const m=new Map(cc.map(x=>[x[0],+x[4]]));bk.forEach(k=>{const t=Math.floor(k[0]/1000),c=m.get(t);if(c)H.push({t,p:(c/(+k[4]*u)-1)*100})})}
      pr={pb,cb,bn:+bn.price,u,usdOk:!!usd,p:(cb/b-1)*100,gap:cb-b,H}}}
  mkGBusy=false;if(sym!==symbol){mkGLoad(true);return}mkGSym=sym;mkGAt=Date.now();
  mkG={dom,fg:fg&&Array.isArray(fg.data)?fg.data:null,pr,btc:bt&&bt.priceChangePercent!=null?+bt.priceChangePercent:null};mktDraw()}
const FGK={'Extreme Fear':'극단적 공포','Fear':'공포','Neutral':'중립','Greed':'탐욕','Extreme Greed':'극단적 탐욕'};
function mkGRows(row,C,pct,tags,tips){
  if(mkGSym!==symbol){row('시장 전체 데이터','불러오는 중…',C.m);return}
  const {dom,fg,pr,btc}=mkG;
  if(dom){const tc=dom.tc;let dd=null;if(btc!=null&&tc!=null)dd=dom.btc-dom.btc*(1+tc/100)/(1+btc/100); // 24시간 전 도미넌스 ≈ 지금 × (1+전체 시총 변화) ÷ (1+BTC 변화)
    row('비트코인 도미넌스',`${dom.btc.toFixed(1)}%${dd!=null?` · 24시간 ${dd>=0?'+':'−'}${Math.abs(dd).toFixed(2)}%p`:''}`,'','코인 전체 시가총액 중 BTC 비중 · '+dom.src);
    if(dd!=null&&btc!=null){const up=dd>=0.1,dn=dd<=-0.1,bu=btc>=0;
      const t=up?(bu?'비트가 시장을 끌고 감 · 알트는 덜 오름':'알트가 더 많이 빠지는 중 (비트로 피신)'):dn?(bu?'알트가 더 강함 · 알트 쪽으로 돈이 도는 중':'비트가 더 많이 빠지는 중'):'비트·알트 비슷하게 움직임';
      row('도미넌스 + BTC 가격',t,up&&!bu?C.dn:dn&&bu?C.up:C.m,`24시간 BTC ${pct(btc)}`);if(up&&!bu)tags.push('알트 약세');if(dn&&bu)tags.push('알트 강세')}
    if(dom.eth!=null)row('이더리움 도미넌스',`${dom.eth.toFixed(1)}%`,'');
    if(dom.st)row('스테이블코인 비중',`${dom.st.toFixed(1)}% (USDT+USDC)`,dom.st>=8?C.w:'','높아지면 코인에서 현금으로 빠지는 중');
    if(dom.tot)row('코인 전체 시가총액',`${(dom.tot/1e12).toFixed(2)}조 달러${tc!=null?' · 24시간 '+pct(tc):''}`,tc==null?'':tc>=0?C.up:C.dn)}
  else row('비트코인 도미넌스','불러오지 못했어요 (잠시 뒤 다시 시도)',C.m);
  if(fg&&fg.length){const v=x=>x?+x.value:null,v0=v(fg[0]),v1=v(fg[1]),v7=v(fg[7]),k=FGK[fg[0].value_classification]||fg[0].value_classification;
    row('공포·탐욕 지수',`${v0} · ${k}${v1!=null?' · 어제 '+v1:''}${v7!=null?' · 7일 전 '+v7:''}`,v0<=25?C.dn:v0>=75?C.up:'','0 극단적 공포 ~ 100 극단적 탐욕');
    if(v0<=20){tags.push('극단적 공포');tips.push('공포·탐욕 지수가 극단적 공포예요. 과거엔 이런 때 바닥 근처인 경우가 많았지만, 하락 추세 중이면 더 이어지기도 해요.')}
    if(v0>=80){tags.push('극단적 탐욕');tips.push('공포·탐욕 지수가 극단적 탐욕이에요. 과열 뒤 급한 조정이 자주 나왔어요.')}}
  if(pr){const p=pr.p,lab=p>=0.05?'미국 매수세 강함':p<=-0.05?'미국 매도세 강함':'차이 거의 없음',nm=pr.pb===base()?'':` (${pr.pb} 기준)`;
    row(`코인베이스 프리미엄${nm}`,`${p>=0?'+':''}${p.toFixed(3)}% (${pr.gap>=0?'+':'−'}$${fmtUsd(Math.abs(pr.gap))}) · ${lab}`,p>=0.05?C.up:p<=-0.05?C.dn:C.m,`코인베이스 $${fmtUsd(pr.cb)} · 바이낸스 $${fmtUsd(pr.bn*pr.u)}`);
    if(pr.H.length>=9){const H=pr.H,a=H.reduce((x,y)=>x+y.p,0)/H.length,p8=H[H.length-9].p,mx=Math.max(...H.map(x=>x.p)),mn=Math.min(...H.map(x=>x.p));
      row('프리미엄 흐름',`${H.length}시간 평균 ${a>=0?'+':''}${a.toFixed(3)}% · 8시간 전 ${p8>=0?'+':''}${p8.toFixed(3)}% · ${p>p8+0.02?'커지는 중':p<p8-0.02?'줄어드는 중':'비슷함'}`,a>=0.03?C.up:a<=-0.03?C.dn:'',`범위 ${mn.toFixed(3)} ~ ${mx.toFixed(3)}%`)}
    if(p>=0.1)tags.push('코인베이스 프리미엄');if(p<=-0.1){tags.push('코인베이스 디스카운트');tips.push('코인베이스 가격이 바이낸스보다 낮아요. 미국 쪽(기관·현물 ETF 관련) 매도가 많을 때 자주 나와요.')}}
  else row('코인베이스 프리미엄','불러오지 못했어요 (잠시 뒤 다시 시도)',C.m)}
const fmtUsd=v=>v>=1000?Math.round(v).toLocaleString('en-US'):v>=1?v.toFixed(2):v.toPrecision(4);

// ── 시황 분석 > 고래 체결: 바이낸스 선물 aggTrade 실시간 스트림에서 기준 금액 이상인 시장가 체결만 모음
// 같은 ms·같은 방향 체결은 한 주문이 여러 가격에 나뉜 것으로 보고 합침. 시황 분석이 열려 있는 동안만 연결
let whAll=[],whView=lsGet('whView')==='all'?'all':'big',whMore=false; // whAll = 금액과 상관없이 최근 시장가 체결
let whWs=null,whSym='',whL=[],whSince=0,whTot={b:0,s:0},whPend=null,whTm=null,whDrawAt=0;
const WH_OPT=[['auto','자동'],[1e5,'10만$'],[5e5,'50만$'],[1e6,'100만$'],[5e6,'500만$']];
function whAuto(){const b=base();return b==='BTC'?1e6:b==='ETH'?5e5:['SOL','XRP','BNB','DOGE'].includes(b)?2e5:1e5}
function whMin(){const v=lsGet('whMin');return v&&v!=='auto'&&+v>0?+v:whAuto()}
function whAdd(t,buy,q,v,px){ // t ms
  if(whPend&&whPend.t===t&&whPend.buy===buy){whPend.q+=q;whPend.v+=v;whPend.px=px;return}
  whFlush();whPend={t,buy,q,v,px}}
function whFlush(){const p=whPend;whPend=null;if(!p)return;if(p.buy)whTot.b+=p.v;else whTot.s+=p.v;whAll.unshift(p);if(whAll.length>200)whAll.length=100;if(p.v<whMin())return;whL.unshift(p);if(whL.length>300)whL.length=300}
function whStop(reset){if(reset){whL=[];whAll=[];whTot={b:0,s:0};whPend=null;whSince=0}if(whWs){try{whWs.onclose=null;whWs.close()}catch(e){}}whWs=null;whConn=0;clearTimeout(whTm);whTm=null}
async function whStart(){if($('pgTrend').hidden&&!mwWant())return;const sym=symbol;if(whWs&&whSym===sym)return;whStop();
  if(whSym!==sym){whL=[];whAll=[];whMore=false;whTot={b:0,s:0};whPend=null;whSince=0;whSym=sym}
  const host='wss://fstream.binance.com/market';
  let ws;try{ws=new WebSocket(`${host}/ws/${sym.toLowerCase()}@aggTrade`)}catch(e){return}whWs=ws;ws.onopen=()=>{whConn=Date.now()};
  ws.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch(x){return}if(m.e!=='aggTrade'||symbol!==whSym)return;const p=+m.p,q=+m.q;whAdd(m.T,!m.m,q,p*q,p);whDrawSoon();mwSoon()};
  ws.onclose=()=>{if(whWs===ws){whWs=null;if(!$('pgTrend').hidden||mwWant())whTm=setTimeout(whStart,3000)}};
  if(!whSince){const r=await mkJ(`/fapi/v1/aggTrades?symbol=${sym}&limit=1000`);if(symbol!==sym)return;
    if(Array.isArray(r)&&r.length&&!whSince){const keep=whL,kt=whTot,ka=whAll;whL=[];whAll=[];whTot={b:0,s:0};whPend=null;r.forEach(x=>whAdd(x.T,!x.m,+x.q,+x.p*+x.q,+x.p));whFlush();
      const last=r[r.length-1].T;whL=keep.filter(x=>x.t>last).concat(whL);whAll=ka.filter(x=>x.t>last).concat(whAll).slice(0,100);whTot={b:whTot.b+kt.b,s:whTot.s+kt.s};whSince=r[0].T}else if(!whSince)whSince=Date.now();
    whDraw()}}
function whDrawSoon(){const now=Date.now();if(now-whDrawAt>1000){whDrawAt=now;whDraw()}else if(!whDraw.q){whDraw.q=setTimeout(()=>{whDraw.q=null;whDrawAt=Date.now();whDraw()},1000)}}
function whDraw(){const box=$('whRows');if(!box||$('pgTrend').hidden)return;
  const set=$('whSet'),cur=lsGet('whMin')||'auto';
  if(!set.children.length){WH_OPT.forEach(([v,l])=>{const b=document.createElement('button');b.type='button';b.className='btn2';b.dataset.v=v;b.textContent=l;set.append(b)});
    set.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;try{lsSet('whMin',b.dataset.v)}catch(x){}whL=[];whAll=[];whTot={b:0,s:0};whSince=0;whStop();whStart();whDraw();whHDraw();whCDraw()});
    $('whView').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;whView=b.dataset.v;whMore=false;try{lsSet('whView',whView)}catch(x){}whDraw()});
    $('whLogMore').addEventListener('click',()=>{whMore=true;whDraw()})}
  $('whView').querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===whView));
  set.querySelectorAll('[data-v]').forEach(b=>{b.setAttribute('aria-pressed',b.dataset.v===String(cur));if(b.dataset.v==='auto')b.textContent=`자동 (${whAuto()/1e4}만$)`});
  const min=whMin(),L=whL.filter(x=>x.v>=min),now=Date.now(),sum=$('whSum');
  const W=L.filter(x=>now-x.t<=3600e3),bs=W.filter(x=>x.buy),ss=W.filter(x=>!x.buy),bv=bs.reduce((a,x)=>a+x.v,0),sv=ss.reduce((a,x)=>a+x.v,0);
  const mins=whSince?Math.max(1,Math.round((now-whSince)/60000)):0,span=mins>=60?'1시간':mins?`${mins}분`:'';
  const C={up:'var(--up)',dn:'var(--dn)',m:'var(--mute)'};box.replaceChildren();
  $('whSub').textContent=`${base()} · 바이낸스 선물 · ${(min/1e4).toLocaleString('ko-KR')}만 달러 이상${whWs&&whWs.readyState===1?' · 실시간':' · 연결 중…'}`;
  if(!whSince){sum.textContent='불러오는 중…';sum.style.color=C.m;$('whLog').replaceChildren();$('whLogMore').hidden=true;return}
  if(!W.length){sum.textContent=`최근 ${span} 고래 체결 없음`;sum.style.color=C.m}
  else{const net=bv-sv,r=bv/(bv+sv);sum.textContent=net>=0?`고래 매수 우세 · 순매수 ${mkUsd(net)}`:`고래 매도 우세 · 순매도 ${mkUsd(-net)}`;sum.style.color=Math.abs(r-0.5)<0.1?C.m:net>=0?C.up:C.dn}
  const row=(k,v,col,sub)=>{const r=document.createElement('div');r.className='row';const x=document.createElement('span'),y=document.createElement('span');x.textContent=k;
    if(sub){const sm=document.createElement('small');sm.textContent=sub;sm.style.cssText='display:block;color:var(--mute);font-size:11px';x.append(sm)}y.textContent=v;y.style.textAlign='right';if(col)y.style.color=col;r.append(x,y);box.append(r)};
  if(W.length){const bar=document.createElement('div');bar.className='whbar';const a=document.createElement('i'),b=document.createElement('i');a.style.cssText=`width:${bv/(bv+sv)*100}%;background:var(--up)`;b.style.cssText=`flex:1;background:var(--dn)`;bar.append(a,b);box.append(bar)}
  row(`고래 매수 (최근 ${span})`,`${bv?mkUsd(bv):'0'} · ${bs.length}건`,C.up);
  row(`고래 매도 (최근 ${span})`,`${sv?mkUsd(sv):'0'} · ${ss.length}건`,C.dn);
  const all=whTot.b+whTot.s,lv=L.reduce((a,x)=>a+x.v,0);if(all>=1e5)row('시장가 체결 중 고래 비중',`${(lv/all*100).toFixed(0)}%`,'',`연 뒤 전체 시장가 체결 ${mkUsd(all)} 중`);
  if(L.length){const mx=L.reduce((a,x)=>x.v>a.v?x:a);row('가장 큰 체결',`${mx.buy?'매수':'매도'} ${mkUsd(mx.v)} · ${fmt(mx.px)}`,mx.buy?C.up:C.dn,new Date(mx.t).toLocaleTimeString('ko-KR',{hour12:false}))}
  const A=whView==='all'?whAll:L,n=whMore?100:20;
  if(A.length)$('whLog').replaceChildren(...A.slice(0,n).map(x=>whLi(x,min)));
  else{const li=document.createElement('li');li.style.cssText='display:block;color:var(--mute)';li.textContent=whView==='all'?'아직 체결이 없어요':'아직 고래 체결이 없어요. 기준 금액을 낮추거나 전체를 눌러 보세요';$('whLog').replaceChildren(li)}
  $('whLogMore').hidden=whMore||A.length<=n;whCDrawSoon()}

// ── 고래 체결 > 과거 기록: 봉별 시장가 매수·매도 합계(봉 데이터의 테이커 매수 거래대금 = 상장 때부터 있음)와, 봉을 누르면 그 봉 안의 고래 체결
// 개별 체결(aggTrades)은 바이낸스가 최근 48시간 것만 내줌. 한 번 끝까지 훑은 15분 조각은 10만 달러 이상 체결을 기기에 저장해 두고 그 뒤에도 보여 줌
const WHH_SEC={'15m':900,'1h':3600,'1d':86400},WHH_KEEP=48*3600e3,WHH_FLOOR=1e5,WHH_CAP=2000;
let whH={key:'',iv:['15m','1h','1d'].includes(lsGet('whHIv'))?lsGet('whHIv'):'1h',end:0,L:[],done:false,busy:0,err:false},whHTok=0,whHOpen=0,whHScan=null,whHAll=false,whHErr=false,whHRes=new Map(),whReqT=[];
const whUsd=v=>v>=1e8?`${(v/1e8).toFixed(v>=1e10?0:v>=1e9?1:2)}억`:v>=1e4?`${Math.round(v/1e4).toLocaleString('en-US')}만`:Math.round(v).toLocaleString('en-US');
const whHT=(t,iv)=>{const d=new Date(t+KST*1000),p=n=>String(n).padStart(2,'0'),y=d.getUTCFullYear(),D=`${p(d.getUTCMonth()+1)}/${p(d.getUTCDate())}`;return (y!==new Date(Date.now()+KST*1000).getUTCFullYear()?String(y).slice(2)+'/':'')+D+(iv==='1d'?'':` ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`)};
const whHOn=()=>!$('pgTrend').hidden&&$('pgTrend').dataset.pt==='wh';
const whHDb=(mode,f)=>new Promise(ok=>{try{const q=indexedDB.open('btcWhale',1);q.onupgradeneeded=()=>q.result.createObjectStore('b');q.onerror=()=>ok(null);
  q.onsuccess=()=>{const D=q.result;try{const tx=D.transaction('b',mode),g=f(tx.objectStore('b')),end=v=>{D.close();ok(v)};tx.oncomplete=()=>end(g?g.result:null);tx.onerror=tx.onabort=()=>end(null)}catch(e){D.close();ok(null)}}}catch(e){ok(null)}});
const whHSave=(k,L)=>whHDb('readwrite',S=>{const c=S.count();c.onsuccess=()=>{ // 넘치면 먼저 저장한 봉부터 지움
  let n=c.result-WHH_CAP+1;if(n>0){const A=S.getAll(),K=S.getAllKeys();K.onsuccess=()=>{K.result.map((x,i)=>[x,A.result[i].at||0]).sort((a,b)=>a[1]-b[1]).slice(0,n).forEach(x=>S.delete(x[0]))}}S.put({at:Date.now(),L},k)}});
function whHReset(iv,end){whHTok++;whHStop();if(iv)whH.iv=iv;whH={key:symbol+whH.iv,iv:whH.iv,end:end||0,L:[],done:false,busy:0,err:false};whHOpen=0}
function whHStop(){if(whHScan){whHScan.off=true;whHScan=null}}
const whHRow=k=>({t:k[0],e:k[6],v:+k[7],b:+k[10],c:+k[4]});
async function whHLoad(more){if(!whHOn())return;if(whH.key!==symbol+whH.iv)whHReset();if(whH.busy)return;
  const H=whH,my=whHTok,sec=WHH_SEC[H.iv]*1000,n=H.iv==='1d'?30:24,first=H.L[0];
  let q='';
  if(more){if(H.done||!H.L.length)return;q=`&limit=${n}&endTime=${H.L[H.L.length-1].t-1}`}
  else if(first){if(H.end)return;const k=Math.ceil((Date.now()-first.t)/sec)+1;if(k>n){H.L=[];H.done=false;q=`&limit=${n}`}else q=`&limit=${k}`}
  else q=`&limit=${n}${H.end?`&endTime=${H.end}`:''}`;
  H.busy=1;whHDraw();const r=await mkJ(`/fapi/v1/klines?symbol=${symbol}&interval=${H.iv}${q}`);
  if(my!==whHTok)return;H.busy=0;H.err=!Array.isArray(r);
  if(!H.err){const m=new Map(H.L.map(x=>[x.t,x]));r.forEach(k=>m.set(k[0],whHRow(k)));H.L=[...m.values()].sort((a,b)=>b.t-a.t);if((more||!first)&&r.length<n)H.done=true}
  whHDraw()}
// 요청 한도(1분 2400, aggTrades 한 번에 20)를 앱의 다른 요청과 나눠 쓰려고 1분에 80번까지만. 과거 데이터 분석이 봉을 받는 동안은 쉼 (같이 받으면 한도에 걸려 봉을 못 불러옴)
async function whHReq(u,S){for(let k=0;k<5;k++){
  for(;;){if(S.off)return null;const now=Date.now();whReqT=whReqT.filter(x=>now-x<60e3);if(whReqT.length<80&&now>=bnHold&&bnUsed()<=1400&&!btFg())break;S.wait=true;S.tick();await new Promise(z=>setTimeout(z,1000))}
  S.wait=false;whReqT.push(Date.now());
  try{const r=await fetch('https://fapi.binance.com/fapi/v1/aggTrades?'+u);if(r.ok)return await r.json();
    if(r.status===418)return null;
    if(r.status===429){const ra=+r.headers.get('retry-after');S.wait=true;S.tick();await new Promise(z=>setTimeout(z,Math.min(60,ra>0?ra:10)*1000));continue}}catch(e){}
  await new Promise(z=>setTimeout(z,800*(k+1)))}return null}
// 15분 조각 하나를 훑어 고래 체결만 돌려줌. 기록의 봉(15분·1시간)과 고래 차트가 같은 조각을 나눠 씀. 결과: {L,fin,to} · {old} · {err} · null(멈춤)
const WHQ=900e3,whQKey=(sym,t)=>`${sym}|${t}`;
async function whQScan(sym,t,S){const k=whQKey(sym,t),old=whHRes.get(k);if(old&&(old.fin||old.old))return old; // {none}(메인 차트가 저장 기록만 찾아본 조각)은 여기서 새로 받음
  const set=o=>{if(whHRes.size>1500)whHRes.clear();whHRes.set(k,o);return o};
  const sv=await whHDb('readonly',s=>s.get(k));if(S.off)return null;if(sv&&Array.isArray(sv.L))return set({L:sv.L,fin:true,to:t+WHQ-1});
  const now=Date.now(),e=t+WHQ-1,end=Math.min(e,now),fin=e<now;if(t<now-WHH_KEEP)return set({old:true});
  const sy=`symbol=${sym}`,a=await whHReq(`${sy}&startTime=${t}&endTime=${end}&limit=1000`,S);if(S.off)return null;if(!Array.isArray(a))return{err:true};
  const P=[a];
  if(a.length===1000){ // 끝 번호를 먼저 알아내 나머지 쪽을 네 개씩 같이 받음
    let z=fin?await whHReq(`${sy}&startTime=${e+1}&endTime=${Math.min(now,e+3599999)}&limit=1`,S):null;if(S.off)return null;
    if(!Array.isArray(z)||!z.length){z=await whHReq(`${sy}&limit=1`,S);if(S.off)return null;if(!Array.isArray(z)||!z.length)return{err:true}}
    const from=a[999].a+1,N=Math.max(0,Math.ceil((z[0].a-from+1)/1000));let i=0,ng=false,got=0;
    await Promise.all([0,1,2,3].map(async()=>{while(i<N&&!ng&&!S.off){const j=i++,r=await whHReq(`${sy}&fromId=${from+j*1000}&limit=1000`,S);if(!Array.isArray(r)){ng=true;return}P[j+1]=r;S.p=++got/N;S.tick()}}));
    if(S.off)return null;if(ng)return{err:true}}
  // 같은 ms·같은 방향은 한 주문으로 합침 (실시간 목록과 같은 방식)
  const L=[];let c=null;const fl=()=>{if(c&&c.v>=WHH_FLOOR)L.push(c)};
  for(const pg of P)for(const m of pg){if(m.T<t||m.T>end)continue;const p=+m.p,q=+m.q,b=!m.m;if(c&&c.t===m.T&&c.buy===b){c.q+=q;c.v+=p*q;c.px=p}else{fl();c={t:m.T,buy:b,q,v:p*q,px:p}}}
  fl();L.reverse();S.p=0;if(fin)whHSave(k,L);return set({L,fin,to:end})}
const whHQs=x=>{const A=[];for(let t=x.e+1-WHQ;t>=x.t;t-=WHQ)if(t<=Date.now())A.push(t);return A}; // 봉 안의 15분 조각, 최신부터
async function whHOpenBar(x){whHStop();if(whHOpen===x.t){whHOpen=0;whHDraw();return}whHOpen=x.t;whHAll=false;whHErr=false;
  const Q=whHQs(x),S={off:false,p:0,wait:false,i:0,n:Q.length,tick:whHDraw},sym=symbol;whHScan=S;whHDraw();
  for(const t of Q){const r=await whQScan(sym,t,S);if(S.off)return;if(!r||r.err){whHErr=true;break}S.i++;S.p=0;whHDraw()}
  if(whHScan===S)whHScan=null;whHDraw()}
function whLi(x,min){const li=document.createElement('li');if(x.v>=min*5)li.className='big';
  const t=document.createElement('span');t.textContent=new Date(x.t+KST*1000).toISOString().slice(11,19);t.style.color='var(--mute)';
  const v=document.createElement('span');v.className='whv';v.style.color=x.buy?'var(--up)':'var(--dn)';v.textContent=`${x.buy?'매수':'매도'} ${x.v>=1e4?mkUsd(x.v):Math.round(x.v).toLocaleString('en-US')+' 달러'}`;
  const sm=document.createElement('small');sm.textContent=`${+x.q.toPrecision(4)} ${base()}`;v.append(sm);
  const p=document.createElement('span');p.textContent=fmt(x.px);li.append(t,v,p);return li}
function whHInit(){const seg=$('whHIv');if(seg.dataset.on)return;seg.dataset.on='1';
  seg.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b||b.dataset.v===whH.iv)return;try{lsSet('whHIv',b.dataset.v)}catch(x){}whHReset(b.dataset.v,whH.end);whHLoad()});
  $('whHDate').addEventListener('change',e=>{const d=Date.parse(e.target.value+'T00:00:00Z');if(e.target.value&&!(d>0))return;whHReset(null,e.target.value?d-KST*1000+864e5-1:0);if(whH.end>=Date.now())whH.end=0;whHLoad()});
  $('whHNow').addEventListener('click',()=>{$('whHDate').value='';whHReset();whHLoad()});
  $('whHMore').addEventListener('click',()=>{if(whH.err&&!whH.L.length)whHLoad();else whHLoad(true)});
  $('whHist').addEventListener('click',e=>{if(e.target.closest('.whm')){whHAll=true;whHDraw();return}
    const h=e.target.closest('.whh');if(!h)return;const x=whH.L.find(q=>q.t===+h.dataset.t);if(!x)return;
    if(whH.iv==='1d'){whHReset('1h',x.e);if(x.e>=Date.now())whH.end=0;else $('whHDate').value='';whHLoad();return} // 하루를 누르면 그날의 1시간 봉으로
    whHOpenBar(x)})}
function whHDraw(){if(!whHOn())return;whHInit();const H=whH,ul=$('whHist'),mk=(g,c,t)=>{const e=document.createElement(g);if(c)e.className=c;if(t!=null)e.textContent=t;return e};
  $('whHIv').querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===H.iv));$('whHNow').hidden=!H.end;
  const V=H.L.reduce((a,x)=>a+x.v,0),B=H.L.reduce((a,x)=>a+x.b,0),sum=$('whHSum');
  if(!H.L.length){sum.textContent=H.busy?'불러오는 중…':H.err?'불러오지 못했어요':'이때는 기록이 없어요';sum.style.color='var(--mute)'}
  else{const n=B*2-V;sum.textContent=`${whHT(H.L[H.L.length-1].t,H.iv)}부터 ${H.L.length}개 봉 · ${n>=0?'시장가 순매수':'시장가 순매도'} ${whUsd(Math.abs(n))} 달러`;sum.style.color=n>=0?'var(--up)':'var(--dn)'}
  const min=whMin();
  ul.replaceChildren(...H.L.map(x=>{const li=mk('li'),s=x.v-x.b,n=x.b-s,on=whHOpen===x.t&&H.iv!=='1d',h=mk('button','whh');h.type='button';h.dataset.t=x.t;if(H.iv!=='1d')h.setAttribute('aria-expanded',on);
    const t=mk('span','wht',whHT(x.t,H.iv)),m=mk('span','whm2'),l=mk('span','whn');const b=mk('b',null,whUsd(x.b)),d=mk('b',null,whUsd(s));b.prepend(mk('i',null,'매수 '));d.prepend(mk('i',null,'매도 '));b.style.color='var(--up)';d.style.color='var(--dn)';l.append(b,d);
    const bar=mk('span','whbar'),i1=mk('i'),i2=mk('i');i1.style.cssText=`width:${x.v?x.b/x.v*100:50}%;background:var(--up)`;i2.style.cssText='flex:1;background:var(--dn)';bar.append(i1,i2);m.append(l,bar);
    const r=mk('span','whd',(n>=0?'+':'−')+whUsd(Math.abs(n)));r.style.color=n>=0?'var(--up)':'var(--dn)';r.append(mk('em',null,H.iv==='1d'?'›':on?'▾':'▸'));h.append(t,m,r);li.append(h);
    if(on)li.append(whHBody(x,min,mk));return li}));
  const mo=$('whHMore');mo.hidden=!(H.L.length?!H.done:H.err);mo.disabled=!!H.busy;mo.textContent=H.busy?'불러오는 중…':H.err?'다시 시도':'더 예전 기록 보기'}
function whHBody(x,min,mk){const d=mk('div','whb'),say=t=>{d.append(mk('p','live',t));return d},Q=whHQs(x),R=Q.map(t=>whHRes.get(whQKey(symbol,t))),S=whHScan;
  if(S)say(`${S.wait?'바이낸스 요청 한도를 지키느라 잠깐 쉬는 중':'이 봉의 체결을 훑는 중'}… ${Math.round((S.i+S.p)/S.n*100)}%`);
  if(whHErr)say('체결을 다 불러오지 못했어요. 봉을 접었다가 다시 눌러 주세요.');
  const old=R.filter(r=>r&&r.old).length,ok=R.filter(r=>r&&r.L);
  if(old===Q.length)return say('바이낸스는 하나하나의 체결을 최근 48시간 것만 내줘요. 이 봉은 매수·매도 합계만 볼 수 있어요.');
  if(!ok.length)return d;if(old)say('48시간이 지난 앞부분은 빠져 있어요.');
  const L=ok.flatMap(r=>r.L).filter(q=>q.v>=min),B=L.filter(q=>q.buy),A=L.filter(q=>!q.buy),s=A=>A.reduce((a,q)=>a+q.v,0),part=S||whHErr?' (불러온 만큼)':ok.some(r=>!r.fin)?' (누른 때까지)':'';
  if(!L.length)return say(`${whUsd(min)} 달러 이상 고래 체결이 없어요${part}`);
  say(`고래(${whUsd(min)} 달러 이상) 매수 ${whUsd(s(B))} · ${B.length}건, 매도 ${whUsd(s(A))} · ${A.length}건${part}`);
  const ul=mk('ul','log whl');ul.append(...L.slice(0,whHAll?1e9:20).map(q=>whLi(q,min)));d.append(ul);
  if(!whHAll&&L.length>20){const m=mk('button','btn2 logmore whm',`나머지 ${L.length-20}건 보기`);m.type='button';d.append(m)}
  return d}

// ── 고래 체결 차트: 봉 위에 고래 매수(봉 아래 초록 원)·매도(봉 위 빨간 원)를 금액만큼 크게, 아래 칸엔 봉마다 고래 순매수 막대와 누적선(노랑)
// 차트 안에는 글자를 넣지 않고(Son 결정) 범례·숫자는 차트 밖에 둠. 체결은 최신 15분 조각부터 훑어 오는 대로 그리고, 그 뒤는 실시간 체결(whL)로 이음
const WHC={'1h':['1m',60,60],'4h':['5m',300,48],'24h':['15m',900,96]};
let whC=null,whCS=null,whCH=null,whCN=null,whCK='',whCR='1h',whCB=[],whCSym='',whCScan=null,whCBusy=false,whCSel=0,whCErr=false,whCFit=false,whConn=0,whCM=new Map(),whCTok=0;
const whCOn=()=>whHOn()&&!!window.LightweightCharts;
function whCStop(){if(whCScan){whCScan.off=true;whCScan=null}}
function whCReset(){whCTok++;whCStop();whCB=[];whCBusy=false;whCSel=0;whCErr=false;whCSym=symbol;whCFit=true}
async function whCLoad(){if(!whCOn())return;whCInit();if(whCSym!==symbol)whCReset();if(whCBusy)return;const [iv,sec,n]=WHC[whCR],sym=symbol,my=whCTok;whCBusy=true;whCDraw();
  const r=await mkJ(`/fapi/v1/klines?symbol=${sym}&interval=${iv}&limit=${n}`);if(my!==whCTok)return;whCBusy=false;
  if(Array.isArray(r)&&r.length)whCB=r.map(k=>({t:k[0],o:+k[1],h:+k[2],l:+k[3],c:+k[4]}));else if(!whCB.length)whCErr=true;
  whCDraw();if(whCB.length&&!whCScan)whCRun(sym)}
// 실시간 연결이 조각을 훑은 때보다 늦게(다시) 붙었으면 사이가 비므로 그 조각만 다시 훑음
async function whCRun(sym){const S={off:false,p:0,wait:false,i:0,n:1,tick:whCDrawSoon};whCScan=S;whCErr=false;
  const t0=Math.floor(whCB[0].t/WHQ)*WHQ,Q=[];for(let t=Math.floor(Date.now()/WHQ)*WHQ;t>=t0;t-=WHQ){const r=whHRes.get(whQKey(sym,t));if(!r||!(r.fin||r.old||(r.L&&r.to>=whConn&&whConn&&Date.now()<t+WHQ)))Q.push(t)}
  S.n=Q.length||1;for(const t of Q){const r=await whQScan(sym,t,S);if(S.off)return;if(!r||r.err){whCErr=true;break}S.i++;S.p=0;whCDraw()}
  if(whCScan===S)whCScan=null;whCDraw()}
function whCTrades(){const min=whMin(),t0=whCB[0].t,M=[];let to=0; // to = 조각으로 받은 가장 늦은 시각. 그 뒤는 실시간 체결
  for(let t=Math.floor(t0/WHQ)*WHQ;t<=Date.now();t+=WHQ){const r=whHRes.get(whQKey(whCSym,t));if(r&&r.L){to=Math.max(to,r.to);for(const q of r.L)if(q.v>=min&&q.t>=t0)M.push(q)}}
  if(whSym===whCSym)for(const q of whL)if(q.v>=min&&q.t>=t0&&q.t>to)M.push(q);
  return M}
function whCDrawSoon(){if(whCDraw.q)return;whCDraw.q=setTimeout(()=>{whCDraw.q=null;whCDraw()},500)}
function whCInit(){const seg=$('whCRng');if(seg.dataset.on)return;seg.dataset.on='1';
  seg.addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b||b.dataset.v===whCR)return;whCR=b.dataset.v;whCReset();whCLoad()})}
function whCMake(){whC=LightweightCharts.createChart($('whChart'),AN_OPT());const x=whCB[whCB.length-1].c,pd=x>=1000?1:Math.min(8,Math.max(2,4-Math.floor(Math.log10(x))));
  whC.priceScale('right').applyOptions({scaleMargins:{top:0.08,bottom:0.34}});
  whCS=whC.addCandlestickSeries({upColor:'#4b5563',downColor:'#2f3640',borderUpColor:'#848e9c',borderDownColor:'#5e6673',wickUpColor:'#848e9c',wickDownColor:'#5e6673',priceLineVisible:false,priceFormat:{type:'price',precision:pd,minMove:1/10**pd}});
  const o={priceLineVisible:false,lastValueVisible:false};whCH=whC.addHistogramSeries({...o,priceScaleId:'net'});whCN=whC.addLineSeries({...o,priceScaleId:'cum',color:'#fcd535',lineWidth:2,crosshairMarkerVisible:false});
  ['net','cum'].forEach(k=>whC.priceScale(k).applyOptions({scaleMargins:{top:0.74,bottom:0.02}}));
  whC.subscribeClick(p=>{const t=p&&p.time;whCSel=t&&t!==whCSel?t:0;whCDraw()})}
function whCDraw(){if(!whCOn())return;whCInit();$('whCRng').querySelectorAll('[data-v]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===whCR));
  const box=$('whChart'),st=$('whCStat'),nt=$('whCNote');
  if(!whCB.length||whCSym!==symbol){st.textContent=whCErr?'차트를 불러오지 못했어요. 1분 뒤 다시 시도해요':'불러오는 중…';st.style.color='var(--mute)';nt.textContent='';return}
  const sec=WHC[whCR][1]*1000,key=whCSym+whCR;
  // 새 봉이 시작됐거나 값이 움직였으면 실시간 체결가로 마지막 봉을 이어 그림 (1분마다 받는 봉으로 다시 맞춤)
  if(whSym===whCSym&&whAll.length){const q=whAll[0],l=whCB[whCB.length-1],t=Math.floor(q.t/sec)*sec;if(t===l.t){l.c=q.px;l.h=Math.max(l.h,q.px);l.l=Math.min(l.l,q.px)}else if(t>l.t){whCB.push({t,o:q.px,h:q.px,l:q.px,c:q.px});if(whCB.length>WHC[whCR][2])whCB.shift()}}
  if(whC&&whCK!==key){whC.remove();whC=null}if(!whC){whCK=key;whCMake();whCFit=true}
  const M=whCTrades(),T=whCM=new Map(whCB.map(b=>[b.t,{b:0,s:0,bn:0,sn:0}])),A={b:0,s:0,bn:0,sn:0,bq:0,sq:0};
  for(const q of M){const o=T.get(Math.floor(q.t/sec)*sec);if(!o)continue;if(q.buy){o.b+=q.v;o.bn++;A.b+=q.v;A.bn++;A.bq+=q.q}else{o.s+=q.v;o.sn++;A.s+=q.v;A.sn++;A.sq+=q.q}}
  const X=t=>t/1000+KST,mx=Math.max(1,...[...T.values()].map(o=>Math.max(o.b,o.s))),mks=[],hs=[],cs=[];let cum=0;
  for(const b of whCB){const o=T.get(b.t),time=X(b.t),z=v=>0.4+1.8*Math.sqrt(v/mx),n=o.b-o.s;cum+=n;
    if(o.s)mks.push({time,position:'aboveBar',shape:'circle',color:'rgba(246,70,93,.85)',size:z(o.s)});if(o.b)mks.push({time,position:'belowBar',shape:'circle',color:'rgba(14,203,129,.85)',size:z(o.b)});
    hs.push({time,value:n,color:n>=0?'rgba(14,203,129,.55)':'rgba(246,70,93,.55)'});cs.push({time,value:cum})}
  whCS.setData(whCB.map(b=>({time:X(b.t),open:b.o,high:b.h,low:b.l,close:b.c})));whCS.setMarkers(mks);whCH.setData(hs);whCN.setData(cs);
  if(whCFit){whCFit=false;whC.timeScale().fitContent()}
  let miss=false;for(let t=Math.floor(whCB[0].t/WHQ)*WHQ;t<=Date.now()-WHQ;t+=WHQ){const x=whHRes.get(whQKey(whCSym,t));if(!x||x.none)miss=true} // 아직 안 받은 조각이 있으면 합계를 다 된 것처럼 보이지 않게
  const S=whCScan,n=A.b-A.s;if(S)st.textContent=`${S.wait?'요청 한도를 지키느라 잠깐 쉬는 중':'체결을 최신부터 훑는 중'}… ${Math.round((S.i+S.p)/S.n*100)}%`;
  else if(miss&&!whCErr)st.textContent='체결을 이어서 받는 중…';
  else if(whCErr)st.textContent='체결을 다 불러오지 못했어요. 1분 뒤 이어서 받아요';
  else st.textContent=A.bn+A.sn?`고래 ${n>=0?'순매수':'순매도'} ${whUsd(Math.abs(n))} 달러`:'이 기간엔 고래 체결이 없어요';
  st.style.color=S||miss||whCErr||!(A.bn+A.sn)?'var(--mute)':n>=0?'var(--up)':'var(--dn)';
  const o=whCSel&&T.get((whCSel-KST)*1000);
  nt.textContent=o?`${whHT((whCSel-KST)*1000,'')} 봉 · 매수 ${whUsd(o.b)} (${o.bn}건) · 매도 ${whUsd(o.s)} (${o.sn}건)`:
    A.bn+A.sn?`매수 ${whUsd(A.b)} (${A.bn}건${A.bq?', 평균 '+fmt(A.b/A.bq):''}) · 매도 ${whUsd(A.s)} (${A.sn}건${A.sq?', 평균 '+fmt(A.s/A.sq):''})`:''}

// ── 메인 차트의 고래 매수·매도 (Son 결정 12/30: 봉 위 원은 지저분해서 빼고, 아래 막대 + 고래 매수가 크게 몰린 봉만 색칠)
// 1시간봉까지(선물): 고래 체결(whMin 이상)의 봉별 순매수. 최신 15분 조각부터 화면에 보이는 만큼, 최대 24시간 전까지 받고 그보다 앞은 기기에 저장된 것만.
// 그보다 긴 봉(또는 현물): 개별 체결을 받을 수 없어 봉 데이터의 전체 시장가 매수 - 매도.
// 크게 몰린 봉 색: 매수는 노랑, 매도는 파랑 (Son 결정 12/31). 초록·빨강(오르내림)·하늘·보라(롱·숏 진입 봉)와 겹치지 않게
const MW_BUY='#fcd535',MW_SELL='#2f6bff',MW_NET=24*3600e3,MW_MAX=72*3600e3,MW_WIN=100;
let mwOn=true,mwS=null,mwHot=new Map(),mwPaint={},mwKey='',mwScan=null,mwT=null,mwVol=null;
const mwWhale=()=>market==='futures'&&ivSec(interval)<=3600;
const mwWant=()=>mwOn&&mwWhale()&&bars.length>0&&!homeOn&&!pgCur&&$('anPage').hidden&&!document.hidden;
const mwRow=b=>{const o={time:b.t,open:b.o,high:b.h,low:b.l,close:b.c},p=mwPaint[b.t]||mwHot.get(b.t);if(p){o.color=p;o.wickColor=p;o.borderColor=p}return o};
// 봉별 순매수. 체결을 아직 다 받지 못한 봉은 빼서 반쪽 합계를 보이지 않게 함
const mwTot=b=>b.qv>0&&b.bv>=0?2*b.bv-b.qv:null; // 전체 시장가 매수 - 매도
function mwNets(){const N=new Map();if(!mwWhale()){for(const b of bars){const n=mwTot(b);if(n!=null)N.set(b.t,n)}return N}
  const sec=ivSec(interval)*1000,now=Date.now(),min=whMin(),live=whSym===symbol&&whWs&&whConn,Q=new Map();
  const chunk=t=>{if(Q.has(t))return Q.get(t);const x=whHRes.get(whQKey(symbol,t));let o=null;
    if(x&&x.L)o={L:x.L,to:x.to};else if(live&&whSince&&whConn<=t)o={L:[],to:t-1};
    if(o){o.L=o.L.filter(q=>q.v>=min);if(whSym===symbol)o.L=o.L.concat(whL.filter(q=>q.v>=min&&q.t>o.to&&q.t<t+WHQ&&q.t>=t))}Q.set(t,o);return o};
  for(let i=bars.length-1;i>=0;i--){const a=(bars[i].t-KST)*1000,e=a+sec;if(a<now-MW_MAX-sec)break;let n=0,ok=true;
    for(let t=Math.floor(a/WHQ)*WHQ;t<e&&t<=now;t+=WHQ){const c=chunk(t);if(!c){ok=false;break}for(const q of c.L)if(q.t>=a&&q.t<e)n+=q.buy?q.v:-q.v}
    if(ok)N.set(bars[i].t,n)}
  return N}
// 색칠 기준 (Son 요청 12/30: 설정에서 직접, 12/31: 매도도 같은 기준으로). 종목·봉마다 따로 저장. v: 달러(0 = 자동)
// k: 'tk' 전체 시장가 매수·매도 차이(기본) · 'net' 아래 막대 값(1시간봉까지 고래만) · 'all' 봉 전체 거래금액
// 자동: 'tk'는 비트코인 선물이면 MW_BTC(2025.1~2026.12 봉 중 차이가 큰 위 1%, 15분봉 1.5억 달러), 그 밖에는 불러온 봉 중 위 1%. 'net'·'all'은 최근 100개 봉 중 위 20%
const MW_BTC={'15m':1.5e8,'30m':2.2e8,'1h':3.2e8,'2h':4.5e8,'4h':6.2e8,'6h':8e8,'12h':11e8,'1d':18e8,'3d':50e8,'1w':70e8};
const mwFix=()=>mwCfg.v||(mwCfg.k==='tk'&&market==='futures'&&symbol==='BTCUSDT'&&MW_BTC[interval])||0;
let mwCfg={k:'tk',v:0};
function mwLoadCfg(){let c=null;try{c=JSON.parse(lsGet('btcMwCfg')||'null')}catch(e){}
  const v=c&&c.v>0&&isFinite(c.v)?+c.v:0,k=c&&['tk','net','all'].includes(c.k)?c.k:'tk';mwCfg={k:k==='net'&&!v&&!c.m?'tk':k,v};mwUi()} // m 없는 'net' 자동은 예전 기본값이라 새 기본으로. 직접 넣은 금액은 그대로
function mwUi(){const v=$('mwAmt');if(!v)return;$('mwKind').value=mwCfg.k;v.value=mwCfg.v?String(+(mwCfg.v/1e4).toFixed(4)):''}
function mwCfgSet(c){mwCfg=c;try{lsSet('btcMwCfg',JSON.stringify({...c,m:1}))}catch(e){}mwUi();mwDraw();mwNote()}
function mwCalc(){const hot=new Map();if(!mwS)return hot;if(!mwOn||!bars.length){mwS.setData([]);return hot}
  const N=mwNets(),k=mwCfg.k,net=b=>k==='net'?N.get(b.t):mwTot(b),B=bars.filter(b=>net(b)!=null),A=B.map(b=>k==='all'?b.qv:Math.abs(net(b))),big=new Set(),D=[];
  let fix=mwFix();if(!fix&&k==='tk')fix=A.length>=100?[...A].sort((x,y)=>y-x)[Math.floor(A.length/100)-1]:Infinity;
  for(let j=0;j<B.length;j++){let ok=A[j]>=fix;
    if(!fix){const e=Math.min(A.length,Math.max(j+1,20)),s=Math.max(0,e-MW_WIN);let up=0;for(let i=s;i<e;i++)if(A[i]>A[j])up++;ok=e-s>=10&&up<(e-s)*0.2}
    if(!ok||!A[j])continue;const b=B[j],n=net(b);if(!n)continue;big.add(b.t);hot.set(b.t,n>0?MW_BUY:MW_SELL)}
  for(const b of bars){const n=N.get(b.t);D.push(n?{time:b.t,value:n,color:`rgba(${n>0?'14,203,129':'246,70,93'},${big.has(b.t)?.85:.35})`}:{time:b.t})}
  mwS.setData(D);return hot}
function mwLayout(){if(!mwS)return;const v=!!window.TA&&taSt.some(s=>s.on&&(TA.byId(s.id)||{}).vol),k=mwOn+'|'+v;if(k===mwVol)return;mwVol=k; // 거래량을 켰으면 그 위 칸으로
  chart.priceScale('right').applyOptions({scaleMargins:mwOn?{top:0.08,bottom:v?0.4:0.24}:{top:0.2,bottom:0.1}});
  chart.priceScale('mw').applyOptions({scaleMargins:v?{top:0.64,bottom:0.21}:{top:0.82,bottom:0.01},visible:false})}
function mwDraw(){if(!mwS||mwKey!==symbol+interval||!bars.length)return;mwLayout();const h=mwCalc();
  if(h.size!==mwHot.size||[...h].some(([t,c])=>mwHot.get(t)!==c)){mwHot=h;candle.setData(bars.map(mwRow))}mwNote()}
function mwNote(){const e=$('mwSt');if(!e)return;const S=mwScan,w=mwWhale(),k=mwCfg.k,f=mwFix(),v=f?whUsd(f).replace(/(\.\d*?)0+억$/,(m,d)=>(d==='.'?'':d)+'억')+` 달러 이상${mwCfg.v?'':'(자동)'}`:k==='tk'?'불러온 봉 중 위 1%(자동)':'최근 100개 봉 중 위 20%(자동)',C=[...mwHot.values()],nb=C.filter(c=>c===MW_BUY).length;
  $('mwBox').hidden=!mwOn;$('mwRule').textContent=`${ivNm(interval)}봉에서 ${k==='all'?'봉 전체 거래금액이':k==='net'&&w?'고래 매수와 매도의 차이가':'시장가 매수와 매도의 차이가'} ${v}인 봉을 칠해요. 매수가 많으면 노란색 ${nb}개, 매도가 많으면 파란색 ${C.length-nb}개`;
  e.textContent=!mwOn?'':!w?'이 봉은 고래만이 아니라 전체 시장가 매수·매도로 막대를 그려요. 바이낸스가 하나하나의 체결은 최근 48시간 것만 줘요.':S?`고래 체결을 최신 봉부터 받는 중… ${Math.round((S.i+S.p)/S.n*100)}%`:`막대는 ${whUsd(whMin())} 달러 이상 고래 체결로 그려요. 이 금액은 종목 분석 > 고래 체결에서 바꿔요.`}
function mwSoon(){if(mwT||!mwWant())return;mwT=setTimeout(()=>{mwT=null;mwDraw()},2000)}
function mwLast(){if(mwT)return;mwT=setTimeout(()=>{mwT=null;mwDraw()},2000)} // 긴 봉: 지금 봉의 합계가 바뀐 것만 반영
function mwStop(){if(mwScan){mwScan.off=true;mwScan=null}}
async function mwRun(){if(mwScan||!mwWant()||mwKey!==symbol+interval)return;const sym=symbol,now=Date.now(),r=chart.timeScale().getVisibleLogicalRange();
  const i=r?Math.max(0,Math.min(bars.length-1,Math.floor(r.from))):Math.max(0,bars.length-60),t0=Math.max(now-MW_MAX,(bars[i].t-KST)*1000),Q=[];
  for(let t=Math.floor(now/WHQ)*WHQ;t>=Math.floor(t0/WHQ)*WHQ;t-=WHQ){const x=whHRes.get(whQKey(sym,t));if(!x||!(x.fin||x.old||x.none||(x.L&&whConn&&x.to>=whConn&&now<t+WHQ)))Q.push(t)}
  if(!Q.length)return;const S={off:false,p:0,wait:false,i:0,n:Q.length,tick:mwNote};mwScan=S;mwNote();
  for(const t of Q){let x;if(t<now-MW_NET){const k=whQKey(sym,t),sv=await whHDb('readonly',s=>s.get(k));if(S.off)return; // 하루보다 앞은 저장된 것만 (요청을 아낌)
      if(sv&&Array.isArray(sv.L)&&!whHRes.has(k))whHRes.set(k,{L:sv.L,fin:true,to:t+WHQ-1});else if(!whHRes.has(k))whHRes.set(k,{none:true});x=1}
    else x=await whQScan(sym,t,S);
    if(S.off)return;if(!x||x.err)break;S.i++;S.p=0;if(t>=now-MW_NET)mwDraw()}
  if(mwScan===S)mwScan=null;mwDraw()}
function mwTick(){if(mwWant()){whStart();mwRun()}else{mwStop();if($('pgTrend').hidden)whStop()}}
function mwSet(on){mwOn=on;$('mwBtn').setAttribute('aria-pressed',on);mwLayout();mwDraw();mwTick();mwNote()}
function mwInit(){mwS=chart.addHistogramSeries({priceScaleId:'mw',priceLineVisible:false,lastValueVisible:false,priceFormat:{type:'custom',formatter:v=>whUsd(Math.abs(v))}});
  try{mwOn=lsGet('btcMw')!=='0'}catch(e){}mwLoadCfg();$('mwBtn').setAttribute('aria-pressed',mwOn);mwLayout();
  $('mwKind').addEventListener('change',e=>mwCfgSet({k:e.target.value,v:0})); // 기준이 바뀌면 금액 뜻도 달라지므로 자동으로
  $('mwAmt').addEventListener('change',e=>{const raw=e.target.value.replace(/,/g,'').trim(),v=+raw;if(raw&&!(v>=0&&isFinite(v))){mwUi();return}mwCfgSet({...mwCfg,v:Math.min(v,1e8)*1e4})});
  $('mwAuto').addEventListener('click',()=>mwCfgSet({...mwCfg,v:0}));
  let q=null;chart.timeScale().subscribeVisibleLogicalRangeChange(()=>{clearTimeout(q);q=setTimeout(mwRun,1200)});
  setInterval(mwTick,15e3);document.addEventListener('visibilitychange',()=>setTimeout(mwTick,0))}

// ── 신호 알람: 감시 종목을 지금 모드(스윙 일봉·단타 15분)의 같은 규칙으로 봉이 닫힐 때마다 계산해서
// 마지막 마감 봉에서 새 진입(·청산) 신호가 나오면 알림 + 소리 + 알람 기록. 앱(탭)이 열려 있는 동안만 동작.
const ALARM_SYMS=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','BNBUSDT','DOGEUSDT','ADAUSDT','AVAXUSDT','LINKUSDT'];
let alarmOn=false,alarmCfg={syms:['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT'],exit:true,sound:true,early:true,conf:true},alarmLast=null,alarmBusy=false,alarmSeen=new Set(),alarmLog=[],alarmCtx=null,alarmTimer=null;
try{const c=JSON.parse(lsGet('btcAlarmCfg')||'null');if(c)alarmCfg={...alarmCfg,...c,syms:Array.isArray(c.syms)?c.syms.filter(x=>/^[A-Z0-9]+USDT$/.test(x)).slice(0,20):alarmCfg.syms};alarmLog=JSON.parse(lsGet('btcAlarmLog')||'[]').slice(0,30)}catch(e){}
const alarmSave=()=>{try{lsSet('btcAlarmCfg',JSON.stringify(alarmCfg));lsSet('btcAlarmLog',JSON.stringify(alarmLog.slice(0,30)))}catch(e){}};
const nm=s=>{const b=s.replace(/USDT$/,'');return (NAMES[b]||b)+' '+b};
const pfmt=x=>x.toLocaleString('en-US',{maximumSignificantDigits:x>=1000?7:5});
async function klinesOf(sym,iv,limit){for(let k=0;k<3;k++){try{const r=await fetch(`${KL.futures[0]}?symbol=${sym}&interval=${iv}&limit=${limit}`);if(r.ok)return await r.json()}catch(e){}await new Promise(z=>setTimeout(z,1500*(k+1)))}return null}
// 단타 신호를 계산하는 15분봉 (바이낸스 원본 모양, 만들어지는 봉 포함): 최근 6000개(약 62일). 차트·알람·신호 임박·보유 중 규칙·홈 화면이 모두 이 함수의 봉을 씀
// 1000개(약 10일)로 계산하면 그 전에 들어간 거래를 잊어서, 보유 중에 진입 알람이 또 오고 청산 알람은 안 옴 (BTC 2021~2026.12 확인: 6000개면 전체 역사로 계산한 것과 같음)
// 종목별로 기억해 두고 새 봉만 받음. 예전 봉을 다 못 받으면 null (모자란 봉으로 틀린 신호를 내지 않음)
const DAY_H=6000,DAY_DD=500,dayHC={},dayHP={};
function dayK(sym,mk='futures',tries=3){const key=sym+'|'+mk;if(dayHP[key])return dayHP[key];
  const bk=key+'|15m6',keep=H=>{H=dayHC[key]=H.length>DAY_H+1000?H.slice(-DAY_H):H;bdSave(bk,H.filter(x=>x[6]<Date.now()).map(toBar),true);return H}; // 기기에도 저장: 앱을 새로 열어도 새 봉만
  const go=async()=>{let H=dayHC[key],chk=false;
    if(!H){const D=await bdLoad(bk);if(D&&D.L.length>=DAY_H-1000){H=D.L.map(x=>fromBar(x,900));chk=true}}
    if(H&&Date.now()-H[H.length-1][0]<DAY_H*9e5/2)for(let k=0;k<4;k++){const z=H[H.length-1],Q=newQ(z[0],'15m'),d=await klinesR(Q.q,'15m',tries,sym,mk);if(!d)return null;
      if(!d.length||d[0][0]!==z[0]||(chk&&!bdSame(toBar(d[0]),toBar(z)))){await bdDel(bk);break} // 이어지지 않거나 저장본과 다르면 아래에서 새로 받음
      chk=false;H=H.slice(0,-1).concat(d);if(d.length<Q.l)return keep(H)}
    const d=await klinesR('','15m',tries,sym,mk);if(!d||!d.length)return null;const M=new Map();
    if(d.length>=1000){const R=await Promise.all(Array.from({length:DAY_H/1000-1},(_,i)=>klinesR(`&endTime=${d[0][0]-1-i*1000*DAY_IV*1000}`,'15m',tries,sym,mk)));if(R.some(x=>!x))return null;R.reverse().forEach(x=>x.forEach(b=>M.set(b[0],b)))}
    d.forEach(b=>M.set(b[0],b));return keep([...M.values()].sort((x,y)=>x[0]-y[0]))};
  return dayHP[key]=go().finally(()=>{delete dayHP[key]})}
function alarmBeep(){if(!alarmCfg.sound)return;try{alarmCtx=alarmCtx||new (window.AudioContext||window.webkitAudioContext)();const t0=alarmCtx.currentTime;
  [0,0.22].forEach((d,j)=>{const o=alarmCtx.createOscillator(),g=alarmCtx.createGain();o.frequency.value=j?1175:880;o.connect(g);g.connect(alarmCtx.destination);g.gain.setValueAtTime(0.0001,t0+d);g.gain.exponentialRampToValueAtTime(0.25,t0+d+0.02);g.gain.exponentialRampToValueAtTime(0.0001,t0+d+0.18);o.start(t0+d);o.stop(t0+d+0.2)})}catch(e){}}
const alarmIOS=()=>/iP(hone|ad|od)/.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
const alarmStand=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function alarmPerm(){return new Promise(res=>{try{const r=Notification.requestPermission(res);if(r&&r.then)r.then(res,()=>res(Notification.permission))}catch(e){res(Notification.permission)}})}
function alarmStat(t,bad){const e=$('alarmStat');if(e){e.textContent=t;e.style.color=bad?'#f6465d':'#0ecb81'}}
async function alarmTestRun(){
  alarmStat('확인 중…');
  try{alarmCtx=alarmCtx||new (window.AudioContext||window.webkitAudioContext)();alarmCtx.resume&&alarmCtx.resume()}catch(e){}
  const wait=(pr,ms)=>Promise.race([pr,new Promise(z=>setTimeout(()=>z('timeout'),ms))]); // 권한 창·알림이 끝내 응답이 없어도 멈추지 않게
  if(!('Notification' in window)||!('serviceWorker' in navigator)){
    alarmNotify('알람 시험','앱 안에서는 이렇게 알려 드려요','test');
    return alarmStat(alarmIOS()&&!alarmStand()?'아이폰은 사파리 공유 버튼 > 홈 화면에 추가 한 뒤, 홈 화면 아이콘으로 열어야 휴대폰 알림이 와요':'이 브라우저는 휴대폰 알림을 지원하지 않아요. 앱 안 알림만 떠요',true)}
  let p=Notification.permission;
  if(p==='default'){alarmStat('알림 허용 창이 뜨면 허용을 눌러 주세요');p=await wait(alarmPerm(),10000)}
  if(p==='timeout'){alarmNotify('알람 시험','앱 안에서는 이렇게 알려 드려요','test');
    return alarmStat(alarmIOS()?'알림 허용 창이 뜨지 않았어요. 아이폰 설정 > 알림 > 이 앱에서 알림 허용을 켠 뒤 다시 눌러 주세요':'알림 허용 창이 뜨지 않았어요. 휴대폰 설정 > 애플리케이션 > 이 앱(또는 Chrome) > 알림을 켠 뒤 다시 눌러 주세요',true)}
  if(p!=='granted'){alarmNotify('알람 시험','앱 안에서는 이렇게 알려 드려요','test');
    return alarmStat(alarmIOS()?'알림이 꺼져 있어요. 아이폰 설정 > 알림 > 이 앱에서 알림 허용을 켜 주세요':'알림이 차단돼 있어요. 휴대폰 설정 > 애플리케이션 > 이 앱(또는 Chrome) > 알림 허용, 또는 주소창 옆 자물쇠(사이트 설정) > 알림 > 허용으로 바꿔 주세요',true)}
  const err=await wait(alarmNotify('알람 시험','이렇게 알려 드려요','test'),8000);
  alarmStat(err==='timeout'?'휴대폰이 알림 요청에 답하지 않아요. 휴대폰 설정 > 애플리케이션 > 이 앱(또는 Chrome) > 알림이 켜져 있는지 확인해 주세요':err?'알림을 보내지 못했어요: '+err:'알림을 보냈어요. 안 오면 휴대폰 방해금지 모드와 앱 알림 설정을 확인해 주세요',!!err)}
// 앱 안 알람 팝업: 최신 알람을 보여 주고, 떠 있는 동안 더 오면 화살표로 넘겨 봄. 닫기·Esc로 닫고, 손대지 않으면 저절로 닫힘
let alQ=[],alI=0,alTm=null;
const alClose=()=>{clearTimeout(alTm);$('alPop').hidden=true;alQ=[]},alHold=()=>clearTimeout(alTm);
function alPopAdd(x){const el=$('alPop');if(!el)return;x.at=Date.now();alQ.push(x);alQ=alQ.slice(-20);alI=alQ.length-1;alPopDraw();el.hidden=false;
  clearTimeout(alTm);alTm=setTimeout(alClose,alQ.some(q=>q.e&&(q.e.kind==='in'||q.e.kind==='vola'))?20000:8000)}
// 신호가 확정된 때(봉 마감)부터 지난 시간
function alAgo(e){const m=e.kind==='near'?0:Math.floor((Date.now()/1000-(e.t-KST+(e.day?900:86400)))/60);return m<1?'방금':m<60?`${m}분 전`:m<1440?`${Math.floor(m/60)}시간 전`:`${Math.floor(m/1440)}일 전`}
// 알람 종류마다 보여 줄 것: 제목, 숫자 칸, 설명 한 줄, 자세히
function alView(x){const e=x.e;if(!e)return{h:x.title,c:[],n:x.body,m:[]};const s=e.d==='up'?'롱':'숏',rest=()=>x.body.split(' · ').slice(3).join(' · ');
  if(e.kind==='in')return{h:`${e.k==='bo'?BO_D+'일 돌파 ':''}${s} ${e.early?'선진입':e.full?'확정 진입':'진입'} 신호`,
    c:[['진입가',pfmt(e.p)],['손절가',e.stop!=null?pfmt(e.stop):'없음'],...(e.loss!=null?[['손절되면',`−${cU(e.loss)}`,'USDT']]:[])],n:'',m:x.body.split('\n').filter(l=>!/^(진입가|손절되면) /.test(l))};
  if(e.kind==='near')return{h:`${s} 신호 임박`,c:[['진입가',pfmt(e.p)],['지금',pfmt(e.px)],['남은 거리',`${(Math.max(0,e.dist)*100).toFixed(2)}%`]],n:`15분봉이 진입가 ${e.d==='up'?'위':'아래'}에서 닫히면 신호예요. 거래량은 봉이 닫힐 때 확인해요.`,m:[]};
  if(e.kind==='vola')return{h:'변동성 커짐',c:[['변동성 점수',String(e.sc)],['가격',pfmt(e.p)]],n:x.body.split('\n').slice(1).join('\n'),m:[]};
  return{h:`${s} ${e.kind==='exit'?'청산':'확정'} 신호`,c:[[e.kind==='exit'?'청산가':'확정가',pfmt(e.p)]],n:rest(),m:[]}}
function alPopDraw(){const x=alQ[alI];if(!x)return;const e=x.e,v=alView(x),el=$('alPop'),b=e?e.sym.replace(/USDT$/,''):'',n=alQ.length;
  el.dataset.d=e&&e.kind!=='vola'?e.d:'';
  $('alPopHd').innerHTML=e?`<span class="ic">${HOME_IC.has(b)?`<img src="icons/coins/${b.toLowerCase()}.svg" alt="">`:jnEsc(b[0])}</span><span class="w"><b>${jnEsc(NAMES[b]||b)}</b><small>${jnEsc(e.mode)}, ${alAgo(e)}</small></span>`:'<span class="w"><b>알람</b></span>';
  $('alPopBd').innerHTML=`<h2>${jnEsc(v.h)}</h2>${v.c.length?`<dl>${v.c.map(([k,q,u])=>`<div><dt>${k}</dt><dd>${jnEsc(q)}${u?`<i>${u}</i>`:''}</dd></div>`).join('')}</dl>`:''}${v.n?`<p>${jnEsc(v.n)}</p>`:''}${v.m.length?`<ul id="alPopMore" hidden>${v.m.map(l=>`<li>${jnEsc(l)}</li>`).join('')}</ul>`:''}`;
  $('alPopBd').scrollTop=0;$('alPopNav').hidden=n<2;$('alPopN').textContent=`${alI+1} / ${n}`;$('alPopPrev').disabled=!alI;$('alPopNext').disabled=alI===n-1;
  $('alPopDet').hidden=!v.m.length;$('alPopDet').textContent='자세히';$('alPopDet').setAttribute('aria-expanded','false');$('alPopGo').hidden=!x.go;$('alPopFt').hidden=!x.go&&!v.m.length}
function alPopInit(){const el=$('alPop');if(!el)return;const mv=k=>{alHold();alI=Math.max(0,Math.min(alQ.length-1,alI+k));alPopDraw()};
  $('alPopX').addEventListener('click',alClose);$('alPopPrev').addEventListener('click',()=>mv(-1));$('alPopNext').addEventListener('click',()=>mv(1));
  $('alPopDet').addEventListener('click',()=>{alHold();const m=$('alPopMore'),b=$('alPopDet');m.hidden=!m.hidden;b.textContent=m.hidden?'자세히':'간단히';b.setAttribute('aria-expanded',String(!m.hidden))});
  $('alPopGo').addEventListener('click',()=>{const g=alQ[alI]&&alQ[alI].go;alClose();if(g)alarmGo(g.sym,g.day)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el.hidden)alClose()})}
async function alarmNotify(title,body,tag,d,go,ev){
  alPopAdd({title,body,go:go||null,e:ev||null});
  alarmBeep();
  try{if('Notification' in window&&Notification.permission==='granted'){const reg=navigator.serviceWorker&&(await navigator.serviceWorker.getRegistration()||await Promise.race([navigator.serviceWorker.ready,new Promise(z=>setTimeout(z,3000))]));
    const o={body,tag,icon:'icons/icon-192.png',badge:'icons/icon-192.png',renotify:true,data:go?{sym:go.sym,day:!!go.day}:{}};if(reg)await reg.showNotification(title,o);else new Notification(title,o)}}catch(e){return (e&&e.message)||String(e)}}
// 알람(알림·앱 안 알림·알람 기록)을 누르면 그 종목·모드의 차트로: 열린 페이지를 닫고 차트를 보여 줌
function alarmGo(sym,day){sym=String(sym||'').toUpperCase();if(!/^[A-Z0-9]+USDT$/.test(sym))return;
  if(pgCur)pgOpen(null);if(!$('anPage').hidden)anOpen(false);if(!$('setPage').hidden)cfgOpen(false);if(!$('symPage').hidden)symOpen(false);homeOpen(false);
  if(day!=null&&!!day!==dayOn)setMode(!!day);if(sym!==symbol)setSymbol(sym);
  setTimeout(()=>{scrollTo({top:0,behavior:'smooth'})},50)}
function alarmDraw(){const ul=$('alarmLog'),inf=$('alarmInfo');if(!ul)return;
  if(inf)inf.textContent=alarmOn?`켜짐 · ${dayOn?'단타 15분봉':'스윙 일봉'} · ${alarmCfg.syms.length}종목 감시${alarmLast?' · 마지막 검사 '+fmtT(alarmLast+KST):''}`:'꺼짐 (위 알람 켜기 버튼)';
  ul.replaceChildren();if(!alarmLog.length){const li=document.createElement('li');li.innerHTML='<span></span><span style="color:var(--mute)">아직 없음</span><span></span>';ul.append(li);return}
  alarmLog.slice(0,12).forEach(x=>{const li=document.createElement('li');li.style.cursor='pointer';const a=document.createElement('span'),b=document.createElement('span'),c=document.createElement('span');
    a.className='tag';const nd=x.d==='up'?'롱':'숏';const xs=x.kind==='exit'&&/손절/.test(x.why||'');a.textContent=x.kind==='vola'?`⚡ 변동성 ${x.sc}`:x.kind==='exit'?(xs?'손절':'청산'):x.kind==='near'?nd+' 임박':x.kind==='conf'?'● '+nd+' 확정':(x.d==='up'?'▲ ':'▼ ')+nd+(x.early?' 선진입':x.full?' 확정 진입':'');a.style.background=x.kind==='vola'?'#ff9800':x.kind==='exit'?(xs?'#f6465d':x.d==='up'?'#00e5ff':'#c13cff'):x.kind==='near'?'#f0b90b':x.kind==='conf'?'#0ecb81':x.d==='up'?'#00e5ff':'#c13cff';a.style.color='#0b0e11';
    b.textContent=`${fmtT(x.t)} · ${nm(x.sym)} · ${x.mode}`;c.textContent=pfmt(x.p);li.append(a,b,c);
    if(x.kind==='in'&&x.seed){li.classList.add('alin');li.style.setProperty('--c',x.d==='up'?'#00e5ff':'#c13cff');const q=document.createElement('div');q.className='aldet';
      q.textContent=[`진입 ${pfmt(x.p)}`,x.st!=null?`손절 ${pfmt(x.st)}`:'손절 없음',x.sc!=null?`${x.sc}점`:'',`시드 ${cU(x.seed)} · ${+x.lev.toFixed(2)}배`,x.pos?`진입 금액 ${cU(x.pos)} USDT`:'',x.loss!=null?`손절 시 −${cU(x.loss)}`:''].filter(Boolean).join(' · ');li.append(q);
      const sl=ssLine(x.sym,x.day,x);if(sl){const r=document.createElement('div');r.className='aldet ssl';r.textContent=sl;li.append(r)}}li.addEventListener('click',()=>alarmGo(x.sym,x.day));ul.append(li)})}
// 진입 때 거래소에 걸어 둘 손절 주문 (백테스트에서 봉 중에 닿으면 바로 정리하는 손절만 주문으로. 2R 손절 보류·180선 이탈은 봉 마감을 보고 청산 알림으로)
// 스윙: 손절선(450일선)이 날마다 움직이고 일봉 종가로 보기 때문에 거래소 주문 대신 청산 알림으로
const swOrd=x=>swExitOf(x.d)==='tx'?{p:null,lab:'트릭스 롱 신호',note:'트릭스 롱 신호가 나면 청산 알림 · 그 전엔 규칙 손절이 없으니 레버리지 주의'}:({p:null,lab:`${SW_MA}일선`,note:SW_BOTH?`트릭스가 반대로 돌고 일봉 종가도 ${SW_MA}일선 반대쪽일 때만 청산 알림 · 그 전엔 규칙 손절이 없으니 레버리지 주의`:x.st==null?`가격이 ${SW_MA}일선 반대쪽이라 선을 한 번 넘은 뒤부터 ${SW_MA}일선 청산 · 트릭스 반대 신호는 바로 청산`:`일봉 종가가 ${SW_MA}일선을 뚫거나 트릭스 반대 신호면 청산 알림`});
function stopOrd(x){const r=x.r0||Math.abs(x.en-x.st),sg=x.d==='up'?-1:1,R=k=>x.en+sg*k*r,dn="";
  if(x.k==='bo')return{p:R(BO_SL),lab:`${dn}${BO_SL}R`,note:`${BO_X}일 저가 이탈은 청산 알림 보고`};
  if(x.k==='vb')return{p:x.st,lab:'변동성 돌파 손절',note:'다음날 오전 9시 청산'};
  if(R_XHOLD)return{p:R(HOLD_E),lab:`${dn}${HOLD_E}R 비상 손절`,note:`${R_XSTOP?`${dn}${HS_K}R(${pfmt(R(HS_K))}) 손절과 `:''}${DAY_N}선 이탈은 청산 알림 보고`};
  if(R_XSTOP)return{p:R(HS_K),lab:`${dn}${HS_K}R`,note:`${DAY_N}선 이탈은 청산 알림 보고`};
  return{p:null,lab:'',note:`손절 주문 없음 · ${DAY_N}선 이탈은 청산 알림 보고`}}
// 진입 알림 자세히: 시드·레버리지·1R에 거는 % 는 진입 물량 계산기 값(없으면 수익금 결과 값)을 씀
function alarmAcct(sym){const n=v=>{const x=parseFloat(String(v==null?'':v).replace(/,/g,''));return isFinite(x)&&x>0?x:NaN};let o=null;try{o=JSON.parse(lsGet('btcCalcAcct')||'null')}catch(e){}
  const pick=(id,k,cid,d)=>{const el=$(id);let v=n(el&&el.value);if(!(v>0))v=n(o&&o[k]);if(!(v>0)){const c=$(cid);v=n(c&&c.value)}return v>0?v:d};
  // 다른 종목 알림이면 그 종목의 위험 % (없으면 공통 값)
  let pct;if(!sym||sym===symbol)pct=pick('cPct','pct','compPct',1);else{pct=n(riskOf('c',sym));if(!(pct>0))pct=n(o&&o.pct);if(!(pct>0))pct=n(riskOf('a',sym));if(!(pct>0)){let cp=null;try{cp=lsGet('btcComp')}catch(e){}pct=n(cp)}if(!(pct>0))pct=1}
  return{seed:pick('cSeed','seed','compSeed',10000),lev:Math.max(1,pick('cLev','lev','compLev',5)),pct}}
// 진입 신호 하나의 손절가·점수·물량 (계산기와 같은 식: 1R에서 계좌의 pct%를 잃도록, 계좌×레버리지까지만)
function alarmDetail(sym,day,mode,e){const A=alarmAcct(sym),en=e.p,st=e.so&&e.so.p!=null?e.so.p:e.st,r1=e.r1||(st!=null?Math.abs(en-st):0);
  const kz=day&&e.k==='bo'?BO_SZ/100:1,rp=en>0&&r1>0?r1/en:0,want=rp?A.seed*A.pct/100*kz/rp:0,cap=A.seed*A.lev,pos=Math.min(want,cap);
  const sd=st!=null&&en>0?(e.d==='up'?en-st:st-en)/en:NaN,loss=sd>0?pos*sd:null;
  return{acct:A,stop:st!=null&&isFinite(st)?st:null,stPct:isFinite(sd)?sd*100:null,pos:pos||null,qty:pos?pos/en:null,mar:pos?pos/A.lev:null,loss,cut:want>cap,score:e.sc!=null?e.sc:null}}
function alarmInBody(sym,day,mode,e){const D=alarmDetail(sym,day,mode,e),A=D.acct,up=e.d==='up',f=v=>cU(v),c=sym.replace(/USDT$/,'');
  const L=[`${mode} · ${fmtT(e.t)} 봉`,`진입가 ${pfmt(e.p)}`];
  L.push(D.stop!=null?`손절가 ${pfmt(D.stop)} (${up?'−':'+'}${D.stPct.toFixed(2)}%${e.so&&e.so.lab?' · '+e.so.lab:''})`:'손절가 없음');
  if(e.so&&e.so.note)L.push(e.so.note);
  L.push(D.score!=null?`점수 ${D.score}점${e.full?' · 처음부터 모든 조건 충족':` (선진입 기준 ${DAY_SC}점)${e.miss&&e.miss.length?' · 아직 안 맞음: '+e.miss.join(', '):''}`}`:'점수 없음 (이 신호는 점수를 매기지 않아요)');
  {const sl=ssLine(sym,day,e);if(sl)L.push(sl)} // 같은 종류 신호의 과거 성적 (저장된 분석이 있을 때)
  L.push(`시드 ${f(A.seed)} USDT · 레버리지 ${+A.lev.toFixed(2)}배 · 1R에 ${+A.pct.toFixed(2)}%`);
  if(D.pos)L.push(`진입 금액 ${f(D.pos)} USDT · 수량 ${cQ(D.qty)} ${c} · 증거금 ${f(D.mar)} USDT${D.cut?' (레버리지 상한)':''}`);
  if(D.loss!=null)L.push(`손절되면 −${f(D.loss)} USDT (시드의 ${(D.loss/A.seed*100).toFixed(2)}%)`);
  return L.join('\n')}
async function scanOne(sym,day,exit,back){ // 한 종목의 최근 닫힌 봉 신호 (back초 이내 봉까지)
  const [k,dd]=await Promise.all([day?dayK(sym):swingK(sym,'futures'),klinesOf(sym,'1d',day?DAY_DD:300)]);if(!k||!dd||k.length<300)return [];
  const now=Date.now(),B=k.filter(x=>x[6]<now).map(toBar),D=dd.filter(x=>x[6]<now).map(toBar);if(B.length<300)return [];
  const g={symbol,daily};let a;symCfgUse(sym);try{ // 알림 문구·손절 주문도 그 종목 설정값으로
  try{symbol=sym;daily=D;a=day?dayAnalyse(B):analyse(B)}catch(e){a=null}finally{symbol=g.symbol;daily=g.daily}
  if(!a)return [];const lt=B[B.length-1].t,t0=lt-(back||0),mode=day?'단타':'스윙',ev=[];
  a.trades.filter(x=>x.t>=t0).forEach(x=>ev.push({kind:'in',k:x.k,jr:jnTr(sym,day,x),so:day?stopOrd(x):swOrd(x),t:x.t,d:x.d,p:x.en,st:x.st,r1:x.r0||Math.abs(x.en-x.st)||null,early:x.sc!=null&&!x.full,full:x.sc!=null&&x.full,sc:x.sc,miss:x.miss}));
  a.trades.filter(x=>x.cf&&x.cf>=t0).forEach(x=>ev.push({kind:'conf',t:x.cf,d:x.d,p:x.cfp,et:x.t}));
  if(exit)a.trades.filter(x=>x.res&&x.xt>=t0).forEach(x=>ev.push({kind:'exit',k:x.k,t:x.xt,d:x.d,p:x.exit,why:x.res,et:x.t,jr:jnTr(sym,day,x)}));
  return ev.map(e=>({...e,sym,day,mode,key:`${sym}|${day}|${e.t}|${e.kind}|${e.d}`,
    title:`${e.kind==='exit'?'':e.d==='up'?'🔵 ':'🟣 '}${nm(sym)} ${e.k==='bo'?BO_D+'일 돌파 롱':e.d==='up'?'롱':'숏'} ${e.kind==='exit'?'청산':e.kind==='conf'?'확정':e.early?'선진입':e.full?'확정 진입':'진입'} 신호`,
    ...(e.kind==='in'?alarmDetail(sym,day,mode,e):{}),
    body:e.kind==='in'?alarmInBody(sym,day,mode,e):`${mode} · ${fmtT(e.t)} 봉 · ${pfmt(e.p)}${e.why?' · '+e.why:''}${e.early?` · ${e.sc}점 (기준 ${DAY_SC})${e.miss&&e.miss.length?' · 아직 안 맞음: '+e.miss.join(', '):''}`:''}${e.full?' · 처음부터 모든 조건 충족':''}${e.kind==='conf'?` · 모든 조건 충족 · ${fmtT(e.et).slice(-5)} 선진입 포지션 그대로, 새 진입 아님${(l=>l?' · '+l:'')(ssLine(sym,day,e,'ecf'))}`:''}${e.so?(e.so.p!=null?` · 손절 주문 ${pfmt(e.so.p)} (${e.so.lab})`:'')+` · ${e.so.note}`:''}`}))}finally{symCfgUse(viewSym)}}
window.chartScan=scanOne;
// 신호 준비 상태: 한 종목의 15분봉(만들어지는 봉 포함)으로 진입 조건을 계산
async function prepOne(sym){
  const [k,dd]=await Promise.all([dayK(sym),klinesOf(sym,'1d',DAY_DD)]);if(!k||!dd||k.length<300)return null;
  const now=Date.now(),B=k.map(toBar),D=dd.filter(x=>x[6]<now).map(toBar);if(k[k.length-1][6]<now)return null; // 만들어지는 봉이 없으면 건너뜀
  const g={symbol,daily};let a=null;
  try{symbol=sym;daily=D;a=dayAnalyse(B,{live:true})}catch(e){a=null}finally{symbol=g.symbol;daily=g.daily}
  return a&&a.prep}
// 신호 임박 검사 한 번: st={up,down}는 이미 알린 쪽. 알릴 것과 새 st를 돌려줌 (앱 알람과 알람 서버가 같이 씀)
async function nearOne(sym,pct,st){st={up:false,down:false,...(st||{})};const pr=await prepOne(sym),ev=[];if(!pr)return{ev,st};
  for(const x of pr.sides){const r=nearStep(!!st[x.d],x,!!pr.pos,pct);st[x.d]=r.fired;
    if(r.fire){const up=x.d==='up',dp=(Math.max(0,x.dist)*100).toFixed(2);
      ev.push({kind:'near',sym,day:true,mode:'단타',t:pr.t,d:x.d,p:x.tp,px:pr.px,dist:x.dist,key:`near|${sym}|${x.d}|${pr.t}`,
        title:`${up?'🔵 ':'🟣 '}${nm(sym)} ${up?'롱':'숏'} 신호 임박`,body:`단타 · 15분봉이 ${pfmt(x.tp)} ${up?'위':'아래'}에서 닫히면 신호 · 지금 ${pfmt(pr.px)} (${dp}% 남음) · 거래량은 봉이 닫힐 때 확인`})}}
  return{ev,st}}
window.chartNear=nearOne;
let nearCfg={on:true,pct:0.3},nearSt={},nearLast=0,nearBusy=false;
try{const c=JSON.parse(lsGet('btcNear')||'null');if(c)nearCfg={on:c.on!==false,pct:+c.pct>0?+c.pct:0.3};nearSt=JSON.parse(lsGet('btcNearSt')||'{}')||{}}catch(e){}
const nearSave=()=>{try{lsSet('btcNear',JSON.stringify(nearCfg));lsSet('btcNearSt',JSON.stringify(nearSt))}catch(e){}};
async function nearScan(){if(!alarmOn||!dayOn||!nearCfg.on||nearBusy)return;nearBusy=true;
  try{for(const sym of alarmCfg.syms){if(!alarmOn||!dayOn||!nearCfg.on)break;
      const r=await nearOne(sym,nearCfg.pct,nearSt[sym]);nearSt[sym]=r.st;
      for(const e of r.ev){alarmLog.unshift({sym,day:true,mode:e.mode,t:e.t,kind:'near',d:e.d,p:e.p});alarmLog=alarmLog.slice(0,30);alarmNotify(e.title,e.body,e.key,e.d,{sym,day:true},e)}}
  }finally{nearBusy=false;nearSave();alarmSave();alarmDraw()}}
// 변동성 알람: 15분 변동성 (BTC 맞춤) 점수가 기준(기본 90)을 위로 넘은 봉에서 알림. 방향은 알려 주지 않음.
// 다시 알리려면 점수가 기준−10 아래로 내려갔다 와야 함. 백테스트(BTC 2019~2026): 90 넘을 때 하루 1번꼴, 다음 1시간 큰 움직임(상위 10%) 확률 36% (평소 10%), 움직임 1.55배. 봉 밀기·2017~19·코인 7개도 같음
async function volaOne(sym,T,back){const k=await dayK(sym);if(!k||k.length<700||typeof TA==='undefined'||!TA.byId('cvolx'))return [];
  const now=Date.now(),B=k.filter(x=>x[6]<now).map(toBar);if(B.length<700)return [];
  let s;try{s=TA.calc(TA.byId('cvolx'),B,{},{tz:0}).plots[0].d.map(v=>v&&typeof v==='object'?v.v:null)}catch(e){return []}
  const n=B.length,t0=B[n-1].t-(back||0),ev=[];let arm=true;
  for(let i=Math.max(1,n-200);i<n;i++){const v=s[i];if(v==null)continue;if(v<T-10)arm=true;
    if(arm&&v>=T&&s[i-1]!=null&&s[i-1]<T){arm=false;if(B[i].t>=t0)ev.push({i,v})}}
  return ev.map(({i,v})=>({kind:'vola',sym,day:true,mode:'단타',t:B[i].t,d:null,p:B[i].c,sc:Math.round(v),key:`vola|${sym}|${B[i].t}`,
    title:`⚡ ${nm(sym)} 변동성 커짐`,body:`15분 변동성 (BTC 맞춤) 점수 ${Math.round(v)} (${T} 넘음) · ${fmtT(B[i].t)} 봉 · ${pfmt(B[i].c)}\n앞으로 1시간 크게 움직일 수 있어요 (방향은 몰라요)\nBTC 백테스트: 이럴 때 큰 움직임 확률 36% (평소 10%)`}))}
window.chartVola=volaOne;
let volaCfg={on:true,t:90},volaLast=0,volaBusy=false;
try{const c=JSON.parse(lsGet('btcVola')||'null');if(c)volaCfg={on:c.on!==false,t:+c.t>=50&&+c.t<=99?+c.t:90}}catch(e){}
const volaSave=()=>{try{lsSet('btcVola',JSON.stringify(volaCfg))}catch(e){}};
async function volaScan(){if(!alarmOn||!volaCfg.on||volaBusy)return;volaBusy=true;
  try{for(const sym of alarmCfg.syms){if(!alarmOn||!volaCfg.on)break;
      for(const e of await volaOne(sym,volaCfg.t,1800)){if(alarmSeen.has(e.key))continue;alarmSeen.add(e.key);
        alarmLog.unshift({sym,day:true,mode:e.mode,t:e.t,kind:'vola',d:null,p:e.p,sc:e.sc});alarmLog=alarmLog.slice(0,30);alarmNotify(e.title,e.body,e.key,null,{sym,day:true},e)}}
  }finally{volaBusy=false;alarmSave();alarmDraw()}}
// 알람 서버용 설정: 서버(server/alarm.json)는 폰 설정을 모르니, 감시 종목·알림 종류와 신호 계산에 쓰는 저장값(종목별 btcP.<종목>.btcCfg 등)을 묶어서 복사
const SRV_LS=['btcCfg','btcAdxCfg','btcMa30','btcMa30d','btcSymStrat','btcSymChop','btcSymRisk','btcCalcAcct','btcTa'],SRV_LSP=/^btcP\.[A-Z0-9]+\.(btcCfg|btcAdxCfg|btcMa30|btcMa30d|btcTa)$/;
function srvExport(){const ls={},tx=(k,to)=>{try{const q=JSON.parse(localStorage.getItem(k)).find(z=>z.id==='trix');ls[to]=JSON.stringify(q?[{id:'trix',on:false,p:q.p,...(q.u?{u:1}:{})}]:[])}catch(e){}},d1=[];
  for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(SRV_LS.includes(k)||SRV_LSP.test(k))ls[k]=localStorage.getItem(k);
    if(k==='btcTa'||/^btcP\.[A-Z0-9]+\.btcTa$/.test(k))tx(k,k);else if(/^btcP\.[A-Z0-9]+\.btcTa\.1d$/.test(k))d1.push(k)}
  d1.forEach(k=>tx(k,k.slice(0,-3))); // 스윙 신호에 쓰는 트릭스 값만 (다른 지표는 서버에 필요 없음). 일봉에 따로 저장한 값이 있으면 그 값을 종목 값 자리에 넣음
  let acct=null;try{acct=JSON.parse(localStorage.getItem('btcCalcAcct')||'null')}catch(e){}
  return {syms:alarmCfg.syms,exit:!!alarmCfg.exit,early:alarmCfg.early!==false,conf:alarmCfg.conf!==false,near:nearCfg.on?nearCfg.pct:0,vola:volaCfg.on?volaCfg.t:0,...(acct&&acct.seed?{acct:{seed:+acct.seed,lev:+acct.lev||1,pct:+acct.pct||1}}:{}),ls}}
async function srvCopy(){const t=JSON.stringify(srvExport()),o=$('srvOut');o.value=t;o.hidden=false;let ok=false;try{await navigator.clipboard.writeText(t);ok=true}catch(e){}
  if(!ok){o.focus();o.select();try{ok=document.execCommand('copy')}catch(e){}}$('srvMsg').textContent=ok?'복사했어요. Claude에게 붙여 넣어 보내 주세요':'자동 복사가 안 돼요. 아래 글을 길게 눌러 복사해 주세요'}
function volaUi(){$('volaOn').checked=volaCfg.on;$('volaT').value=volaCfg.t}
function volaRead(){volaCfg.on=$('volaOn').checked;const v=parseFloat(String($('volaT').value).replace(',','.'));if(v>=50&&v<=99)volaCfg.t=v;else $('volaT').value=volaCfg.t;volaSave()}
// 신호 준비 상태 칸 (알람 탭): 지금 보는 종목, 3초에 한 번까지만 다시 계산
let prepAt=0,prepTm=null;
// 만들어지는 봉까지 넣은 단타 분석 (신호 준비 상태와 점수 칸이 같이 씀, 2.5초 안에는 다시 계산 안 함)
let liveA=null,liveAt=0,liveKey='';
function liveAn(fresh){const sb=SB(),lb=bars[bars.length-1];if(sb.length<DAY_N+30||!lb)return null;const f=sb[sb.length-1],px=lb.c,k=symbol+'|'+f.t+'|'+px+'|'+sb.length;
  if(!fresh&&liveA&&k===liveKey&&Date.now()-liveAt<2500)return liveA;
  const B=sb.slice(0,-1).concat({...f,c:px,h:Math.max(f.h,px),l:Math.min(f.l,px)});let a=null;try{a=dayAnalyse(B,{live:true,score:true})}catch(e){}
  liveA=a?{a,B,f,px}:null;liveAt=Date.now();liveKey=k;return liveA}
function prepDraw(force){if($('pgTrend').hidden)return;tkDraw();const now=Date.now();
  if(!force&&now-prepAt<3000){if(!prepTm)prepTm=setTimeout(()=>{prepTm=null;prepDraw(true)},3000-(now-prepAt));return}prepAt=now;
  const st=$('prepSt'),box=$('prepSides');$('prepSub').textContent=`${base()} · ${dayOn?'단타 15분봉':'스윙 일봉'}`;box.replaceChildren();
  $('prepHelp').textContent=`신호가 나기 전에 ${dayOn?'단타 180선':'스윙'} 진입 조건을 하나씩 보여 줘요. 지금 만들어지는 봉 기준이라 ${dayOn?'봉이':'일봉이 오전 9시에'} 닫힐 때까지 바뀔 수 있어요.`;
  const say=t=>{st.replaceChildren(t)};
  if(!dayOn)return swPrepDraw(st,box,say);
  if(!e180Now())return say(R_E180?`설정 > 단타에서 ${base()}의 180선 단타가 꺼져 있어요.`:'설정 > 단타에서 180선 진입이 꺼져 있어요.');
  const LV=liveAn();if(!LV)return say('봉을 불러오는 중이에요.');
  const {a,f,px}=LV,pr=a&&a.prep;if(!pr)return say('계산할 봉이 모자라요.');
  const left=Math.max(0,Math.ceil((f.t-KST+DAY_IV-Date.now()/1000)/60)),l=document.createElement('span'),r=document.createElement('small');
  l.textContent=pr.pos?`${pr.pos.d==='up'?'롱':'숏'} 보유 중 · 정리된 뒤에 새 180선 신호가 나요`:'포지션 없음 · 신호 기다리는 중';r.textContent=`봉 마감까지 ${left}분`;st.replaceChildren(l,r);
  if(pr.pos&&pr.pos.score){const q=pr.pos,up=q.d==='up',w=document.createElement('div');w.className='prepside';w.style.setProperty('--c',up?'#00e5ff':'#c13cff');
    const h=document.createElement('div');h.className='preph';const hb=document.createElement('b');hb.textContent=`${up?'롱':'숏'} 보유 중`;const hs=document.createElement('small');
    hs.textContent=q.full?'확정 진입':q.cf?`선진입 · ${fmtT(q.cf).slice(-5)} 확정됨`:'선진입 · 확정 기다림';hs.className=q.full||q.cf?'go':'';h.append(hb,hs);w.append(h);
    const n=document.createElement('div');n.className='prepck soft';n.innerHTML='<span></span>';n.firstChild.textContent=q.full||q.cf?`${fmtT(q.t)} 진입 · ${fmt(q.en)}`:`남은 조건: ${q.miss.length?q.miss.join(', '):'거래량 (봉이 닫힐 때 확인)'}`;w.append(n);box.append(w)}
  pr.sides.forEach(x=>{const up=x.d==='up',w=document.createElement('div');w.className='prepside';w.style.setProperty('--c',up?'#00e5ff':'#c13cff');
    const h=document.createElement('div');h.className='preph';const hb=document.createElement('b');hb.textContent=up?'롱':'숏';const hs=document.createElement('small');const kd=x.sc!=null&&x.miss.length?'선진입':'확정 진입';hs.textContent=!x.fresh?(x.past.in?'이번 돌파는 이미 진입':'이번 돌파는 지나감'):x.stop?'변동성 때문에 진입 안 함':!x.go?(x.sc!=null?'가격을 넘어도 점수 모자람':'가격을 넘어도 조건 모자람'):x.needV?`가격 + 거래량 맞으면 ${kd}`:`진입가에서 마감하면 ${kd}`;if(x.fresh&&x.go&&!x.stop)hs.className='go';h.append(hb,hs);
    const tg=document.createElement('div');tg.className='preptg';const tl=document.createElement('b');tl.textContent=`진입가 ${fmt(x.tp)} ${up?'위로':'아래로'} 마감`;const ts=document.createElement('small');ts.textContent=x.nb?`${DAY_N}선 (점수가 돼서 ${+(DAY_BUF*100).toFixed(2)}% 돌파 없이도 진입)`:`${DAY_N}선보다 ${+(DAY_BUF*100).toFixed(2)}% ${up?'위':'아래'}`;tl.append(ts);
    const tr=document.createElement('span');tr.className='pd';tr.textContent=x.dist>=0?`${up?'+':'−'}${(x.dist*100).toFixed(2)}% 남음`:x.fresh?'진입가 넘음':'이미 넘음';const tn=document.createElement('small');tn.textContent=`지금 ${fmt(px)}`;tr.append(tn);tg.append(tl,tr);
    const bar=document.createElement('div');bar.className='prepbar';const bi=document.createElement('i');bi.style.width=Math.round(Math.max(0,Math.min(1,1-x.dist/0.02))*100)+'%';bar.append(bi);w.append(h);
    {const A=a.score&&(up?a.score.L:a.score.S),n=A?A.length-1:-1,v=n>=0?A[n]:null,v0=n>0?A[n-1]:null;
     if(v!=null){const g=document.createElement('div');g.className='prepg';const gb=document.createElement('b');gb.textContent=v;const gu=document.createElement('small');gu.textContent='점 · 지금 가격으로 마감하면';
       const gr=document.createElement('span');gr.textContent=v0==null?'':v===v0?'15분 전과 같음':`15분 전보다 ${v>v0?'+':'-'}${Math.abs(v-v0)}`;
       const gt=document.createElement('div');gt.className='gbar';const gi=document.createElement('i');gi.style.width=v+'%';gt.append(gi);
       [[DAY_SC<100?DAY_SC:null,'var(--brand)'],[100,'var(--up)']].forEach(([q,cl])=>{if(q==null)return;const t=document.createElement('u');t.style.left=q+'%';t.style.background=cl;gt.append(t)});
       const gl=document.createElement('div');gl.className='gleg';gl.innerHTML='<span>0</span><span>100</span>';if(DAY_SC<100){const t=document.createElement('em');t.textContent=DAY_SC;t.style.left=DAY_SC+'%';gl.append(t)}
       g.append(gb,gu,gr,gt,gl);w.append(g)}}
    w.append(tg,bar);
    const note=(t,cl)=>{const n=document.createElement('div');n.className='prepck soft';n.innerHTML='<span></span>';n.firstChild.textContent=t;if(cl)n.firstChild.style.color=`var(--${cl})`;w.append(n)};
    if(x.fresh){const no=x.checks.filter(c=>!c.ok&&c.id!=='vol').map(c=>DAY_WN[c.id==='m30'?'side':c.id]||c.lab),v=x.checks.some(c=>c.id==='vol'&&!c.ok);
      if(x.stop)note(x.stop,'warn');
      else if(!x.go)note(`가격만 넘어서는 신호가 안 나요. 지금 안 맞는 조건: ${[...no,...(v?['거래량']:[])].join(', ')}`,'warn');
      else if(x.needV)note(`가격만 넘어서는 신호가 안 나요. 넘는 그 봉의 거래량도 20봉 평균의 ${VOL_K}배 이상이어야 해요`,'warn')}
    if(x.fresh&&!x.stop&&x.sc!=null&&x.go&&x.miss.length){const n=document.createElement('div');n.className='prepck soft';n.innerHTML='<span></span>';n.firstChild.textContent=`확정까지 남은 조건: ${x.miss.join(', ')}`;n.firstChild.style.color='var(--up)';w.append(n)}
    if(!x.fresh){const q=x.past,why=q.sc!=null&&q.sc<DAY_SC?`${q.sc}점으로 ${DAY_SC}점이 안 돼서${q.miss.length?` (${q.miss.join(', ')} 안 맞음)`:''}`:q.miss&&q.miss.length&&q.sc==null?`${q.miss.join(', ')} 조건이 안 맞아서`:q.blk?`${q.blk.replace(/(이?라) (숏|롱) 안 함$/,'')} 때문에`:'';
      note(q.in?`${fmtT(q.t)} 봉에서 이미 진입했던 돌파예요`:`${fmtT(q.t)} 봉이 ${fmt(q.p)}에 마감하며 넘었지만 ${why?why+' ':''}신호가 안 났어요`,'warn');
      note(`${q.in?'':'지금부터 남은 조건이 다 맞아도 이번에는 신호가 안 나요. '}가격이 ${up?'아래로':'위로'} 돌아왔다가 다시 ${up?'넘는':'내려가는'} 봉에서 조건도 같이 맞아야 해요`)}
    const wOf=c=>DAY_W[c.id==='m30'?'side':c.id]||0,all=[{id:'buf'},...x.checks],wt=all.reduce((a,c)=>a+wOf(c),0),raw=all.map(c=>wt?wOf(c)/wt*100:0),al=raw.map(Math.floor); // 배점: 합이 100이 되게 큰 나머지부터 1점씩
    {let left=wt?100-al.reduce((a,b)=>a+b,0):0;raw.map((v,i)=>[v-al[i],i]).sort((a,b)=>b[0]-a[0]).forEach(([,i])=>{if(left>0){al[i]++;left--}})}
    const pts=(c,ok)=>{const v=al[all.indexOf(c)]??0;return ` · ${ok?v:0}/${v}점`};
    {const row=document.createElement('div');row.className='prepck '+(x.bo?'ok':'no');const a1=document.createElement('span'),a2=document.createElement('span');a1.textContent=`진입가 돌파 (${DAY_N}선 ${+(DAY_BUF*100).toFixed(2)}% ${up?'위':'아래'})`+pts(all[0],x.bo);a2.textContent=x.bo?'넘음':x.bd!=null?`${up?'+':'−'}${(x.bd*100).toFixed(2)}% 남음`:'—';
      const sm=document.createElement('small');sm.textContent='지금 가격 기준';a1.append(sm);row.append(a1,a2);w.append(row)}
    x.checks.forEach(c=>{const row=document.createElement('div');row.className='prepck '+(c.ok?'ok':'no');const a1=document.createElement('span'),a2=document.createElement('span');a1.textContent=c.lab+pts(c,c.ok);a2.textContent=c.val;
      if(c.id==='vol'){const sm=document.createElement('small');sm.textContent='지금 봉 기준 · 봉이 닫힐 때까지 늘어요';a1.append(sm)}
      if(c.id==='side'||c.id==='dev'){const sm=document.createElement('small');sm.textContent='진입가 기준';a1.append(sm)}
      row.append(a1,a2);w.append(row)});
    box.append(w)})}
// 스윙 신호 준비 상태. C = 닫힌 일봉까지(확정), L = 지금 가격으로 오늘 일봉이 닫힌다고 볼 때. 신호·진입·청산 판단은 모두 analyse 결과를 그대로 씀
// 롱·숏 진입 조건을 sides에 따로 담음. sig = 그쪽 트릭스 신호가 살아 있음 (포지션과 같은 쪽 신호는 이미 쓴 것이라 false)
// need = 진입 전에 먼저 맞아야 하는 포지션 정리 조건 (청산이 '둘 다'일 때의 이평선). 트릭스 신호만으로 정리되는 방식이면 없음
function swPrep(B){
  const n=B.length-1,C=analyse(B.slice(0,-1)),L=analyse(B),X=L.sw,px=B[n].c,t=B[n].t;if(!C.sw.has||!X.has)return null;
  const pos=C.cur&&!C.cur.res?C.cur:null,lx=X.crosses.length&&X.crosses[X.crosses.length-1].t===t?X.crosses[X.crosses.length-1].d:null; // lx: 오늘 봉에서 교차하는 중
  const tr=X.tx[n]>X.sg[n]?'up':'down',ma=X.ma[n],m3=X.m3?X.m3[n]:null,lt=L.trades[L.trades.length-1],enter=!!lt&&lt.t===t;
  const beyond=ma!=null&&pos?(pos.d==='up'?px<ma:px>ma):false; // 일봉 종가가 포지션 반대쪽
  // 트릭스와 시그널 간격이 마지막 교차 뒤 가장 벌어졌을 때보다 얼마나 좁혀졌나
  let mx=0;for(let i=Math.max(1,X.si);i<=n;i++)mx=Math.max(mx,Math.abs(X.tx[i]-X.sg[i]));
  const sides=['up','down'].map(d=>{const up=d==='up',held=!!pos&&pos.d===d,sig=!held&&tr===d&&(!!pos||lx===d||(!lx&&C.sw.wait===d));
    const conds=[ma==null?{lab:`${SW_MA}일선 근처`,note:`일봉이 ${SW_MA}개 쌓여야 생겨요 (지금 ${B.length}개)`,val:'없음'}
      :SW_BAND?{lab:`${SW_MA}일선 ±${bandOf()} 안`,ok:Math.abs(px/ma-1)<=SW_BAND,note:`${fmt(ma*(1-SW_BAND))} ~ ${fmt(ma*(1+SW_BAND))}`,val:distOf(px,ma)}:{lab:'신호가 나면 바로',ok:true,note:`${SW_MA}일선이 있으면 거리를 안 봐요`,val:''}];
    if(SW_C3)conds.push(m3==null?{lab:`${SW_N3}일선 근처`,note:'일봉이 모자라요',val:'없음'}:{lab:`${SW_N3}일선 ±${+(SW_B3*100).toFixed(2)}% 안`,ok:Math.abs(px/m3-1)<=SW_B3,note:`${fmt(m3*(1-SW_B3))} ~ ${fmt(m3*(1+SW_B3))}`,val:distOf(px,m3)});
    if(SW_C4){const g=+(SW_GO*100).toFixed(2),c0=sig&&n>X.si?B[X.si].c:null,go=c0!=null?c0*(1+(up?SW_GO:-SW_GO)):null;
      conds.push({lab:`신호 봉 종가에서 ${g}% ${up?'오름':'내림'}`,ok:go!=null?(up?px>=go:px<=go):null,note:go!=null?`${fmt(go)} ${up?'이상':'이하'}`:'신호가 난 다음 날부터 봐요',val:go!=null?distOf(px,c0):'신호 뒤'})}
    return{d,up,held,sig,on:tr===d,out:{k:swExitOf(d),tx:tr!==d,ma:ma!=null&&(up?px<ma:px>ma)&&(swExitOf(d)!=='any'||!held||pos.arm)},need:!!pos&&!held&&swExitOf(pos.d)==='both',enter:enter&&lt.d===d,conds}});
  return{pos,sides,tr,lx,ma,beyond,px,t,xT:X.crosses.length?B[X.si].t:null,near:mx?1-Math.abs(X.tx[n]-X.sg[n])/mx:0,
    exit:!!pos&&L.trades.some(x=>x.t===pos.t&&x.res&&x.xt===t),fc:swNext(B.map(b=>b.c)),el:X.el,dn:tr==='down'}}
// 지금 가격이 계속 이어진다고 할 때 몇 봉 뒤에 트릭스가 교차하나 (없으면 null)
function swNext(c,max=1500){const k=2/(SW_N+1),q=2/(SW_G+1),l=c.map(Math.log),A=ema(l,SW_N),D=ema(A,SW_N),E=ema(D,SW_N),n=c.length-1,T=E.map((v,i)=>i?(v-E[i-1])*10000:null),S=ema(T.slice(1),SW_G);
  let a=A[n],b=D[n],e=E[n],s=S[S.length-1];const up=T[n]>s;
  for(let j=1;j<=max;j++){a+=k*(l[n]-a);b+=k*(a-b);const e1=e+k*(b-e),x=(e1-e)*10000;e=e1;s+=q*(x-s);if(up?x<s:x>s)return j}return null}
function swPrepDraw(st,box,say){
  const sb=SB(),lb=bars[bars.length-1];if(sb.length<2||!lb)return say('봉을 불러오는 중이에요.');
  const f=sb[sb.length-1],px=lb.c,P=swPrep(sb.slice(0,-1).concat({...f,c:px,h:Math.max(f.h,px),l:Math.min(f.l,px)}));if(!P)return say('계산할 일봉이 모자라요.');
  const mk=(tag,cl,tx)=>{const e=document.createElement(tag);if(cl)e.className=cl;if(tx!=null)e.textContent=tx;return e},LN=`${SW_MA}일선`,nmD=d=>d==='up'?'롱':'숏',dt=t=>fmtT(t).replace(/ \d\d:\d\d$/,'');
  const row=(w,ok,lab,val,note)=>{const r=mk('div','prepck '+(ok==null?'soft wt':ok?'ok':'no')),a=mk('span',null,lab);if(note)a.append(mk('small',null,note));r.append(a,mk('span','nw',val));w.append(r)};
  const side=(d,h,chip,go)=>{const w=mk('div','prepside'),q=mk('div','preph');w.style.setProperty('--c',d==='up'?'#00e5ff':'#c13cff');q.append(mk('b',null,h),mk('small',go?'go':'',chip));w.append(q);box.append(w);return w};
  const left=Math.max(0,Math.ceil((f.t-KST+86400-Date.now()/1000)/60));
  const W=P.sides.find(x=>x.sig);
  st.replaceChildren(mk('span',null,P.pos?`신호 기준 ${nmD(P.pos.d)} 보유 중`:W?`${nmD(W.d)} 신호 남 · 진입 가격 기다리는 중`:'포지션 없음 · 트릭스 신호 기다리는 중'),mk('small',null,`일봉 마감까지 ${left>=60?Math.floor(left/60)+'시간 ':''}${left%60}분`));
  let fc='지금 가격이 이어지면 4년 안에는 안 나요';if(P.fc!=null){const D=new Date((P.t+P.fc*86400)*1000),m=D.getUTCMonth()+1,g=D.getUTCDate();
    fc=`지금 가격이 이어지면 ${P.fc>60?`${D.getUTCFullYear()}년 ${m}월 ${g<=10?'초':g<=20?'중순':'말'}`:`${m}월 ${g}일`}쯤 (가격이 바뀌면 날짜도 바뀌어요)`}
  for(const x of P.sides){const me=nmD(x.d),p=P.pos,dir=x.up?'위로':'아래로',lab=`트릭스가 시그널 ${dir} 교차`;
    const w=side(x.d,`${me} 진입 조건`,x.held?'이미 진입 · 보유 중':x.enter?'지금 마감하면 진입':!x.sig?(x.on?'새 신호 기다림':'트릭스 신호 기다림'):x.need&&!P.exit?`${nmD(p.d)} 정리 기다림`:'진입 가격 기다림',x.enter||x.held);
    if(x.held){w.append(mk('p','prepnote',`${dt(p.t)} ${fmt(p.en)} 진입`));
      if(x.on)row(w,true,lab,'신호 남',`${dt(P.xT)} 신호 · 이미 진입했어요`);else row(w,null,lab,'정리 뒤',`이 ${me}이 정리된 뒤 새로 교차해야 해요`)}
    else if(x.sig)row(w,true,lab,P.lx===x.d?'교차하는 중':'신호 남',P.lx===x.d?'일봉이 이대로 닫히면 신호가 나요':`${dt(P.xT)} 신호`);
    else if(x.on)row(w,null,lab,'다시 교차해야',`지난 신호는 끝났어요. ${x.up?'아래':'위'}로 갔다가 다시 ${dir} 교차해야 해요`);
    else{row(w,false,lab,'아직',fc);const v=Math.round(Math.max(0,Math.min(1,P.near))*100),b=mk('div','prepbar'),i=mk('i');i.style.width=v+'%';b.append(i);w.append(b,mk('p','prepnote',`두 선 간격이 가장 벌어졌을 때보다 ${v}% 좁혀짐`))}
    if(x.need)row(w,P.beyond,`${nmD(p.d)} 정리 · 일봉 종가가 ${LN} ${x.up?'위':'아래'}`,P.ma==null?'없음':distOf(px,P.ma),`${P.ma==null?'':fmt(P.ma)+' · '}${nmD(p.d)}이 먼저 정리돼야 진입해요`);
    w.append(mk('p','prepnote grp',`${x.held?`다음 ${me} 신호 때도`:'그리고'} 아래${x.conds.length>1?' 중 하나만':'가'} 맞으면 진입`));
    x.conds.forEach(c=>row(w,c.ok,c.lab,c.val,c.note));
    // 정리 조건: 들고 있을 때만 맞음/안 맞음을 표시하고, 아니면 지금 값만 보여 줌
    const O=x.out,z=side(x.d,`${me} 정리 조건`,!x.held?`${me} 보유 중 아님`:P.exit?'지금 마감하면 정리':{both:'둘 다 맞으면 정리',tx:'트릭스 신호에 정리',any:'하나만 맞아도 정리'}[O.k],x.held&&P.exit),ck=v=>x.held?v:null;
    if(!x.held)z.append(mk('p','prepnote',`${me}에 들어간 뒤부터 봐요${{both:' · 둘 다 맞으면 정리',tx:'',any:' · 하나만 맞아도 정리'}[O.k]}`));
    row(z,ck(O.tx),`트릭스가 시그널 ${x.up?'아래로':'위로'} 교차`,x.held?(O.tx?'신호 남':'아직'):O.tx?`지금 ${x.up?'아래':'위'}`:'아직',x.held&&!O.tx?fc:'');
    if(O.k!=='tx')row(z,ck(O.ma),`일봉 종가가 ${LN} ${x.up?'아래':'위'}`,P.ma==null?'없음':distOf(px,P.ma),P.ma==null?'':`${LN} ${fmt(P.ma)}${x.held&&O.k==='any'&&!p.arm?' · 선을 한 번 넘어온 뒤부터 봐요':''}`)}
  // 먼저 롱 (참고용)
  const E=P.el,e=E&&E.cur;if(!E||!e&&!P.dn)return;
  const pc=+(SW_ELP*100).toFixed(1),v=side('up','먼저 롱 참고',e?e.t===P.t?'지금 마감하면 참고 신호':'참고 신호 살아 있음':'아직 없음',!!e);
  v.append(mk('p','prepnote','작은 물량용 참고 신호예요. 위 스윙 신호·알람·성적에는 안 들어가요'));
  if(e){row(v,true,`90일 저점에서 ${pc}% 위 마감`,fmt(e.p),`${dt(e.t)} · 지금 ${distOf(px,e.p)}`);
    row(v,null,'손절가 · 이 저점이 깨지면',fmt(e.st),`${dt(e.lt)} 저점 · 지금 가격에서 ${distOf(e.st,px)}`)}
  else if(E.wait){row(v,false,`일봉 종가가 ${fmt(E.wait.p)} 이상`,distOf(px,E.wait.p),`90일 저점에서 ${pc}% 위`);
    row(v,null,'그때 손절가',fmt(E.wait.st),`${dt(E.wait.lt)} 저점`)}
  else row(v,null,'새 90일 저점을 기다리는 중','없음','저점 하나에 한 번만 나와요')}
function nearUi(){$('nearOn').checked=nearCfg.on;$('nearPct').value=nearCfg.pct}
function nearRead(){nearCfg.on=$('nearOn').checked;const p=parseFloat(String($('nearPct').value).replace(',','.'));if(p>0&&p<=5)nearCfg.pct=p;nearSave()}
async function alarmScan(){
  if(!alarmOn||alarmBusy)return;alarmBusy=true;const day=dayOn;
  try{for(const sym of alarmCfg.syms){
      if(!alarmOn||day!==dayOn)break;
      for(const e of await scanOne(sym,day,true,0)){if(alarmSeen.has(e.key))continue;alarmSeen.add(e.key);
        // 매매일지: 진입 신호는 기록, 청산되면 그 신호의 규칙 결과 채움
        if(e.kind==='in')ssQueue(sym,day); // 과거 성적이 없거나 오래됐으면 뒤에서 계산
        if(e.kind==='in'&&jnAdd({sym,day,t:e.t,d:e.d,k:e.k,p:e.p,early:e.early,src:'alarm',...(e.jr||{})}))jnDraw();
        if(e.kind==='exit'&&e.jr&&jn.some(x=>x.id===jnKey(sym,day,e.et,e.d,e.k))&&jnAdd(e.jr))jnDraw();
        if(e.kind==='exit'&&!alarmCfg.exit)continue;
        if((e.early&&alarmCfg.early===false)||(e.kind==='conf'&&alarmCfg.conf===false))continue; // 선진입·확정 알림을 꺼 두면 건너뜀
        alarmLog.unshift({sym,day,mode:e.mode,t:e.t,kind:e.kind,d:e.d,p:e.p,early:!!e.early,full:!!e.full,k:e.k,...(e.kind==='in'?{st:e.stop,sc:e.score,lev:e.acct.lev,seed:e.acct.seed,pos:e.pos,loss:e.loss,body:e.body}:{})});alarmLog=alarmLog.slice(0,30);
        alarmNotify(e.title,e.body,e.key,e.d,{sym,day},e)}
    }}finally{alarmBusy=false;alarmSave();jnSave();alarmDraw()}}
function alarmTick(){if(!alarmOn)return;const P=ivSec(modeIv()),now=Date.now()/1000,lc=Math.floor(now/P)*P;
  if(alarmLast!==lc&&now-lc>=8){alarmLast=lc;alarmScan()}
  if(dayOn&&nearCfg.on&&now-nearLast>=180&&now-lc>=30){nearLast=now;nearScan()}
  {const q=Math.floor(now/900)*900;if(volaCfg.on&&volaLast!==q&&now-q>=8){volaLast=q;volaScan()}}}
function alarmSet(on){alarmOn=on;alBell();$('alarmBtn').setAttribute('aria-pressed',on);$('alarmBtn').textContent=on?'🔔 알람 끄기':'🔔 알람 켜기';try{lsSet('btcAlarm',on?'1':'0')}catch(e){}
  clearInterval(alarmTimer);if(on){
    try{alarmCtx=alarmCtx||new (window.AudioContext||window.webkitAudioContext)();alarmCtx.resume&&alarmCtx.resume()}catch(e){}
    if('Notification' in window&&Notification.permission==='default')alarmPerm();
    alarmLast=null;alarmTick();alarmTimer=setInterval(alarmTick,20e3)}
  alarmDraw()}
// ── 매매일지: 진입 신호가 나면 자동으로 적어 두고, 실제로 진입했는지(진입함 · 안 함)와 실제 가격·손익·메모를 기록.
// 신호는 알람(감시 종목)과 지금 보는 차트(최근 24시간)에서 모음. 규칙대로 했을 때 결과(R)는 거래가 끝나면 자동으로 채움.
// 이 기기 브라우저에만 저장 (최대 1000개)
const JN_WHY=['못 봄','늦게 봄 (가격 지나감)','자리가 약해 보임','손실 뒤 쉬는 중','자금·물량 부족','기타'];
let jn=[],jnCfg={chart:true},jnF='all',jnOpen=null;
try{const a=JSON.parse(localStorage.getItem('btcJournal')||'[]');if(Array.isArray(a))jn=a.filter(x=>x&&x.id);const c=JSON.parse(localStorage.getItem('btcJournalCfg')||'null');if(c)jnCfg={...jnCfg,...c};jnF=localStorage.getItem('btcJournalF')||'all'}catch(e){}
const jnSave=()=>{try{localStorage.setItem('btcJournal',JSON.stringify(jn.slice(0,1000)));localStorage.setItem('btcJournalCfg',JSON.stringify(jnCfg))}catch(e){}};
const jnKey=(sym,day,t,d,k)=>`${sym}|${day?1:0}|${t}|${d}|${k||''}`;
const jnNum=v=>{const n=parseFloat(String(v==null?'':v).replace(/,/g,'').trim());return isFinite(n)?n:null};
// 신호 하나 추가 (이미 있으면 빈 칸만 채움). 바뀌면 true
function jnAdd(o){const id=jnKey(o.sym,o.day,o.t,o.d,o.k);let x=jn.find(z=>z.id===id),ch=false;
  if(!x){x={id,sym:o.sym,day:!!o.day,t:o.t,d:o.d,k:o.k||'',p:o.p,st:o.st??null,r1:o.r1??null,early:!!o.early,src:o.src||'chart',at:Date.now(),s:null};jn.push(x);jn.sort((a,b)=>b.t-a.t);if(jn.length>1000)jn.length=1000;ch=true}
  if(x.st==null&&o.st!=null){x.st=o.st;x.r1=o.r1??null;ch=true}
  if(o.res!=null&&(x.res!==o.res||x.r!==o.r)){x.res=o.res;x.r=o.r;x.xp0=o.xp0??null;ch=true}
  return ch}
const jnTr=(sym,day,x)=>({sym,day,t:x.t,d:x.d,k:x.k,p:x.en,st:x.st,r1:x.r0||Math.abs(x.en-x.st)||null,early:x.sc!=null&&!x.full,
  res:x.res?x.res+(x.why?' ('+x.why+')':''):null,r:x.res?+rOf(x).toFixed(2):null,xp0:x.res?x.exit:null});
// 지금 보는 차트의 분석 결과로: 최근 24시간 신호는 추가, 일지에 있는 신호는 결과 갱신
function jnSync(a){if(!a||!a.trades)return;const sym=symbol,day=dayOn,t0=Date.now()/1000+KST-86400;let ch=false;
  const has=new Set(jn.filter(x=>x.sym===sym&&x.day===day).map(x=>x.id));
  a.trades.forEach(x=>{const id=jnKey(sym,day,x.t,x.d,x.k);if(has.has(id)||(jnCfg.chart&&x.t+(day?0:86400)>=t0))ch=jnAdd({...jnTr(sym,day,x),src:'chart'})||ch});
  if(ch){jnSave();jnDraw()}}
// 실제 기록으로 계산한 결과: 진입가·청산가가 있으면 % 와 R(신호의 1R 기준)
function jnReal(x){if(x.s!=='in'||x.ap==null||x.xp==null)return null;const sg=x.d==='up'?1:-1,pct=sg*(x.xp-x.ap)/x.ap*100;
  return{pct,r:x.r1?sg*(x.xp-x.ap)/x.r1:null}}
const jnSign=(v,n=1)=>(v>=0?'+':'−')+Math.abs(v).toFixed(n);
// 일지·보유 중은 시드·진입 수량·진입가만 적으면 나머지(금액·배율·비중)는 계산. 저장은 예전 칸(amt·sz·lev·wp)에도 그대로 채워서 통계·분석이 같이 씀
const coinOf=sym=>sym.replace(/USDT$/,''),qS=q=>q>0?String(+q.toPrecision(6)):'',szOf=(q,ap)=>+(q*ap).toPrecision(10);
const autoLev=(sz,seed)=>sz>0&&seed>0?Math.min(LEV_MAX,stopLev(seed,1,sz,1,true).min):1; // 계산기와 같은 최소 정수 배율
// 시드는 계산기와 하나로 같이 씀 (위험 %·배율은 건드리지 않음)
function seedPut(v){if(!(v>0)||v===alarmAcct().seed)return;$('cSeed').value=v;try{const o=JSON.parse(lsGet('btcCalcAcct')||'null')||{lev:$('cLev').value};o.seed=String(v);lsSet('btcCalcAcct',JSON.stringify(o))}catch(e){}calc()}
// 진입 비중: 증거금(진입 금액 ÷ 배율)이 시드의 몇 %인지
const jnWp=(amt,lev,seed)=>{const S=seed||alarmAcct().seed;return amt>0&&S>0?Math.round(amt/Math.max(1,lev||1)/S*1000)/10:null};
const jnQ=x=>x.q??(x.amt>0?x.amt/(x.ap||x.p):null); // 예전 기록은 금액 ÷ 진입가
const FEE_PNL=(d,ap,xp,sz)=>Math.round(((d==='up'?1:-1)*(xp-ap)/ap*sz-sz*FEE)*100)/100; // 왕복 수수료 0.1% 뺀 대략
// 일지 기록 한 칸 고치기: 수량·진입가·시드·배율이 바뀌면 금액·배율·비중·손익을 다시 계산 (직접 적은 배율·손익은 그대로)
function jnEdit(x,k,v){const q0=jnQ(x);if(k==='pnl')x.pnlA=false;if(k==='lev')x.levA=v==null;if((k==='q'||k==='seed')&&x.lev==null)x.levA=true;
  x[k]=v;if(['q','ap','seed','lev'].includes(k)){if(k!=='q')x.q=q0;
    if(x.q>0){x.amt=szOf(x.q,x.ap||x.p);x.seed=x.seed||alarmAcct().seed;if(x.levA)x.lev=autoLev(x.amt,x.seed);x.wp=jnWp(x.amt,x.lev,x.seed);x.wpA=true}
    else if(k==='q'){x.amt=null;if(x.wpA)x.wp=null;if(x.levA)x.lev=null}}
  if(x.pnlA&&k!=='pnl')x.pnl=null;if((x.pnl==null)&&k!=='pnl'&&x.xp>0&&x.q>0){x.pnl=FEE_PNL(x.d,x.ap||x.p,x.xp,x.amt);x.pnlA=true}
  if((k==='xp'||k==='pnl')&&v!=null&&!x.cl)x.cl=Date.now()}
// 입력 한 줄
const inRow=(at,k,l,u,v,ph)=>{const lb=document.createElement('label');lb.className='crow';const s1=document.createElement('span');s1.textContent=l;const s2=document.createElement('span');const i=document.createElement('input');i.inputMode='decimal';i.dataset[at]=k;i.value=v??'';if(ph)i.placeholder=ph;s2.append(i,u);lb.append(s1,s2);return lb};
const jnSize=x=>[x.q>0?`${cQ(x.q)} ${coinOf(x.sym)}`:'',x.amt!=null?`${cU(x.amt)} USDT`:'',x.lev!=null?`${+(+x.lev).toFixed(2)}배`:'',x.wp!=null?`시드 ${+(+x.wp).toFixed(1)}%`:''].filter(Boolean).join(' · ');
const jnSumIn=x=>{const rl=jnReal(x),z=jnSize(x);return rl?`실제 ${jnSign(rl.pct,2)}%${rl.r!=null?' · '+jnSign(rl.r)+'R':''}${z?' · '+z:''}`:x.ap!=null?`진입 ${pfmt(x.ap)}${z?' · '+z:''}`:z||'수량·진입가 적기'};
function jnStats(){const L=jn,inn=L.filter(x=>x.s==='in'),sk=L.filter(x=>x.s==='skip'),no=L.filter(x=>!x.s),sumR=A=>A.filter(x=>x.r!=null).reduce((q,x)=>q+x.r,0),cnt=A=>A.filter(x=>x.r!=null).length;
  const real=inn.map(jnReal).filter(Boolean),pnl=inn.filter(x=>x.pnl!=null),why={};sk.forEach(x=>{const k=x.why||'이유 안 적음';why[k]=(why[k]||0)+1});
  return{n:L.length,inn,sk,no,rIn:sumR(inn),cIn:cnt(inn),rSk:sumR(sk),cSk:cnt(sk),realR:real.filter(q=>q.r!=null).reduce((q,v)=>q+v.r,0),realN:real.filter(q=>q.r!=null).length,
    pnl:pnl.reduce((q,x)=>q+x.pnl,0),pnlN:pnl.length,why}}
function jnBadge(){const b=document.querySelector('[data-go="jn"]');if(!b)return;const t0=Date.now()/1000+KST-3*86400,n=jn.filter(x=>!x.s&&x.t>=t0).length;
  let s=b.querySelector('.nbadge');if(!n){s&&s.remove();return}if(!s){s=document.createElement('i');s.className='nbadge';b.append(s)}s.textContent=n>99?'99+':n}
function jnDraw(){jnBadge();const box=$('jnList');if(!box||$('pgJournal').hidden)return;jnStatDraw();
  $('jnFilt').querySelectorAll('[data-f]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.f===jnF));$('jnChart').checked=!!jnCfg.chart;
  const L=jn.filter(x=>jnF==='all'||(jnF==='no'?!x.s:x.s===jnF)),ac=document.activeElement;box.replaceChildren();
  if(!L.length){const p=document.createElement('p');p.className='btd';p.style.margin='10px 0';p.textContent=jn.length?'이 묶음엔 기록이 없어요.':'아직 기록한 신호가 없어요. 알람을 켜 두거나 차트를 보고 있으면 진입 신호가 나는 대로 여기에 쌓여요.';box.append(p);return}
  L.slice(0,200).forEach(x=>box.append(jnItem(x)));if(ac&&ac!==document.activeElement&&box.contains(ac))ac.focus()}
function jnStatDraw(){const S=jnStats(),pc=(a,b)=>b?Math.round(a/b*100)+'%':'—',st=$('jnStat');
  const row=(l,v,sub,col)=>`<div class="row"><span>${l}${sub?`<small>${sub}</small>`:''}</span><span${col?` style="color:${col}"`:''}>${v}</span></div>`;
  const rc=v=>v>0?'var(--up)':v<0?'var(--dn)':'';
  st.innerHTML=row('기록한 신호',`${S.n}개`)+
    row('진입함',`${S.inn.length}개 · ${pc(S.inn.length,S.inn.length+S.sk.length)}`,'진입함 ÷ (진입함 + 안 함)')+
    row('안 함',`${S.sk.length}개`)+row('아직 안 적음',`${S.no.length}개`,'',S.no.length?'var(--warn)':'')+
    row('진입한 신호 · 규칙대로라면',S.cIn?jnSign(S.rIn)+'R':'—',S.cIn?`끝난 거래 ${S.cIn}개`:'끝난 거래 없음',rc(S.rIn))+
    row('놓친 신호 · 규칙대로라면',S.cSk?jnSign(S.rSk)+'R':'—',S.cSk?`끝난 거래 ${S.cSk}개 · 이만큼을 ${S.rSk>=0?'놓쳤어요':'피했어요'}`:'끝난 거래 없음',rc(S.rSk))+
    row('실제 결과',S.realN?jnSign(S.realR)+'R':'—',S.realN?`진입가·청산가 적은 ${S.realN}개`:'진입가·청산가를 적으면 계산돼요',rc(S.realR))+
    (()=>{const Z=S.inn.filter(x=>x.wp!=null||x.lev!=null);if(!Z.length)return'';const av=k=>{const q=Z.filter(x=>x[k]!=null);return q.length?q.reduce((t,x)=>t+ +x[k],0)/q.length:null},w=av('wp'),l=av('lev');
      return row('평균 진입 비중',[w!=null?`시드 ${w.toFixed(1)}%`:'',l!=null?`${l.toFixed(1)}x`:''].filter(Boolean).join(' · '),`비중·레버리지 적은 ${Z.length}개`)})()+
    (S.pnlN?row('실제 손익',jnSign(S.pnl,2)+' USDT',`손익 적은 ${S.pnlN}개`,rc(S.pnl)):'')+
    (S.sk.length?`<p class="btd" style="margin:6px 0 0">안 한 이유: ${Object.entries(S.why).sort((a,b)=>b[1]-a[1]).map(([k,v])=>`${jnEsc(k)} ${v}`).join(' · ')}</p>`:'')}
const jnEsc=s=>String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[c]);
// 이 기록이 보유 중인 포지션 (일지에 청산가·손익을 이미 적은 예전 기록은 일지 쪽을 고침)
const jnHeld=x=>x.s==='in'&&x.xp==null&&x.pnl==null?pos.find(p=>p.jid===x.id):null;
const jnAuto=x=>jnQ(x)>0&&x.amt!=null?`자동 계산: 진입 금액 ${cU(x.amt)} USDT${x.lev!=null?` · 배율 ${+(+x.lev).toFixed(2)}배`:''}${x.wp!=null?` · 증거금 시드의 ${+(+x.wp).toFixed(1)}%`:''}${x.pnl!=null?` · 손익 ${jnSign(x.pnl,2)} USDT`:''}`:'수량을 적으면 진입 금액·배율·증거금은 자동으로 계산돼요';
function jnItem(x){const w=document.createElement('div');w.className='jni'+(x.s?' '+x.s:'');w.dataset.id=x.id;const up=x.d==='up',open=jnOpen===x.id;
  const h=document.createElement('div');h.className='jnh';
  const tg=document.createElement('span');tg.className='tag';tg.style.background=up?'#00e5ff':'#c13cff';tg.style.color='#0b0e11';tg.textContent=(x.k==='bo'?'▲ 돌파 롱':(up?'▲ 롱':'▼ 숏'))+(x.early?' 선진입':'');
  const m=document.createElement('span');m.className='jnm';const b=document.createElement('b');b.textContent=nm(x.sym);const sm=document.createElement('small');
  sm.textContent=`${fmtT(x.t)} · ${x.day?'단타':'스윙'}${x.k==='vb'?' 변동성 돌파':''} · 신호 ${pfmt(x.p)}`;m.append(b,sm);
  const rr=document.createElement('span');rr.className='jnr';rr.textContent=x.r!=null?jnSign(x.r)+'R':x.src==='manual'?'—':'진행 중';rr.style.color=x.r==null?'var(--mute)':x.r>0?'var(--up)':'var(--dn)';
  const rs=document.createElement('small');rs.textContent=x.src==='manual'?'직접 넣음':'규칙대로';rr.append(rs);h.append(tg,m,rr);w.append(h);
  if(x.src!=='manual'){const sl=ssLine(x.sym,x.day,x);if(sl){const q=document.createElement('div');q.className='jnss';q.textContent=sl;w.append(q)}}
  const sg=document.createElement('div');sg.className='seg jns';[['in','진입함'],['skip','안 함']].forEach(([k,l])=>{const q=document.createElement('button');q.type='button';q.dataset.s=k;q.textContent=l;q.setAttribute('aria-pressed',x.s===k);sg.append(q)});
  const more=document.createElement('button');more.type='button';more.className='btn2 jnmore';more.dataset.more='1';
  const rl=jnReal(x),held=!!jnHeld(x),sum=held?'보유 중 · 수정':x.s==='in'?jnSumIn(x):x.s==='skip'?(x.why||'이유 적기'):'메모';
  more.textContent=(open?'▴ ':'▾ ')+sum;const bar=document.createElement('div');bar.className='jnbar';bar.append(sg,more);w.append(bar);
  if(open){const f=document.createElement('div');f.className='jnf';
    const hp=held&&jnHeld(x),un=' '+coinOf(x.sym);
    // 보유 중이면 보유 중 탭과 같은 입력 칸 (저장을 눌러야 바뀜)
    if(hp)f.append(posFormOf('j',hp,()=>{jnOpen=null;jnDraw();posDraw()}));
    else if(x.s==='in'){const n=document.createElement('p');n.className='btd jnauto';n.textContent=jnAuto(x);
      f.append(inRow('k','seed','시드',' USDT',x.seed,String(alarmAcct().seed)),inRow('k','q','진입 수량',un,qS(jnQ(x)),'0'),inRow('k','ap','진입가',' USDT',x.ap,pfmt(x.p)),n,inRow('k','xp','청산가',' USDT',x.xp,x.xp0!=null?pfmt(x.xp0):''));
      const d=document.createElement('details');d.className='jnd';const m=document.createElement('summary');m.textContent='배율·손익 직접 적기';d.append(m,inRow('k','lev','배율',' 배',x.levA?'':x.lev,x.levA&&x.lev?`자동 ${x.lev}`:'자동'),inRow('k','pnl','실제 손익',' USDT',x.pnl,'자동'));const sv=document.createElement('button');sv.type='button';sv.className='btn2 psave';sv.dataset.jsave='1';sv.textContent='저장';f.append(d,sv)}
    if(x.s==='skip'){const c=document.createElement('div');c.className='jnwhy';JN_WHY.forEach(k=>{const q=document.createElement('button');q.type='button';q.className='btn2';q.dataset.why=k;q.textContent=k;q.setAttribute('aria-pressed',x.why===k);c.append(q)});f.append(c)}
    if(!hp){const ta=document.createElement('textarea');ta.dataset.k='memo';ta.rows=2;ta.placeholder='메모 (왜 들어갔는지·안 들어갔는지, 느낀 점)';ta.value=x.memo||'';if(x.s==='in')f.querySelector('.psave').before(ta);else f.append(ta)}
    const info=document.createElement('p');info.className='btd';info.style.margin='4px 0';info.textContent=[x.st!=null?`신호 손절 ${pfmt(x.st)}`:'',x.res?`규칙 결과: ${x.res}${x.xp0!=null?' · '+pfmt(x.xp0):''}`:'규칙 결과: 아직 진행 중',x.src==='alarm'?'알람으로 기록':x.src==='manual'?'보유 중에서 직접 넣은 포지션':'차트에서 기록'].filter(Boolean).join(' · ');f.append(info);
    const ft=document.createElement('div');ft.className='jnft';const go=document.createElement('button');go.type='button';go.className='btn2';go.dataset.go2='1';go.textContent='차트로 보기';
    const del=document.createElement('button');del.type='button';del.className='btn2';del.dataset.del='1';del.textContent='이 기록 지우기';del.style.color='var(--dn)';ft.append(go,del);f.append(ft);w.append(f)}
  return w}
function jnCsv(){const q=v=>{const s=v==null?'':String(v);return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s};
  const dt=t=>{const d=new Date(t*1000);return d.toISOString().slice(0,16).replace('T',' ')};
  const H=['신호 시각(KST)','종목','모드','방향','종류','신호가','손절가','진입 여부','안 한 이유','시드 USDT','진입 수량','진입 금액 USDT','배율','격리·크로스','진입 비중 %','실제 진입가','실제 청산가','실제 %','실제 R','실제 손익 USDT','규칙 결과','규칙 R','메모'];
  const R=jn.map(x=>{const rl=jnReal(x);return [dt(x.t),x.sym,x.day?'단타':'스윙',x.d==='up'?'롱':'숏',[x.k==='vb'?'변동성 돌파':x.k==='bo'?'돌파':'',x.early?'선진입':''].filter(Boolean).join(' '),x.p,x.st,x.s==='in'?'진입함':x.s==='skip'?'안 함':'',x.s==='skip'?x.why:'',x.seed,x.s==='in'?qS(jnQ(x)):'',x.amt,x.lev,x.mm?mmT(x):'',x.wp,x.ap,x.xp,rl?rl.pct.toFixed(2):'',rl&&rl.r!=null?rl.r.toFixed(2):'',x.pnl,x.res,x.r,x.memo]});
  const blob=new Blob(['\ufeff'+[H,...R].map(r=>r.map(q).join(',')).join('\n')],{type:'text/csv'}),a=document.createElement('a');
  a.href=URL.createObjectURL(blob);a.download=`매매일지-${new Date().toISOString().slice(0,10)}.csv`;document.body.append(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},1000)}
function jnInit(){const pg=$('pgJournal');if(!pg)return;
  $('jnFilt').addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(!b)return;jnF=b.dataset.f;try{localStorage.setItem('btcJournalF',jnF)}catch(e){}jnDraw()});
  $('jnChart').addEventListener('change',e=>{jnCfg.chart=e.target.checked;jnSave();if(jnCfg.chart&&lastAn)jnSync(lastAn)});
  $('jnCsv').addEventListener('click',()=>{if(!jn.length)return toast('아직 기록이 없어요');jnCsv()});
  $('jnClear').addEventListener('click',()=>{const n=jn.filter(x=>!x.s).length;if(!n)return toast('안 적은 신호가 없어요');const b=$('jnClear');
    if(!b._arm){b._arm=1;b.textContent=`안 적은 신호 ${n}개 지우기 · 한 번 더 누르기`;setTimeout(()=>{b._arm=0;b.textContent='안 적은 신호 지우기'},4000);return}
    b._arm=0;b.textContent='안 적은 신호 지우기';jn=jn.filter(x=>x.s);jnSave();jnDraw();toast(`${n}개 지웠어요`)});
  const box=$('jnList'),cur=e=>{const w=e.target.closest('.jni');return w&&jn.find(x=>x.id===w.dataset.id)};
  box.addEventListener('click',e=>{const x=cur(e);if(!x)return;const t=e.target;
    if(t.dataset.s){const k=t.dataset.s;x.s=x.s===k?null:k;if(x.s)jnOpen=x.id;x.rec=Date.now();
      if(x.s==='in'){if(posFromJn(x))toast('보유 중에 넣었어요 · 수량·진입가를 실제대로 고치고 저장을 눌러요')}else{const n=pos.length;pos=pos.filter(p=>p.jid!==x.id);if(pos.length!==n){posSave();toast('보유 중에서 뺐어요')}}
      jnSave();jnDraw();return}
    if(t.dataset.more){jnOpen=jnOpen===x.id?null:x.id;jnDraw();return}
    if(t.dataset.why){x.why=x.why===t.dataset.why?null:t.dataset.why;jnSave();jnDraw();return}
    if(t.dataset.jsave){jnOpen=null;jnSave();jnDraw();toast('저장했어요');return}
    if(t.dataset.go2){pgOpen(null);homeOpen(false);if(x.day!==dayOn)setMode(x.day);setSymbol(x.sym);return}
    if(t.dataset.del){if(!t._arm){t._arm=1;t.textContent='한 번 더 누르면 지워요';setTimeout(()=>{t._arm=0;t.textContent='이 기록 지우기'},4000);return}
      jn=jn.filter(z=>z!==x);jnOpen=null;jnSave();jnDraw()}});
  box.addEventListener('change',e=>{const x=cur(e),k=e.target.dataset.k,t=e.target;if(!x||!k)return;
    if(k==='memo'){x.memo=t.value.trim()||null;jnSave();return}
    const v=jnNum(t.value),w=t.closest('.jni'),set=(q,z)=>{const i=w.querySelector(`[data-k="${q}"]`);if(i&&i!==t)i.value=z??''};
    if(t.value.trim()!==''&&(v==null||(k!=='pnl'&&!(v>0)))){t.value=k==='q'?qS(jnQ(x)):k==='lev'&&x.levA?'':x[k]??'';return toast(k==='pnl'?'숫자로 적어 줘요':'0보다 큰 값을 적어 줘요')}
    jnEdit(x,k,v);if(k==='seed')seedPut(v);jnSave();set('seed',x.seed);set('pnl',x.pnl);const lv=w.querySelector('[data-k="lev"]');if(lv&&x.levA)lv.placeholder=x.lev?`자동 ${x.lev}`:'자동';
    w.querySelector('.jnauto').textContent=jnAuto(x);w.querySelector('.jnmore').textContent='▴ '+jnSumIn(x);jnStatDraw()});
  ptBuild('pgJournal',[['pos','보유 중'],['sig','신호 기록']]);posInit();
  jnBadge()}
// ── 보유 중: 들어간 포지션을 실시간으로 관리 (매매일지 페이지의 "보유 중" 탭).
// 일지에서 '진입함'을 누르면 그 신호가 여기로 넘어오고, 신호 없이 들어간 것도 직접 추가. 청산을 기록하면 결과가 일지에 적힘.
// 손익·손절 거리·청산가(격리 기준 대략)·규칙 상태(그 신호의 규칙 거래가 지금 어떤지)와 계좌 전체 위험 요약. 이 기기 브라우저에만 저장
const POS_MMR=0.005; // 청산가 대략 계산용 유지 증거금률 (바이낸스 작은 포지션 기준 0.4~0.5%)
let pos=[],posCfg={lim:3},posOpen=null,posMode='edit',posAdd=false,posPx={},posPxAt=0,posRule={},posTm=null,posBusy=false;
try{const a=JSON.parse(localStorage.getItem('btcPos')||'[]');if(Array.isArray(a))pos=a.filter(x=>x&&x.id&&x.sym);const c=JSON.parse(localStorage.getItem('btcPosCfg')||'null');if(c)posCfg={...posCfg,...c}}catch(e){}
const posSave=()=>{try{localStorage.setItem('btcPos',JSON.stringify(pos));localStorage.setItem('btcPosCfg',JSON.stringify(posCfg))}catch(e){}};
const posR1=p=>p.st!=null&&p.ap?Math.abs(p.ap-p.st):null;
// 일지의 신호 하나로 포지션 만들기: 진입가는 적은 실제 진입가(없으면 신호가), 수량은 알람 물량과 같은 식(1R에서 계좌의 pct%), 배율은 자동
const posQ=p=>p.q??p.sz/p.ap; // 예전 포지션은 금액 ÷ 진입가
// 수량·진입가·시드로 금액·배율을 다시 계산 (직접 적은 배율은 그대로)
function posFix(p){p.sz=szOf(p.q,p.ap);if(p.levA)p.lev=autoLev(p.sz,p.seed||alarmAcct().seed)}
const autoLine=(sz,lev,seed,man)=>{const l=Math.max(1,+lev||1);return`자동 계산: 진입 금액 ${cU(sz)} USDT · 배율 ${+l.toFixed(2)}배${man?' (직접 적음)':''} · 증거금 ${cU(sz/l)} USDT (시드의 ${Math.round(sz/l/seed*100)}%)`};
const mmT=p=>p.mm==='cross'?'크로스':'격리'; // 예전 포지션은 격리로 봄
const posSub=p=>`진입 ${pfmt(p.ap)} · 지금 <span class="pospx">…</span> · ${cQ(posQ(p))} ${jnEsc(coinOf(p.sym))} (${cU(p.sz)} USDT)`;
const posTag=p=>(p.k==='bo'?'▲ 돌파 롱':p.d==='up'?'▲ 롱':'▼ 숏')+` ${+(+p.lev||1).toFixed(2)}x ${mmT(p)}`;
const posBad=(d,ap,st,tp)=>st!=null&&(d==='up'?st>=ap:st<=ap)?(d==='up'?'롱 손절가는 진입가보다 낮아야 해요':'숏 손절가는 진입가보다 높아야 해요'):tp!=null&&(d==='up'?tp<=ap:tp>=ap)?(d==='up'?'롱 목표가는 진입가보다 높아야 해요':'숏 목표가는 진입가보다 낮아야 해요'):'';
// 포지션 입력 칸 하나로 새로 넣기(p=null)·수정·신호 기록에서 진입함을 다 처리. 저장을 눌러야 반영되고, 화면이 다시 그려져도 적던 값은 남음
const posForms={};let paT=0;
const posFormOf=(at,p,done)=>posForms[at+(p?p.id:'')]||(posForms[at+(p?p.id:'')]=posForm(p,done));
const posFormDrop=p=>{const id=p?p.id:'';delete posForms['p'+id];if(p)delete posForms['j'+id]};
function posForm(p,done){const f=document.createElement('div');f.className='pform';const A=alarmAcct(),free=!p||!p.jid; // 신호에서 온 포지션은 종목·방향을 못 바꿈
  const seg=(l,k,O,v)=>{const w=document.createElement('div');w.className='crow';const a=document.createElement('span');a.textContent=l;const g=document.createElement('div');g.className='seg';g.dataset.seg=k;g.setAttribute('role','group');g.setAttribute('aria-label',l);
    O.forEach(([m,t])=>{const b=document.createElement('button');b.type='button';b.dataset.v=m;b.textContent=t;b.setAttribute('aria-pressed',m===v);g.append(b)});w.append(a,g);return w};
  const row=(k,l,u,v,ph)=>inRow('pk',k,l,u,v,ph),el=k=>f.querySelector(`[data-pk="${k}"]`),num=k=>jnNum(el(k).value),pick=k=>{const b=f.querySelector(`[data-seg="${k}"] [aria-pressed="true"]`);return b&&b.dataset.v};
  if(free){const w=row('sym','종목','',p?coinOf(p.sym):base(),'BTC');w.querySelector('input').inputMode='text';w.querySelector('input').autocapitalize='characters';f.append(w,seg('방향','d',[['up','롱'],['down','숏']],p?p.d:'up'))}
  const au=document.createElement('p');au.className='btd pauto';const dt=document.createElement('details');dt.className='jnd';const su=document.createElement('summary');
  dt.append(su,row('st','손절가',' USDT',p?p.st:'','없음'),row('tp','목표가',' USDT',p?p.tp:'','없음'),row('lev','배율',' 배',p&&!p.levA?p.lev:'','자동'));
  const ta=document.createElement('textarea');ta.dataset.pk='memo';ta.rows=2;ta.placeholder='메모 (진입 이유, 계획)';ta.value=p&&p.memo||'';
  const ft=document.createElement('div');ft.className='jnft';const no=document.createElement('button');no.type='button';no.className='btn2';no.textContent='취소';const ok=document.createElement('button');ok.type='button';ok.className='btn2 psave';ok.textContent='저장';ft.append(no,ok);
  f.append(seg('격리·크로스','mm',[['iso','격리'],['cross','크로스']],p?(p.mm||'iso'):posCfg.mm||'iso'),row('seed','시드',' USDT',p&&p.seed||A.seed),row('q','진입 수량',' ',p?qS(posQ(p)):'','0'),row('ap',p?'진입가 (평단)':'진입가',' USDT',p?p.ap:''),au,dt,ta,ft);
  const un=document.createElement('span');el('q').after(un);
  const symOf=()=>{if(!free)return p.sym;const v=el('sym').value.trim().toUpperCase().replace(/[^A-Z0-9]/g,''),s=/USDT$/.test(v)?v:v+'USDT';return/^[A-Z0-9]{2,}USDT$/.test(s)?s:null};
  const pxOf=s=>s?s===symbol&&bars.length?bars[bars.length-1].c:posPx[s]??null:null;
  const ui=()=>{const s=symOf(),px=pxOf(s),ap=num('ap')??px,q=num('q'),seed=num('seed')||A.seed,sz=q>0&&ap>0?szOf(q,ap):0,al=autoLev(sz,seed),lv=num('lev');
    un.textContent=' '+(s?coinOf(s):'');el('ap').placeholder=px!=null?`지금 ${pfmt(px)}`:'';el('lev').placeholder=sz?`자동 ${al}`:'자동';
    au.textContent=sz?autoLine(sz,lv||al,seed,lv>0):'수량을 적으면 진입 금액·배율·증거금은 자동으로 계산돼요';
    const t=k=>el(k).value.trim()||'없음';su.textContent=`손절가 ${t('st')} · 목표가 ${t('tp')} · 배율 ${lv>0?lv+'배':'자동'}`;
    // 가격을 모르는 종목이면 지금 가격을 한 번 받아 옴
    if(s&&px==null){clearTimeout(paT);paT=setTimeout(async()=>{try{const r=await fetch(`https://fapi.binance.com/fapi/v1/ticker/price?symbol=${s}`);if(r.ok){const v=+(await r.json()).price;if(v>0){posPx[s]=v;ui()}}}catch(e){}},500)}};
  const save=()=>{const s=symOf();if(!s)return toast('종목을 적어 줘요 (예: BTC)');
    for(const [k,l] of [['seed','시드'],['q','진입 수량'],['ap','진입가'],['st','손절가'],['tp','목표가'],['lev','배율']]){const b=el(k).value.trim()==='',v=num(k);if(b?k==='seed'||k==='q'||(k==='ap'&&!(pxOf(s)>0)):!(v>0)){if(k==='st'||k==='tp'||k==='lev')dt.open=true;return toast(b?`${l}를 적어 줘요`.replace('수량를','수량을'):`${l}: 0보다 큰 숫자를 적어 줘요`)}}
    const d=free?pick('d'):p.d,ap=num('ap')??pxOf(s),st=num('st'),tp=num('tp'),lev=num('lev'),seed=num('seed'),er=posBad(d,ap,st,tp);if(er){dt.open=true;return toast(er)}
    const z=p||{id:'p'+Date.now(),day:dayOn,k:'',at:Date.now(),jid:null};
    if(!p||el('q').value!==qS(posQ(p)))z.q=num('q');else z.q=posQ(p); // 안 고친 수량은 반올림하지 않은 값 그대로
    const same=p&&z.q*ap&&p.ap===ap&&Math.abs(z.q*ap/p.sz-1)<1e-9;
    Object.assign(z,{sym:s,d,ap,seed,mm:pick('mm'),st,tp,levA:!(lev>0),memo:ta.value.trim()||null});if(lev>0)z.lev=lev;if(same){if(z.levA)z.lev=autoLev(z.sz,seed)}else posFix(z);
    if(!p)pos.unshift(z);posCfg.mm=z.mm;seedPut(seed);posSave();delete pzD[z.id];posFormDrop(p);done();posPrices().then(posLive);toast(p?'저장했어요':`${nm(s)} 포지션을 저장했어요`)};
  f.addEventListener('input',ui);
  f.addEventListener('click',e=>{const b=e.target.closest('[data-seg] button');if(b){b.parentNode.querySelectorAll('button').forEach(q=>q.setAttribute('aria-pressed',q===b));return}
    if(e.target===no){posFormDrop(p);done()}else if(e.target===ok)save()});
  ui();return f}
function posFromJn(x){if(pos.some(p=>p.jid===x.id)||x.xp!=null)return false;const A=alarmAcct(x.sym),ap=x.ap??x.p,r1=x.r1||(x.st!=null?Math.abs(ap-x.st):0);
  const kz=x.day&&x.k==='bo'?BO_SZ/100:1,cap=x.levA?A.lev:x.lev||A.lev,want=r1>0&&ap>0?A.seed*A.pct/100*kz/(r1/ap):A.seed,sz=x.amt||Math.min(want,A.seed*cap),man=x.lev!=null&&!x.levA;
  const p={id:'p'+Date.now(),sym:x.sym,d:x.d,day:x.day,k:x.k||'',ap,q:x.q||+(sz/ap).toPrecision(6),seed:x.seed||A.seed,lev:man?x.lev:1,levA:!man,mm:posCfg.mm||'iso',st:x.st??null,tp:null,at:Date.now(),jid:x.id,memo:null};posFix(p);pos.unshift(p);posSave();return true}
// 크로스 청산가 (대략): 계좌 전체가 버팀 = 시드 − 다른 격리 포지션 증거금 + 다른 크로스 포지션의 지금 손익 − 그 유지 증거금
function posCrossLiq(p){let W=p.seed||alarmAcct().seed;const sg=p.d==='up'?1:-1;
  pos.forEach(o=>{if(o===p)return;if(o.mm!=='cross'){W-=o.sz/Math.max(1,o.lev||1);return}const x=posPx[o.sym];W-=o.sz*POS_MMR;if(x!=null)W+=(o.d==='up'?1:-1)*(x-o.ap)/o.ap*o.sz});
  const v=p.ap*(1-sg*Math.max(0,W)/p.sz+sg*POS_MMR);return v>0?v:null}
// 실시간 계산: 손익(USDT·%·R), 손절까지, 손절되면 잃는 돈, 청산가
function posCalc(p){const px=posPx[p.sym],sg=p.d==='up'?1:-1,r1=posR1(p),lev=Math.max(1,p.lev||1),mar=p.sz/lev;
  const o={px,mar,r1,loss:r1!=null?p.sz*r1/p.ap:null,liq:p.mm==='cross'?posCrossLiq(p):lev>1||sg<0?p.ap*(1-sg/lev+sg*POS_MMR):null};
  if(px!=null){o.pnl=sg*(px-p.ap)/p.ap*p.sz;o.pct=sg*(px-p.ap)/p.ap*100;o.roe=mar?o.pnl/mar*100:null;o.r=r1?sg*(px-p.ap)/r1:null;
    if(p.st!=null){o.stGap=sg*(px-p.st)/px*100;o.stHit=o.stGap<=0}
    if(p.tp!=null)o.tpHit=sg*(px-p.tp)>=0;if(o.liq!=null)o.liqGap=sg*(px-o.liq)/px*100}
  return o}
async function posPrices(){if(!pos.length)return;try{const r=await fetch('https://fapi.binance.com/fapi/v1/premiumIndex');if(!r.ok)throw 0;const j=await r.json(),need=new Set(pos.map(p=>p.sym));
    j.forEach(x=>{if(need.has(x.symbol))posPx[x.symbol]=+x.markPrice});posPxAt=Date.now()}catch(e){
    for(const s of new Set(pos.map(p=>p.sym))){try{const r=await fetch(`https://fapi.binance.com/fapi/v1/ticker/price?symbol=${s}`);if(r.ok){const j=await r.json();posPx[s]=+j.price;posPxAt=Date.now()}}catch(e){}}}}
// 규칙 상태: 일지 신호에서 온 포지션은 그 종목을 지금 설정으로 다시 분석해서 같은 거래가 규칙상 어떤지 봄 (1분마다)
async function posRuleOne(p){const x=jn.find(z=>z.id===p.jid);if(!x)return null;const [k,dd]=await Promise.all([x.day?dayK(x.sym):swingK(x.sym,'futures'),klinesOf(x.sym,'1d',x.day?DAY_DD:300)]);if(!k||!dd)return null;
  const now=Date.now(),B=k.filter(q=>q[6]<now).map(toBar),D=dd.filter(q=>q[6]<now).map(toBar);if(B.length<300)return null;
  const g={symbol,daily};let out=null;symCfgUse(x.sym);try{let a=null;
    try{symbol=x.sym;daily=D;a=x.day?dayAnalyse(B):analyse(B)}catch(e){a=null}finally{symbol=g.symbol;daily=g.daily}
    if(!a)return null;const T=a.trades.find(q=>q.t===x.t&&q.d===x.d&&(q.k||'')===(x.k||''));
    if(!T)return{warn:1,txt:'지금 설정으로는 이 신호의 규칙 거래가 없어요 (설정이 바뀌었을 수 있어요)'};
    if(T.res)return{warn:1,done:1,txt:`규칙은 ${fmtT(T.xt)}에 ${pfmt(T.exit)}에서 정리했어요 · ${T.res}${T.why?' ('+T.why+')':''} · ${jnSign(rOf(T))}R`};
    const sg=T.d==='up'?1:-1,r0=T.r0||Math.abs(T.en-T.st),px=posPx[x.sym]??B[B.length-1].c,L=[`규칙상 아직 보유 중`];
    if(T.st!=null)L.push(`규칙 손절 ${pfmt(T.st)}`);
    if(x.day&&T.k==='180'&&R_XHOLD&&r0&&sg*(px-T.en)/r0<=-HS_K)L.push(`${HS_K}R 아래라 손절 보류 중 (비상 ${HOLD_E}R ${pfmt(T.en-sg*HOLD_E*r0)}, 봉 마감 보고 정리)`);
    if(T.pyr&&R_MADD&&T.adds){if(T.adds.length<PYR_MAX)L.push(`추가 진입 자리 ${pfmt(T.en+sg*(T.adds.length+1)*PYR_R*r0)} (+${+((T.adds.length+1)*PYR_R).toFixed(2)}R, 처음 물량의 ${PYR_SZ}배)`);else L.push(`추가 진입 ${T.adds.length}번 다 함`)}
    out={txt:L.join(' · ')}}finally{symCfgUse(viewSym)}
  return out}
async function posRules(force){if(posBusy)return;posBusy=true;try{for(const p of pos){if(!p.jid)continue;const c=posRule[p.id];if(!force&&c&&Date.now()-c.at<60000)continue;
    let r=null;try{r=await posRuleOne(p)}catch(e){}posRule[p.id]={at:Date.now(),...(r||{txt:'규칙 상태를 못 불러왔어요 (잠시 뒤 다시)'})};posLive()}}finally{posBusy=false}}
function posTick(){if($('pgJournal').hidden||$('pgJournal').dataset.pt!=='pos'||document.hidden)return;posPrices().then(()=>{posLive();posRules()})}
function posRun(){clearInterval(posTm);posTm=null;if(!$('pgJournal').hidden&&$('pgJournal').dataset.pt==='pos'){posTick();posTm=setInterval(posTick,10e3)}}
// 오늘(한국 시각) 실제 손익: 청산을 기록한 일지 기록 중 오늘 정리한 것
function posToday(){const d0=Math.floor((Date.now()/1000+KST)/86400);const L=jn.filter(x=>x.s==='in'&&x.pnl!=null&&x.cl&&Math.floor((x.cl/1000+KST)/86400)===d0);return{n:L.length,pnl:L.reduce((q,x)=>q+x.pnl,0)}}
function posSum(){const box=$('posSum');if(!box)return;const A=alarmAcct(),uR=A.seed*A.pct/100,C=pos.map(p=>({p,c:posCalc(p)})),rc=v=>v>0?'var(--up)':v<0?'var(--dn)':'';
  const row=(l,v,sub,col)=>`<div class="row"><span>${l}${sub?`<small>${sub}</small>`:''}</span><span${col?` style="color:${col}"`:''}>${v}</span></div>`,rU=v=>uR>0?` · ${jnSign(v/uR)}R`:'';
  const T=posToday(),lim=Math.max(0,+posCfg.lim||0),warn=[];let h='';
  if(lim&&uR>0&&T.pnl<=-lim*uR)warn.push(['dn',`오늘 실제 손실이 ${cU(-T.pnl)} USDT로 하루 한도(−${lim}R = ${cU(lim*uR)} USDT)를 넘었어요. 오늘은 더 들어가지 말고 쉬자.`]);
  if(!pos.length){h+=row('열린 포지션','없음','일지에서 진입함을 누르거나 아래에서 직접 추가해요')}
  else{const lo=C.filter(q=>q.p.d==='up'),sh=C.filter(q=>q.p.d!=='up'),nL=lo.reduce((q,x)=>q+x.p.sz,0),nS=sh.reduce((q,x)=>q+x.p.sz,0),mar=C.reduce((q,x)=>q+x.c.mar,0);
    const up=C.filter(q=>q.c.pnl!=null),pnl=up.reduce((q,x)=>q+x.c.pnl,0),noSt=C.filter(q=>q.c.loss==null),risk=C.reduce((q,x)=>q+(x.c.loss||0),0),use=A.seed?mar/A.seed*100:0;
    h+=row('열린 포지션',`${pos.length}개`,`롱 ${lo.length} · 숏 ${sh.length}`);
    h+=row('미실현 손익',up.length?jnSign(pnl,2)+' USDT':'—',up.length?`시드 대비 ${jnSign(A.seed?pnl/A.seed*100:0,2)}%${rU(pnl)}`:'가격 불러오는 중',rc(pnl));
    h+=row('증거금 사용',`${cU(mar)} USDT · ${use.toFixed(0)}%`,`시드 ${cU(A.seed)} USDT 중 · 진입 금액 합계 ${cU(nL+nS)} USDT`,use>50?'var(--warn)':'');
    h+=row('손절이 다 나면',risk?`−${cU(risk)} USDT`:'—',risk?`시드의 ${(A.seed?risk/A.seed*100:0).toFixed(2)}%${uR>0?` · ${(risk/uR).toFixed(1)}R`:''}${noSt.length?` · 손절가 없는 ${noSt.length}개 빼고`:''}`:'손절가를 적으면 계산돼요',risk&&uR>0&&risk>lim*uR?'var(--dn)':'');
    h+=row('순 노출',`${nL>=nS?'롱':'숏'} ${cU(Math.abs(nL-nS))} USDT`,`시드의 ${(A.seed?Math.abs(nL-nS)/A.seed:0).toFixed(2)}배 (롱 ${cU(nL)} − 숏 ${cU(nS)})`);
    if(noSt.length)warn.push(['warn',`손절가가 없는 포지션이 ${noSt.length}개 있어요: ${noSt.map(q=>nm(q.p.sym).split(' ').pop()).join(', ')}. 얼마나 잃을 수 있는지 모르는 상태예요.`]);
    if(pos.length>=2&&(!lo.length||!sh.length))warn.push(['warn',`모두 ${lo.length?'롱':'숏'}이에요. 코인은 BTC를 따라 같이 움직여서, 사실상 한 포지션을 ${pos.length}배로 든 것처럼 위험이 겹쳐요.`]);
    if(lim&&uR>0&&T.pnl-risk<=-lim*uR&&T.pnl>-lim*uR)warn.push(['warn',`지금 손절이 다 나면 오늘 손실이 하루 한도(−${lim}R)를 넘어요.`]);
    if(use>80)warn.push(['dn',`증거금을 시드의 ${use.toFixed(0)}% 쓰고 있어요. 조금만 밀려도 다른 포지션까지 위험해질 수 있어요.`])}
  h+=row('오늘 실제 손익',T.n?jnSign(T.pnl,2)+' USDT':'—',T.n?`오늘 청산 기록 ${T.n}개${rU(T.pnl)}`:'오늘 청산 기록 없음',rc(T.pnl));
  box.innerHTML=warn.map(([c,t])=>`<p class="poswarn ${c}">${jnEsc(t)}</p>`).join('')+h;
  const i=$('posLim');if(i&&document.activeElement!==i)i.value=posCfg.lim;const u=$('posLimU');if(u)u.textContent=uR>0?`1R = ${cU(uR)} USDT (계산기의 시드 × 1회 위험 %)`:''}
// 가격이 바뀔 때마다: 카드의 숫자 칸만 고침 (펼친 칸에 입력 중인 값은 그대로)
function posLive(){posSum();const box=$('posList');if(!box)return;box.querySelectorAll('.posi').forEach(w=>{const p=pos.find(x=>x.id===w.dataset.id);if(!p)return;const c=posCalc(p),q=s=>w.querySelector(s);
  const pv=q('.pospx');if(pv)pv.textContent=c.px!=null?pfmt(c.px):'…';
  const pn=q('.pospnl');if(pn){pn.textContent=c.pnl!=null?jnSign(c.pnl,2)+' USDT':'—';pn.style.color=c.pnl==null?'var(--mute)':c.pnl>=0?'var(--up)':'var(--dn)';
    const s=document.createElement('small');s.textContent=c.pnl!=null?[jnSign(c.pct,2)+'%',c.roe!=null?'증거금 '+jnSign(c.roe,1)+'%':'',c.r!=null?jnSign(c.r)+'R':''].filter(Boolean).join(' · '):'';pn.append(s)}
  const ln=q('.posln');if(ln)ln.textContent=[p.st!=null?`손절 ${pfmt(p.st)}${c.stGap!=null?` (${c.stHit?'지남':c.stGap.toFixed(2)+'% 남음'})`:''}${c.loss!=null?` · 손절 시 −${cU(c.loss)}`:''}`:'손절가 없음',
    p.tp!=null?`목표 ${pfmt(p.tp)}${c.tpHit?' (도달)':''}`:'',c.liq!=null?`청산가 약 ${pfmt(c.liq)}${c.liqGap!=null?` (${c.liqGap.toFixed(1)}%)`:''}`:''].filter(Boolean).join(' · ');
  const al=q('.posal'),A=[];if(c.stHit)A.push(['dn','손절가를 지났어요. 정리했으면 청산을 기록해요']);else if(c.r!=null&&c.stGap!=null&&c.r1&&c.stGap<c.r1/c.px*100*0.3)A.push(['warn','손절가에 가까워요']);
  if(c.tpHit)A.push(['up','목표가에 닿았어요']);if(c.liqGap!=null&&c.liqGap<5)A.push(['dn',`청산가까지 ${c.liqGap.toFixed(1)}%밖에 안 남았어요`]);
  const R=posRule[p.id];if(al){al.replaceChildren();A.forEach(([k,t])=>{const e=document.createElement('p');e.className='poswarn '+k;e.textContent=t;al.append(e)})}
  const ru=q('.posru');if(ru){ru.textContent=p.jid?(R?R.txt:'규칙 상태 불러오는 중…'):'직접 넣은 포지션이라 규칙 상태는 없어요';ru.style.color=R&&R.warn?'var(--warn)':''}})}
function posItem(p){const w=document.createElement('div');w.className='posi';w.dataset.id=p.id;const up=p.d==='up',open=posOpen===p.id;
  const h=document.createElement('div');h.className='jnh';const tg=document.createElement('span');tg.className='tag';tg.style.background=up?'#00e5ff':'#c13cff';tg.style.color='#0b0e11';tg.textContent=posTag(p);
  const m=document.createElement('span');m.className='jnm';const b=document.createElement('b');b.textContent=nm(p.sym);const sm=document.createElement('p');sm.className='btd';sm.style.margin='6px 0 0';
  sm.innerHTML=posSub(p);m.append(b);
  const rr=document.createElement('span');rr.className='jnr pospnl';h.append(tg,m,rr);w.append(h,sm);
  const ln=document.createElement('p');ln.className='btd posln';ln.style.margin='6px 0 0';const al=document.createElement('div');al.className='posal';
  const ru=document.createElement('p');ru.className='btd posru';ru.style.margin='4px 0 0';w.append(ln,al,ru);
  const bar=document.createElement('div');bar.className='jnbar';const more=document.createElement('button');more.type='button';more.className='btn2 jnmore';more.dataset.pmore='1';const an=document.createElement('button');an.type='button';an.className='btn2 posan';an.dataset.pan='1';an.textContent='분석';
  more.textContent=(open&&posMode==='more'?'▴ ':'▾ ')+'물량 추가 · 청산';const ed=document.createElement('button');ed.type='button';ed.className='btn2 posan';ed.dataset.pedit='1';ed.textContent='수정';ed.setAttribute('aria-pressed',open&&posMode==='edit');bar.append(ed,more,an);
  if(p.memo){const q=document.createElement('p');q.className='btd';q.style.margin='4px 0 0';q.textContent='메모: '+p.memo;w.append(q)}w.append(bar);
  if(open&&posMode==='edit'){const f=document.createElement('div');f.className='jnf';f.append(posFormOf('p',p,()=>{posOpen=null;posDraw();jnDraw()}));w.append(f);return w}
  if(open){const f=document.createElement('div');f.className='jnf';
    const inp=(k,l,u,v,ph)=>inRow('pk',k,l,u,v,ph),un=' '+coinOf(p.sym);
    const h3=document.createElement('p');h3.className='poslab';h3.textContent='물량 추가 (평단·수량이 다시 계산돼요)';f.append(h3,inp('_addS','추가 수량',un,'','0'),inp('_addP','추가 가격',' USDT','',posPx[p.sym]!=null?pfmt(posPx[p.sym]):''));
    const ad=document.createElement('button');ad.type='button';ad.className='btn2';ad.dataset.padd='1';ad.textContent='물량 추가하기';ad.style.width='100%';ad.style.minHeight='36px';f.append(ad);
    const h4=document.createElement('p');h4.className='poslab';h4.textContent='청산 기록 (비우면 지금 가격으로)';f.append(h4,inp('_xp','청산가',' USDT','',posPx[p.sym]!=null?pfmt(posPx[p.sym]):''));
    const ft=document.createElement('div');ft.className='jnft';const cl=document.createElement('button');cl.type='button';cl.className='btn2';cl.dataset.pclose='1';cl.textContent='청산 기록 → 일지에 적기';cl.style.color='var(--up)';
    const go=document.createElement('button');go.type='button';go.className='btn2';go.dataset.pgo='1';go.textContent='차트로 보기';
    const del=document.createElement('button');del.type='button';del.className='btn2';del.dataset.pdel='1';del.textContent='기록 없이 지우기';del.style.color='var(--dn)';ft.append(cl,go,del);f.append(ft);w.append(f)}
  return w}
function posDraw(){const box=$('posList');if(!box||$('pgJournal').hidden)return;box.replaceChildren();
  if(!pos.length){const p=document.createElement('p');p.className='btd';p.style.margin='10px 0';p.textContent='들고 있는 포지션이 없어요. 신호 기록에서 진입함을 누르면 여기로 넘어와요.';box.append(p)}
  pos.forEach(p=>box.append(posItem(p)));{const f=$('posAddF');f.hidden=!posAdd;f.replaceChildren();if(posAdd)f.append(posFormOf('p',null,()=>{posAdd=false;posDraw()}))}$('posAddBtn').textContent=posAdd?'▴ 직접 추가 닫기':'＋ 포지션 직접 추가';posLive()}
// 청산: 일지 기록에 실제 진입가·청산가·손익(왕복 수수료 0.1% 뺀 대략)을 적고 포지션은 지움
function posClose(p,xp){const pnl=FEE_PNL(p.d,p.ap,xp,p.sz);let x=p.jid&&jn.find(z=>z.id===p.jid);
  if(!x){const t=Math.floor(p.at/1000)+KST;x={id:'m|'+p.id,sym:p.sym,day:!!p.day,t,d:p.d,k:p.k||'',p:p.ap,st:p.st,r1:posR1(p),early:false,src:'manual',at:Date.now(),s:'in'};jn.push(x);jn.sort((a,b)=>b.t-a.t)}
  x.s='in';x.ap=p.ap;x.xp=xp;x.pnl=pnl;x.pnlA=true;x.q=posQ(p);x.seed=p.seed||alarmAcct().seed;x.amt=p.sz;x.lev=p.lev;x.levA=!!p.levA;x.mm=p.mm||'iso';x.wp=jnWp(p.sz,p.lev,x.seed);x.wpA=true;x.cl=Date.now();x.rec=Date.now();if(p.memo&&!x.memo)x.memo=p.memo;
  pos=pos.filter(z=>z!==p);delete posRule[p.id];posOpen=null;posSave();jnSave();posDraw();jnDraw();toast(`청산 기록했어요 · ${jnSign(pnl,2)} USDT · 일지에 적었어요`)}
function posInit(){const box=$('posList');if(!box)return;
  $('posAddBtn').addEventListener('click',()=>{posAdd=!posAdd;if(posAdd)posFormDrop(null);posDraw()});
  $('posLim').addEventListener('change',e=>{const v=jnNum(e.target.value);posCfg.lim=v!=null&&v>=0?v:3;posSave();posSum()});
  const cur=e=>{const w=e.target.closest('.posi');return w&&pos.find(x=>x.id===w.dataset.id)},val=(w,k)=>{const i=w.querySelector(`[data-pk="${k}"]`);return i?jnNum(i.value):null};
  box.addEventListener('click',e=>{const p=cur(e);if(!p)return;const t=e.target,w=t.closest('.posi');
    if(t.dataset.pmore||t.dataset.pedit){const m=t.dataset.pedit?'edit':'more',on=posOpen===p.id&&posMode===m;posFormDrop(p);posOpen=on?null:p.id;posMode=m;posDraw();return}
    if(t.dataset.pgo){pgOpen(null);homeOpen(false);if(!!p.day!==dayOn)setMode(!!p.day);setSymbol(p.sym);return}
    if(t.dataset.padd){const ap=val(w,'_addP')??posPx[p.sym],s=val(w,'_addS');if(!(ap>0)||!(s>0))return toast('추가 수량과 가격을 적어 줘요');
      const q0=posQ(p),q=q0+s;p.ap=+((q0*p.ap+s*ap)/q).toPrecision(8);p.q=+q.toPrecision(12);posFix(p);posFormDrop(p);p.adds=(p.adds||0)+1;posSave();posDraw();toast(`평단 ${pfmt(p.ap)} · ${cQ(p.q)} ${coinOf(p.sym)}`);return}
    if(t.dataset.pclose){const xp=val(w,'_xp')??posPx[p.sym];if(!(xp>0))return toast('청산가를 적어 줘요');const px=posPx[p.sym];
      if(px&&Math.abs(xp/px-1)>0.3&&!t._arm){t._arm=1;t.textContent='지금 가격과 30% 넘게 달라요 · 맞으면 한 번 더';setTimeout(()=>{t._arm=0;t.textContent='청산 기록 → 일지에 적기'},4000);return}
      posClose(p,xp);return}
    if(t.dataset.pdel){if(!t._arm){t._arm=1;t.textContent='한 번 더 누르면 지워요';setTimeout(()=>{t._arm=0;t.textContent='기록 없이 지우기'},4000);return}
      pos=pos.filter(z=>z!==p);delete posRule[p.id];posOpen=null;posSave();posDraw()}});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)posTick()})}
// ── 내 포지션 분석: 일지 '보유 중'에 적은 포지션 하나를 자세히 보는 페이지 ──
// 손익 · 지금 상태 한 줄 · 가격 자리(손절·목표·청산가·가까운 고점/저점) · 봉별 추세가 내 방향과 같은지 · 규칙의 정리 조건 · 진입 뒤 흐름 · 비용
// 추세·정리 조건은 닫힌 봉만 봄. 손익은 바이낸스 선물 표시 가격으로 10초마다. 참고용이고 매매 규칙·알람은 건드리지 않음
let pzId=null,pzFrom=null,pzD={},pzTm=null,pzC=null,pzCS=null,pzKey='',pzBusy={};
const PZ_IV={'5m':300,'15m':900,'1h':3600,'4h':14400,'1d':86400};
const PZ_TF={day:[['15m','15분'],['1h','1시간'],['4h','4시간'],['1d','하루']],sw:[['4h','4시간'],['1d','하루'],['1w','1주']]};
const pzCur=()=>pos.find(p=>p.id===pzId)||pos[0]||null;
const pzDay=p=>p.av!=null?!!p.av:!!p.day; // av = 이 페이지에서 고른 보는 기준 (매매 기록의 모드는 그대로)
// 진입 시각(ms): 직접 고친 값 > 일지 신호 봉이 닫힌 때 > 여기에 적은 때
function pzEt(p){if(p.et)return p.et;const x=p.jid&&jn.find(z=>z.id===p.jid);return x?Math.min(p.at,(x.t-KST+(x.day?900:86400))*1000):p.at}
const pzAtr=(B,n=14)=>{const s=B.slice(-n-1);if(s.length<n+1)return null;let q=0;for(let i=1;i<s.length;i++)q+=Math.max(s[i].h-s[i].l,Math.abs(s[i].h-s[i-1].c),Math.abs(s[i].l-s[i-1].c));return q/n};
// 봉 하나의 추세: 60봉 평균 위아래 · +DI/−DI · MACD. 셋을 더해 2 이상이면 오름, −2 이하면 내림
function pzTrend(B){if(!B||B.length<80)return null;const c=B.map(b=>b.c),n=c.length-1,m=smaFast(c,60)[n],D=adxDi(B,14,14),e1=ema(c,12),e2=ema(c,26),mc=e1.map((x,i)=>x-e2[i]),sg=ema(mc,9),di=D.p[n]-D.q[n];
  const s=[Math.sign(c[n]-m),Math.abs(di)<2?0:Math.sign(di),Math.sign(mc[n]-sg[n])],t=s[0]+s[1]+s[2];return{s,d:t>=2?1:t<=-2?-1:0}}
// 최근 200봉의 꺾인 고점·저점 중 지금 가격에서 가까운 위 2개·아래 2개 (서로 너무 가까우면 하나만)
function pzLevels(B,px,gap){const b=B.slice(-200),k=3,hi=[],lo=[];
  for(let i=k;i<b.length-k;i++){let h=1,l=1;for(let j=i-k;j<=i+k;j++){if(b[j].h>b[i].h)h=0;if(b[j].l<b[i].l)l=0}if(h)hi.push(b[i].h);if(l)lo.push(b[i].l)}
  const pick=(a,s)=>{const o=[];a.filter(v=>s*(v-px)>px*0.0005).sort((x,y)=>s*(x-y)).forEach(v=>{if(o.length<2&&(!o.length||Math.abs(v-o[o.length-1])>gap))o.push(v)});return o};
  return{up:pick(hi,1),dn:pick(lo,-1)}}
// 이 앱 규칙의 정리 조건을 그 종목 설정으로 확인 (다른 종목 계산이라 전역 값을 잠깐 바꿨다가 바로 되돌림)
function pzRule(p,day,K,D,et){const g={symbol,daily},up=p.d==='up',sg=up?1:-1;symCfgUse(p.sym);
  try{symbol=p.sym;daily=D;
    if(!day){const c=D.map(b=>b.c),n=c.length-1;if(n<SW_MA)return null;const tx=trixOf(c,SW_N),s=[null,...ema(tx.slice(1),SW_G)],ma=smaFast(c,SW_MA),tb=sg*(tx[n]-s[n])<0,t0=et/1000+KST;let lb=sg*(c[n]-ma[n])<0,wait=false;
      // 둘 중 하나만 나와도 정리하는 설정: 진입 때부터 선 반대쪽이면 선을 한 번 넘어온 뒤부터 적용
      if(!SW_BOTH&&lb&&!D.some((b,i)=>b.t+86400>t0&&ma[i]!=null&&sg*(b.c-ma[i])>=0)){lb=false;wait=true}
      // 들어갈 때 이미 정리 조건이었으면(규칙과 반대로 들어간 포지션) '정리 조건이 나왔다'고 하지 않음
      let e=n;while(e>0&&D[e].t+86400>t0)e--;const te=sg*(tx[e]-s[e])<0,le=ma[e]!=null&&sg*(c[e]-ma[e])<0,xm=swExitOf(p.d),out=xm==='tx'?tb:xm==='both'?tb&&lb:tb||lb;
      return{both:xm==='both',tx:xm==='tx',out,pre:out&&(xm==='both'?te&&le:te),rows:[[`트릭스 (${SW_N}·${SW_G})`,tb,tb?'내 방향과 반대':'내 방향 유지'],...xm==='tx'?[]:[[`${SW_MA}일선 (${pfmt(ma[n])})`,lb,wait?'진입 때부터 반대쪽 · 넘어온 뒤부터 적용':lb?'반대쪽으로 벗어남':sg*(c[n]-ma[n])<0?'반대쪽':'내 방향 쪽']]]}}
    const c=K.map(b=>b.c),n=c.length-1,m=smaFast(c,DAY_N)[n],dc=D.map(b=>b.c),N=DAY_MA_D,md=smaFast(dc,N)[dc.length-1],rows=[];
    if(m!=null){const b=sg*(c[n]-m)<0;rows.push([`15분 ${DAY_N}선 (${pfmt(m)})`,b,b?'반대쪽':'내 방향 쪽'])}
    if(md!=null){const b=sg*(c[n]-md)<0;rows.push([`${N}일선 (${pfmt(md)})`,b,b?'반대쪽':'내 방향 쪽'])}
    return rows.length?{day:1,rows}:null
  }catch(e){return null}finally{symbol=g.symbol;daily=g.daily;symCfgUse(viewSym)}}
// 1분마다: 봉·펀딩비를 받아 계산해 둠
async function pzLoad(p,force){const day=pzDay(p),et=pzEt(p),key=[p.id,p.sym,day,et].join('|'),o=pzD[p.id];if(pzBusy[key]||(!force&&o&&o.key===key&&Date.now()-o.at<60000))return;pzBusy[key]=1;
  try{const age=(Date.now()-et)/1000,iv=(day?['5m','15m','1h','4h','1d']:['1h','4h','1d']).find(i=>age/PZ_IV[i]<900)||'1d',n0=Math.ceil(age/PZ_IV[iv]),st=et-Math.max(60,150-n0)*PZ_IV[iv]*1000,tf=PZ_TF[day?'day':'sw'];
    const [H,dd,fr,pi,...T]=await Promise.all([mkJ(`/fapi/v1/klines?symbol=${p.sym}&interval=${iv}&startTime=${Math.floor(st)}&limit=1000`),day?klinesOf(p.sym,'1d',300):swingK(p.sym,'futures'),mkJ(`/fapi/v1/fundingRate?symbol=${p.sym}&startTime=${Math.floor(et)}&limit=1000`),mkJ(`/fapi/v1/premiumIndex?symbol=${p.sym}`),
      ...tf.filter(x=>x[0]!=='1d').map(x=>klinesOf(p.sym,x[0],x[0]==='15m'?1000:300))]);
    if(!pos.includes(p))return;const now=Date.now(),shut=k=>Array.isArray(k)?k.filter(q=>q[6]<now).map(toBar):[],D=shut(dd),M={'1d':D};tf.filter(x=>x[0]!=='1d').forEach((x,i)=>M[x[0]]=shut(T[i]));
    if(!D.length&&!Array.isArray(H)){pzD[p.id]={...(o&&o.key===key?o:{}),key,at:now-45000,err:1};return}
    pzD[p.id]={key,at:now,iv,H:Array.isArray(H)?H.map(toBar):[],atr:pzAtr(D),tr:tf.map(([k,l])=>({l,t:pzTrend(M[k])})),lvB:day?M['4h']:D,rule:D.length&&(!day||M['15m'].length)?pzRule(p,day,M['15m'],D,et):null,
      fund:Array.isArray(fr)?fr.reduce((a,x)=>a+(+x.fundingRate||0),0):null,fr:pi&&pi.lastFundingRate!=null?+pi.lastFundingRate:null,nf:pi&&+pi.nextFundingTime||null}
  }finally{delete pzBusy[key];if(pgCur==='pgPos')pzDraw()}}
// 모두 모아 계산
function pzCalc(p){const o=pzD[p.id]||{},sg=p.d==='up'?1:-1,et=pzEt(p),t0=et/1000+KST;if(posPx[p.sym]==null&&o.H&&o.H.length)posPx[p.sym]=o.H[o.H.length-1].c;
  const c=posCalc(p),at=v=>sg*(v-p.ap)/p.ap*p.sz,r={o,c,sg,et,at,fee:p.sz*FEE};
  if(c.px!=null){let hi=c.px,lo=c.px;(o.H||[]).forEach(b=>{if(b.t>=t0){hi=Math.max(hi,b.h);lo=Math.min(lo,b.l)}});const best=sg>0?hi:lo,bad=sg>0?lo:hi;r.best=best;r.bad=bad;r.mfe=Math.max(0,at(best));r.mae=Math.min(0,at(bad));
    r.fund=o.fund!=null?-sg*o.fund*p.sz:null;r.net=c.pnl-r.fee+(r.fund||0);r.be=p.ap*(1+sg*(r.fee-(r.fund||0))/p.sz);
    if(o.lvB&&o.lvB.length)r.lv=pzLevels(o.lvB,c.px,(o.atr||0)*0.25);
    if(p.st!=null&&p.tp!=null&&!c.stHit&&!c.tpHit)r.rr=Math.abs(p.tp-c.px)/Math.abs(c.px-p.st)}
  const T=(o.tr||[]).filter(x=>x.t);r.with=T.filter(x=>x.t.d===sg).length;r.agst=T.filter(x=>x.t.d===-sg).length;r.tn=T.length;return r}
// 지금 상태 한 줄 + 이유들. 급한 것부터
function pzSay(p,r){const {c,o}=r,L=[],W=p.d==='up'?'롱':'숏',R=p.jid?posRule[p.id]:null;let h=null;const head=(k,t)=>{if(!h)h=[k,t]};
  if(c.px==null)return{h:['',o.err?'시세를 못 불러왔어요. 잠시 뒤 다시 받아요':'시세를 불러오는 중이에요…'],L};
  if(c.stHit){head('dn','손절가를 지났어요');L.push('아직 들고 있다면 계획한 손절보다 더 잃고 있는 상태예요.')}
  if(c.liqGap!=null&&c.liqGap<5){head('dn',`청산가까지 ${Math.max(0,c.liqGap).toFixed(1)}% 남았어요`);L.push(`강제 청산이 가까워요. 청산가는 ${mmT(p)} 기준 대략 값이에요.`)}
  if(c.tpHit){head('up','목표가에 닿았어요')}
  if(R&&R.done){head('warn','앱 규칙은 이미 정리한 자리예요')}
  else if(o.rule&&o.rule.pre){head('warn','스윙 규칙과 반대로 들어간 포지션이에요');L.push(`들어갈 때부터 ${o.rule.both?'트릭스와 이평선이 둘 다':'트릭스가'} 반대쪽이었어요.`)}
  else if(o.rule&&o.rule.out){head('warn','앱 규칙의 정리 조건이 나왔어요');L.push(o.rule.tx?'트릭스 롱 신호가 나서 숏을 정리할 자리예요.':o.rule.both?'트릭스와 이평선이 둘 다 내 반대쪽이에요.':'트릭스와 이평선 중 하나라도 반대면 정리하는 설정이에요.')}
  if(p.st==null){head('warn','손절가가 없어요');L.push('얼마나 잃을 수 있는지 정해지지 않은 상태예요.')}
  else if(!c.stHit&&c.liq!=null&&r.sg*(c.liq-p.st)>=0){head('dn','손절보다 청산가가 먼저예요');L.push('손절가에 닿기 전에 강제 청산될 수 있어요. 배율이나 손절가를 확인해요.')}
  if(r.tn){if(r.agst>r.tn/2)head('warn',`추세가 ${W} 반대쪽이에요`);else if(r.with>r.tn/2)head('up',`추세가 ${W} 쪽이에요`);else head('','추세가 엇갈려요');L.push(`봉 ${r.tn}가지 중 ${r.with}가지가 내 방향, ${r.agst}가지가 반대예요.`)}
  const gb=r.mfe>0?(r.mfe-Math.max(0,c.pnl))/r.mfe*100:0,big=c.loss?r.mfe>=c.loss:o.atr?Math.abs(r.best-p.ap)>=o.atr:false;
  if(big&&gb>=50)L.push(c.pnl>0?`가장 좋았을 때 이익의 ${gb.toFixed(0)}%를 돌려줬어요.`:'이익이 꽤 났다가 모두 돌려줬어요.');
  if(p.st!=null&&!c.stHit&&o.atr){const k=Math.abs(c.px-p.st)/o.atr;if(k<0.5)L.push(`손절까지가 하루 평균 움직임의 ${k.toFixed(1)}배라, 평소 흔들림에도 닿을 수 있어요.`)}
  if(o.err&&!r.tn)L.push('봉 자료를 못 받아 추세는 아직 못 봤어요.');
  return{h:h||['','봉 자료를 불러오는 중이에요…'],L:L.slice(0,4)}}
const pzRow=(l,v,sub,col)=>`<div class="row"><span>${l}${sub?`<small>${sub}</small>`:''}</span><span${col?` style="color:${col}"`:''}>${v}</span></div>`,pzCol=v=>v>0?'var(--up)':v<0?'var(--dn)':'';
function pzDraw(){if(pgCur!=='pgPos')return;const p=pzCur();$('pzNone').hidden=!!p;$('pzBody').hidden=!p;if(!p){pzChart(null);return}pzId=p.id;
  const chips=$('pzChips');chips.hidden=pos.length<2;chips.innerHTML=pos.length<2?'':pos.map(q=>{const c=posCalc(q);return`<button type="button" data-pz="${jnEsc(q.id)}" aria-pressed="${q===p}">${jnEsc(q.sym.replace(/USDT$/,''))} ${q.d==='up'?'롱':'숏'}${c.pct!=null?` <i style="color:${pzCol(c.pct)}">${jnSign(c.pct)}%</i>`:''}</button>`}).join('');
  const r=pzCalc(p),{c,o,sg}=r,up=p.d==='up',day=pzDay(p),S=pzSay(p,r),A=alarmAcct(p.sym),U=v=>jnSign(v,2)+' USDT';
  $('pzHead').innerHTML=`<div class="pzt"><span class="tag" style="background:${up?'#00e5ff':'#c13cff'};color:#0b0e11">${up?'▲ 롱':'▼ 숏'} ${+(+p.lev||1).toFixed(2)}x ${mmT(p)}</span><b>${jnEsc(nm(p.sym))}</b><small>${fH(Math.max(0,Date.now()-r.et)/3600000)}째</small></div>`+
    `<div class="pzp" style="color:${c.pnl==null?'var(--mute)':pzCol(c.pnl)}">${c.pnl!=null?U(c.pnl):'—'}</div><div class="pzs">${c.pnl!=null?[jnSign(c.pct,2)+'%',c.roe!=null?`증거금 ${jnSign(c.roe,1)}%`:'',c.r!=null?jnSign(c.r)+'R':''].filter(Boolean).join(' · '):'가격 불러오는 중'}</div>`+
    `<div class="pzs">진입 ${pfmt(p.ap)} · 지금 ${c.px!=null?pfmt(c.px):'…'} · ${cQ(posQ(p))} ${jnEsc(coinOf(p.sym))} (${cU(p.sz)} USDT)</div>`+
    `<div class="poswarn ${S.h[0]} pzsay"><b>${S.h[1]}</b>${S.L.map(t=>`<span>${t}</span>`).join('')}</div>`;
  $('pzMode').querySelectorAll('[data-m]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.m==='day')===day));
  // 가격 자리: 높은 가격부터
  if(c.px!=null){const Q=[[c.px,'지금 가격','now'],[p.ap,'진입가','ent']];if(p.st!=null)Q.push([p.st,'손절가','dn']);if(p.tp!=null)Q.push([p.tp,'목표가','up']);if(c.liq!=null&&c.liq>0)Q.push([c.liq,'청산가 (대략)','liq']);
    if(r.lv){r.lv.up.forEach((v,i)=>Q.push([v,i?'그다음 고점':'가까운 고점','lv']));r.lv.dn.forEach((v,i)=>Q.push([v,i?'그다음 저점':'가까운 저점','lv']))}
    $('pzLad').innerHTML='<div class="pzl hd"><span>자리</span><span>가격</span><span>지금부터</span><span>그때 손익</span></div>'+Q.sort((a,b)=>b[0]-a[0]).map(([v,l,k])=>`<div class="pzl ${k}"><span>${l}</span><b>${pfmt(v)}</b><span>${k==='now'?'':jnSign((v-c.px)/c.px*100,2)+'%'}</span><span style="color:${k==='liq'?'var(--dn)':pzCol(r.at(v))}">${k==='liq'?'−'+cU(p.mm==='cross'?-r.at(v):c.mar):k==='ent'?'0':jnSign(r.at(v),Math.abs(r.at(v))<100?1:0)}</span></div>`).join('')}
  else $('pzLad').innerHTML='';
  // 추세
  const cell=v=>`<span style="color:${v?v===sg?'var(--up)':'var(--dn)':'var(--mute)'}">${v?v===sg?'내 편':'반대':'애매'}</span>`;
  $('pzTr').innerHTML=(o.tr?`<div class="pzg hd"><span>봉</span><span>60봉 평균</span><span>매수·매도 힘</span><span>MACD</span><span>종합</span></div>`+o.tr.map(x=>`<div class="pzg"><span>${x.l}</span>${x.t?x.t.s.map(cell).join('')+cell(x.t.d).replace('<span','<span class="b"'):'<span class="no">자료 부족</span>'}</div>`).join(''):`<p class="btd">${o.err?'봉 자료를 못 받았어요. 잠시 뒤 다시 받아요.':'불러오는 중…'}</p>`)+
    (o.rule?`<p class="poslab">${o.rule.day?'단타 기준선':`스윙 규칙의 정리 조건 (${o.rule.tx?'트릭스가 반대면 정리':o.rule.both?'둘 다 반대면 정리':'하나라도 반대면 정리'})`}</p>`+o.rule.rows.map(([l,b,t])=>pzRow(l,t,'',b?'var(--dn)':'var(--up)')).join(''):'')+
    (p.jid&&posRule[p.id]?`<p class="poslab">이 신호의 규칙 거래</p><p class="btd" style="margin:2px 0${posRule[p.id].warn?';color:var(--warn)':''}">${jnEsc(posRule[p.id].txt)}</p>`:'');
  // 손절·목표
  let h='';const uR=A.seed*A.pct/100;
  h+=c.loss!=null?pzRow('손절되면',U(r.at(p.st)-r.fee),`수수료 포함 · 시드의 ${(A.seed?Math.abs(r.at(p.st)-r.fee)/A.seed*100:0).toFixed(2)}%${uR>0?` · 1R은 ${cU(uR)} USDT`:''}`,pzCol(r.at(p.st)-r.fee)):pzRow('손절되면','손절가 없음','아래 수정에서 적으면 계산돼요','var(--warn)');
  if(p.tp!=null)h+=pzRow('목표가에 닿으면',U(r.at(p.tp)-r.fee),'수수료 포함',pzCol(r.at(p.tp)-r.fee));
  if(r.rr!=null)h+=pzRow('여기서부터 손익비',`1 : ${r.rr.toFixed(2)}`,'지금 가격에서 손절까지 1을 걸고 목표까지 얻는 몫',r.rr<1?'var(--warn)':'');
  if(o.atr&&c.px)h+=pzRow('하루 평균 움직임',`${(o.atr/c.px*100).toFixed(1)}% · ${cU(o.atr/p.ap*p.sz)} USDT`,p.st!=null&&!c.stHit?`최근 14일 · 손절까지는 이것의 ${(Math.abs(c.px-p.st)/o.atr).toFixed(1)}배`:'최근 14일');
  h+=pzRow('증거금',`${cU(c.mar)} USDT`,A.seed?`시드 ${cU(A.seed)} USDT의 ${(c.mar/A.seed*100).toFixed(0)}%`:'');$('pzRisk').innerHTML=h;
  // 진입 뒤 흐름
  h='';if(c.px!=null){const R=v=>c.loss?` · ${jnSign(v/c.loss)}R`:'';
    h+=pzRow('가장 좋았을 때',U(r.mfe),`${pfmt(r.best)}${R(r.mfe)}`,pzCol(r.mfe))+pzRow('가장 나빴을 때',r.mae<0?U(r.mae):'0 USDT',`${pfmt(r.bad)}${R(r.mae)}`,pzCol(r.mae));
    if(r.fund!=null)h+=pzRow('낸·받은 펀딩비',U(r.fund),'진입 뒤 합계 · 지금 금액 기준 대략',pzCol(r.fund));
    if(o.fr!=null){const f=-sg*o.fr*p.sz;h+=pzRow('다음 펀딩비',U(f),`${(o.fr*100).toFixed(4)}%${o.nf>Date.now()?` · ${fH((o.nf-Date.now())/3600000)} 뒤`:''}`,pzCol(f))}
    h+=pzRow('본전 가격',pfmt(r.be),'수수료와 펀딩비까지 0이 되는 가격')+pzRow('지금 정리하면',U(r.net),'수수료·펀딩비 뺀 대략',pzCol(r.net))}
  if(p.adds)h+='<p class="btd" style="margin:4px 0">물량을 추가한 포지션이라 지금 평단으로 다시 잰 값이에요.</p>';$('pzFlow').innerHTML=h;
  const e=$('pzEt');if(document.activeElement!==e)e.value=new Date(r.et+KST*1000).toISOString().slice(0,16);
  pzChart(p,r)}
// 작은 봉 차트: 진입가(노랑)·손절(빨강)·목표(초록)·청산가(주황) 가로선. 차트 안에는 글자를 넣지 않고 아래 범례로 (Son 결정)
function pzChart(p,r){const H=p&&r.o.H;if(!H||!H.length){if(pzC){pzC.remove();pzC=pzCS=null}pzKey='';$('pzChart').hidden=true;$('pzLg').hidden=true;return}
  const o=r.o,key=[o.key,o.at,p.ap,p.st,p.tp,p.lev,p.mm,p.sz].join('|');if(key===pzKey&&pzC){const px=r.c.px,l=H[H.length-1];if(px!=null)pzCS.update({time:l.t,open:l.o,high:Math.max(l.h,px),low:Math.min(l.l,px),close:px});return}
  const same=pzC&&pzKey.split('|').slice(0,4).join('|')===o.key;pzKey=key;$('pzChart').hidden=false;$('pzLg').hidden=false;if(pzC&&!same){pzC.remove();pzC=null}
  if(!pzC){pzC=LightweightCharts.createChart($('pzChart'),AN_OPT());const x=H[H.length-1].c,pd=Math.min(8,Math.max(2,4-Math.floor(Math.log10(x))));pzCS=pzC.addCandlestickSeries({upColor:'#0ecb81',downColor:'#f6465d',borderVisible:false,wickUpColor:'#0ecb81',wickDownColor:'#f6465d',priceLineVisible:false,priceFormat:{type:'price',precision:x>=1000?1:pd,minMove:1/10**(x>=1000?1:pd)}});pzCS._l=[]}
  pzCS.setData(H.map(b=>({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c})));pzCS._l.forEach(l=>pzCS.removePriceLine(l));pzCS._l=[];
  const L=[[p.ap,'#fcd535','진입'],[p.st,'#f6465d','손절'],[p.tp,'#0ecb81','목표'],[r.c.liq,'#ff9f43','청산가']].filter(x=>x[0]!=null&&x[0]>0),hi=Math.max(...H.map(b=>b.h)),lo=Math.min(...H.map(b=>b.l));
  L.forEach(([v,col])=>pzCS._l.push(pzCS.createPriceLine({price:v,color:col,lineWidth:1,lineStyle:2,axisLabelVisible:true,title:''})));
  // 손절·목표는 봉에서 아주 멀지 않으면 화면에 들어오게
  const near=L.filter(x=>x[2]!=='청산가'&&x[0]>lo-(hi-lo)&&x[0]<hi+(hi-lo)).map(x=>x[0]);pzCS.applyOptions({autoscaleInfoProvider:f=>{const a=f();if(a&&a.priceRange){a.priceRange.minValue=Math.min(a.priceRange.minValue,...near);a.priceRange.maxValue=Math.max(a.priceRange.maxValue,...near)}return a}});
  const t0=r.et/1000+KST,i=H.findIndex(b=>b.t+PZ_IV[o.iv]>t0);pzCS.setMarkers(i>=0?[{time:H[i].t,position:r.sg>0?'belowBar':'aboveBar',color:'#fcd535',shape:r.sg>0?'arrowUp':'arrowDown',text:''}]:[]);
  $('pzLg').innerHTML=L.map(([,col,t])=>`<span><i style="background:${col}"></i>${t}</span>`).join('')+`<span>${{'5m':'5분봉','15m':'15분봉','1h':'1시간봉','4h':'4시간봉','1d':'일봉'}[o.iv]} · 화살표가 진입한 때</span>`;
  if(!same)pzC.timeScale().fitContent()}
function pzTick(){if(pgCur!=='pgPos'||document.hidden)return;const p=pzCur();if(!p)return;posPrices().then(pzDraw);pzLoad(p);posRules().then(pzDraw)}
function pzOpen(id,from){pzId=id||pzId;pzFrom=from||null;pgOpen('pgPos')}
function pzShow(){pzDraw();pzTick();clearInterval(pzTm);pzTm=setInterval(pzTick,10e3)}
function pzHide(){clearInterval(pzTm);pzTm=null;pzChart(null)}
function pzBack(){if(pzFrom==='jn'){pzFrom=null;ptSet('pgJournal','pos');pgOpen('pgJournal')}}
// 차트 화면: 보고 있는 종목에 들어간 포지션이 있으면 가격 아래에 한 줄. 누르면 분석
function pzBar(){const b=$('pzBar');if(!b)return;const L=pos.filter(p=>p.sym===symbol),p=L[0],was=b.hidden;b.hidden=!p;if(p){const px=bars.length?bars[bars.length-1].c:posPx[p.sym],sg=p.d==='up'?1:-1,pc=px?sg*(px-p.ap)/p.ap*100:null;b.dataset.id=p.id;
    const h=`<div><span>내 ${sg>0?'롱':'숏'}${L.length>1?` 외 ${L.length-1}개`:''} · 진입 ${pfmt(p.ap)}</span><b style="color:${pc==null?'':pzCol(pc)}">${pc!=null?jnSign(pc*p.sz/100,2)+' USDT ('+jnSign(pc,2)+'%)':'…'}</b><em>분석 ›</em></div>${lqOn?lqRow(L,px):''}`;if(b._h!==h){const n=b.offsetHeight;b.innerHTML=b._h=h;if(!was&&b.offsetHeight!==n)chartFit()}}
  if(was!==b.hidden)chartFit();lqDraw()}
// 내 청산가: 메인 차트에 주황 점선과 가격 눈금(가격 앞에 이름), 가격 아래 '내 롱/숏' 줄에 가격과 거리. 모든 종목·봉이 같은 켜기 값을 씀
// 크로스는 다른 포지션의 지금 손익에 따라 바뀌어서, 크로스가 있으면 차트를 보는 동안 15초마다 시세를 다시 받음
let lqOn=true,lqL=[],lqK='',lqAt=0;try{lqOn=localStorage.getItem('btcLiq')!=='0'}catch(e){}
const lqOf=()=>lqOn?pos.filter(p=>p.sym===symbol).map(p=>posCalc(p).liq).filter(v=>v>0):[];
function lqRow(L,px){return L.map(p=>{const v=posCalc(p).liq,up=p.d==='up',g=v>0&&px?(up?px-v:v-px)/px*100:null;
  return`<div class="lq"><span>${v>0?'<i></i>':''}${L.length>1?(up?'롱 ':'숏 '):''}청산가 (${mmT(p)})</span>${v>0?`<b>약 ${pfmt(v)}</b>${g==null?'':`<u${g<5?' class="dn"':''}>${g>0?`${g.toFixed(1)}% 남음`:'지났어요'}</u>`}`:'<b>없음</b>'}</div>`}).join('')}
function lqDraw(){if(!candle)return;const V=lqOf(),k=V.join();if(k!==lqK){lqK=k;lqL.forEach(l=>candle.removePriceLine(l));
    lqL=V.map(v=>candle.createPriceLine({price:v,color:'#ff5a00',lineWidth:2,lineStyle:2,axisLabelVisible:true,title:'청산가'}))}
  if(lqOn&&Date.now()-lqAt>15e3&&pos.some(p=>p.sym===symbol&&p.mm==='cross')&&pos.length>1){lqAt=Date.now();posPrices().then(pzBar)}}
// 자동 눈금: 청산가가 지금 보이는 가격 폭의 절반 안쪽이면 눈금을 넓혀 선이 보이게. 더 멀면 봉이 납작해지니 그대로 둠
function lqScale(f){const a=f();if(!a||!a.priceRange)return a;const R=a.priceRange,lo=R.minValue,hi=R.maxValue,d=(hi-lo)/2;
  lqOf().forEach(v=>{if(v>=lo-d&&v<=hi+d){R.minValue=Math.min(R.minValue,v);R.maxValue=Math.max(R.maxValue,v)}});return a}
function lqSet(on){lqOn=on;try{localStorage.setItem('btcLiq',on?'1':'0')}catch(e){}$('lqBtn').setAttribute('aria-pressed',on);pzBar()}
function pzInit(){
  $('pzBar').addEventListener('click',e=>pzOpen(e.currentTarget.dataset.id));setInterval(()=>{if(!document.hidden&&!homeOn)pzBar()},2000);$('lqBtn').setAttribute('aria-pressed',lqOn);pzBar();
  $('posList').addEventListener('click',e=>{if(e.target.dataset.pan)pzOpen(e.target.closest('.posi').dataset.id,'jn')});
  $('pgPos').querySelector('[data-close]').addEventListener('click',pzBack);
  $('pzChips').addEventListener('click',e=>{const b=e.target.closest('[data-pz]');if(b){pzId=b.dataset.pz;pzDraw();pzTick()}});
  $('pzMode').addEventListener('click',e=>{const b=e.target.closest('[data-m]'),p=pzCur();if(!b||!p)return;p.av=b.dataset.m==='day'?1:0;posSave();pzLoad(p);pzDraw()});
  $('pzEt').addEventListener('change',e=>{const p=pzCur(),t=Date.parse(e.target.value+'Z')-KST*1000;if(!p)return;if(!(t>0)||t>Date.now()){e.target.blur();pzDraw();return toast('지금보다 앞선 시각을 적어 줘요')}p.et=t;posSave();pzLoad(p);pzDraw()});
  $('pzGo').addEventListener('click',()=>{const p=pzCur();if(!p)return;pgOpen(null);homeOpen(false);if(!!p.day!==dayOn)setMode(!!p.day);setSymbol(p.sym);pzBar()});
  const jr=m=>{const p=pzCur();posOpen=p?p.id:null;posMode=m;if(!p)posAdd=true;else posFormDrop(p);ptSet('pgJournal','pos');pgOpen('pgJournal');const w=p&&$('posList').querySelector(`[data-id="${p.id}"]`);if(w)w.scrollIntoView({block:'start'})};
  $('pzEdit').addEventListener('click',()=>jr('edit'));$('pzCl').addEventListener('click',()=>jr('more'));$('pzAdd').addEventListener('click',()=>jr('edit'));
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)pzTick()});}
function alarmPanel(){const box=$('alarmSyms');if(!box)return;box.replaceChildren();
  const list=[...new Set([...ALARM_SYMS,...alarmCfg.syms])];
  list.forEach(sym=>{const l=document.createElement('label'),i=document.createElement('input');i.type='checkbox';i.value=sym;i.checked=alarmCfg.syms.includes(sym);l.append(i,' '+nm(sym));box.append(l)});
  $('alarmExit').checked=alarmCfg.exit;$('alarmSound').checked=alarmCfg.sound;$('alarmEarly').checked=alarmCfg.early!==false;$('alarmConf').checked=alarmCfg.conf!==false}
function alarmCfgRead(){alarmCfg.syms=[...document.querySelectorAll('#alarmSyms input:checked')].map(i=>i.value);alarmCfg.exit=$('alarmExit').checked;alarmCfg.sound=$('alarmSound').checked;alarmCfg.early=$('alarmEarly').checked;alarmCfg.conf=$('alarmConf').checked;alarmSave();alarmDraw()}

function head(){
  const b=bars[bars.length-1];if(!b)return;
  prepDraw();scpDraw();
  $('px').textContent='$'+fmt(b.c);
  const dy=ivSec(interval)<86400,o=bars[Math.max(0,dy?leT(bars,b.t-86400):bars.length-2)].c,d=(b.c-o)/o*100;
  const ch=$('chg');ch.textContent=(d>=0?'+':'')+d.toFixed(2)+(dy?'% (24시간)':'% (전 봉 대비)');ch.style.color=d>=0?'var(--up)':'var(--dn)';$('px').style.color=ch.style.color;
  // 24시간 고가·저가·거래량 (하루보다 짧은 봉이면 최근 24시간 봉으로, 아니면 마지막 봉)
  const i0=dy?Math.max(0,leT(bars,b.t-86400)+1):bars.length-1;let hi=-Infinity,lo=Infinity,v=0;for(let i=i0;i<bars.length;i++){const x=bars[i];if(x.h>hi)hi=x.h;if(x.l<lo)lo=x.l;v+=x.v*x.c}
  $('sHi').textContent=fmt(hi);$('sLo').textContent=fmt(lo);$('sVol').textContent=v>=1e9?(v/1e9).toFixed(2)+'B':v>=1e6?(v/1e6).toFixed(2)+'M':v>=1e3?(v/1e3).toFixed(1)+'K':v.toFixed(0);$('sVol').title='USDT 기준';
}

const toBar=k=>({t:Math.floor(k[0]/1000)+KST,o:+k[1],h:+k[2],l:+k[3],c:+k[4],v:+k[5],qv:+k[7],bv:+k[10]});

let loadingOld=false, oldDone=false;
// 바이낸스 선물(USDⓈ-M) 시세가 기본, 선물에 없는 코인은 현물로 자동 전환
let market='futures';
const KL={spot:['https://data-api.binance.vision/api/v3/klines','https://api.binance.com/api/v3/klines'],futures:['https://fapi.binance.com/fapi/v1/klines']};
async function klines(extra,iv=interval,mk=market){
  for(const u of KL[mk]){
    try{const r=await fetch(`${u}?symbol=${symbol}&interval=${iv}&limit=1000${extra}`);if(r.ok)return await r.json()}catch(e){}
  }
  return null;
}
// 실패하면 기다렸다 다시 시도 (바이낸스 요청 한도·모바일 끊김 대비). 끝내 실패하면 null
async function klinesR(extra,iv,tries=5,sym=symbol,mk=market){
  for(let k=0;k<tries;k++){
    for(const u of KL[mk]){
      try{const r=await fetch(`${u}?symbol=${sym}&interval=${iv}${extra.includes('limit=')?'':'&limit=1000'}${extra}`);if(r.ok)return await r.json();
        if(r.status===429||r.status===418){const ra=+r.headers.get('retry-after');await new Promise(z=>setTimeout(z,Math.min(60,ra>0?ra:5*(k+1))*1000));continue}}catch(e){}
    }
    await new Promise(z=>setTimeout(z,1000*(k+1)));
  }
  return null;
}
// 시각 t(ms, 그 봉 포함)부터 지금까지의 봉만 받는 주소와 한 번에 받는 수. 조금만 받을 때는 바이낸스 한도도 적게 씀 (1000개=5, 99개=1)
const newQ=(t,iv)=>{const n=(Date.now()-t)/1000/ivSec(iv)+3,l=n<99?99:n<499?499:1000;return{q:`&startTime=${t}&limit=${l}`,l}};
// 스윙용 일봉 전체 (마감 안 된 마지막 봉 포함, 바이낸스 원본 모양). 바이낸스 선물 시작일부터만 씀 (Son 결정): 차트에 보이는 봉과 같은 자료라 신호 날짜를 차트에서 그대로 확인할 수 있음
// 트릭스 350은 자료 시작일에 따라 교차 날짜가 몇 달씩 달라지므로, 스윙 신호·보조지표·과거 데이터 분석이 모두 이 함수의 봉을 씀
// FUT0 = 선물 일봉 시작일. 알람 서버처럼 선물 시세가 막혀 현물로 대신 받을 때도 같은 날부터 쓰려고 둠. 선물 봉을 제대로 받으면 자르는 것이 없음
const FUT0={BTCUSDT:'2019-09-08',ETHUSDT:'2019-11-27',XRPUSDT:'2020-01-06',ZECUSDT:'2020-02-05',DOTUSDT:'2020-08-22',SOLUSDT:'2020-09-14'};
const futCut=(sym,H)=>{const t=Date.parse(FUT0[sym]||'');return t&&H[0][0]<t-30*864e5?H.filter(x=>x[0]>=t):H};
// 예전 봉은 바뀌지 않으니 종목별로 기억해 두고 새 봉만 받음
// 마감된 일봉은 기기에도 저장해서(아래 bdSave), 앱을 껐다 켜도 저장한 마지막 봉 뒤의 새 봉만 받음 (Son 요청)
const swC={},swP={};
function swingK(sym,mk,tries=3){const key=sym+'|'+mk;return swP[key]||(swP[key]=swGet(sym,mk,tries,key).finally(()=>{delete swP[key]}))}
async function swGet(sym,mk,tries,key){const bk=key+'|1d';let H=swC[key],chk=false;
  const back=async()=>{let all=[],end=0;for(let k=0;k<12;k++){const d=await klinesR(end?`&endTime=${end}`:'','1d',tries,sym,mk);if(!d)return null;const o=all.length?d.filter(x=>x[0]<all[0][0]):d;if(!o.length)break;all=o.concat(all);end=all[0][0]-1;if(d.length<1000)break}return all};
  if(!H){const D=await bdLoad(bk);if(D&&D.done){H=D.L.map(fromBar);chk=true}}
  // 저장한 마지막 봉이 바이낸스와 다르면 최근 900개만 다시 받고, 그래도 안 맞으면 처음부터
  while(H){const z=H[H.length-1],d=await klinesR(newQ(z[0],'1d').q,'1d',tries,sym,mk);if(!d)return null;
    if(chk&&d.length&&!bdSame(toBar(d[0]),toBar(z))){if(chk===2||H.length<1000){await bdDel(bk);H=null}else{H=H.slice(0,-900);bdN[bk]=0;chk=2}continue}
    if(d.length)H=H.filter(x=>x[0]<d[0][0]).concat(d);break}
  if(!H){H=await back();if(!H||!H.length)return null}
  H=swC[key]=futCut(sym,H);bdSave(bk,H.filter(x=>x[6]<Date.now()).map(toBar),true);return H}
function showMarket(){const m=$('mkt');m.textContent=market==='futures'?'선물':'현물';m.title=market==='futures'?'바이낸스 선물 시세':'바이낸스 현물 시세';m.style.color=market==='futures'?'var(--warn)':'var(--mute)'}
// 내 이평선에 긴 일 기준(예: 1400일)이 있으면 일봉을 그만큼 더 받음 (한 번에 1000개)
const dyNeed=()=>Math.max(0,...myMA.filter(d=>d.on&&d.tf==='1d').map(d=>d.n))+400,dyPages=()=>Math.max(1,Math.ceil(dyNeed()/1000));
async function loadDaily(pages=1){
  let all=[],end='';
  for(let k=0;k<pages;k++){const d=await klinesR(end,'1d',3);if(!d||!d.length)break;all=d.filter(x=>x[6]<Date.now()).map(toBar).concat(all);end=`&endTime=${d[0][0]-1}`;if(d.length<1000)break}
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
      // 신호 봉을 따로 쓰면(차트 시간대 ≠ 모드 봉) 신호 봉도 차트 시작점까지 한 묶음씩 더
      if(!sameIv()&&dayOn&&sbars.length&&older[0].t<sbars[0].t&&sbars.length<20000){
        const sd=await klines(`&endTime=${(sbars[0].t-KST)*1000-1}`,modeIv());if(my!==token)return;
        if(sd&&sd.length)sbars=sd.map(toBar).filter(b=>b.t<sbars[0].t).concat(sbars)}
      const ts=chart.timeScale(),r=ts.getVisibleLogicalRange();
      bars=older.concat(bars);render();
      if(r)ts.setVisibleLogicalRange({from:r.from+older.length,to:r.to+older.length});
    }
    const d0=new Date((bars[0].t-KST)*1000);
    $('hist').textContent=(oldDone?'상장 시점까지 모두 불러왔어요 · ':'')+`${d0.getUTCFullYear()}.${String(d0.getUTCMonth()+1).padStart(2,'0')}부터 ${bars.length.toLocaleString()}봉`;
  }finally{if(my===token)loadingOld=false}
}
// 전체 화면: 차트+버튼 줄을 화면 가득. 브라우저 전체 화면을 지원하면(안드로이드·PC) 주소창까지 숨기고, 아이폰은 화면 안에서만 크게
// 신호 화살표: 신호 봉 시각 → 지금 차트 봉 시각
let lastA=null;
function markDraw(){if(!lastA||!candle)return;const mm=[];
  // 차트 안 글자는 알람으로 오는 신호(진입·확정·청산·손절)만. 진입 안 한 후보(pass)는 아예 안 그림 (이유는 최근 신호 목록에 있음)
  lastA.marks.forEach(m=>{if(m.pass)return;const t=dispOf(m.time);if(t!=null)mm.push({...m,time:t})});
  if(!dayOn&&lastA.sw)lastA.sw.pb.forEach(m=>{const t=dispOf(m.t),up=m.d==='up';if(t!=null)mm.push({time:t,position:up?'belowBar':'aboveBar',color:'#ff9f43',shape:up?'arrowUp':'arrowDown',size:1,text:''})}); // 참고용
  if(!dayOn&&lastA.sw&&lastA.sw.el)lastA.sw.el.list.forEach(m=>{const t=dispOf(m.t);if(t!=null)mm.push({time:t,position:'belowBar',color:'#7fb2ff',shape:'arrowUp',size:1,text:''})}); // 먼저 롱 (참고용)
  mm.sort((a,b)=>a.time-b.time);candle.setMarkers(mm)}
function dayUi(){document.querySelectorAll('#modeTabs button').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.m==='day')===dayOn));$('tfName').textContent=`${ivNm(interval)} 차트 · ${dayOn?'단타 신호 (15분봉)':'스윙 신호 (일봉)'}`;ivUi();maUi()}
function setFs(on,fromPop){const w=$('chartWrap');if(!w)return;const was=w.classList.contains('fs');w.classList.toggle('fs',on);if(on&&!was)ovPush('fs',()=>setFs(false,true));if(!on&&was&&!fromPop)ovPop('fs');document.body.classList.toggle('fsOn',on);setTimeout(chartFit,0);const b=$('fsBtn');b.setAttribute('aria-pressed',on);b.title=on?'전체 화면 끄기':'차트를 화면 가득 보기';b.setAttribute('aria-label',on?'전체 화면 끄기':'전체 화면');
  const de=document.documentElement;if(on&&de.requestFullscreen&&!document.fullscreenElement)de.requestFullscreen().catch(()=>{});if(!on&&document.fullscreenElement&&document.exitFullscreen)document.exitFullscreen().catch(()=>{});
  if(on)window.scrollTo(0,0);
  [chart,...mcCharts()].forEach(c=>{if(c)c.applyOptions({handleScroll:{vertTouchDrag:on}})})}
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&$('chartWrap').classList.contains('fs'))setFs(false)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('chartWrap').classList.contains('fs'))setFs(false)});
// 마지막에 보던 차트 봉을 모드마다 따로 기억 (스윙은 1일, 단타는 15분에서 시작)
const ivKey=()=>dayOn?'btcIvD':'btcIvS';
function ivKeep(iv){try{lsSet('btcIv',iv);lsSet(ivKey(),iv)}catch(e){}}
function ivOfMode(){let v=null;try{v=lsGet(ivKey())}catch(e){}return IVS.some(x=>x[0]===v)?v:modeIv()}
function setMode(day){if(day===dayOn)return;allOff();dayOn=day;interval=ivOfMode();ivKeep(interval);alarmLast=null;setTimeout(()=>{alarmTick();alarmDraw()},0);try{lsSet('btcDay',dayOn?'1':'0')}catch(e){}dayUi();setSymbol(symbol)}
function nav(a){if(a==='bt'){if($('chartWrap').classList.contains('fs'))setFs(false);anOpen(true);if(!lastData&&!$('btRun').disabled&&!$('btMsg').textContent)$('btMsg').textContent='설정을 고른 뒤 과거 데이터 분석을 눌러 주세요.';return}if(a==='alarm'){alarmSet(!alarmOn);return}if(a==='split'){sideSet(!splitOn);return}if(a==='adx'){adxOn=!adxOn;try{lsSet('btcAdx',adxOn?'1':'0')}catch(e){}adxLayout();adxDraw();return}if(a==='scp'){scpOn=!scpOn;$('scpBtn').setAttribute('aria-pressed',scpOn);try{lsSet('btcScp',scpOn?'1':'0')}catch(e){}scpDraw(true);return}if(a==='ma30'){if(dayOn)maSet(!maOnD);return}if(a==='top'){if(pgCur==='pgTop'){pgOpen(null);return}topOn=true;$('topCfg').hidden=false;pgOpen('pgTop');topTab();return}if(a==='fs'){setFs(!$('chartWrap').classList.contains('fs'));return}if(a==='ma'){myOn=!myOn;try{lsSet('btcMyOn',myOn?'1':'0')}catch(e){}myApply(false);return}if(a==='now')goLatest();if(a==='net'){netOn=!netOn;try{lsSet('btcNet',netOn?'1':'0')}catch(e){}netReq&&netReq()}if(a==='hm'){hmOn=!hmOn;$('hmBtn').setAttribute('aria-pressed',hmOn);try{lsSet('btcHm',hmOn?'1':'0')}catch(e){}hmReq&&hmReq();vpSchedule()}if(a==='mw'){try{lsSet('btcMw',mwOn?'0':'1')}catch(e){}mwSet(!mwOn);return}if(a==='liq'){lqSet(!lqOn);return}if(a==='mpoc'){mpOn=!mpOn;$('mpBtn').setAttribute('aria-pressed',mpOn);try{lsSet('btcMpoc',mpOn?'1':'0')}catch(e){}mpDraw();mpLoad();return}if(a==='vp'){vpOn=!vpOn;$('vpBtn').setAttribute('aria-pressed',vpOn);if(!vpOn)vpStatus(0);try{lsSet('btcVp',vpOn?'1':'0')}catch(e){}vpReq&&vpReq();vpSchedule()}}
// 캔들별 최대 거래 가격(POC): 4시간봉 하나를 5분봉 48개로 쪼개 가격 구간(24칸)마다 거래량을 나눠 담고, 가장 많은 칸에 가로선
const VP_BINS=24,VP_MIN_SPACING=3,VP_MAX=150,VP_LOOK=30,VP_BACK=300;
// 직전 30봉(5일) 중 가장 큰 거래량보다 더 크게 터진 캔들만 표시
const vpBig=i=>{if(i<VP_LOOK||i>=bars.length-1)return false; // 마감 안 된 캔들은 제외(거래량이 계속 바뀌니까)
  let m=0;for(let k=i-VP_LOOK;k<i;k++)m=Math.max(m,bars[k].v);return bars[i].v>m};
let vpOn=true,vpMap=new Map(),vpBusy=false,vpTimer=null,vpLiveAt=0,vpReq=null;
function vpCompute(B,sub){
  const lo=B.l,hi=B.h;if(!(hi>lo)||!sub.length)return null;
  const step=(hi-lo)/VP_BINS,v=Array(VP_BINS).fill(0);
  sub.forEach(b=>{const r=b.h-b.l;
    if(r<=0){v[Math.max(0,Math.min(VP_BINS-1,Math.floor((b.c-lo)/step)))]+=b.v;return}
    for(let k=0;k<VP_BINS;k++){const a=lo+k*step,ov=Math.min(a+step,b.h)-Math.max(a,b.l);if(ov>0)v[k]+=b.v*ov/r}});
  return{lo,step,v,max:Math.max(...v)};
}
// 캔들 하나를 40칸 안팎의 작은 봉으로 쪼갬 (4시간 → 5분봉, 1시간 → 1분봉, 1일 → 30분봉)
const SUBS=['1m','3m','5m','15m','30m','1h','2h','4h','6h','12h'];
const subIv=iv=>{let r='1m';for(const x of SUBS)if(ivSec(x)<=ivSec(iv)/40)r=x;return r};
async function vpFetch(list,iv=interval){ // list: 캔들들(시간순), 작은 봉 1000개 안쪽씩 한 번에
  const my=token,H=ivSec(iv),sub=subIv(iv),M=iv===interval?vpMap:sigVp,G=Math.max(1,Math.floor(960*ivSec(sub)/H));
  const groups=[];list.forEach(B=>{const g=groups[groups.length-1];if(g&&B.t-g[0].t<G*H&&g.length<G)g.push(B);else groups.push([B])});
  for(const grp of groups){
    const st=(grp[0].t-KST)*1000,en=(bEnd(grp[grp.length-1].t,iv)-KST)*1000-1;
    const d=await klines(`&startTime=${st}&endTime=${en}`,sub);if(my!==token)return;vpErr=!d;if(!d){vpReq&&vpReq();return}
    const sb=d.map(toBar);
    grp.forEach(B=>{const e=bEnd(B.t,iv),p=vpCompute(B,sb.filter(x=>x.t>=B.t&&x.t<e));if(p)M.set(B.t,p)});
    vpReq&&vpReq();hmReq&&hmReq();
  }
}
// 월봉 POC (참고용): 직전 달(바이낸스 월봉과 같은 UTC 1일 기준) 1시간봉 거래량을 가격 24칸에 나눠 담고, 가장 많은 칸 가운데 가격을 이번 달 내내 청록 점선으로
// 백테스트(BTC 15분 단타, 2019~2026.12): 180선 롱은 POC 위에서 평균 +8.2R · 아래 +1.1R, 숏은 대부분 POC 아래에서 나옴. 필터로 걸면 이득이 없어 표시만 함
let mpOn=true,mpS=null,mpMap=new Map(),mpBusy=false,mpSym='',mpFail=0;
const mpKey=t=>{const d=new Date((t-KST)*1000);return d.getUTCFullYear()*12+d.getUTCMonth()};
const mpStart=k=>Date.UTC(Math.floor(k/12),k%12,1);
const mpUse=()=>mpOn&&ivSec(interval)<604800; // 주봉·월봉 차트에선 안 그림
function mpPoc(sb){let lo=Infinity,hi=-Infinity;sb.forEach(b=>{if(b.l<lo)lo=b.l;if(b.h>hi)hi=b.h});const p=vpCompute({l:lo,h:hi},sb);return p&&p.max?p.lo+(p.v.indexOf(p.max)+0.5)*p.step:null}
function mpDraw(){if(!mpS)return;if(!mpUse()||mpSym!==symbol){mpS.setData([]);return}
  mpS.setData(bars.map((b,i)=>{const p=mpMap.get(mpKey(b.t)-1);if(p==null)return{time:b.t};const o={time:b.t,value:p},nx=bars[i+1];if(nx&&mpKey(nx.t)!==mpKey(b.t))o.color='rgba(0,0,0,0)';return o}))}
async function mpLoad(){
  if(!mpUse()||mpBusy||!bars.length||Date.now()-mpFail<60e3)return;
  if(mpSym!==symbol){mpSym=symbol;mpMap=new Map()}
  const k1=mpKey(bars[bars.length-1].t),k0=Math.max(mpKey(bars[0].t),k1-35),need=[];
  for(let k=k1;k>=k0;k--)if(!mpMap.has(k-1))need.push(k-1);
  if(!need.length)return;
  mpBusy=true;const sym=symbol;
  try{for(const k of need){const d=await klines(`&startTime=${mpStart(k)}&endTime=${mpStart(k+1)-1}`,'1h');if(sym!==symbol)return;if(!d){mpFail=Date.now();break}
    mpMap.set(k,d.length?mpPoc(d.map(toBar)):null);mpDraw()}}finally{mpBusy=false}
}
// 그릴 선 목록: 거래량 급증 캔들의 선 + 돌파되면 돌파 봉까지 최근 30봉 중 거래량이 가장 큰 캔들의 선을 이어서(그것도 돌파되면 또 이어서)
// 계산 시작점을 시간 기준 고정 칸(약 33일 단위)에 맞춰서, 새 봉이 생기거나 화면을 조금 옮겨도 시작점이 흔들리지 않게
const vpFrom=i0=>{const k=Math.max(0,i0-VP_BACK);if(!bars.length)return 0;const S=200*ivSec(interval),t0=Math.floor(bars[k].t/S)*S;let i=k;while(i>0&&bars[i-1].t>=t0)i--;return i};
function vpLines(from){
  // 마감된 봉만 보고 정하므로 한 번 그려진 선은 나중에 바뀌지 않음
  const n=bars.length,nc=n-1,res=[],missing=new Set(),seen=new Set();
  const nextOf=(i,end)=>{let b=end;for(let k=Math.max(i+1,end-VP_LOOK+1);k<=end;k++)if(bars[k].v>bars[b].v)b=k;return b};
  const poc=i=>{const p=vpMap.get(bars[i].t);if(!p||!p.max)return null;return p.lo+(p.v.indexOf(p.max)+0.5)*p.step};
  const brk=(i,pr)=>{let side=Math.sign(bars[i].c-pr);for(let j=i+1;j<nc;j++){const s2=Math.sign(bars[j].c-pr);if(!s2)continue;if(!side){side=s2;continue}if(s2!==side)return j}return -1};
  const follow=(i,chain)=>{let prev=null;while(i!=null&&!seen.has(i)){seen.add(i);const pr=poc(i);if(pr==null){missing.add(i);return}
    const end=brk(i,pr),L={i,price:pr,end,chain,prev};res.push(L);if(end<0)return;prev=L;i=nextOf(i,end);chain=true}};
  for(let i=Math.max(0,from);i<n;i++)if(vpBig(i))follow(i,false);
  return{res,missing};
}
async function vpLoad(){
  if((!vpOn&&!hmOn)||vpBusy||!chart||bars.length<2||ivSec(interval)<300)return; // 1분·3분봉은 쪼갤 봉이 없어 안 그림
  const r=chart.timeScale().getVisibleLogicalRange();if(!r)return;
  const sp=chart.timeScale().timeToCoordinate(bars[1].t)-chart.timeScale().timeToCoordinate(bars[0].t);if(!(sp>=VP_MIN_SPACING))return;
  const i0=Math.max(0,Math.floor(r.from)),i1=Math.min(bars.length-1,Math.ceil(r.to));
  const L=vpOn?vpLines(vpFrom(i0)):{res:[],missing:new Set()},miss=new Set(L.missing);
  if(hmOn)for(let i=Math.max(0,i0-HM_WIN);i<=i1;i++)if(!vpMap.has(bars[i].t))miss.add(i); // 히트맵: 화면에 보이는 캔들과 그 앞 30봉
  const need=[...miss].sort((a,b)=>b-a).slice(0,VP_MAX).map(i=>bars[i]);
  const last=bars.length-1;if((L.res.some(x=>x.i===last)||(hmOn&&i1===last))&&Date.now()-vpLiveAt>60e3&&!need.includes(bars[last]))need.unshift(bars[last]);
  if(!need.length)return;
  vpBusy=true;vpReq&&vpReq();try{if(need.includes(bars[bars.length-1]))vpLiveAt=Date.now();await vpFetch(need.reverse())}finally{vpBusy=false;vpReq&&vpReq()}
  if(!vpErr&&need.some(b=>!vpMap.has(b.t))===false)vpSchedule(); // 이어지는 선에 필요한 캔들 더 불러오기
}
// 화면에 선이 몇 개인지 버튼 옆에 알려줌 (안 보일 때 원인 확인용)
let vpLast='',vpErr=false;
function vpStatus(n){const t=!vpOn?'':vpErr?'작은 봉을 못 불러와 선을 그릴 수 없어요':vpBusy?'최대 거래 가격 계산 중…':n?`흰 선 ${n}개`:'지금 화면엔 거래량이 터진 캔들 선이 없어요 · 축소해서 넓게 보세요';if(t!==vpLast){vpLast=t;const e=$('vpInfo');if(e)e.textContent=t}}
// 흰 선을 누르면 어느 캔들의 선인지, 왜 생겼는지 보여줌
let vpDrawn=[];
function vpExplain(p){
  const box=$('vpWhy');if(!box)return;
  if(!vpOn||!p||!p.point){box.hidden=true;return}
  let best=null,bd=12;for(const d of vpDrawn){if(p.point.x<d.x0-4||p.point.x>d.x1+4)continue;const dy=Math.abs(p.point.y-d.y);if(dy<bd){bd=dy;best=d}}
  if(!best){box.hidden=true;return}
  const L=best.L,B=bars[L.i],v0=x=>x.toLocaleString('en-US',{maximumFractionDigits:0});
  let m=0;for(let k=Math.max(0,L.i-VP_LOOK);k<L.i;k++)m=Math.max(m,bars[k].v);
  const why=L.prev?`앞의 흰 선(${fmt(L.prev.price)}, ${fmtT(bars[L.prev.i].t)} 캔들)을 ${fmtT(bars[L.prev.end].t)} 봉 종가가 넘어섰어요. 그때까지 최근 30봉 중(앞 선 이후) 거래량이 가장 큰 캔들(${v0(B.v)})의 선으로 이어 그렸어요. 한 번 정해지면 나중에 바뀌지 않아요.`
    :`이 캔들 거래량 ${v0(B.v)}이 직전 30봉 최고치(${v0(m)})의 ${(B.v/(m||1)).toFixed(1)}배로 터졌어요.`;
  const st=L.end<0?'아직 종가가 넘어서지 않아 계속 이어지는 중이에요.':`${fmtT(bars[L.end].t)} 봉 종가가 넘어서서 끝났어요.`;
  const live=L.i===bars.length-1?' 아직 마감 안 된 캔들이라 값이 바뀔 수 있어요.':'';
  box.replaceChildren();
  const h=document.createElement('b');h.textContent=`흰 선 ${fmt(L.price)} · ${fmtT(B.t)} 4시간봉 · ${market==='futures'?'선물':'현물'} 시세`;box.append(h);
  [['생긴 이유',why],['위치','이 캔들을 5분봉으로 쪼개 가격을 24칸으로 나눴을 때, 거래가 가장 많았던 칸의 가운데예요.'],['상태',st+live]].forEach(([k,t])=>{const d=document.createElement('div');d.textContent=k+': '+t;box.append(d)});
  box.hidden=false;
}
const vpSchedule=()=>{clearTimeout(vpTimer);vpTimer=setTimeout(vpLoad,300)};
// 거래량 히트맵: 캔들마다 5분봉으로 가격대별 거래량을 구하고, 직전 30봉(5일)에 쌓인 거래량을 가격대별로 더해 진하기로 칠함
// (거래가 많이 쌓인 가격대 = 지지·저항이 되기 쉬운 곳이 띠처럼 보임)
const HM_WIN=30,HM_ROW=4;let hmOn=false;
const hmPrim={
  attached(p){hmReq=p.requestUpdate},detached(){hmReq=null},updateAllViews(){},
  paneViews(){return[{zOrder:()=>'bottom',renderer:()=>({draw:()=>{},drawBackground:target=>{
    if(!hmOn||bars.length<2)return;
    const ts=chart.timeScale(),r=ts.getVisibleLogicalRange();if(!r)return;
    const sp=ts.timeToCoordinate(bars[1].t)-ts.timeToCoordinate(bars[0].t);if(!(sp>=VP_MIN_SPACING))return;
    target.useBitmapCoordinateSpace(({context:ctx,horizontalPixelRatio:hr,verticalPixelRatio:vr,mediaSize})=>{
      const H=mediaSize.height,R=Math.ceil(H/HM_ROW),i0=Math.max(0,Math.floor(r.from)),i1=Math.min(bars.length-1,Math.ceil(r.to));
      const rowsOf=i=>{const p=vpMap.get(bars[i].t);if(!p)return null;const o=new Float64Array(R);
        for(let k=0;k<p.v.length;k++){if(!p.v[k])continue;const y=candle.priceToCoordinate(p.lo+(k+0.5)*p.step);if(y==null)continue;const j=Math.floor(y/HM_ROW);if(j>=0&&j<R)o[j]+=p.v[k]}return o};
      const cache=new Map(),get=i=>{if(!cache.has(i))cache.set(i,rowsOf(i));return cache.get(i)};
      const acc=new Float64Array(R),cols=[];let mx=0;
      for(let k=Math.max(0,i0-HM_WIN+1);k<i0;k++){const o=get(k);if(o)for(let j=0;j<R;j++)acc[j]+=o[j]}
      for(let i=i0;i<=i1;i++){const o=get(i);if(o)for(let j=0;j<R;j++)acc[j]+=o[j];
        const c=Float64Array.from(acc);cols.push(c);for(let j=0;j<R;j++)if(c[j]>mx)mx=c[j];
        const out=i-HM_WIN+1>=0?get(i-HM_WIN+1):null;if(out)for(let j=0;j<R;j++)acc[j]-=out[j]}
      if(!mx)return;
      cols.forEach((c,n)=>{const xc=ts.logicalToCoordinate(i0+n);if(xc==null)return;const x0=Math.round((xc-sp/2)*hr),w=Math.max(1,Math.round((xc+sp/2)*hr)-x0);
        for(let j=0;j<R;j++){const f=Math.pow(c[j]/mx,0.7);if(f<0.06)continue;
          ctx.fillStyle=`rgba(${Math.round(40+215*f)},${Math.round(80+140*f)},${Math.round(200-160*f)},${(0.08+0.5*f).toFixed(2)})`;
          ctx.fillRect(x0,Math.round(j*HM_ROW*vr),w,Math.max(1,Math.round(HM_ROW*vr)))}});
    })}})}]}
};
let hmReq=null;
// 그물망: 고른 이동평균들(시작·간격·개수, 지수/단순)을 얇은 선으로. 선이 오르는 중이면 빨강, 내리는 중이면 파랑 (참고용, 신호와 무관)
// 기본은 지수 10~200(10 간격 20개). 설정은 기기에 저장
const NET_DEF={kind:'E',start:10,step:10,count:20},NET_MAX=60;
let netCfg={...NET_DEF},NET_P=[],netOn=false,netReq=null,netCache={key:'',es:null};
const smaFast=(a,n)=>{const o=new Array(a.length).fill(null);let s=0;for(let i=0;i<a.length;i++){s+=a[i];if(i>=n)s-=a[i-n];if(i>=n-1)o[i]=s/n}return o};
function netFix(c){const n=(v,d,lo,hi)=>{v=Math.round(+v);return isFinite(v)&&v>=lo?Math.min(v,hi):d};
  const k=c&&c.kind==='S'?'S':'E',st=n(c&&c.start,NET_DEF.start,2,MA_NMAX),sp=n(c&&c.step,NET_DEF.step,1,MA_NMAX),ct=n(c&&c.count,NET_DEF.count,1,NET_MAX);return{kind:k,start:st,step:sp,count:ct}}
function netApply(c,save){netCfg=netFix(c);NET_P=Array.from({length:netCfg.count},(_,k)=>netCfg.start+netCfg.step*k);netCache.key='';
  if(save)try{lsSet('btcNetCfg',JSON.stringify(netCfg))}catch(e){}
  const f=$('netCfg');if(f){$('netKind').value=netCfg.kind;$('netStart').value=netCfg.start;$('netStep').value=netCfg.step;$('netCount').value=netCfg.count;
    const last=NET_P[NET_P.length-1];$('netSum').textContent=(netCfg.kind==='E'?'지수':'단순')+' '+netCfg.start+(NET_P.length>1?'~'+last:'')+' · '+NET_P.length+'개';}
  netReq&&netReq()}
const netPrim={
  attached(p){netReq=p.requestUpdate},detached(){netReq=null},updateAllViews(){},
  paneViews(){return[{zOrder:()=>'bottom',renderer:()=>({draw:()=>{},drawBackground:target=>{
    if(!netOn||bars.length<2)return;
    const ts=chart.timeScale(),r=ts.getVisibleLogicalRange();if(!r)return;
    const key=netCfg.kind+NET_P.join(',')+':'+bars.length+':'+bars[0].t+':'+bars[bars.length-1].c+':'+LH.key+LH.c.length;
    if(netCache.key!==key){const c=bars.map(b=>b.c),es=new Map(),f=netCfg.kind==='S'?smaFast:ema;lhWarm();NET_P.forEach(p=>es.set(p,p>LH_N?lhMa(netCfg.kind,p):f(c,p)));netCache={key,es}}
    const es=netCache.es,ma=(i,p)=>p<=LH_N&&i+1<p?null:es.get(p)[i];
    const i0=Math.max(1,Math.floor(r.from)-1),i1=Math.min(bars.length-1,Math.ceil(r.to)+1);
    target.useBitmapCoordinateSpace(({context:ctx,horizontalPixelRatio:hr,verticalPixelRatio:vr})=>{
      ctx.lineWidth=Math.max(1,Math.round(hr));
      for(const p of NET_P){
        let prev=null,col=null;
        for(let i=i0;i<=i1;i++){const v=ma(i,p),v0=ma(i-1,p);if(v==null||v0==null){prev=null;continue}
          const x=ts.logicalToCoordinate(i),y=candle.priceToCoordinate(v);if(x==null||y==null){prev=null;continue}
          const c=v>=v0?'rgba(234,57,67,.35)':'rgba(79,140,255,.35)';
          if(prev){ctx.strokeStyle=c;ctx.beginPath();ctx.moveTo(prev[0]*hr,prev[1]*vr);ctx.lineTo(x*hr,y*vr);ctx.stroke()}
          prev=[x,y]}
      }
    })}})}]}
};
const vpPrim={
  attached(p){vpReq=p.requestUpdate},detached(){vpReq=null},updateAllViews(){},
  paneViews(){return[{zOrder:()=> 'top',renderer:()=>({draw:target=>{
    if(!vpOn||bars.length<2)return;
    const ts=chart.timeScale(),r=ts.getVisibleLogicalRange();if(!r)return;
    const sp=ts.timeToCoordinate(bars[1].t)-ts.timeToCoordinate(bars[0].t);if(!(sp>=VP_MIN_SPACING))return;
    target.useBitmapCoordinateSpace(({context:ctx,horizontalPixelRatio:hr,verticalPixelRatio:vr,mediaSize})=>{
      // 선은 이후 캔들 종가가 선 반대편으로 넘어갈 때(돌파)까지 오른쪽으로 연장
      const i0=Math.max(0,Math.floor(r.from)),i1=Math.min(bars.length-1,Math.ceil(r.to)),half=sp*0.45,lw=Math.max(1,Math.round(2*vr)),W=mediaSize.width;
      ctx.fillStyle='#ffffff';let shown=0;vpDrawn=[];
      for(const L of vpLines(vpFrom(i0)).res){if(L.i>i1)continue;
        const y=candle.priceToCoordinate(L.price);if(y==null)continue;
        const x0=ts.logicalToCoordinate(L.i)-half,x1=L.end<0?W:ts.logicalToCoordinate(L.end);
        if(x1==null||x0==null||x1<0||x0>W)continue;
        ctx.fillRect(Math.round(x0*hr),Math.round(y*vr)-(lw>>1),Math.max(1,Math.round((x1-x0)*hr)),lw);shown++;vpDrawn.push({L,x0,x1,y})}
      vpStatus(shown);
    })}})}]}
};
// 진입 신호봉 POC: 진입이 일어난 신호 봉 안에서 거래가 가장 많았던 가격(5분봉, 24칸)에 노란 선 (글씨 없음)
// '최대 거래 가격'(흰 선, 거래량 급증 캔들)과는 따로, 진입 봉에만 항상 표시
let sigReq=null,sigBusy=false;
const pocOf=t=>{const p=(sameIv()?vpMap:sigVp).get(t);return p&&p.max?p.lo+(p.v.indexOf(p.max)+0.5)*p.step:null};
const barIdx=t=>{let lo=0,hi=bars.length-1;while(lo<=hi){const m=(lo+hi)>>1;if(bars[m].t===t)return m;if(bars[m].t<t)lo=m+1;else hi=m-1}return -1};
const sigPrim={
  attached(p){sigReq=p.requestUpdate},detached(){sigReq=null},updateAllViews(){},
  paneViews(){return[{zOrder:()=>'top',renderer:()=>({draw:target=>{
    if(!lastA||bars.length<2)return;const ts=chart.timeScale(),r=ts.getVisibleLogicalRange();if(!r)return;
    const sp=Math.abs(ts.timeToCoordinate(bars[1].t)-ts.timeToCoordinate(bars[0].t))||6;
    target.useBitmapCoordinateSpace(({context:ctx,horizontalPixelRatio:hr,verticalPixelRatio:vr})=>{
      const lw=Math.max(2,Math.round(2*vr)),w=Math.max(sp*2.2,12);
      for(const x of lastA.trades){const i=barIdx(dispOf(x.t));if(i<0||i<r.from-3||i>r.to+3)continue;const p=pocOf(x.t);if(p==null)continue;
        const y=candle.priceToCoordinate(p),xc=ts.logicalToCoordinate(i);if(y==null||xc==null)continue;
        ctx.fillStyle='#ffe066';ctx.fillRect(Math.round((xc-w/2)*hr),Math.round(y*vr)-(lw>>1),Math.round(w*hr),lw)}
    })}})}]}
};
async function sigLoad(){
  if(sigBusy||!lastA)return;const sb=SB(),M=sameIv()?vpMap:sigVp,need=lastA.trades.filter(x=>x.t>=bars[0].t).map(x=>sb[leT(sb,x.t)]).filter(b=>b&&!M.has(b.t));
  if(need.length){sigBusy=true;try{await vpFetch(need.slice(-80),modeIv())}finally{sigBusy=false}}
  sigReq&&sigReq();sigCard();
}
function sigCard(){const el=$('ppoc');if(!el)return;const T=plan;const p=T&&pocOf(T.t);
  if(!T){el.textContent='—';return}if(p==null){el.textContent='계산 중…';return}
  const d=(p-T.en)/T.en*100;el.textContent=`${fmt(p)} (진입가 대비 ${d>=0?'+':''}${d.toFixed(2)}%)`}
const FEE=0.001; // 시장가(테이커 0.05%) 진입+손절 왕복
const ruleOf=()=>{const AX=`ADX${ADX_N===14&&ADX_S===14?'':'('+ADX_N+','+ADX_S+')'} ${adxMinNow()} 이상`,ML=`${maDNow()}일선`,B=+(DAY_BUF*100).toFixed(2),cs=CFG.some(c=>!c.disp&&cfgV[c.k]!==c.d)?' · 설정 바꿈':'';if(dayOn)return dayRule(AX,ML,B,cs);return `스윙 일봉 · 트릭스(${SW_N})가 시그널(${SW_G})을 위로 뚫으면 롱, 아래로 뚫으면 숏 신호 · ${SW_BAND?`신호 뒤 일봉 종가가 ${swCondTxt()}${SW_C3||SW_C4?' 중 하나면':'이면'} 신호 방향으로 진입 (신호마다 한 번)`:'신호 즉시 진입'} · ${SW_BOTH?`트릭스가 반대이고 일봉 종가도 ${SW_MA}일선 반대쪽일 때 청산 (둘 다)${SW_SX?' · 숏은 트릭스 롱 신호만 나도 청산':''}`:`트릭스 반대 신호면 청산 · 일봉 종가가 ${SW_MA}일선을 반대쪽으로 뚫으면 청산하고 다음 트릭스 신호까지 쉼`} · 1R = ${SW_MA}일선 거리와 일봉 ATR×1.5 중 큰 쪽${cs}`};
const dayRule=(AX,ML,B,cs)=>{const ss=symStrat(),e=R_E180,b=R_EBO;R_E180=e&&ss.e180;R_EBO=b&&ss.ebo;try{return dayRule0(AX,ML,B,cs)}finally{R_E180=e;R_EBO=b}};
const dayRule0=(AX,ML,B,cs)=>{const E=[R_E180&&`종가가 ${DAY_N}선을 ${B}% 넘게 돌파하면 진입${DAY_SC<100?` (${DAY_SC}점부터 선진입)`:' (선진입 끔)'}`,R_EVB&&`변동성 돌파 롱 (시가 + 어제 폭×${VB_K} 넘으면, 오전 9시부터 ${VB_WIN}시간 안)`,R_EBO&&`${BO_D}일 신고가 돌파 롱 (거래량 ${VOL_K}배${BO_MA?`, 일봉 ${BO_MA}일선 위`:''}${BO_DEV?`, ${ML}에서 위로 ${+(BO_DEV*100).toFixed(1)}% 넘게 멀면 건너뜀`:''}, 단타와 따로 · 손절 ${BO_SL}R · ${BO_X}일 저가 이탈 청산 · 증거금 단타의 ${BO_SZ}%)`].filter(Boolean);
  const F=[R_FADX&&(AX+(chopMaxNow()>0?` 또는 CHOP(${CHOP_N}) ${chopMaxNow()} 이하`:'')),maOnD&&`일봉 ${ML} 위 롱만·아래 숏만${R_FDEV&&(DAY_SIDE_L||DAY_SIDE_S||DAY_FAR_L)?` (${[DAY_SIDE_L<0&&`롱은 아래 ${+(-DAY_SIDE_L*100).toFixed(1)}% 이상도`,DAY_FAR_L>0&&`롱은 아래 ${+(DAY_FAR_L*100).toFixed(1)}% 이상도`,DAY_SIDE_S>0&&`숏은 위 ${+(DAY_SIDE_S*100).toFixed(1)}% 이상도`].filter(Boolean).join(' · ')})`:''}`,R_FDEV&&DAY_DEV>0&&`${ML}에서 ${+(DAY_DEV*100).toFixed(1)}% 넘게 멀면 건너뜀${DAY_DEV_RL>0||DAY_DEV_RS>0?` (다시 허용: ${[DAY_DEV_RL>0&&`롱 ${+(DAY_DEV_RL*100).toFixed(1)}%`,DAY_DEV_RS>0&&`숏 ${+(DAY_DEV_RS*100).toFixed(1)}%`].filter(Boolean).join(' · ')} 이상)`:''}`,R_FDI&&'DI 방향 맞을 때만',R_FTRIX&&`TRIX(${dayTrixN()}) 0 위 롱만·아래 숏만${dayTrixN()!==TRIX_N?' ('+base()+' 기본값)':''}`,R_FVOL&&`돌파 봉 거래량 20봉 평균 ${VOL_K}배 이상`,R_FS100&&`숏은 일봉 ${S100_N}일선 아래에서만`,R_E180&&SV_P>0&&`180선 숏은 일봉 변동성이 1년 중 상위 ${Math.round(100-SV_P*100)}%면 건너뜀`,R_E180&&VX_S>0&&`180선 숏은 15분 변동성 (BTC 맞춤) ${VX_S}점 미만이면 건너뜀`,R_E180&&VX_L>0&&`180선 롱은 1시간 변동성 (BTC 맞춤) ${VX_L}점 넘으면 건너뜀`].filter(Boolean);
  const X=[R_E180&&`종가가 ${DAY_N}선을 반대로 ${B}% 넘게 벗어나면 청산${R_XSTOP?'':' (고정 손절 없음)'}`,R_EVB&&`변동성 돌파는 손절 진입가 − 어제 폭×${VB_SL}${VB_MAX>0?` (최대 ${+(VB_MAX*100).toFixed(1)}%)`:''} · 다음날 오전 9시 일봉 마감 때 청산`,R_XSTOP&&R_E180&&`180선 거래 고정 손절 ${HS_K}R`,R_XHOLD&&R_E180&&`반대 DI가 진입 봉 순방향 DI를 넘기 전엔 손절 보류 (비상 ${HOLD_E}R)`,R_XHR&&R_E180&&`진입 봉 고가(숏은 저가) 돌파 뒤 되돌릴 때 DI 차이 ${HR_GAP} 미만이면 청산`,R_XAV&&R_E180&&`ADX ${AV_T} 넘고 ${AV_D} 꺾이면 최대 수익(${AV_MIN}R 이상)의 ${Math.round(AV_F*100)}%${AV_R2>0?` · ${AV_R2}R 이상 ${Math.round(AV_F2*100)}%`:''}${AV_R3>0?` · ${AV_R3}R 이상 ${Math.round(AV_F3*100)}%`:''} 지키기`,R_MADD&&`수익 ${PYR_R}R마다 ${PYR_SZ}배 추가 진입 (최대 ${PYR_MAX}번)`].filter(Boolean);
  return ['단타 15분봉',E.join(' 또는 ')||'진입 규칙 없음',...F,...X,R_E180&&'1R = 15분봉 ATR×1.5',R_EVB&&'변동성 돌파 1R = 손절 폭'].filter(Boolean).join(' · ')+cs};
const st0Of=x=>x.st0!==undefined?x.st0:x.stl?Object.values(x.stl)[0]:x.st,fSt=v=>v==null?'없음':fmt(v); // 진입 때 손절선 (스윙에서 450일선 반대쪽으로 들어갔으면 없음)
function rOf(x){const risk=x.r0||Math.abs(x.en-x.st),s=x.d==='up'?1:-1;let r=s*(x.exit-x.en)/risk-x.en*FEE/risk;
  if(x.pyr)x.adds.forEach(a=>{if(a.exit!=null)r+=a.sz*(s*(a.exit-a.en)/a.en-FEE)*x.en/risk});return r} // 단타 추가 진입(피라미딩)은 처음 1R 기준으로 더함
let lastData=null,lastAn=null;
function riskStats(a){
  const t=a.trades.filter(x=>x.res);let cum=0,peak=0,mdd=0,run=0,maxRun=0,worst=0;
  const sp=t.map(x=>(x.r0||Math.abs(x.en-x.st))/x.en*100);
  t.forEach(x=>{const r=rOf(x);cum+=r;peak=Math.max(peak,cum);mdd=Math.max(mdd,peak-cum);if(r<0){run++;maxRun=Math.max(maxRun,run)}else run=0;worst=Math.min(worst,r)});
  return{n:t.length,win:t.length?Math.round(t.filter(x=>rOf(x)>0).length/t.length*100):0,sum:cum,mdd,maxRun,worst,spMax:sp.length?Math.max(...sp):0,spAvg:sp.length?sp.reduce((a,b)=>a+b,0)/sp.length:0};
}
const fR=x=>`<span style="color:${x>=0?'var(--up)':'var(--dn)'}">${x>=0?'+':''}${x.toFixed(1)}R</span>`;
// 연도별 성적 (신호가 난 해·달 기준, 한국 시각). 연도 줄 → 월별, 월 줄 → 그달 거래 내역
let anPer=null; // 분석 기간 {from,to: 고른 기간에 든 첫 봉·마지막 봉, warm: 첫 신호가 나올 수 있는 봉, open: 아직 안 끝난 거래들(openT 복사본)}
// 진행 중인 거래: 지금 가격에 정리한다고 보고 계산한 복사본. 거래 번호(n)는 끝난 거래 뒤에 이어 붙임. 승률·낙폭·곡선에는 안 넣음
const openT=x=>{const px=lastData.now.p;return{...x,open:true,exit:px,adds:(x.adds||[]).map(a=>a.exit==null?{...a,exit:px}:a)}};
const anOpenL=()=>lastData&&anPer?anPer.open:[],trAt=n=>anList[n]||anOpenL()[n-anList.length];
let compSimple=false,anList=[],anHtml=[],monthText='',compG=new Map(),compA=new Map(),yrOpen=null,moOpen=new Set();
const fmtDT=t=>{const d=new Date(t*1000),p=n=>String(n).padStart(2,'0');return `${d.getUTCFullYear()}.${p(d.getUTCMonth()+1)}.${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`};
const fU=v=>`${v>=0?'+':'−'}${Math.abs(v).toLocaleString('en-US',{maximumFractionDigits:Math.abs(v)<10?2:0})}`;
function yearTable(a){
  anHtml=[];const OP=anOpenL(),nOf=new Map(anList.concat(OP).map((x,k)=>[x,k]));
  const iv=ivSec(modeIv()),sigT=x=>x.t+iv; // 신호는 봉이 마감될 때 확정 → 그 시각에 진입
  const Y={},add=(o,x,r,g,c)=>{o.n++;if(r>0)o.w++;o.s+=r;o.g=compSimple?o.g+g:o.g*(1+g);o.u+=c?c.pnl:0;o.t.push(x)},mk=()=>({n:0,w:0,s:0,g:1,u:0,t:[]});
  anList.forEach(x=>{const d=new Date(sigT(x)*1000),y=d.getUTCFullYear(),m=d.getUTCMonth()+1,r=rOf(x),c=compA.get(x);
    const g=compG.get(x)||0,o=Y[y]=Y[y]||Object.assign(mk(),{m:{}});add(o,x,r,g,c);add(o.m[m]=o.m[m]||mk(),x,r,g,c)});
  const y0=anPer?new Date(anPer.from*1000).getUTCFullYear():0,y1=anPer?new Date(anPer.to*1000).getUTCFullYear():-1,yAll=[...new Set([...Object.keys(Y),...Array.from({length:y1-y0+1},(_,k)=>String(y0+k))])].sort(); // 거래가 없던 해도 줄을 둬서 분석한 기간이 모두 보이게
  const opOf=y=>OP.filter(x=>new Date(sigT(x)*1000).getUTCFullYear()===+y);
  const noTr=y=>{return opOf(y).length?'끝난 거래 없음':anPer.warm!=null&&anPer.warm>=Date.UTC(+y+1,0,1)/1000?'트릭스 계산 준비 기간':'새 거래 없음'};
  const ys=Object.keys(Y).sort(),open=yrOpen||(yrOpen=new Set([ys[ys.length-1]])),money=compA.size&&compA.values().next().value.seed>0;
  const tab=$('btTab'),pct=o=>Math.round(o.w/o.n*100)+'%',gP=o=>{const v=(o.g-1)*100;return `${v>=0?'+':''}${Math.abs(v)>=100?Math.round(v).toLocaleString('en-US'):v.toFixed(1)}%`};
  const col=v=>v>=0?'var(--up)':'var(--dn)',fP=o=>(money?`<td><span style="color:${col(o.u)}">${fU(o.u)}</span></td>`:'')+`<td class="pc"><span style="color:${col(o.g-1)}">${gP(o)}</span></td>`,nC=money?6:5;
  const tr1=x=>{const r=rOf(x),c=compA.get(x)||{},up=x.d==='up',st0=st0Of(x),why=x.open?(c.liq?'청산가를 넘음':'진행 중'):c.liq?'청산':x.res+(x.why?' ('+x.why+')':''),E=eInfo(x,iv),eL=x.open?'지금':'종료',eT=x.open?fmtDT(lastData.now.t):x.xt!=null?fmtDT(x.xt+iv):'';
    return {html:`<b style="color:${up?'var(--up)':'var(--dn)'}">${up?'롱':'숏'}</b> ${fmtDT(sigT(x))}${E?' '+E.tag:''} <span style="float:right">${fR(r)}${money&&c.pnl!=null?` · <span style="color:${col(c.pnl)}">${fU(c.pnl)} USDT</span>`:''}</span>`
      +(E?E.lines.map(l=>'<br>'+l).join(''):'')+`<br><small>진입 ${fmt(x.en)} · 손절 ${fSt(st0)}${Math.abs(x.st-st0)>1e-12?` → ${x.open?'지금':'종료 때'} ${fSt(x.st)}`:''}${c.liqP?` · 청산가 ${fmt(c.liqP)}`:''}</small>`
      +`<br><small>${eL} ${fmt(x.exit)} · ${eT} · ${why}${money&&c.pos?` · 진입 금액 ${Math.round(c.pos).toLocaleString('en-US')} USDT`:''}</small>`,
      text:`  ${up?'롱':'숏'} ${fmtDT(sigT(x))}${E?' ('+E.text+')':''} | 진입 ${fmt(x.en)} | 손절 ${fSt(st0)}${Math.abs(x.st-st0)>1e-12?'→'+fSt(x.st):''}${c.liqP?' | 청산가 '+fmt(c.liqP):''} | ${eL} ${fmt(x.exit)} ${eT} ${why} | ${r>=0?'+':''}${r.toFixed(2)}R${money&&c.pnl!=null?' | '+fU(c.pnl)+' USDT':''}${money&&c.pos?' | 진입 금액 '+Math.round(c.pos).toLocaleString('en-US')+' USDT':''}`}};
  let html=`<thead><tr><th>연도·월</th><th>거래</th><th>승률</th><th>누적</th>${money?'<th>수익<br><small>USDT</small></th>':''}<th class="pc">${compSimple?'단리<br><small>시드 대비</small>':'복리<br><small>수익률</small>'}</th></tr></thead><tbody>`;monthText='';
  OP.forEach(x=>{const z=tr1(x);anHtml[nOf.get(x)]=z.html;x.txt=z.text});
  // 그해 신호 중 아직 안 끝난 거래: 연도 줄 바로 아래에 지금 값으로 (연도 합계에는 안 들어감)
  const opRow=y=>opOf(y).forEach(x=>{const c=compA.get(x)||{},g=(compG.get(x)||0)*100,up=x.d==='up';
    html+=`<tr class="op" data-n="${nOf.get(x)}" tabindex="0" role="button"><td><b style="color:${up?'var(--up)':'var(--dn)'}">${up?'롱':'숏'}</b> 진행 중<br><small>${fmtDT(sigT(x)).slice(0,10)}</small></td><td>1회</td><td>—</td><td>${fR(rOf(x))}</td>${money?`<td><span style="color:${col(c.pnl||0)}">${fU(c.pnl||0)}</span></td>`:''}<td class="pc"><span style="color:${col(g)}">${g>=0?'+':''}${g.toFixed(1)}%</span></td></tr>`;
    monthText+='\n'+x.txt+' | 합계에는 안 들어감'});
  yAll.forEach(y=>{if(!Y[y]){const v=noTr(y);html+=`<tr class="yr0"><td>${y}</td><td colspan="${nC-1}"><small>${v}</small></td></tr>`;monthText+=`\n${y}년 | ${v}`;opRow(y);return}
    const o=Y[y],ms=Object.keys(o.m).map(Number),rs=ms.map(m=>o.m[m].s),pos=rs.filter(r=>r>0).length;
    const best=rs.length?Math.max(...rs):0,worst=rs.length?Math.min(...rs):0;
    html+=`<tr class="yr" data-y="${y}" tabindex="0" role="button" aria-expanded="false"><td><span class="tw">▸</span> ${y}<br><small>플러스 달 ${pos}/${ms.length}</small></td><td>${o.n}회</td><td>${pct(o)}</td><td>${fR(o.s)}</td>${fP(o)}</tr>`;
    monthText+=`\n${y}년${money?' | '+fU(o.u)+' USDT':''}`;opRow(y);
    for(let m=1;m<=12;m++){const q=o.m[m],k=y+'-'+m;
      const cls=q&&ms.length>1&&(q.s===best&&best>0||q.s===worst&&worst<0)?' class="best"':'';
      if(!q){html+=`<tr class="mo" data-y="${y}" hidden><td>${m}월</td><td colspan="${nC-1}"><small>거래 없음</small></td></tr>`;monthText+=`\n${m}월 | 거래 없음`;continue}
      html+=`<tr class="mo" data-y="${y}" data-k="${k}" tabindex="0" role="button" aria-expanded="false" hidden><td><span class="tw">▸</span> ${m}월</td><td>${q.n}회</td><td>${pct(q)}</td><td${cls}>${fR(q.s)}</td>${fP(q)}</tr>`;
      monthText+=`\n${m}월 | ${q.n}회 | ${pct(q)} | ${q.s>=0?'+':''}${q.s.toFixed(1)}R | ${gP(q)}${money?' | '+fU(q.u)+' USDT':''}`;
      q.t.forEach(x=>{const z=tr1(x),n=nOf.get(x);anHtml[n]=z.html;html+=`<tr class="td" data-n="${n}" data-y="${y}" data-k="${k}" hidden><td colspan="${nC}">${z.html}</td></tr>`;monthText+='\n'+z.text})}});
  tab.innerHTML=html+'</tbody>';tab.hidden=false;
  const setM=(k,on,y)=>{on?moOpen.add(k):moOpen.delete(k);tab.querySelectorAll(`tr.td[data-k="${k}"]`).forEach(r=>r.hidden=!on);const h=tab.querySelector(`tr.mo[data-k="${k}"]`);if(h){h.setAttribute('aria-expanded',on);h.querySelector('.tw').textContent=on?'▾':'▸'}};
  const set=(y,on)=>{on?open.add(y):open.delete(y);tab.querySelectorAll(`tr.mo[data-y="${y}"]`).forEach(r=>{r.hidden=!on;if(r.dataset.k)setM(r.dataset.k,on&&moOpen.has(r.dataset.k))});const h=tab.querySelector(`tr.yr[data-y="${y}"]`);h.setAttribute('aria-expanded',on);h.querySelector('.tw').textContent=on?'▾':'▸'};
  ys.forEach(y=>set(y,open.has(y)));
  tab.onclick=e=>{const tdr=e.target.closest('tr.td,tr.op');if(tdr){trOpen(+tdr.dataset.n);return}const h=e.target.closest('tr.yr');if(h){set(h.dataset.y,h.getAttribute('aria-expanded')!=='true');return}
    const mo=e.target.closest('tr.mo[data-k]');if(mo)setM(mo.dataset.k,mo.getAttribute('aria-expanded')!=='true')};
  tab.onkeydown=e=>{if((e.key==='Enter'||e.key===' ')&&e.target.matches('tr.yr,tr.op,tr.mo[data-k]')){e.preventDefault();e.target.click()}};
  $('btAll').hidden=false;$('btAll').textContent=open.size===ys.length?'월별 모두 접기':'월별 모두 펼치기';
  $('btAll').onclick=()=>{const on=$('btAll').textContent.includes('펼치기');ys.forEach(y=>set(y,on));$('btAll').textContent=on?'월별 모두 접기':'월별 모두 펼치기'};
}
function tableText(id,raw){return [...document.querySelectorAll(raw?'#'+id:'#'+id+' tr')].map(r=>[...r.cells].map(c=>c.innerText.replace(/\s+/g,' ').trim()).join(' | ')).join('\n')}
function summaryText(){
  const d=lastData&&lastData['4h'],from=d&&d.length?fmtD(d[0].t):'—';
  return `[${base()} ${dayOn?'15분봉 단타':'일봉 스윙'} 과거 데이터 분석 ${new Date().toLocaleString('ko-KR')}]\n적용 규칙: ${ruleOf()}\n기간: ${from}부터 ${d?d.length:0}봉 · 수수료 왕복 ${FEE*100}% 반영\n\n## 전체 성적\n${tableText('rkTab')}${vfText?'\n'+vfText:''}\n\n## 수익금 결과 (시드 ${compSimple?'단리':'복리'} · 시작 시드 ${$('compSeed').value} USDT · ${$('compMode').value==='size'?'진입 비율 '+$('compSize').value+'%':'1회 위험 '+$('compPct').value+'%'} · 레버리지 ${$('compLev').value}배 · 분석 기간 ${$('compPer').selectedOptions[0].textContent} · ${$('perInfo').textContent})\n${$('compInfo').textContent}\n${tableText('compTab')}\n\n## 연도별\n${tableText('btTab tr:not(.mo):not(.td)',1).replace(/[▸▾] /g,'')}\n\n## 월별 (신호가 난 달 기준·한국 시각, 거래 | 승률 | 누적 | 수익률 | 수익금, 아래 줄은 그달 거래: 방향 신호 시각 | 진입 | 손절 | 청산가 | 종료가 종료 시각 사유 | R | 수익금 | 진입 금액)${monthText}`;
}
function saveData(){
  if(!lastData)return;
  const out={source:'Binance '+(market==='futures'?'USDⓈ-M futures ':'spot ')+symbol+' klines',symbol,market,saved:new Date().toISOString(),columns:['openTimeUTCms','open','high','low','close','volume'],fee:FEE,rule:ruleOf(),summary:summaryText(),klines:{}};
  out.klines[dayOn?'15m':'1d']=(lastData['4h']||[]).map(b=>[(b.t-KST)*1000,b.o,b.h,b.l,b.c,b.v]);if(dayOn)out.klines['1d']=daily.map(b=>[(b.t-KST)*1000,b.o,b.h,b.l,b.c,b.v]);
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
// 수익금 결과: 거래 순서대로. 복리는 매번 '지금 계좌' 기준, 단리는 매번 '시작 시드' 기준으로 물량을 정함
// 분석 설정 상자(분석 버튼 위): 분석 전에도 고른 값에 맞게 보이고 저장됨
function compUi(){
  const mode=$('compMode').value,per=$('compPer').value,simple=$('compKind').value==='simple';
  $('compSizeL').hidden=mode!=='size';$('compPctL').hidden=mode==='size';$('compRange').hidden=per!=='cus';
  document.querySelectorAll('#perBox .cbase').forEach(e=>{e.textContent=simple?'시작 시드':'지금 계좌'});
  try{lsSet('btcCompMode',mode);lsSet('btcCompSize',$('compSize').value);lsSet('btcCompSeed',$('compSeed').value);lsSet('btcCompLev',$('compLev').value);lsSet('btcCompPer',per);lsSet('btcCompFrom',$('compFrom').value);lsSet('btcCompTo',$('compTo').value);lsSet('btcCompKind',$('compKind').value)}catch(e){}
  if(!lastData||!lastData.a)$('perInfo').textContent='분석을 누르면 이 기간의 거래 수가 여기 나와요.';
}
function compTable(){
  compUi();if(!lastData||!lastData.a)return;
  const p=Math.max(0,parseFloat(String($('compPct').value).replace(/,/g,''))||0),seed=parseFloat(String($('compSeed').value).replace(/,/g,''))||0,L=Math.max(1,parseFloat(String($('compLev').value).replace(/,/g,''))||1);
  const mode=$('compMode').value,q=Math.max(0,parseFloat(String($('compSize').value).replace(/,/g,''))||0);
  const per=$('compPer').value,now=Date.now()/1000+KST,y0=Date.UTC(new Date(now*1000).getUTCFullYear(),0,1)/1000,dt=v=>{const d=Date.parse(v+'T00:00:00Z');return isFinite(d)?d/1000:null}; // 봉 시각은 한국 시각으로 맞춰 둔 값
  const pFrom=per==='1y'?now-365*86400:per==='ytd'?y0:per==='y25'?Date.UTC(2025,0,1)/1000:per==='cus'?dt($('compFrom').value):null,pTo=per==='cus'&&dt($('compTo').value)!=null?dt($('compTo').value)+86400:null;
  const inPer=x=>(pFrom==null||x.t>=pFrom)&&(pTo==null||x.t<pTo);
  const f=x=>x.toLocaleString('en-US',{maximumFractionDigits:0}),all=lastData.a.trades.filter(x=>x.res),t=all.filter(inPer); // 분석 기간: 신호가 난 때 기준(한국 시각 날짜). 페이지 전체가 이 거래만 씀
  const D=lastData['4h'],i0=pFrom==null?0:leT(D,pFrom-1)+1,i1=pTo==null?D.length-1:leT(D,pTo-1); // 거래가 있던 날이 아니라 실제로 분석한 봉의 처음~끝
  const sw=lastData.a.sw;
  anPer=i0<=i1&&D[i0]?{from:D[i0].t,to:D[i1].t,warm:sw?(D[SW_C3||SW_C4?SW_I0:SW_MA-1]||{t:Infinity}).t:null,open:lastData.a.trades.filter(x=>!x.res&&inPer(x)).map(openT)}:null;
  anList=t;compSimple=$('compKind').value==='simple';
  compG=new Map();compA=new Map();const liqD=1/L-0.005;let eq=1,peak=1,mdd=0,mddA=0,nLiq=0,nCut=0,marMax=0,lsMin=1e9,lsMax=0,lsSum=0;
  const OP=anOpenL(),seq=OP.length?t.concat(OP).sort((a,b)=>a.t-b.t):t;let opG=0; // 진행 중 거래도 들어간 때의 계좌로 물량을 정함
  seq.forEach(x=>{const sp=(x.r0||Math.abs(x.en-x.st))/x.en;let rf=p/100; // 단리: 물량을 매번 시작 시드 기준으로 정함 (번 돈은 다시 넣지 않음)
    const kz=x.k==='bo'?BO_SZ/100:1; // 신고가 돌파 롱은 단타 거래 증거금의 BO_SZ%
    if(compSimple&&eq<=0){compG.set(x,0);compA.set(x,{seed,after:0,pnl:0,pos:0,liq:false,liqP:null});return}if(mode==='size')rf=L*q/100*sp*kz; // 진입 비율: 물량 = 계좌×레버리지×q%, 손절 때 잃는 돈 = 물량×손절 폭
    else{rf*=kz;if(rf/sp>L){rf=L*sp;if(!x.open)nCut++}} // 손절 비율: 물량 = 위험 ÷ 손절 폭, 계좌×레버리지까지만
    const pos=rf/sp,mv=(x.d==='up'?1:-1)*(x.exit-x.en)/x.en;if(!x.open){lsMin=Math.min(lsMin,rf);lsMax=Math.max(lsMax,rf);lsSum+=rf;marMax=Math.max(marMax,pos/L)}
    const g=L>1&&mv<=-liqD?(x.open||nLiq++,-pos/L):rf*rOf(x); // 청산가까지 밀렸으면 증거금 전부 잃음
    const base=compSimple?1:eq,gg=compSimple?Math.max(-eq,g):Math.max(-1,g),aft=compSimple?eq+gg:eq*(1+gg);
    compG.set(x,gg);compA.set(x,{seed,after:aft,pnl:seed*base*gg,pos:seed*base*pos,liq:L>1&&mv<=-liqD,liqP:L>1?x.en*(x.d==='up'?1-liqD:1+liqD):null});if(x.open){opG+=base*gg;return}eq=aft;peak=Math.max(peak,eq);mdd=Math.max(mdd,1-eq/peak);mddA=Math.max(mddA,peak-eq)});
  const gain=(eq-1)*100,gP=`${gain>=0?'+':'−'}${Math.abs(gain).toFixed(1)}%`;
  $('compTab').innerHTML=`<thead><tr><th>최종 금액</th><th>총 수익</th><th>최대 낙폭</th><th>청산</th></tr></thead><tbody><tr><td style="color:${eq>=1?'var(--up)':'var(--dn)'}">${seed?f(seed*eq)+' USDT<br><small>':''}${eq.toFixed(2)}배${seed?'</small>':''}</td><td style="color:${eq>=1?'var(--up)':'var(--dn)'}">${seed?fU(seed*(eq-1))+' USDT<br><small>'+gP+'</small>':gP}</td><td style="color:var(--dn)">−${(mdd*100).toFixed(1)}%${seed?`<br><small>−${f(seed*mddA)} USDT</small>`:''}</td><td style="color:${nLiq?'var(--dn)':''}">${nLiq}회</td></tr>${OP.length?opSum(eq+opG,seed,f):''}</tbody>`;
  rkDraw();vfDraw();yearTable(lastData.a);opDraw();anCharts();
  const pc=x=>(x*100).toFixed(x<0.1?2:1)+'%';
  const perLab=$('compPer').selectedOptions[0].textContent;
  const nOp=anPer?anPer.open.length:0;
  $('perInfo').textContent=anPer?`${fmtD(anPer.from)} ~ ${fmtD(anPer.to)} · 끝난 거래 ${t.length}회${nOp?` · 진행 중 ${nOp}회 (${fS(anPer.open.reduce((s,x)=>s+rOf(x),0),1,'R')})`:''}`:'고른 기간에 데이터가 없어요';
  document.querySelectorAll('#rk .cfgsec').forEach(w=>{const b=w.querySelector('.cfgsech b'),sm=w.querySelector('.cfgsech small');if(!b||!sm)return;const v=b.textContent==='진행 중인 거래'?'지금 가격 기준':b.textContent==='수익금 결과'?(compSimple?'단리':'복리'):perLab;sm.hidden=false;sm.textContent=v});
  $('compInfo').textContent=`${compSimple?'단리: 매번 시작 시드 '+(seed?f(seed)+' USDT':'')+' 기준으로 들어가요 · ':''}${L}배 기준 · 증거금은 계좌의 ${mode==='size'?pc(marMax):'최대 '+Math.round(marMax*100)+'%'}${mode==='size'&&t.length?` · 한 번 손절될 때 잃는 돈은 계좌의 ${pc(lsMin)}~${pc(lsMax)} (평균 ${pc(lsSum/t.length)})`:''}${nCut?` · 레버리지가 모자라 물량을 줄인 거래 ${nCut}회`:''}${nLiq?` · 청산 거래 ${nLiq}회 (레버리지를 낮추면 줄어요)`:''}`;
}
// 수익금 결과의 둘째 줄: 진행 중 거래를 지금 가격에 정리한다고 볼 때
const opSum=(e,seed,f)=>{const c=e>=1?'var(--up)':'var(--dn)',g=(e-1)*100,gp=`${g>=0?'+':'−'}${Math.abs(g).toFixed(1)}%`;return `<tr><td style="color:${c}"><small>진행 중 포함</small><br>${seed?f(seed*e)+' USDT<br><small>':''}${e.toFixed(2)}배${seed?'</small>':''}</td><td style="color:${c}">${seed?fU(seed*(e-1))+' USDT<br><small>'+gp+'</small>':gp}</td><td>—</td><td>—</td></tr>`};
const opRows=()=>{const iv=ivSec(modeIv()),$$=money();return anOpenL().map((x,k)=>{const c=compA.get(x)||{},up=x.d==='up',mv=(up?1:-1)*(x.exit-x.en)/x.en*100,h=(lastData.now.t-x.t-iv)/3600;
  return `<button class="wlrow" type="button" data-n="${anList.length+k}"><b style="color:${up?'var(--up)':'var(--dn)'}">${up?'롱':'숏'}</b> ${fmtDT(x.t+iv)} <span class="etag">진행 중</span> <span class="r">${fR(rOf(x))}${$$&&c.pnl!=null?` · <span style="color:${c.pnl>=0?'var(--up)':'var(--dn)'}">${fU(c.pnl)}</span>`:''}</span><br><small>진입 ${fmt(x.en)} · 지금 ${fmt(x.exit)} (${fS(mv,2,'%')}) · 손절 ${fSt(x.st)}${c.liqP?` · 청산가 ${fmt(c.liqP)}`:''} · 보유 ${fH(Math.max(0,h))}</small></button>`}).join('')};
function opDraw(){const el=$('opList');if(!el)return;const n=anOpenL().length;el.innerHTML=opRows();(el.closest('.cfgsec')||el).hidden=!n;
  $('opNote').textContent=n?`${fmtDT(lastData.now.t)} 가격에 지금 정리한다고 본 값이에요 (수수료 포함). 승률·누적·낙폭·곡선은 끝난 거래만으로 계산해요.`:''}
function riskTable(){
  if(!lastData||!lastData.a)return;
  $('rk').hidden=false;anTabs(true);compTable();optDraw();
}
function rkDraw(){ // 전체 성적: 분석 기간의 거래만
  const k=riskStats({trades:anList});
  $('rkTab').innerHTML=`<thead><tr><th>거래</th><th>승률</th><th>누적</th><th>1회 손절 폭<br><small>평균 / 최대</small></th><th>최장 연속 손절</th><th>최대 낙폭</th></tr></thead><tbody><tr><td>${k.n}회</td><td>${k.win}%</td><td>${fR(k.sum)}</td><td>${k.spAvg.toFixed(1)}% / ${k.spMax.toFixed(1)}%</td><td>${k.maxRun}회</td><td style="color:var(--dn)">−${k.mdd.toFixed(1)}R</td></tr></tbody>`;
}
// ── 매매주의: 과거 성적이 충분히 확인됐는지. 아래 기준에 하나라도 걸리면 이유를 돌려줌 (빈 목록 = 기준 통과) ──
// ① 끝난 거래 30회 미만 ② 합계가 손실 ③ 거래를 시간순으로 반씩 나눴을 때 한쪽이라도 손실 ④ 가장 큰 이익 3번을 빼면 손실
const VF_MIN=30,VF_TOP=3;
function vfWhy(T){const t=T.slice().sort((a,b)=>a.t-b.t),r=t.map(rOf),n=r.length,sum=a=>a.reduce((s,v)=>s+v,0),R=sum(r),o=[],f=v=>fS(v,1,'R');
  if(n<VF_MIN)o.push(n?`거래가 ${n}회뿐이에요 (${VF_MIN}회 미만)`:'끝난 거래가 없어요');
  if(!n)return o;
  if(R<=0){o.push(`모두 더하면 손실이에요 (${f(R)})`);return o}
  if(n<10)return o; // 너무 적으면 나눠 보는 게 뜻이 없음
  const h=n>>1,A=sum(r.slice(0,h)),B=R-A;if(A<=0||B<=0)o.push(`앞 절반과 뒤 절반 결과가 달라요 (${fmtD(t[h].t)} 전 ${f(A)}, 뒤 ${f(B)})`);
  const top=R-sum(r.slice().sort((a,b)=>b-a).slice(0,VF_TOP));if(top<=0)o.push(`큰 이익 ${VF_TOP}번을 빼면 손실이에요 (${f(top)})`);
  return o}
const vfTag='<span class="etag vftag">⚠ 매매주의</span>';
// 진입 종류·방향별로 나눈 성적 (신호 과거 성적과 같은 나누기)
function vfItems(T,day=dayOn){const g=new Map();T.forEach(x=>{const k=ssKind(x,day)+'|'+x.d;if(!g.has(k))g.set(k,[]);g.get(k).push(x)});
  const O=['sw','full','early','bo','vb'];return[...g].map(([k,a])=>{const[c,d]=k.split('|'),r=a.map(rOf);return{c,d,name:`${ssName(c)} ${d==='up'?'롱':'숏'}`,n:a.length,win:ssPct(r.filter(v=>v>0).length,a.length),R:r.reduce((s,v)=>s+v,0),why:vfWhy(a)}})
    .sort((p,q)=>O.indexOf(p.c)-O.indexOf(q.c)||(p.d==='up'?-1:1))}
// 차트 화면의 작은 표시: 저장해 둔 전체 기간 성적(sigStat)으로 판단. 봉을 안 가리게 가격 옆(전체 화면에선 도구 줄)에 두고, 누르면 이유가 열림
const vfPack=(T,day)=>{const t=T.filter(x=>x.res&&x.exit!=null);return{all:vfWhy(t),it:Object.fromEntries(vfItems(t,day).filter(x=>x.why.length).map(x=>[x.c+'|'+x.d,x.why]))}};
let vfTm=0,vfTmK='';
function vfChip(){const c=$('vfChip'),i=$('vfIco'),box=$('vfBox');if(!c)return;const k=ssK(symbol,dayOn),S=sigStat[k],V=S&&S.vf&&S.sig===ssSig(symbol,dayOn)?S.vf:null;
  if(box.dataset.k!==k){box.dataset.k=k;box.hidden=true}
  // 5초 넘게 보고 있는 차트는 전체 기간 성적을 뒤에서 준비 (데이터 절약 모드면 안 받음)
  if(vfTmK!==k&&ssStale(symbol,dayOn)&&!(navigator.connection&&navigator.connection.saveData)){vfTmK=k;clearTimeout(vfTm);const s=symbol,d=dayOn;vfTm=setTimeout(()=>{vfTmK='';if(s===symbol&&d===dayOn)ssQueue(s,d)},5000)}
  const nm=q=>{const[a,d]=q.split('|');return `${ssName(a)} ${d==='up'?'롱':'숏'}`},T=lastA&&lastA.cur,cur=V&&T&&!T.res?ssKind(T,dayOn)+'|'+T.d:'',ks=V?Object.keys(V.it):[],now=!!cur&&!!V.it[cur],md=`${base()} ${dayOn?'단타':'스윙'}`;
  const bad=V&&(V.all.length||now),t=!V?'성적 확인 전':bad?'⚠ 매매주의':ks.length?'⚠ 일부 주의':'';
  c.hidden=!t;c.textContent=t;c.classList.toggle('wait',!V);i.hidden=!V||!t;if(!t)box.hidden=true;
  const li=a=>`<ul>${a.map(x=>`<li>${x}</li>`).join('')}</ul>`;
  box.innerHTML=!V?`<b>${md} · 성적 확인 전</b><p>과거 전체 기간 성적을 아직 계산하지 않았어요. 계산이 끝나면 표시가 바뀌어요. 바로 보려면 데이터 분석을 눌러 주세요.</p>`
    :V.all.length?`<b>⚠ ${md} · 검증되지 않은 성적이에요</b>${li(V.all)}<p>이 신호만 믿고 실제 돈으로 들어가지 마세요.</p>`
    :now?`<b>⚠ 지금 신호(${nm(cur)})는 검증되지 않았어요</b>${li(V.it[cur])}<p>이 신호만 믿고 실제 돈으로 들어가지 마세요.</p>`
    :ks.length?`<b>⚠ ${md} · 이 진입은 검증되지 않았어요</b>${li(ks.map(q=>`${nm(q)}: ${V.it[q].join(' · ')}`))}`:''}
function vfTap(){const b=$('vfBox');b.hidden=!b.hidden}
let vfText='';
function vfDraw(){const W=vfWhy(anList),I=vfItems(anList),bad=I.filter(x=>x.why.length),el=$('anWarn'),part=!W.length&&bad.length;
  el.hidden=!W.length&&!bad.length;el.classList.toggle('part',!!part);
  const pn=$('compPer').value!=='all'?' 지금은 고른 기간의 거래만 본 결과예요.':'',names=bad.map(x=>x.name).join(', ');
  el.innerHTML=W.length?`<b>⚠ 매매주의 · 검증되지 않은 성적이에요</b><ul>${W.map(s=>`<li>${s}</li>`).join('')}</ul><p>이 승률과 수익만 믿고 실제 돈으로 들어가지 마세요.${pn}</p>`
    :part?`<b>⚠ 매매주의 · 검증되지 않은 진입이 섞여 있어요</b><p>${names}. 이유는 성적 탭의 진입 종류별 성적에 있어요.${pn}</p>`:'';
  $('vfTab').innerHTML=`<thead><tr><th>진입</th><th>거래</th><th>승률</th><th>누적</th></tr></thead><tbody>${I.map(x=>`<tr><td>${x.name}${x.why.length?' '+vfTag:''}${x.why.map(s=>`<br><small>${s}</small>`).join('')}</td><td>${x.n}회</td><td>${x.win}%</td><td>${fR(x.R)}</td></tr>`).join('')||'<tr><td colspan="4">끝난 거래 없음</td></tr>'}</tbody>`;
  vfText=W.length?`매매주의 (검증되지 않은 성적): ${W.join(' · ')}`:'';
  if(bad.length)vfText+=(vfText?'\n':'')+'매매주의 진입: '+bad.map(x=>`${x.name} (${x.why.join(' · ')})`).join(' / ')}
const fmtD=t=>{const d=new Date(t*1000);return `${d.getUTCFullYear()}.${String(d.getUTCMonth()+1).padStart(2,'0')}.${String(d.getUTCDate()).padStart(2,'0')}`};
// 분석 페이지: 차트 페이지와 따로 열리는 전체 화면. 자산 곡선 · 월별 수익 · 거래별 캔들 차트
let anEqC=null,anEqS=null,anDdS=null,anMoC=null,anMoS=null,trC=null,trCur=-1;
const AN_OPT=()=>({...CH_OPT,autoSize:true,localization:{locale:'ko-KR',timeFormatter:t=>koTime(t,true)},rightPriceScale:{borderColor:'#2b3139'},timeScale:{borderColor:'#2b3139',timeVisible:true,tickMarkFormatter:koTick},crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true}});
function anOpen(on,fromPop){const pg=$('anPage'),was=!pg.hidden;pg.hidden=!on;document.body.classList.toggle('setOn',on||!$('setPage').hidden||!$('symPage').hidden);
  if(on&&!was){pg.scrollTop=0;anSub();stDraw();ovPush('an',()=>anOpen(false,true));requestAnimationFrame(anCharts)}
  if(!on&&was){if(!$('trPage').hidden)trOpen(-1);if(!fromPop)ovPop('an')}navUi()}
function anSub(){const el=$('anSub');if(el)el.textContent=`${base()} · ${dayOn?'단타 15분봉':'스윙 일봉'} · ${ruleOf()}`}
// 규칙·필터가 바뀌면 지난 분석 결과는 지금 설정과 맞지 않으니 지우고, 버튼을 다시 누르라고 알림 (분석은 버튼으로만)
function btStale(){if(!lastData)return;lastData=null;anList=[];['btTab','btAll','rk','save','anWarn'].forEach(id=>$(id).hidden=true);anTabs();anClear();compUi();
  $('btMsg').textContent='규칙 설정이 바뀌었어요. 과거 데이터 분석을 눌러 다시 계산해 주세요.';$('btRun').textContent='과거 데이터 분석'}
function anClear(){[anEqS,anDdS,anMoS].forEach(x=>x&&x.setData([]));if(!$('trPage').hidden)trOpen(-1)}
function anCharts(){
  if($('anPage').hidden||!lastData||!lastData.a||!window.LightweightCharts)return;anSub();
  const iv=ivSec(modeIv()),t=anList,first=compA.size?compA.values().next().value:null,seed=first?first.seed:0,money=seed>0;
  if(!anEqC){anEqC=LightweightCharts.createChart($('anEq'),AN_OPT());
    anEqS=anEqC.addAreaSeries({lineColor:'#fcd535',topColor:'rgba(252,213,53,.25)',bottomColor:'rgba(252,213,53,0)',lineWidth:2,priceLineVisible:false,priceFormat:{type:'custom',formatter:v=>Math.round(v).toLocaleString('en-US')}});
    anDdS=anEqC.addHistogramSeries({priceScaleId:'dd',color:'rgba(246,70,93,.55)',priceLineVisible:false,lastValueVisible:false,priceFormat:{type:'custom',formatter:v=>v.toFixed(1)+'%'}});
    anEqC.priceScale('dd').applyOptions({scaleMargins:{top:0.78,bottom:0}});
    anMoC=LightweightCharts.createChart($('anMo'),{...AN_OPT(),localization:{locale:'ko-KR',timeFormatter:t=>{const d=new Date(t*1000);return `${d.getUTCFullYear()}년 ${d.getUTCMonth()+1}월`}},timeScale:{borderColor:'#2b3139',tickMarkFormatter:koTick}});
    anMoS=anMoC.addHistogramSeries({priceLineVisible:false,lastValueVisible:false,priceFormat:{type:'custom',formatter:v=>money?Math.round(v).toLocaleString('en-US'):v.toFixed(1)+'%'}})}
  anEqS.applyOptions({priceFormat:{type:'custom',formatter:v=>money?Math.round(v).toLocaleString('en-US'):v.toFixed(2)+'배'}});
  anMoS.applyOptions({priceFormat:{type:'custom',formatter:v=>money?Math.round(v).toLocaleString('en-US'):v.toFixed(1)+'%'}});
  const eq=[],dd=[],M=new Map();let last=0,peak=1;
  if(t.length){const t0=anPer?Math.min(anPer.from,t[0].t):t[0].t;eq.push({time:t0,value:money?seed:1});dd.push({time:t0,value:0});last=t0}
  // 차트는 점 개수만큼 같은 간격으로 그려서, 거래가 드문 스윙은 달마다 그대로인 점을 채워야 기간이 제 길이로 보임
  const mons=[];if(anPer){const a=new Date(anPer.from*1000);for(let y=a.getUTCFullYear(),m=a.getUTCMonth();;m++){const k=Date.UTC(y,m,1)/1000;if(k>anPer.to)break;mons.push(k)}}
  const fill=to=>{if(dayOn||!eq.length)return;const v=eq[eq.length-1].value,q=dd[dd.length-1].value;mons.forEach(k=>{if(k>last&&k<to){eq.push({time:k,value:v});dd.push({time:k,value:q});last=k}})};
  t.forEach(x=>{const c=compA.get(x);if(!c)return;let tm=(x.xt!=null?x.xt:x.t)+iv;fill(tm);if(tm<=last)tm=last+1;last=tm;peak=Math.max(peak,c.after);
    eq.push({time:tm,value:money?seed*c.after:c.after});dd.push({time:tm,value:-(1-c.after/peak)*100});
    const d=new Date((x.t+iv)*1000),k=Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)/1000,o=M.get(k)||{u:0,g:1};o.u+=c.pnl;const gx=compG.get(x)||0;o.g=compSimple?o.g+gx:o.g*(1+gx);M.set(k,o)});
  if(anPer)fill(anPer.to+iv);if(eq.length&&anPer&&anPer.to+iv>last){eq.push({time:anPer.to+iv,value:eq[eq.length-1].value});dd.push({time:anPer.to+iv,value:dd[dd.length-1].value})} // 분석 기간 끝까지 이어 그림
  anEqS.setData(eq);anDdS.setData(dd);
  if(t.length)mons.forEach(k=>{if(!M.has(k))M.set(k,{u:0,g:1})}); // 거래 없는 달도 자리를 둠
  anMoS.setData([...M.keys()].sort((a,b)=>a-b).map(k=>{const o=M.get(k),v=money?o.u:(o.g-1)*100;return{time:k,value:v,color:v>=0?'#0ecb81':'#f6465d'}}));
  anEqC.timeScale().fitContent();anMoC.timeScale().fitContent();wlDraw();trendDraw();
}
// 이전/다음 거래: 거래 목록의 이익·손실 탭에서 열었으면 그 탭 안에서(정렬 순서 그대로), 아니면 전체를 시간순으로
let trSeq=null,trLab='';
function trStep(d){const s=trSeq||anList.map((_,k)=>k),p=s.indexOf(trCur);if(p>=0&&s[p+d]!=null)trOpen(s[p+d],true)}
function trOpen(n,keep,seq,lab){const pg=$('trPage'),was=!pg.hidden;
  if(n<0||!trAt(n)){if(was){pg.hidden=true;ovPop('tr')}trCur=-1;return}
  if(!keep){trSeq=seq||null;trLab=lab||''}
  trCur=n;const x=trAt(n);pg.hidden=false;if(!was){ovPush('tr',()=>{pg.hidden=true;trCur=-1});pg.scrollTop=0}
  const S=trSeq||anList.map((_,k)=>k),p=S.indexOf(n);
  $('trTitle').textContent=x.open?'진행 중인 거래':trSeq?`${trLab} ${p+1} / ${S.length}`:`${n+1}번째 거래 / ${anList.length}`;$('trInfo').innerHTML=(anHtml[n]||'')+stopHtml(x,ivSec(modeIv()));$('trPrev').disabled=p<=0;$('trNext').disabled=p<0||p>=S.length-1;
  $('trPrev').textContent=`‹ 이전${trLab?' '+trLab:' 거래'}`;$('trNext').textContent=`다음${trLab?' '+trLab:' 거래'} ›`;trAnalysis(n);
  requestAnimationFrame(()=>trDraw(x));
}
function trDraw(x){
  const B=lastData&&lastData['4h'];if(!B||!B.length)return;
  const find=t=>{let lo=0,hi=B.length-1;while(lo<hi){const m=(lo+hi)>>1;if(B[m].t<t)lo=m+1;else hi=m}return lo};
  const i=find(x.t),xi=x.open?B.length-1:x.xt!=null?find(x.xt):Math.min(B.length-1,i+1),from=Math.max(0,i-60),to=Math.min(B.length-1,xi+30);
  if(trC){trC.remove();trC=null}
  trC=LightweightCharts.createChart($('trChart'),AN_OPT());
  const cs=trC.addCandlestickSeries({upColor:'#0ecb81',downColor:'#f6465d',borderVisible:false,wickUpColor:'#0ecb81',wickDownColor:'#f6465d',priceLineVisible:false,lastValueVisible:false,priceFormat:{type:'price',precision:PD,minMove:1/10**PD}});
  cs.setData(B.slice(from,to+1).map(b=>({time:b.t,open:b.o,high:b.h,low:b.l,close:b.c})));
  const up=x.d==='up',c=compA.get(x)||{};
  const sl=trC.addLineSeries({color:'#f6465d',lineWidth:2,lineType:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false});
  const pts=x.stl?Object.keys(x.stl).map(Number).sort((a,b)=>a-b).filter(t=>t>=B[i].t&&t<=B[xi].t).map(t=>({time:t,value:x.stl[t]})):[];
  if(!pts.length&&x.st!=null)pts.push({time:B[i].t,value:x.st});if(pts.length&&pts[pts.length-1].time<B[xi].t)pts.push({time:B[xi].t,value:pts[pts.length-1].value});sl.setData(pts);
  cs.createPriceLine({price:x.en,color:'#fcd535',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:'진입'});
  cs.createPriceLine({price:x.exit,color:'#eaecef',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:x.open?'지금':'종료'});
  if(c.liqP){const lo=Math.min(...B.slice(from,to+1).map(b=>b.l)),hi=Math.max(...B.slice(from,to+1).map(b=>b.h));
    if(c.liqP>lo-(hi-lo)*.5&&c.liqP<hi+(hi-lo)*.5)cs.createPriceLine({price:c.liqP,color:'#ff9f43',lineWidth:1,lineStyle:1,axisLabelVisible:true,title:'청산가'})}
  const mk=[{time:B[i].t,position:up?'belowBar':'aboveBar',color:'#fcd535',shape:up?'arrowUp':'arrowDown',text:(up?'롱 ':'숏 ')+(x.sc==null?'진입':x.full?'확정 진입':`선진입 ${x.sc}점`)}];
  if(x.sc!=null&&!x.full&&x.cf){const ci=find(x.cf);mk.push({time:B[ci].t,position:up?'belowBar':'aboveBar',color:'#0ecb81',shape:'circle',text:`확정 · ${fH((x.cf-x.t)/3600)} 뒤`});cs.createPriceLine({price:x.cfp,color:'#0ecb81',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:'확정가'})}
  if(x.xt!=null){const sl=/손절/.test(x.res||'');mk.push({time:B[xi].t,position:up?'aboveBar':'belowBar',color:sl?'#f6465d':'#fcd535',shape:'circle',text:sl?'손절':'종료'})}
  if(x.k==='180'&&dayOn){const r0=x.r0||Math.abs(x.en-x.st),sg=up?-1:1;if(R_XSTOP)cs.createPriceLine({price:x.en+sg*HS_K*r0,color:'#f6465d',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:`${HS_K}R 손절`});
    if(R_XHOLD)cs.createPriceLine({price:x.en+sg*HOLD_E*r0,color:'#ff9f43',lineWidth:1,lineStyle:2,axisLabelVisible:true,title:`비상 ${HOLD_E}R`});
    tchGroups(x).slice(0,30).forEach((g,k)=>{const j=find(g[0].t);if(j>=from&&j<=to)mk.push({time:B[j].t,position:up?'belowBar':'aboveBar',color:'#ff9f43',shape:'circle',text:String(k+1)})})}
  {const m=trM(trCur);if(m&&m.x===x){if(m.fi!==i&&m.mfe>0)mk.push({time:B[m.fi].t,position:up?'aboveBar':'belowBar',color:'#0ecb81',shape:'square',text:'최대 수익 '+fS(m.mfe,1,'R')});if(m.ai!==i&&m.mae>0)mk.push({time:B[m.ai].t,position:up?'belowBar':'aboveBar',color:'#f6465d',shape:'square',text:'최대 손실 '+fS(-m.mae,1,'R')})}}
  cs.setMarkers(mk.sort((a,b)=>a.time-b.time));
  trC.timeScale().fitContent();
}
// 이익·손실 거래 나눠 보기 + 거래별 자세한 분석
// 거래마다: 보유 시간, 진행 중 최대 수익(MFE)·최대 손실(MAE), 진입 때 시장 상태(ADX·변동성·거래량·추세), 결과와 돈 계산
let anMkey=null,anM=[],anMo=[],wlF='all',wlN=40,wlNotes=[],wlSeq=[];
function anMetrics(){
  const B=lastData&&lastData['4h'];if(!B||!B.length)return[];if(anMkey===anList)return anM;
  const c=B.map(b=>b.c),v=B.map(b=>b.v),ad=adx(B,ADX_N,ADX_S),va=smaFast(v,20),e20=ema(c,20),m200=ma200(B),vw=vwapDaily(B);
  const atr=ema(B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-c[i-1]),Math.abs(b.l-c[i-1])):b.h-b.l),27);
  const find=t=>{let lo=0,hi=B.length-1;while(lo<hi){const m=(lo+hi)>>1;if(B[m].t<t)lo=m+1;else hi=m}return lo};
  const iv=ivSec(modeIv());
  const all=anList.concat(anOpenL()).map(x=>{const i=find(x.t),xi=x.open?B.length-1:x.xt!=null?find(x.xt):i,up=x.d==='up',s=up?1:-1,r0=x.r0||Math.abs(x.en-x.st);
    let fav=x.en,adv=x.en,fi=i,ai=i;
    const stopIn=x.xt!=null&&x.exit===x.st; // 봉 안에서 손절가에 닿아 정리: 그 봉은 시가~손절가까지만 겪음
    for(let k=i+1;k<=xi;k++){const b0=B[k],b=stopIn&&k===xi?{h:up?b0.o:Math.max(b0.o,x.exit),l:up?Math.min(b0.o,x.exit):b0.o}:b0;if(up){if(b.h>fav){fav=b.h;fi=k}if(b.l<adv){adv=b.l;ai=k}}else{if(b.l<fav){fav=b.l;fi=k}if(b.h>adv){adv=b.h;ai=k}}}
    if(x.open){if(s*(x.exit-fav)>0){fav=x.exit;fi=xi}if(s*(adv-x.exit)>0){adv=x.exit;ai=xi}} // 아직 안 닫힌 봉의 지금 가격까지
    const mfe=s*(fav-x.en)/r0,mae=s*(x.en-adv)/r0,r=rOf(x),st0=st0Of(x);
    const d=new Date((x.t+iv)*1000);
    return{x,i,xi,r,win:r>0,up,bars:xi-i,hrs:x.open?Math.max(0,lastData.now.t-x.t-iv)/3600:(xi-i)*iv/3600,mfe:Math.max(0,mfe),mae:Math.max(0,mae),fav,adv,fi,ai,fBar:fi-i,aBar:ai-i,
      mfeP:s*(fav-x.en)/x.en*100,maeP:s*(x.en-adv)/x.en*100,move:s*(x.exit-x.en)/x.en*100,spP:r0/x.en*100,st0,
      adx:ad[i],atrP:atr[i]/c[i]*100,vol:va[i]?v[i]/va[i]:null,ch20:i>=20?(c[i]/c[i-20]-1)*100*s:null,dE20:e20[i]?(c[i]-e20[i])/e20[i]*100*s:null,
      d200:m200[i]?(c[i]-m200[i])/m200[i]*100:null,dVw:vw[i]?(c[i]-vw[i])/vw[i]*100:null,hr:d.getUTCHours(),wd:d.getUTCDay(),side:x.side||'중립'}});
  anM=all.slice(0,anList.length);anMo=all.slice(anList.length);anMkey=anList;return anM;
}
const trM=n=>{const M=anMetrics();return M[n]||anMo[n-M.length]};
const avg=a=>{a=a.filter(v=>v!=null&&isFinite(v));return a.length?a.reduce((s,v)=>s+v,0)/a.length:null};
const med=a=>{a=a.filter(v=>v!=null&&isFinite(v)).sort((p,q)=>p-q);return a.length?a[a.length>>1]:null};
// 단타 점수 진입 거래의 선진입·확정 정보 (점수 기록이 없는 거래는 null)
// 손절선에 닿은 봉을 한 시간(4봉) 안쪽끼리 묶음
function tchGroups(x){const G=[];(x.tch||[]).forEach(z=>{const g=G[G.length-1];if(g&&z.t-g[g.length-1].t<=3600)g.push(z);else G.push([z])});return G}
// 거래 상세의 손절 칸: 처음 손절가, 손절 규칙, 손절선 움직임, 끝낸 이유, 손절선에 닿고도 정리 안 한 곳과 그 이유
function stopHtml(x,iv){if(!x)return'';if(!dayOn){const up=x.d==='up',R=rOf(x),row=(k,v,c)=>`<div class="sdr"><b>${k}</b><span${c?` style="color:${c}"`:''}>${v}</span></div>`;
    return '<div class="sdbox"><h4>청산</h4>'+row('청산 규칙',swExitOf(x.d)==='tx'?'트릭스 롱 신호가 난 봉에서':`일봉 종가가 ${SW_MA}일선 ${up?'아래':'위'}${SW_BOTH?'이고 트릭스도 반대일 때 (둘 다)':'로 뚫거나 트릭스 반대 신호'}`)+(SW_BOTH?'':row(`진입 때 ${SW_MA}일선`,x.st0==null?`가격이 이미 ${up?'아래':'위'}라 선을 한 번 넘은 뒤부터 적용`:`${fmt(x.st0)} · 진입가에서 ${(Math.abs(x.en-x.st0)/x.en*100).toFixed(1)}%`))
      +row('1R',`${fmt(x.r0)} (${(x.r0/x.en*100).toFixed(1)}%)`)+row(x.open?'지금':'끝낸 이유',x.res||x.open?`${x.res||'아직 들고 있음'} · ${fmt(x.exit)} · ${fR(R)}`:'아직 들고 있음',x.res?(R>=0?'var(--up)':'var(--dn)'):'')+'</div>'}const up=x.d==='up',ks=x.stl?Object.keys(x.stl).map(Number).sort((a,b)=>a-b):[],st=ks.length?ks.map(t=>x.stl[t]):[x.st],s0=st[0],sL=st[st.length-1],r0=x.r0||Math.abs(x.en-x.st)||1,R=rOf(x),sg=up?-1:1;
  const row=(k,v,c)=>`<div class="sdr"><b>${k}</b><span${c?` style="color:${c}"`:''}>${v}</span></div>`,d180=x.k==='180'&&dayOn;
  let h='<div class="sdbox"><h4>손절</h4>'+row('처음 손절가',`${fmt(s0)} · 진입가에서 ${(Math.abs(x.en-s0)/x.en*100).toFixed(2)}% (${(Math.abs(x.en-s0)/r0).toFixed(1)}R, 1R = ${fmt(r0)})`);
  const hs=d180&&R_XSTOP?x.en+sg*HS_K*r0:null,em=d180&&R_XHOLD?x.en+sg*HOLD_E*r0:null;
  if(d180){const P=[`종가가 ${DAY_N}선 ${+(DAY_BUF*100).toFixed(2)}% ${up?'아래':'위'}로 마감하면 정리`];if(hs!=null)P.push(`${HS_K}R(${fmt(hs)})에 닿으면 정리`);if(em!=null)P.push(`${HOLD_E}R(${fmt(em)})은 닿는 즉시 비상 손절`);
    h+=row('손절 규칙',P.join(' · ')+(R_XHOLD&&x.dp0!=null?`. 반대 DI가 진입 때 DI(${x.dp0.toFixed(1)})보다 약하면 앞의 ${hs!=null?'둘은':'하나는'} 보류`:''))}
  h+=row('손절선 움직임',Math.abs(sL-s0)<1e-9?`${fmt(s0)} 그대로`:`${fmt(s0)} → ${fmt(sL)}${d180?` · ${DAY_N}선을 따라 ${sL>s0?'올라':'내려'}가요${hs!=null?`. ${HS_K}R 선(${fmt(hs)})보다 ${up?'아래':'위'}로는 안 가요`:''}`:''}`);
  h+=row(x.open?'지금':'끝낸 이유',`${x.res||'아직 들고 있음'}${(x.res||x.open)&&x.exit!=null?` · ${fmt(x.exit)} · ${fR(R)}`:''}`,x.res?(R>=0?'var(--up)':'var(--dn)'):'');
  const G=tchGroups(x);if(G.length){const dp=x.dp0!=null?x.dp0.toFixed(1):'-',W={wick:()=>`꼬리만 닿고 종가는 손절선 ${up?'위':'아래'}에서 마감. ${DAY_N}선 손절은 종가로 봐요`,close:z=>`종가가 손절선 밖이지만 반대 DI ${z} < 진입 때 ${dp}라 손절 보류`,fix:z=>`${HS_K}R 선에 닿았지만 반대 DI ${z} < 진입 때 ${dp}라 손절 보류`};
    h+=`<p class="sdh">손절선에 닿고도 정리 안 한 곳 ${G.length}곳 (${x.tch.length}봉)</p>`;const MX=30;
    G.slice(0,MX).forEach((g,k)=>{const a=fmtDT(g[0].t+iv),b=fmtDT(g[g.length-1].t+iv),ws=[...new Set(g.map(z=>z.w))];
      h+=`<div class="sdt"><i>${k+1}</i><span>${a}${g.length>1?' ~ '+(b.slice(0,10)===a.slice(0,10)?b.slice(11):b):''}${g.length>1?` (${g.length}봉)`:''}${ws.map(w=>'<br><small>· '+W[w](Math.max(...g.filter(z=>z.w===w).map(z=>z.dq)).toFixed(1))+'</small>').join('')}</span></div>`});
    if(G.length>MX)h+=`<p class="btd">나머지 ${G.length-MX}곳은 줄였어요</p>`}
  return h+'</div>'}
function eInfo(x,iv){if(!x||x.sc==null)return null;const up=x.d==='up',cl=up?'#00e5ff':'#c13cff';
  const tag=x.full?'<span class="etag full">확정 진입</span>':`<span class="etag" style="color:${cl};border-color:${cl}">선진입 ${x.sc}점</span>`;
  if(x.full)return{tag,lines:[],text:'확정 진입'};const L=[];if(x.miss&&x.miss.length)L.push(`<small>아직 안 맞음: ${x.miss.join(', ')}</small>`);
  let tx=`선진입 ${x.sc}점`;
  if(x.cf){const g=(up?x.cfp-x.en:x.en-x.cfp)/x.en*100,h=(x.cf-x.t)/3600;L.push(`<small style="color:var(--up)">● 확정 ${fmtDT(x.cf+iv)} · ${fmt(x.cfp)} (진입가 ${g>=0?'+':'-'}${Math.abs(g).toFixed(1)}%, ${fH(h)} 뒤)</small>`);tx+=` → ${fmtDT(x.cf+iv)} 확정`}
  else if(x.res){L.push('<small style="color:var(--dn)">○ 끝까지 확정 안 됨</small>');tx+=' · 끝까지 확정 안 됨'}else L.push('<small>확정 기다리는 중</small>');
  return{tag,lines:L,text:tx}}
const fH=h=>h==null?'—':h>=48?(h/24).toFixed(1)+'일':h>=1?h.toFixed(h<10?1:0)+'시간':Math.round(h*60)+'분';
const fN=(v,d=1,u='')=>v==null?'—':(+v).toFixed(d)+u;
const fS=(v,d=1,u='')=>v==null?'—':(v>=0?'+':'')+(+v).toFixed(d)+u;
const money=()=>{const c=compA.size&&compA.values().next().value;return !!c&&c.seed>0};
function wlDraw(){
  if(!lastData||!lastData.a||!$('wlTab'))return;const M=anMetrics(),W=M.filter(m=>m.win),L=M.filter(m=>!m.win),$$=money();
  const pnl=m=>(compA.get(m.x)||{}).pnl||0,sumR=a=>a.reduce((s,m)=>s+m.r,0),sumU=a=>a.reduce((s,m)=>s+pnl(m),0);
  const aw=avg(W.map(m=>m.r)),al=avg(L.map(m=>m.r)),gw=sumR(W),gl=-sumR(L);
  let run=0,rw=0,rl=0,lr=0;M.forEach(m=>{if(m.win){run=run>0?run+1:1;rw=Math.max(rw,run)}else{run=run<0?run-1:-1;rl=Math.max(rl,-run)}});
  const best=M.reduce((b,m)=>!b||m.r>b.r?m:b,null),worst=M.reduce((b,m)=>!b||m.r<b.r?m:b,null);
  $('wlSum').textContent=M.length?`이익 ${W.length}회 · 손실 ${L.length}회 (승률 ${Math.round(W.length/M.length*100)}%) · 평균 이익 ${fS(aw,2,'R')} · 평균 손실 ${fS(al,2,'R')} · 손익비 ${aw&&al?(aw/-al).toFixed(2):'—'} · 프로핏 팩터 ${gl?(gw/gl).toFixed(2):'—'} · 거래당 기대값 ${fS(sumR(M)/M.length,2,'R')} · 최대 연속 이익 ${rw}회 · 최대 연속 손실 ${rl}회`:'거래 없음';
  const rows=[['거래 수',a=>`${a.length}회`],['평균 R',a=>fS(avg(a.map(m=>m.r)),2,'R')],['합계 R',a=>fS(sumR(a),1,'R')]];
  if($$)rows.push(['합계 수익금',a=>fU(sumU(a))+' USDT'],['평균 수익금',a=>a.length?fU(sumU(a)/a.length)+' USDT':'—']);
  rows.push(['보유 시간 (중간값)',a=>fH(med(a.map(m=>m.hrs)))],['평균 보유 시간',a=>fH(avg(a.map(m=>m.hrs)))],
    ['진행 중 최대 수익 (평균)',a=>fS(avg(a.map(m=>m.mfe)),2,'R')],['진행 중 최대 손실 (평균)',a=>fS(-avg(a.map(m=>m.mae)),2,'R')],
    ['최대 수익이 1R 넘었던 비율',a=>a.length?Math.round(a.filter(m=>m.mfe>=1).length/a.length*100)+'%':'—'],
    ['롱 비율',a=>a.length?Math.round(a.filter(m=>m.up).length/a.length*100)+'%':'—'],
    ['순방향 비율',a=>a.length?Math.round(a.filter(m=>m.side==='순방향').length/a.length*100)+'%':'—'],
    ['진입 때 ADX (평균)',a=>fN(avg(a.map(m=>m.adx)),1)],['진입 때 변동성 ATR (평균)',a=>fN(avg(a.map(m=>m.atrP)),2,'%')],
    ['손절 폭 (평균)',a=>fN(avg(a.map(m=>m.spP)),2,'%')],['진입 봉 거래량 ÷ 20봉 평균',a=>fN(avg(a.map(m=>m.vol)),2,'배')],
    ['진입 전 20봉 흐름 (진입 방향)',a=>fS(avg(a.map(m=>m.ch20)),2,'%')],['진입가와 20 EMA 거리',a=>fS(avg(a.map(m=>m.dE20)),2,'%')],
    ['많이 나온 종료 사유',a=>{const k={};a.forEach(m=>{const w=(compA.get(m.x)||{}).liq?'청산':m.x.res;k[w]=(k[w]||0)+1});return Object.entries(k).sort((p,q)=>q[1]-p[1]).slice(0,2).map(([w,n])=>`${w} ${Math.round(n/a.length*100)}%`).join(', ')||'—'}],
    ['많이 나온 진입 시각',a=>{const k=Array(6).fill(0);a.forEach(m=>k[Math.floor(m.hr/4)]++);const j=k.indexOf(Math.max(...k));return a.length?`${String(j*4).padStart(2,'0')}~${String(j*4+4).padStart(2,'0')}시 (${Math.round(k[j]/a.length*100)}%)`:'—'}]);
  $('wlTab').innerHTML='<thead><tr><th>항목</th><th style="color:var(--up)">이익 거래</th><th style="color:var(--dn)">손실 거래</th></tr></thead><tbody>'+rows.map(([k,f])=>`<tr><td>${k}</td><td>${f(W)}</td><td>${f(L)}</td></tr>`).join('')+'</tbody>';
  // 비교해서 눈에 띄는 차이를 글로
  const N=[],dif=(a,b,th)=>a!=null&&b!=null&&Math.abs(a-b)>=th;
  const wA=avg(W.map(m=>m.adx)),lA=avg(L.map(m=>m.adx));if(dif(wA,lA,2))N.push(`이익 거래는 진입 때 ADX가 평균 ${wA.toFixed(1)}, 손실 거래는 ${lA.toFixed(1)}이에요. ${wA>lA?'추세가 강할 때 들어간 거래가 더 잘 됐어요.':'오히려 추세가 덜 강할 때 들어간 거래가 더 잘 됐어요.'}`);
  const wV=avg(W.map(m=>m.vol)),lV=avg(L.map(m=>m.vol));if(dif(wV,lV,0.2))N.push(`진입 봉 거래량이 이익 거래는 평균의 ${wV.toFixed(2)}배, 손실 거래는 ${lV.toFixed(2)}배예요.`);
  const wE=avg(W.map(m=>m.dE20)),lE=avg(L.map(m=>m.dE20));if(dif(wE,lE,0.3))N.push(`진입가가 20 EMA에서 진입 방향으로 떨어진 거리가 이익 ${wE.toFixed(2)}%, 손실 ${lE.toFixed(2)}%예요. ${lE>wE?'이미 많이 달린 뒤 따라 들어간 거래가 손실이 많았어요.':''}`);
  const lM=L.filter(m=>m.mfe>=1);if(L.length&&lM.length)N.push(`손실 거래 ${L.length}회 중 ${lM.length}회(${Math.round(lM.length/L.length*100)}%)는 한때 +1R 넘게 수익이었어요. 이 거래들의 최대 수익은 평균 +${avg(lM.map(m=>m.mfe)).toFixed(2)}R이었어요. 부분 익절이나 본전 손절을 두면 줄일 수 있는 손실이에요.`);
  const lF=L.filter(m=>m.mfe<0.3);if(L.length&&lF.length)N.push(`손실 거래 중 ${lF.length}회(${Math.round(lF.length/L.length*100)}%)는 진입 뒤 0.3R도 못 가고 바로 밀렸어요.`);
  const wG=W.filter(m=>m.mfe>0&&m.r/m.mfe<0.5);if(W.length&&wG.length)N.push(`이익 거래 중 ${wG.length}회는 최대 수익의 절반도 못 지키고 끝났어요 (평균 최대 +${avg(wG.map(m=>m.mfe)).toFixed(2)}R → 실현 +${avg(wG.map(m=>m.r)).toFixed(2)}R).`);
  const lo=a=>a.length?a.filter(m=>m.up).length/a.length:0,wL=lo(W),lL=lo(L);if(Math.abs(wL-lL)>=0.1)N.push(`롱 비율이 이익 ${Math.round(wL*100)}%, 손실 ${Math.round(lL*100)}%예요. ${wL>lL?'롱':'숏'} 쪽이 상대적으로 더 잘 됐어요.`);
  const wH=med(W.map(m=>m.hrs)),lH=med(L.map(m=>m.hrs));if(wH!=null&&lH!=null)N.push(`보유 시간 중간값은 이익 ${fH(wH)}, 손실 ${fH(lH)}예요. 손실은 짧게, 이익은 길게 가는 게 추세 전략의 정상적인 모습이에요.`);
  if(best&&worst)N.push(`가장 큰 이익은 ${fmtDT(best.x.t+ivSec(modeIv()))} ${best.up?'롱':'숏'} ${fS(best.r,2,'R')}, 가장 큰 손실은 ${fmtDT(worst.x.t+ivSec(modeIv()))} ${worst.up?'롱':'숏'} ${fS(worst.r,2,'R')}이에요.`);
  wlNotes=N;
  $('wlNote').innerHTML=N.length?'<b>눈에 띄는 점</b><ul>'+N.map(s=>`<li>${s}</li>`).join('')+'</ul>':'';
  wlList();
}
function wlList(){
  const el=$('wlList');if(!el)return;const M=anMetrics(),$$=money(),iv=ivSec(modeIv());
  const hasK=M.some(m=>m.x.sc!=null),ks=$('wlKind');if(ks){ks.hidden=!hasK;if(!hasK)ks.value='all'}const wk=ks?ks.value:'all';
  {const sm=$('wlKSum');if(sm){sm.hidden=!hasK;if(hasK){const g=f=>{const q=M.filter(f),w=q.filter(m=>m.win).length,r=q.reduce((t,m)=>t+m.r,0);return{n:q.length,p:q.length?Math.round(w/q.length*100):0,r}},F=g(m=>m.x.full),E=g(m=>m.x.sc!=null&&!m.x.full),C=g(m=>m.x.sc!=null&&!m.x.full&&m.x.cf);
    sm.innerHTML=`<span style="color:var(--up)">확정 진입 ${F.n}회 · 승률 ${F.p}% · ${fR(F.r)}</span><br><span style="color:#00e5ff">선진입 ${E.n}회 · 승률 ${E.p}% · ${fR(E.r)} (확정된 ${C.n}회 ${fR(C.r)})</span>`}}}
  let a=M.filter(m=>(wlF==='all'||(wlF==='win'?m.win:!m.win))&&(wk==='all'||(wk==='full'?m.x.full&&m.x.sc!=null:m.x.sc!=null&&!m.x.full)));const so=$('wlSort').value;
  a=a.slice().sort((p,q)=>so==='old'?p.x.t-q.x.t:so==='best'?q.r-p.r:so==='worst'?p.r-q.r:so==='long'?q.hrs-p.hrs:q.x.t-p.x.t);
  wlSeq=a.map(m=>anList.indexOf(m.x));
  el.innerHTML=(wlF==='all'&&wk==='all'?opRows():'')+a.slice(0,wlN).map(m=>{const c=compA.get(m.x)||{},n=anList.indexOf(m.x);
    const E=eInfo(m.x,iv);return `<button class="wlrow" type="button" data-n="${n}"><b style="color:${m.up?'var(--up)':'var(--dn)'}">${m.up?'롱':'숏'}</b> ${fmtDT(m.x.t+iv)}${E?' '+E.tag:''} <span class="r">${fR(m.r)}${$$&&c.pnl!=null?` · <span style="color:${c.pnl>=0?'var(--up)':'var(--dn)'}">${fU(c.pnl)}</span>`:''}</span>${E?E.lines.map(l=>'<br>'+l).join(''):''}<br><small>보유 ${fH(m.hrs)} · 최대 수익 ${fS(m.mfe,1,'R')} · 최대 손실 ${fS(-m.mae,1,'R')} · ${c.liq?'청산':m.x.res} · ${m.side}</small></button>`}).join('')||'<p class="btd">끝난 거래 없음</p>';
  $('wlMore').hidden=a.length<=wlN;$('wlMore').textContent=`더 보기 (${a.length-wlN}개 남음)`;
}
function trNotes(m,M,c,L0){if(m.x.open)return[];const x=m.x,W=M.filter(q=>q.win),L=M.filter(q=>!q.win),G=m.win?W:L;
  const N=[],aw=avg(W.map(q=>q.adx)),al=avg(L.map(q=>q.adx)),hg=med(G.map(q=>q.hrs));
  if(c.liq)N.push(`청산된 거래예요. ${L0}배에서는 진입가에서 약 ${fN(Math.abs(c.liqP-x.en)/x.en*100,1,'%')} 불리하게 가면 청산되는데, 이 거래는 ${fN(m.maeP,2,'%')}까지 밀렸어요. 레버리지를 낮추면 피할 수 있었어요.`);
  if(m.win){if(m.mfe>0&&m.r/m.mfe<0.5)N.push(`최대 ${fS(m.mfe,2,'R')}까지 갔는데 ${fS(m.r,2,'R')}로 끝나 수익의 절반 넘게 돌려줬어요. 추적 손절을 더 바짝 붙였다면 더 지킬 수 있었던 거래예요.`);
    else if(m.mfe>0)N.push(`최대 수익의 ${Math.round(m.r/m.mfe*100)}%를 지키고 끝났어요.`);
    if(m.mae>=0.7)N.push(`한때 ${fS(-m.mae,2,'R')}까지 밀려 손절선 가까이 갔다가 살아난 거래예요.`);
    if(m.r>=3)N.push(`${fS(m.r,1,'R')}짜리 큰 수익 거래예요. 추세 전략 수익의 대부분은 이런 거래 몇 개에서 나와요.`)}
  else{if(m.mfe>=1)N.push(`한때 ${fS(m.mfe,2,'R')}(${fS(m.mfeP,2,'%')})까지 수익이었는데 손실로 끝났어요. ${m.fBar}봉째에 최고였어요. 1R에서 손절을 본전으로 올리는 규칙이 있었다면 손실을 피했을 거래예요.`);
    else if(m.mfe<0.3)N.push(`진입 뒤 ${fS(m.mfe,2,'R')}밖에 못 가고 바로 밀렸어요. 돌파가 실패한 거래(가짜 돌파)일 가능성이 커요.`);
    if(m.fBar>m.aBar&&m.mfe>=0.5)N.push('먼저 크게 밀렸다가 반등했지만 결국 손실로 끝났어요.')}
  if(m.adx!=null&&aw!=null&&al!=null&&Math.abs(aw-al)>=2){const nearW=Math.abs(m.adx-aw)<Math.abs(m.adx-al);N.push(`진입 때 ADX ${m.adx.toFixed(1)}은 ${nearW?'이익':'손실'} 거래들의 평균(${(nearW?aw:al).toFixed(1)})에 더 가까워요.`)}
  if(m.vol!=null&&m.vol<0.8)N.push(`진입 봉 거래량이 평균의 ${m.vol.toFixed(2)}배로 적었어요. 거래량 없는 돌파는 실패하기 쉬워요.`);else if(m.vol!=null&&m.vol>=2)N.push(`진입 봉 거래량이 평균의 ${m.vol.toFixed(2)}배로 많았어요.`);
  if(m.dE20!=null&&m.dE20>2)N.push(`진입가가 20 EMA보다 진입 방향으로 ${m.dE20.toFixed(2)}% 앞서 있었어요. 이미 꽤 달린 뒤 따라 들어간 셈이에요.`);
  if(m.side==='역방향')N.push('200일선·VWAP 기준으로 큰 흐름과 반대 방향 진입이었어요.');
  if(hg!=null)N.push(`보유 시간(${fH(m.hrs)})은 ${m.win?'이익':'손실'} 거래 중간값(${fH(hg)})보다 ${m.hrs>hg?'길어요':m.hrs<hg?'짧아요':'같아요'}.`);
  const rk=M.slice().sort((p,q)=>q.r-p.r).indexOf(m)+1;N.push(`전체 ${M.length}개 거래 중 수익 순위 ${rk}위예요.`);
  return N}
function trAnalysis(n){
  const el=$('trAn');if(!el)return;const M=anMetrics(),m=trM(n),op=m&&m.x.open;if(!m){el.innerHTML='';return}
  const x=m.x,c=compA.get(x)||{},$$=c.seed>0,iv=ivSec(modeIv()),W=M.filter(q=>q.win),L=M.filter(q=>!q.win),G=m.win?W:L;
  const kv=r=>'<div class="kv">'+r.filter(Boolean).map(([k,v])=>`<span>${k}</span><span>${v}</span>`).join('')+'</div>';
  const acc0=$$&&c.after!=null?c.seed*c.after-c.pnl:null,L0=parseFloat(String($('compLev').value).replace(/,/g,''))||1;
  const fee=c.pos?c.pos*FEE:null,riskU=c.pos?c.pos*m.spP/100:null;
  let h='<h3>결과</h3>'+kv([['결과',`${m.win?'<b style="color:var(--up)">이익</b>':'<b style="color:var(--dn)">손실</b>'} · ${op?(c.liq?'청산가를 넘음':'진행 중 (지금 정리하면)'):c.liq?'청산':x.res}${x.why?' ('+x.why+')':''}`],['R',fR(m.r)],['가격 변화 (진입 방향)',fS(m.move,2,'%')],
    $$&&['수익금',`<span style="color:${c.pnl>=0?'var(--up)':'var(--dn)'}">${fU(c.pnl)} USDT</span>`],$$&&acc0!=null&&['계좌',`${Math.round(acc0).toLocaleString('en-US')} → ${Math.round(c.seed*c.after).toLocaleString('en-US')} USDT (${fS((c.after/(c.after-c.pnl/c.seed)-1)*100,2,'%')})`],
    ['보유 시간',`${fH(m.hrs)} (${m.bars}봉)`],['신호 시각',fmtDT(x.t+iv)],[op?'지금 시각':'종료 시각',op?fmtDT(lastData.now.t):x.xt!=null?fmtDT(x.xt+iv):'—']]);
  h+='<h3>진입과 위험</h3>'+kv([['방향',`${m.up?'롱':'숏'} · ${m.side}`],['진입가',fmt(x.en)],['최초 손절가',`${fSt(m.st0)} (1R = ${fN(m.spP,2,'%')})`],Math.abs(x.st-m.st0)>1e-12&&[op?'지금 손절가':'종료 때 손절가',fSt(x.st)],[op?'지금 가격':'종료가',fmt(x.exit)],
    $$&&c.pos&&['진입 금액',`${Math.round(c.pos).toLocaleString('en-US')} USDT`],$$&&c.pos&&['증거금',`${Math.round(c.pos/L0).toLocaleString('en-US')} USDT (${L0}배)`],
    $$&&riskU&&['손절 때 잃는 돈 (1R)',`${Math.round(riskU).toLocaleString('en-US')} USDT`],c.liqP&&['청산가',`${fmt(c.liqP)} (진입가에서 ${fN(Math.abs(c.liqP-x.en)/x.en*100,1,'%')})`],
    $$&&fee&&['수수료 (왕복 0.1%)',`${fee.toLocaleString('en-US',{maximumFractionDigits:fee<10?2:0})} USDT`],x.adds&&x.adds.length&&['추가 진입',`${x.adds.length}번 (${x.pyr?'성적에 포함':'성적 계산에는 안 넣음'})`]]);
  // 진행 중 움직임 막대: 최대 손실 ~ 최대 수익 사이 어디서 끝났는지
  const lo=-Math.max(m.mae,1)*1.15,hi=Math.max(m.mfe,0.5,m.r)*1.08,sp=hi-lo,pos=v=>((v-lo)/sp*100).toFixed(1)+'%';
  h+='<h3>진행 중 움직임</h3>'+kv([['최대 수익 (MFE)',`${fS(m.mfe,2,'R')} · ${fS(m.mfeP,2,'%')} · ${fmt(m.fav)} · ${m.fBar}봉째`],['최대 손실 (MAE)',`${fS(-m.mae,2,'R')} · ${fS(-m.maeP,2,'%')} · ${fmt(m.adv)} · ${m.aBar}봉째`],
    ['먼저 온 쪽',m.fBar===m.aBar?'같은 봉':m.fBar<m.aBar?'최대 수익이 먼저':'최대 손실이 먼저'],['최대 수익 중 지킨 비율',m.mfe>0&&m.r>0?fN(m.r/m.mfe*100,0,'%'):m.mfe>0?op?'지금 손실':'못 지킴 (손실로 끝남)':'—']])
    +`<div class="bar"><i style="left:${pos(lo)};width:${pos(0)};background:rgba(246,70,93,.35)"></i><i style="left:${pos(0)};right:0;background:rgba(14,203,129,.25)"></i><i style="left:${pos(m.r)};width:3px;background:#fcd535"></i></div><small class="live">빨강 = 최대 손실 쪽 · 초록 = 최대 수익 쪽 · 노란 선 = ${op?'지금 있는 곳':'실제로 끝난 곳'}</small>`;
  const ga=f=>avg(G.map(f));
  h+='<h3>진입 때 시장 상태</h3>'+kv([['ADX',`${fN(m.adx,1)} <small>(${m.win?'이익':'손실'} 거래 평균 ${fN(ga(q=>q.adx),1)})</small>`],['변동성 ATR',`${fN(m.atrP,2,'%')} <small>(평균 ${fN(ga(q=>q.atrP),2,'%')})</small>`],
    ['거래량 ÷ 20봉 평균',`${fN(m.vol,2,'배')} <small>(평균 ${fN(ga(q=>q.vol),2,'배')})</small>`],['진입 전 20봉 흐름',`${fS(m.ch20,2,'%')} <small>(진입 방향 기준)</small>`],
    ['20 EMA와 거리',`${fS(m.dE20,2,'%')} <small>(진입 방향 기준)</small>`],['200일선과 거리',fS(m.d200,2,'%')],['VWAP와 거리',fS(m.dVw,2,'%')],['요일·시각',`${'일월화수목금토'[m.wd]}요일 ${String(m.hr).padStart(2,'0')}시`]]);
  const N=trNotes(m,M,c,L0);
  if(N.length)h+='<h3>분석</h3><ul>'+N.map(s=>`<li>${s}</li>`).join('')+'</ul>';
  el.innerHTML=h;
}
// 분석 내용 저장: Claude에게 올려 신호 개선 자료로 쓰도록 구조가 분명한 JSON (+ 사람이 읽을 요약)
function anExport(){
  if(!lastData||!lastData.a||!anList.length){$('anSaveMsg').textContent='먼저 과거 데이터 분석을 돌려 주세요.';return}
  wlDraw();const M=anMetrics(),iv=ivSec(modeIv()),L0=parseFloat(String($('compLev').value).replace(/,/g,''))||1,num=v=>v==null||!isFinite(v)?null:+(+v).toFixed(4);
  const W=M.filter(m=>m.win),Ls=M.filter(m=>!m.win),D=lastData['4h'],grp=a=>({count:a.length,avgR:num(avg(a.map(m=>m.r))),sumR:num(a.reduce((s,m)=>s+m.r,0)),sumUSDT:num(a.reduce((s,m)=>s+((compA.get(m.x)||{}).pnl||0),0)),
    medianHoldHours:num(med(a.map(m=>m.hrs))),avgMFE_R:num(avg(a.map(m=>m.mfe))),avgMAE_R:num(avg(a.map(m=>m.mae))),longRatio:num(a.length?a.filter(m=>m.up).length/a.length:null),
    alignedRatio:num(a.length?a.filter(m=>m.side==='순방향').length/a.length:null),avgADX:num(avg(a.map(m=>m.adx))),avgATRpct:num(avg(a.map(m=>m.atrP))),avgStopPct:num(avg(a.map(m=>m.spP))),
    avgVolRatio:num(avg(a.map(m=>m.vol))),avgChange20pct:num(avg(a.map(m=>m.ch20))),avgDistEMA20pct:num(avg(a.map(m=>m.dE20)))});
  const out={
    format:'chart-signal-analysis',version:1,saved:new Date().toISOString(),
    guide:'백테스트 거래별 분석. 각 trade의 R은 수수료(왕복 0.1%) 반영, 1R=최초 손절 폭. mfeR/maeR은 진입~종료 사이 고가·저가 기준 최대 유리/불리 움직임(R). entry.* 지표는 신호 봉 마감 기준. pct 값은 진입 방향 기준(+면 유리)이 표시된 항목만 방향 기준. 시각은 한국 시각(KST). openTrades는 아직 안 끝난 거래를 priceNow에 정리한다고 본 값이고 summary·trades에는 안 들어감.',
    symbol,market,mode:dayOn?'day-15m':'swing-1d',barInterval:modeIv(),rule:ruleOf(),
    settings:{cfg:typeof cfgV==='object'?Object.fromEntries(CFG.map(c=>[c.k,cfgEff(c)])):null,dayTrixN:dayOn?dayTrixN():undefined,adx:{n:ADX_N,smooth:ADX_S,min:adxMinNow()},maDays:maDNow(),maFilter:maOnNow(),fee:FEE},
    period:{from:D&&D.length?fmtDT(D[0].t):null,to:D&&D.length?fmtDT(D[D.length-1].t):null,bars:D?D.length:0},
    analysisPeriod:{choice:$('compPer').selectedOptions[0].textContent,text:$('perInfo').textContent},
    compounding:{seedKind:compSimple?'simple':'compound',seedUSDT:parseFloat(String($('compSeed').value).replace(/,/g,''))||0,mode:$('compMode').value,entryPct:+$('compSize').value||null,riskPct:+$('compPct').value||null,leverage:L0,result:$('compInfo').textContent+' | '+tableText('compTab').replace(/\n/g,' / ')},
    summary:{trades:M.length,wins:W.length,losses:Ls.length,winRate:num(M.length?W.length/M.length:null),text:$('wlSum').textContent,caution:vfText||null},
    winVsLoss:{win:grp(W),loss:grp(Ls)},observations:wlNotes,
    monthly:monthText.trim().split('\n').filter(l=>!/^\s/.test(l)),
    openTrades:anMo.map(m=>{const x=m.x,c=compA.get(x)||{};return{dir:m.up?'long':'short',signalTime:fmtDT(x.t+iv),priceTime:fmtDT(lastData.now.t),holdHours:num(m.hrs),entry:num(x.en),stopInitial:num(m.st0),stopNow:num(x.st),priceNow:num(x.exit),R:num(m.r),movePct:num(m.move),pnlUSDT:num(c.pnl),positionUSDT:num(c.pos),liqPrice:num(c.liqP),mfeR:num(m.mfe),maeR:num(m.mae)}}),
    trades:M.map((m,k)=>{const x=m.x,c=compA.get(x)||{};return{
      n:k+1,dir:m.up?'long':'short',side:m.side,result:m.win?'win':'loss',exitReason:c.liq?'청산':x.res+(x.why?' ('+x.why+')':''),
      signalTime:fmtDT(x.t+iv),exitTime:x.xt!=null?fmtDT(x.xt+iv):null,holdBars:m.bars,holdHours:num(m.hrs),
      entry:num(x.en),stopInitial:num(m.st0),stopAtExit:num(x.st),exit:num(x.exit),liqPrice:num(c.liqP),stopPct:num(m.spP),
      R:num(m.r),movePct:num(m.move),pnlUSDT:num(c.pnl),positionUSDT:num(c.pos),accountAfterX:num(c.after),
      mfeR:num(m.mfe),maeR:num(m.mae),mfePct:num(m.mfeP),maePct:num(m.maeP),mfeBar:m.fBar,maeBar:m.aBar,keptOfMFE:m.mfe>0?num(m.r/m.mfe):null,
      entryState:{adx:num(m.adx),atrPct:num(m.atrP),volRatio20:num(m.vol),change20pctDir:num(m.ch20),distEMA20pctDir:num(m.dE20),dist200dPct:num(m.d200),distVWAPpct:num(m.dVw),weekday:'일월화수목금토'[m.wd],hour:m.hr},
      adds:x.adds?x.adds.length:0,notes:trNotes(m,M,c,L0).map(s=>s.replace(/<[^>]+>/g,''))}})};
  out.readme=`[${base()} ${dayOn?'15분봉 단타':'일봉 스윙'} 백테스트 분석 · ${fmtDT(Math.floor(Date.now()/1000)+KST)}]\n규칙: ${out.rule}\n기간: ${out.period.from} ~ ${out.period.to}\n${out.summary.text}\n\n이익 vs 손실\n${tableText('wlTab')}\n\n눈에 띄는 점\n${wlNotes.map(s=>'- '+s.replace(/<[^>]+>/g,'')).join('\n')}`;
  const d=new Date(),p=n=>String(n).padStart(2,'0'),blob=new Blob([JSON.stringify(out,null,1)],{type:'application/json'});
  const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`${base().toLowerCase()}-analysis-${dayOn?'day':'swing'}-${d.getFullYear()}${p(d.getMonth()+1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.json`;
  document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
  $('anSaveMsg').textContent=`저장했어요 (${(blob.size/1024).toFixed(0)}KB, 거래 ${M.length}개). 이 파일을 Claude 채팅에 올리면 신호 개선에 쓸 수 있어요.`;
}
// 성과 추세: 거래가 끝난 순서대로 직전 N개 거래의 승률·기대값, 누적 R, 진행 중 최대 수익·손실 평균
let tdC=null,tdCumS=null,tdRC=null,tdWinS=null,tdExpS=null,tdMC=null,tdMfeS=null,tdMaeS=null,tdRealS=null;
function trendDraw(){
  if($('anPage').hidden||!lastData||!lastData.a||!$('tdCum'))return;const M=anMetrics(),N=+$('tdN').value||20,iv=ivSec(modeIv());
  const mk=(el,o)=>LightweightCharts.createChart(el,{...AN_OPT(),...o});
  if(!tdC){tdC=mk($('tdCum'));tdCumS=tdC.addLineSeries({color:'#fcd535',lineWidth:2,priceLineVisible:false,priceFormat:{type:'custom',formatter:v=>(v>=0?'+':'')+v.toFixed(1)+'R'}});
    tdRC=mk($('tdRoll'));tdExpS=tdRC.addHistogramSeries({priceScaleId:'left',priceLineVisible:false,lastValueVisible:true,priceFormat:{type:'custom',formatter:v=>(v>=0?'+':'')+v.toFixed(2)+'R'}});
    tdWinS=tdRC.addLineSeries({color:'#4dabf7',lineWidth:2,priceLineVisible:false,priceFormat:{type:'custom',formatter:v=>v.toFixed(0)+'%'}});
    tdRC.applyOptions({leftPriceScale:{visible:true,borderColor:'#2b3139'}});
    tdMC=mk($('tdMfe'));const f={type:'custom',formatter:v=>(v>=0?'+':'')+v.toFixed(2)+'R'};
    tdMfeS=tdMC.addLineSeries({color:'#0ecb81',lineWidth:2,priceLineVisible:false,priceFormat:f});tdMaeS=tdMC.addLineSeries({color:'#f6465d',lineWidth:2,priceLineVisible:false,priceFormat:f});tdRealS=tdMC.addLineSeries({color:'#eaecef',lineWidth:2,priceLineVisible:false,priceFormat:f})}
  const P=M.map(m=>({m,et:(m.x.xt!=null?m.x.xt:m.x.t)+iv})).sort((a,b)=>a.et-b.et);let last=0,cum=0;
  const cu=[],wr=[],ex=[],mf=[],ma=[],re=[];
  P.forEach((p,k)=>{let t=p.et;if(t<=last)t=last+1;last=t;cum+=p.m.r;cu.push({time:t,value:cum});
    if(k+1>=N){const w=P.slice(k+1-N,k+1).map(q=>q.m),e=w.reduce((s,q)=>s+q.r,0)/N;
      wr.push({time:t,value:w.filter(q=>q.win).length/N*100});ex.push({time:t,value:e,color:e>=0?'rgba(14,203,129,.6)':'rgba(246,70,93,.6)'});
      mf.push({time:t,value:w.reduce((s,q)=>s+q.mfe,0)/N});ma.push({time:t,value:-w.reduce((s,q)=>s+q.mae,0)/N});re.push({time:t,value:e})}});
  tdCumS.setData(cu);tdWinS.setData(wr);tdExpS.setData(ex);tdMfeS.setData(mf);tdMaeS.setData(ma);tdRealS.setData(re);
  [tdC,tdRC,tdMC].forEach(c=>c.timeScale().fitContent());
  // 요약: 최근 N개 vs 전체, 가장 좋았던·나빴던 구간
  const all=M.length?M.filter(m=>m.win).length/M.length*100:0,ae=M.length?M.reduce((s,m)=>s+m.r,0)/M.length:0;
  if(wr.length){const lw=wr[wr.length-1].value,le=ex[ex.length-1].value;let bi=0,wi=0;ex.forEach((v,k)=>{if(v.value>ex[bi].value)bi=k;if(v.value<ex[wi].value)wi=k});
    const d=t=>fmtDT(t).slice(0,10),tr=le>ae+0.1?'평균보다 좋아요':le<ae-0.1?'평균보다 나빠요':'평균과 비슷해요';
    $('tdSum').textContent=`최근 ${N}거래: 승률 ${lw.toFixed(0)}% · 기대값 ${fS(le,2,'R')} (전체 ${all.toFixed(0)}% · ${fS(ae,2,'R')}) → 지금 ${tr}. 가장 좋았던 구간은 ${d(ex[bi].time)}까지 ${N}거래(${fS(ex[bi].value,2,'R')}), 가장 나빴던 구간은 ${d(ex[wi].time)}까지 ${N}거래(${fS(ex[wi].value,2,'R')})예요.`}
  else $('tdSum').textContent=`거래가 ${N}개보다 적어서 추세를 그릴 수 없어요.`;
}
// 불러온 과거 봉은 종목·봉 단위별로 보관 → 설정을 바꾸거나 다시 실행할 때 새 봉만 받아서 붙임
let btCache={},btTok=0;
// ── 신호 성공 확률: 같은 종목·모드·진입 종류(확정·선진입·돌파·변동성 돌파·스윙)·방향의 과거 거래 성적 ──
// 과거 데이터 분석을 지금 설정 그대로 돌린 결과(끝난 거래만, R은 수수료 반영)로 계산해 기기에 저장. 과거 데이터 분석을 돌리면 그 결과로 바로 저장하고,
// 신호가 났는데 저장된 게 없거나 설정이 바뀌었거나 14일 지났으면 뒤에서 그 종목 전체 기간을 받아 같은 계산을 해요 (한 번에 한 종목씩)
const SS_KEY='btcSigStat',SS_TTL=14*86400e3,SS_MIN=20,SS_T2=1735689600+KST; // SS_T2 = 2025-01-01 (최근 성적 구분)
let sigStat={},ssTry={},ssQ=[],ssBusy=false,ssNow=null;try{sigStat=JSON.parse(localStorage.getItem(SS_KEY))||{}}catch(e){}
const ssK=(sym,day)=>sym+'|'+(day?'d':'s');
const ssKind=(e,day)=>!day?'sw':e.k==='bo'?'bo':e.k==='vb'?'vb':(e.early!=null?e.early:e.sc!=null&&!e.full)?'early':'full'; // e: 거래(x) 또는 알람 신호
const ssName=k=>({sw:'스윙 (트릭스)',full:'확정 진입',early:'선진입',ecf:'확정된 선진입',bo:BO_D+'일 신고가 돌파',vb:'변동성 돌파'})[k]||k;
function ssWith(sym,day,D,fn){const g={symbol,daily,dayOn},o=sym!==viewSym;if(o)symCfgUse(sym); // 다른 종목·모드도 그 종목 설정값으로 (알람과 같게)
  try{symbol=sym;dayOn=day;if(D)daily=D;return fn()}finally{symbol=g.symbol;daily=g.daily;dayOn=g.dayOn;if(o)symCfgUse(viewSym)}}
const ssSigC={},ssSig=(sym,day)=>{const k=ssK(sym,day),c=ssSigC[k];if(c&&Date.now()-c.at<3000)return c.v;let v='';try{v=ssWith(sym,day,null,ruleOf)}catch(e){}ssSigC[k]={at:Date.now(),v};return v}; // 잠깐 기억 (목록 그릴 때 매번 다시 안 만들게)
function ssBuild(trades,day){const g={},add=(k,x,r)=>{const o=g[k]||(g[k]={n:0,w:0,r:0,n2:0,w2:0,r2:0,run:0,mr:0,best:-1e9,worst:1e9});
    o.n++;o.r+=r;o.best=Math.max(o.best,r);o.worst=Math.min(o.worst,r);if(r>0){o.w++;o.run=0}else{o.run++;o.mr=Math.max(o.mr,o.run)}if(x.t>=SS_T2){o.n2++;o.r2+=r;if(r>0)o.w2++}};
  trades.filter(x=>x.res&&x.exit!=null).sort((p,q)=>p.t-q.t).forEach(x=>{const r=rOf(x);if(!isFinite(r))return;const k=ssKind(x,day);add(k+'|'+x.d,x,r);if(k==='early'&&x.cf)add('ecf|'+x.d,x,r)});
  for(const k in g){const o=g[k];delete o.run;['r','r2','best','worst'].forEach(f=>o[f]=+o[f].toFixed(2))}return g}
function ssSave(sym,day,trades,from,to,sig){if(!trades)return;sigStat[ssK(sym,day)]={at:Date.now(),sig:sig!=null?sig:ssSig(sym,day),from,to,g:ssBuild(trades,day),vf:vfPack(trades,day)};
  try{localStorage.setItem(SS_KEY,JSON.stringify(sigStat))}catch(e){}ssDone(sym,day)}
const ssStale=(sym,day)=>{const S=sigStat[ssK(sym,day)];return !S||!S.vf||Date.now()-S.at>SS_TTL||(!day&&FUT0[sym]&&S.from<Date.parse(FUT0[sym])/1000-30*86400)||S.sig!==ssSig(sym,day)};
// 신호(e: {k,d,early} 또는 거래 x)의 과거 성적. kind로 직접 고를 수도 (확정 알림은 'ecf')
function ssGet(sym,day,e,kind){const S=sigStat[ssK(sym,day)];if(!S)return null;const k=kind||ssKind(e,day),o=S.g[k+'|'+e.d];
  return{S,k,o,name:`${ssName(k)} ${e.d==='up'?'롱':'숏'}`,stale:ssStale(sym,day)}}
const ssPct=(w,n)=>n?Math.round(w/n*100):0;
function ssLine(sym,day,e,kind){const G=ssGet(sym,day,e,kind);if(!G)return null;const {o,name}=G;
  if(!o||!o.n)return `과거 같은 신호(${name}) 없음`;
  return `과거 ${name} ${o.n}회 · 승률 ${ssPct(o.w,o.n)}% · 평균 ${fS(o.r/o.n,2,'R')}${o.n2?` · 2025~ ${o.n2}회 ${ssPct(o.w2,o.n2)}% ${fS(o.r2/o.n2,2,'R')}`:''}${o.n<SS_MIN?' · 표본 적어 참고만':''}${G.stale?' · 설정 바뀜(다시 계산 중)':''}`}
function ssQueue(sym,day){if(navigator.webdriver||!/^[A-Z0-9]+USDT$/.test(sym||''))return; // 헤드리스(서버 알람)에선 안 돌림
  const k=ssK(sym,day);if(Date.now()-(ssTry[k]||0)<10*60e3)return; // 같은 종목·모드는 10분에 한 번만 시도 (실패해도 계속 받지 않게)
  if(!ssStale(sym,day)||(ssNow&&ssNow.sym===sym&&ssNow.day===day)||ssQ.some(q=>q.sym===sym&&q.day===day))return;ssTry[k]=Date.now();ssQ.push({sym,day});ssRun()}
async function ssRun(){if(ssBusy)return;ssBusy=true;try{while(ssQ.length){ssNow=ssQ.shift();try{await ssCalc(ssNow.sym,ssNow.day)}catch(e){console.warn("과거 성적 계산 실패",e)}ssNow=null}}finally{ssBusy=false;ssNow=null}}
async function ssCalc(sym,day){const mk=sym===symbol?market:'futures';
  if(!day){const k=await swingK(sym,mk);if(!k)return;const A=k.filter(x=>x[6]<Date.now()).map(toBar);if(A.length<300)return;let a=null,sig='';ssWith(sym,false,A,()=>{a=analyse(A);sig=ruleOf()});if(a)ssSave(sym,false,a.trades,A[0].t,A[A.length-1].t,sig);return}
  const iv='15m',{all,ok,old}=await btBars(sym,mk,iv);if(!ok||old)return;
  const D=(await swingK(sym,mk)||[]).filter(x=>x[6]<Date.now()).map(toBar);
  const data=all.slice(0,-1);if(data.length<300||!D.length)return;await new Promise(r=>setTimeout(r,30));
  let a=null,sig='';ssWith(sym,day,D,()=>{a=dayAnalyse(data);sig=ruleOf()});
  if(a)ssSave(sym,day,a.trades,data[0].t,data[data.length-1].t,sig)}
function ssDone(sym,day){try{if(sym===symbol&&day===dayOn)vfChip()}catch(e){}try{if(sigCtx&&sym===symbol&&day===dayOn)sigLog(sigCtx.a,sigCtx.B)}catch(e){}try{alarmDraw()}catch(e){}try{jnDraw()}catch(e){}}
// 단타 전체 기간 봉 (상장 때부터, 1000봉씩). 과거 데이터 분석과 뒤에서 도는 성적 계산이 같은 봉을 따로 두 번 받아 바이낸스 한도에 걸리던 것을 막으려고, 같은 종목은 한 번만 받아 함께 씀
// 끊기면 받은 데까지 btHalf와 기기에 두고 다음에 이어받음. see: 화면에 보여 줄 때 {n: 받은 봉 수, t: 가장 오래된 봉, wait}. gone: 더 필요 없으면 true (뒤에서 도는 계산은 없음)
// 결과 {all,ok,old}: ok=전부 받음, old=예전 봉은 있지만 새 봉을 못 받음
// 마감된 과거 봉은 안 바뀌므로 기기(IndexedDB)에 저장 → 앱을 껐다 켜도 새 봉만 받음 (Son 요청: 한 번 받은 과거 봉은 다시 안 받기). 비트코인 15분봉 약 16MB, 일봉은 약 0.2MB
// 열쇠: 종목|시장|15m 또는 1d. m: {at,n,tn,done} (done=false면 도중에 끊긴 것), b: 봉 숫자 8개씩. 큰 덩어리(n개)는 두고 새로 마감된 봉은 '#' 붙은 작은 꼬리(tn개)에만 써서, 꼬리가 1000개가 되면 합침
// 종목 수 제한은 없음. 폰에 자리가 없을 때만 가장 오래 안 쓴 종목의 15분봉부터 지움. 저장이 안 되는 기기에서는 전처럼 매번 받음
const BD_F=['t','o','h','l','c','v','qv','bv'],bdN={},bdT={},bdF={},bdOff=!!navigator.webdriver;let bdAsk=false; // bdN: 덩어리의 봉 수 (끊긴 것은 0: 앞쪽이 비어 꼬리를 붙이면 안 됨), bdT·bdF: 저장한 마지막·첫 봉 시각
const bdSame=(a,z)=>BD_F.every(f=>a[f]===z[f]),fromBar=(b,sec=86400)=>{const t=(b.t-KST)*1000;return[t,b.o,b.h,b.l,b.c,b.v,t+sec*1000-1,b.qv,0,0,b.bv,0]}; // 바이낸스 원본 모양으로 (sec: 봉 길이)
const bdTx=(mode,f)=>new Promise(ok=>{try{const q=indexedDB.open('btcBars',1);q.onupgradeneeded=()=>{q.result.createObjectStore('m');q.result.createObjectStore('b')};q.onerror=q.onblocked=()=>ok(null);
  q.onsuccess=()=>{const D=q.result;try{const tx=D.transaction(['m','b'],mode),g=f(tx.objectStore('m'),tx.objectStore('b')),end=v=>{D.close();ok(v)};tx.oncomplete=()=>end(g);tx.onerror=tx.onabort=()=>end(null)}catch(e){D.close();ok(null)}}}catch(e){ok(null)}});
async function bdLoad(key){if(bdOff)return null;const g=await bdTx('readonly',(m,b)=>({m:m.get(key),b:b.get(key),t:b.get(key+'#')}));if(!g)return null;const M=g.m.result,A=g.b.result,Z=g.t.result,tn=M&&M.tn||0;
  if(!M||!(A instanceof Float64Array)||!A.length||A.length!==M.n*8||(tn&&(!(Z instanceof Float64Array)||Z.length!==tn*8)))return null;
  const L=new Array(M.n+tn);for(let i=0;i<L.length;i++){const S=i<M.n?A:Z,j=(i<M.n?i:i-M.n)*8,x={};for(let k=0;k<8;k++)x[BD_F[k]]=S[j+k];if(!(x.c>0)||(i&&x.t<=L[i-1].t))return null;L[i]=x}
  bdN[key]=M.done?M.n:0;bdT[key]=L[L.length-1].t;bdF[key]=L[0].t;bdTx('readwrite',m=>{m.put({...M,at:Date.now()},key)});return{L,done:M.done}}
// L: 마감된 봉만
async function bdSave(key,L,done){const n=bdN[key]||0;if(bdOff||!L.length||(done&&n&&bdF[key]===L[0].t&&bdT[key]===L[L.length-1].t))return;
  if(!bdAsk){bdAsk=true;try{navigator.storage.persist().catch(()=>{})}catch(e){}} // 폰이 마음대로 지우지 않게 부탁
  const tail=done&&n>0&&bdF[key]===L[0].t&&L.length>n&&L.length-n<1000,W=tail?L.slice(n):L,A=new Float64Array(W.length*8);W.forEach((x,i)=>BD_F.forEach((f,k)=>A[i*8+k]=x[f]));
  const old=bdN[key];bdN[key]=tail?n:done?L.length:0;bdT[key]=L[L.length-1].t;bdF[key]=L[0].t;
  for(let k=0;k<4;k++){if(await bdTx('readwrite',(m,b)=>{m.put({at:Date.now(),n:tail?n:L.length,tn:tail?W.length:0,done},key);if(tail)b.put(A,key+'#');else{b.put(A,key);b.delete(key+'#')}return true})){stSoon();return}
    const o=await bdTx('readwrite',(m,b)=>{const o={},V=m.getAll(),K=m.getAllKeys();K.onsuccess=()=>{const x=K.result.map((q,i)=>[q,V.result[i].at]).filter(q=>q[0]!==key&&q[0].endsWith('|15m')).sort((p,q)=>p[1]-q[1])[0];if(x){o.k=x[0];m.delete(x[0]);b.delete(x[0]);b.delete(x[0]+'#')}};return o});
    if(!o||!o.k)break;delete bdN[o.k];delete bdT[o.k]}
  bdN[key]=old;delete bdT[key]}
let stT=0;const stSoon=()=>{clearTimeout(stT);stT=setTimeout(()=>stDraw().catch(()=>{}),800)};
const bdDel=key=>{delete bdN[key];delete bdT[key];return bdTx('readwrite',(m,b)=>{m.delete(key);b.delete(key);b.delete(key+'#')})};
// 봉이 아닌 지나간 기록(펀딩비·금 가격): [시각 ms, 값]을 차례로 이은 숫자들. kvPut은 새것이 있을 때만 부름
async function kvGet(key){if(bdOff)return[];const g=await bdTx('readonly',(m,b)=>b.get(key)),A=g&&g.result,o=[];if(!(A instanceof Float64Array)||A.length%2)return o;for(let i=0;i<A.length;i+=2){if(!isFinite(A[i+1])||(i&&A[i]<=A[i-2]))return[];o.push([A[i],A[i+1]])}return o}
const kvPut=(key,L)=>{if(!bdOff&&L.length)bdTx('readwrite',(m,b)=>{m.put({at:Date.now(),n:L.length/4,kv:1},key);b.put(new Float64Array(L.flat()),key);return true})};
// ── 저장한 데이터 용량 (데이터 분석 > 설정). 봉은 숫자 하나에 8바이트로 셈. 고래 체결은 하나에 약 55바이트로 어림 ──
const stSz=b=>b>=1e6?(b/1e6).toFixed(1)+'MB':Math.max(1,Math.round(b/1e3)).toLocaleString('en-US')+'KB';
async function stDraw(){const el=$('stBox');if(!el||$('anPage').hidden)return;
  const [g,lh,wh]=await Promise.all([bdTx('readonly',m=>({k:m.getAllKeys(),v:m.getAll()})),lhDb('readonly',S=>S.getAll()),whHDb('readonly',S=>S.getAll())]);
  const by={},kd={d15:0,d1:0,etc:0},add=(k,b,t)=>{by[k]=(by[k]||0)+b;kd[t]+=b};
  if(g&&g.k.result)g.k.result.forEach((k,i)=>{const M=g.v.result[i],p=k.split('|'),b=((M.n||0)+(M.tn||0))*64;add(M.kv&&p[0]==='PAXG'?'금':p[0].replace(/USDT$/,''),b,M.kv?'etc':p[2]==='1d'?'d1':p[2].startsWith('15m')?'d15':'etc')});
  const L=(lh||[]).reduce((a,x)=>a+(x.t?x.t.length*16:0),0),W=(wh||[]).reduce((a,x)=>a+(Array.isArray(x.L)?x.L.length*55:0)+40,0),sum=kd.d15+kd.d1+kd.etc+L+W;
  $('stSum').textContent=g?`저장한 과거 데이터 약 ${sum?stSz(sum):'0KB'}`:'이 브라우저에서는 저장할 수 없어요';
  const row=(a,b)=>`<tr><td>${a}</td><td>${stSz(b)}</td></tr>`,esc=x=>x.replace(/[^A-Z0-9가-힣]/gi,'');
  $('stTab').innerHTML='<tbody>'+[['단타 15분봉',kd.d15],['스윙 일봉',kd.d1],['그 밖의 봉·펀딩비·금',kd.etc],['긴 이평선용 종가',L],['고래 체결 기록',W]].filter(x=>x[1]).map(x=>row(...x)).join('')+'</tbody>';
  $('stSym').innerHTML='<tbody>'+Object.entries(by).sort((a,b)=>b[1]-a[1]).map(([k,b])=>row(esc(k),b)).join('')+'</tbody>'}
const btJob={},btFg=()=>Object.values(btJob).some(J=>J.fg&&J.u.some(g=>!g()));let btHalf={};
function btBars(sym,mk,iv,gone,see){const key=sym+'|'+mk+'|'+iv;let J=btJob[key];
  if(!J){J=btJob[key]={u:[],fg:0,st:{n:0,t:0,wait:false}};J.p=Promise.resolve().then(()=>btGet(J,sym,mk,iv,key)).finally(()=>{delete btJob[key]})}
  J.u.push(gone||(()=>false));if(gone)J.fg++;if(see)see(J.st);return J.p}
async function btGet(J,sym,mk,iv,key){
  const live=()=>J.u.some(g=>!g()),st=J.st;
  // 뒤에서 도는 계산은 한도를 더 남겨 두어서, 화면에서 누른 분석이 먼저 가게 함. 실패하면 20초씩 쉬며 3번 더 (새 봉만 받을 때는 1번 더)
  const page=async(q,m=4)=>{for(let k=0;k<m&&live();k++){if(k){st.wait=true;for(let i=0;i<40&&live();i++)await new Promise(z=>setTimeout(z,500))}
      await bnGate(()=>J.fg?2200:1700,live);if(!live())break;const d=await klinesR(q,iv,3,sym,mk);st.wait=false;if(d)return d}return null};
  const see=a=>{st.n=a.length;st.t=a.length?a[0].t:0};
  let all=btCache[key],fresh=false,chk=false;
  if(!all&&!btHalf[key]){const D=await bdLoad(key);if(D){if(D.done){all=D.L;chk=true;if(J.fg||!Object.keys(btCache).length)btCache={[key]:all}}else btHalf={[key]:D.L}}}
  if(!all){let P=[];const h=btHalf[key]||[];fresh=!h.length; // 봉 묶음을 모아 두었다가 마지막에 한 번만 이어 붙임
    let n=h.length,t0=n?h[0].t:0,end=n?`&endTime=${(t0-KST)*1000-1}`:'',fail=false;st.n=n;st.t=t0;
    for(let k=0;k<400;k++){const d=await page(end);if(!d){fail=true;break}if(!d.length)break;
      const B=d.map(toBar);P.push(B);n+=B.length;st.n=n;st.t=B[0].t;end=`&endTime=${d[0][0]-1}`;if(d.length<1000)break}
    all=P.reverse().flat().concat(h);
    if(fail){if(all.length){btHalf={[key]:all};if(all.length>h.length)bdSave(key,fresh?all.slice(0,-1):all,false)}return{all,ok:false}}
    delete btHalf[key];if(!all.length)return{all,ok:true};
    if(J.fg||!Object.keys(btCache).length)btCache={[key]:all};
    if(fresh)bdSave(key,all.slice(0,-1),true)} // 메모리에는 한 종목만 보관. 뒤에서 받은 것은 비어 있을 때만
  see(all);if(fresh)return{all,ok:true};
  // 마지막 봉부터 지금까지만 새로 받기
  let s0=(all[all.length-1].t-KST)*1000,N=all.slice(0,-1);
  for(let k=0;k<400;k++){const Q=newQ(s0,iv),d=await page(Q.q,2);if(!d)return{all,ok:true,old:true};if(!d.length)break;
    // 저장한 마지막 봉이 바이낸스의 같은 봉과 다르면 최근 900개만 다시 받고, 그래도 안 맞으면 처음부터 다시 받음
    if(chk&&!bdSame(toBar(d[0]),all[all.length-1])){
      if(chk===2||all.length<1000){await bdDel(key);delete btCache[key];return btGet(J,sym,mk,iv,key)}
      chk=2;all=all.slice(0,-900);if(btCache[key])btCache[key]=all;bdN[key]=0;N=all.slice(0,-1);s0=(all[all.length-1].t-KST)*1000;continue}
    chk=false;
    N=N.concat(d.map(toBar));s0=d[d.length-1][0]+1;if(d.length<Q.l)break}
  if(btCache[key])btCache[key]=N;
  bdSave(key,N.slice(0,-1),true);
  return{all:N,ok:true}}
async function backtest(){
  const btn=$('btRun'),msg=$('btMsg');btn.disabled=true;
  const my=++btTok,sym=symbol,dm=dayOn,btIv=modeIv(),btNm=dm?'15분봉':'일봉';
  const gone=()=>my!==btTok||sym!==symbol||dm!==dayOn;
  let all=[],fail=false,old=false;
  if(!dm){msg.textContent='일봉 불러오는 중…';const d=await swingK(sym,market,5);if(gone())return;if(d)all=d.map(toBar);else fail=true}
  else{let st=null;const tell=()=>{if(gone()||!st)return;const w=Math.ceil((bnHold-Date.now())/1000),n=st.n?`${st.n.toLocaleString('en-US')}봉 (${fmtD(st.t)}까지)`:'';
      msg.textContent=w>0?`바이낸스 요청 한도에 걸려 ${w}초 쉬었다가 이어받아요 ${n}`:st.wait?`연결이 끊겨 잠시 뒤 이어받아요 ${n}`:bnUsed()+5>2200?`바이낸스 요청 한도를 넘지 않게 잠시 쉬는 중… ${n}`:`${btNm} 불러오는 중… ${n}`},tm=setInterval(tell,300);
    let r;try{r=await btBars(sym,market,btIv,gone,x=>{st=x;tell()})}finally{clearInterval(tm)}
    if(gone())return;all=r.all;fail=!r.ok;old=!!r.old}
  if(fail){msg.textContent=all.length?`바이낸스 연결이 중간에 끊겨 ${fmtD(all[0].t)}까지만 불러왔어요. ${dm?'1분쯤 뒤 다시 실행하면 이어서 받아요':'잠시 뒤 다시 실행해 주세요'}`:'바이낸스에 연결하지 못했어요. 잠시 뒤 다시 실행해 주세요';btn.disabled=false;btn.textContent='다시 실행';return}
  const data=all.slice(0,-1);
  {msg.textContent='일봉 불러오는 중…';const k=dm?await swingK(sym,market):swC[sym+'|'+market];if(gone())return;const d=k?k.filter(x=>x[6]<Date.now()).map(toBar):[];if(d.length>daily.length)daily=d}
  msg.textContent=`계산 중… (${data.length.toLocaleString('en-US')}봉)`;await new Promise(r=>setTimeout(r,30));if(gone())return;
  const ok=data.length>=300;
  if(ok){const lb=all[all.length-1],lt=lb.t+ivSec(btIv);lastData={'4h':data,now:{p:lb.c,t:Math.min(lt,Math.floor(Date.now()/1000)+KST)},a:dm?dayAnalyse(data):analyse(data)};try{ssSave(sym,dm,lastData.a.trades,data[0].t,data[data.length-1].t)}catch(e){}yrOpen=null;moOpen=new Set();compG=new Map();compA=new Map();riskTable();$('save').hidden=false}
  msg.textContent=ok?`완료 · ${fmtD(data[0].t)}부터 ${data.length.toLocaleString('en-US')}봉${old?` · 새 봉을 못 받아 ${fmtDT(data[data.length-1].t)}까지만 계산했어요. 잠시 뒤 다시 실행해 주세요`:''}`:all.length?'봉이 300개보다 적어 분석할 수 없어요':'바이낸스에 연결하지 못했어요';btn.disabled=false;btn.textContent='다시 실행';
}

// 추세 강한 종목 TOP 10: 바이낸스 USDT 무기한 선물 중 24시간 거래대금 상위 60종목의 4시간봉으로
// ADX(14)가 높은 순. 단, 방향(+DI/−DI)과 30일선(4시간봉 180개) 위치가 같은 쪽인 종목만 (상승=둘 다 위, 하락=둘 다 아래)
const TOP_N=10,TOP_POOL=60,TOP_TTL=5*60e3;let topOn=false,topBusy=false,topAt=0,topList=[];
function dmi(B,n=14){ // 마지막 봉의 ADX, +DI, −DI
  let tr=0,pd=0,md=0,ax=0,cnt=0,pdi=0,mdi=0;
  for(let i=1;i<B.length;i++){
    const up=B[i].h-B[i-1].h,dn=B[i-1].l-B[i].l,t=Math.max(B[i].h-B[i].l,Math.abs(B[i].h-B[i-1].c),Math.abs(B[i].l-B[i-1].c));
    const p=up>dn&&up>0?up:0,m=dn>up&&dn>0?dn:0;
    if(i<=n){tr+=t;pd+=p;md+=m;if(i<n)continue}else{tr=tr-tr/n+t;pd=pd-pd/n+p;md=md-md/n+m}
    pdi=tr?100*pd/tr:0;mdi=tr?100*md/tr:0;const dx=pdi+mdi?100*Math.abs(pdi-mdi)/(pdi+mdi):0;
    if(cnt<n){ax+=dx;cnt++;if(cnt===n)ax/=n}else ax=(ax*(n-1)+dx)/n;
  }
  return cnt>=n?{adx:ax,pdi,mdi}:null;
}
async function topScan(){
  const r=await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr');if(!r.ok)throw 0;
  const now=Date.now(),pool=(await r.json()).filter(x=>/^[A-Z0-9]+USDT$/.test(x.symbol)&&now-x.closeTime<3600e3)
    .sort((a,b)=>b.quoteVolume-a.quoteVolume).slice(0,TOP_POOL);
  const out=[];let k=0,done=0;
  const one=async x=>{let d=null;try{const q=await fetch(`${KL.futures[0]}?symbol=${x.symbol}&interval=4h&limit=250`);if(q.ok)d=await q.json()}catch(e){}
    done++;topMsg(`불러오는 중… ${done}/${pool.length}`);
    if(!d||d.length<180+30)return; // 상장 30일 안 된 종목은 빼요
    const B=d.map(toBar),c=B.map(b=>b.c),n=B.length-1,ma=c.slice(n-180+1).reduce((s,v)=>s+v,0)/180,D=dmi(B);if(!D)return;
    const dir=D.pdi>D.mdi?'up':'down';if(dir==='up'?c[n]<=ma:c[n]>=ma)return; // 방향과 30일선 위치가 엇갈리면 제외
    out.push({s:x.symbol,dir,adx:D.adx,gap:(c[n]-ma)/ma,chg:+x.priceChangePercent});
  };
  await Promise.all(Array.from({length:6},async()=>{while(k<pool.length)await one(pool[k++])}));
  return out.sort((a,b)=>b.adx-a.adx).slice(0,TOP_N);
}
function topMsg(t){const e=$('topInfo');if(e)e.textContent=t}
function topDraw(){
  const el=$('topList');el.replaceChildren();
  if(topList.length){const h=document.createElement('div');h.className='toprow tophead';['','종목','방향','ADX','30일선 대비'].forEach(t=>{const s=document.createElement('span');s.textContent=t;h.append(s)});el.append(h)}
  topList.forEach((x,i)=>{const b=document.createElement('button'),up=x.dir==='up',col=up?'var(--up)':'var(--dn)';b.className='toprow';b.dataset.s=x.s;
    b.setAttribute('aria-pressed',x.s===symbol);
    const cell=(t,css)=>{const s=document.createElement('span');s.textContent=t;if(css)s.style.cssText=css;b.append(s)};
    cell(String(i+1),'color:var(--mute)');cell(x.s.replace(/USDT$/,''),'font-weight:700;text-align:left');cell(up?'상승 ▲':'하락 ▼','color:'+col);
    cell(x.adx.toFixed(0));cell((x.gap>=0?'+':'')+(x.gap*100).toFixed(1)+'%','color:var(--mute)');
    el.append(b)});
}
async function topLoad(force){
  if(!topOn||topBusy)return;if(!force&&topList.length&&Date.now()-topAt<TOP_TTL){topDraw();return}
  topBusy=true;$('topRe').disabled=true;topMsg('불러오는 중…');
  try{topList=await topScan();topAt=Date.now();topDraw();
    const d=new Date(topAt),p=n=>String(n).padStart(2,'0');topMsg(topList.length?`${p(d.getHours())}:${p(d.getMinutes())} 기준 · 누르면 그 종목 차트로`:'지금은 조건에 맞는 종목이 없어요')}
  catch(e){topMsg('바이낸스에 연결하지 못했어요')}
  topBusy=false;$('topRe').disabled=false;
}

// 주목받는 종목: 바이낸스 USDT 무기한 선물(주식·금 같은 종목 빼고) 중 거래대금 상위 60 + 많이 움직인 30 + 코인게코 검색 상위에서,
// 자기 평소(지난 30일)와 비교해 갑자기 달라진 것이 2가지 이상인 종목. 해당하는 것이 많은 순, 같으면 거래량 배수 순. 매수·매도 신호가 아님
const HOT={pool:60,mov:30,minQ:1e7,vol:2,mv:2,chg:.03,oi:.15,fund:.0005,need:2,minD:7};let hotBusy=false,hotAt=0,hotTry=0,hotList=[],hotNoSr=false,hotCoin=null;
const hotBase=s=>s.replace(/USDT$/,'').replace(/^(1000000|10000|1000|1M)(?=[A-Z])/,''),hotMul=s=>{const m=s.match(/^(1000000|10000|1000|1M)(?=[A-Z])/);return m?(m[1]==='1M'?1e6:+m[1]):1};
function hotWhy(x){const W=[],p=(v,d)=>(v>=0?'+':'')+(v*100).toFixed(d)+'%',n=v=>v.toFixed(v>=10?0:1); // 왜 골랐는지: 걸린 것만
  if(x.vol>=HOT.vol)W.push(`거래량 평소 ${n(x.vol)}배`);if(x.mv>=HOT.mv&&Math.abs(x.chg)>=HOT.chg)W.push(`움직임 평소 ${n(x.mv)}배`);
  if(x.oi!=null&&Math.abs(x.oi)>=HOT.oi)W.push(`미결제약정 ${p(x.oi,0)}`);if(x.fund!=null&&Math.abs(x.fund)>=HOT.fund)W.push(`펀딩비 ${p(x.fund,2)}`);if(x.sr)W.push('검색 상위');return W}
async function hotScan(){
  const [T,P,G,E]=await Promise.all([mkJ('/fapi/v1/ticker/24hr'),mkJ('/fapi/v1/premiumIndex'),jGet('https://api.coingecko.com/api/v3/search/trending'),hotCoin?null:mkJ('/fapi/v1/exchangeInfo')]);if(!Array.isArray(T))throw 0;
  if(E&&Array.isArray(E.symbols))hotCoin=new Set(E.symbols.filter(x=>x.contractType==='PERPETUAL'&&(!x.underlyingType||x.underlyingType==='COIN')).map(x=>x.symbol));
  const now=Date.now(),F=new Map((Array.isArray(P)?P:[]).map(x=>[x.symbol,+x.lastFundingRate])),SR=new Map();hotNoSr=!(G&&Array.isArray(G.coins));
  if(!hotNoSr)G.coins.forEach(c=>{const i=c&&c.item,px=i&&i.data&&+i.data.price;if(i&&i.symbol&&px>0)SR.set(String(i.symbol).toUpperCase(),px)});
  const A=T.filter(x=>/^[A-Z0-9]+USDT$/.test(x.symbol)&&now-x.closeTime<3600e3&&(!hotCoin||hotCoin.has(x.symbol))).sort((a,b)=>b.quoteVolume-a.quoteVolume);
  // 검색 순위는 이름이 같은 다른 코인일 수 있어 가격이 10% 안으로 맞을 때만 인정
  A.forEach(x=>{const px=SR.get(hotBase(x.symbol));x.sr=!!px&&Math.abs(x.lastPrice/hotMul(x.symbol)/px-1)<.1});
  const L=A.slice(HOT.pool).filter(x=>+x.quoteVolume>=HOT.minQ),M=[...L].sort((a,b)=>Math.abs(b.priceChangePercent)-Math.abs(a.priceChangePercent)).slice(0,HOT.mov),pool=[...new Set([...A.slice(0,HOT.pool),...M,...L.filter(x=>x.sr)])];
  const out=[];let k=0,done=0,bad=0;
  const one=async x=>{const [d,o]=await Promise.all([mkJ(`/fapi/v1/klines?symbol=${x.symbol}&interval=1d&limit=31`),mkJ(`/futures/data/openInterestHist?symbol=${x.symbol}&period=1h&limit=25`)]);
    done++;hotMsg(`찾는 중… ${done}/${pool.length}`);if(!Array.isArray(d)){bad++;return}
    const D=d.filter(b=>b[6]<now);if(D.length<HOT.minD)return; // 평소와 견줄 날이 모자란 새 상장 종목은 빼요
    const av=D.reduce((q,b)=>q+ +b[7],0)/D.length,am=D.reduce((q,b)=>q+Math.abs(b[4]/b[1]-1),0)/D.length,chg=x.priceChangePercent/100,o0=Array.isArray(o)&&o.length>20?+o[0].sumOpenInterest:0;
    const y={s:x.symbol,chg,q:+x.quoteVolume,vol:av?x.quoteVolume/av:0,mv:am?Math.abs(chg)/am:0,oi:o0?o[o.length-1].sumOpenInterest/o0-1:null,fund:F.has(x.symbol)?F.get(x.symbol):null,sr:x.sr};y.why=hotWhy(y);if(y.why.length>=HOT.need)out.push(y)};
  await Promise.all(Array.from({length:6},async()=>{while(k<pool.length)await one(pool[k++])}));if(bad>pool.length/2)throw 0;
  return out.sort((a,b)=>b.why.length-a.why.length||b.vol-a.vol).slice(0,TOP_N)}
function hotMsg(t){const e=$('hotInfo');if(e)e.textContent=t}
function hotDraw(){$('hotList').replaceChildren(...hotList.map((x,i)=>{const b=document.createElement('button');b.type='button';b.className='toprow hotrow';b.dataset.s=x.s;b.setAttribute('aria-pressed',x.s===symbol);
  const add=(p,tag,t,c)=>{const e=document.createElement(tag);if(t!=null)e.textContent=t;if(c)e.style.color=c;p.append(e);return e},nm=NAMES[x.s.replace(/USDT$/,'')];
  add(b,'span',i+1,'var(--mute)');const m=add(b,'span'),h=add(m,'b',x.s.replace(/USDT$/,''));if(nm)add(h,'small',nm);const w=add(m,'span');w.className='hotwhy';x.why.forEach(t=>add(w,'i',t));
  const r=add(b,'span');add(r,'b',(x.chg>=0?'+':'')+(x.chg*100).toFixed(1)+'%',x.chg>=0?'var(--up)':'var(--dn)');add(r,'small',mkUsd(x.q));return b}))}
async function hotLoad(force){
  if(hotBusy)return;if(!force&&hotAt&&Date.now()-hotAt<TOP_TTL){hotDraw();return}
  hotBusy=true;hotTry=Date.now();$('hotRe').disabled=true;hotMsg('찾는 중…');
  const p=n=>String(n).padStart(2,'0'),hm=t=>{const d=new Date(t);return`${p(d.getHours())}:${p(d.getMinutes())}`};
  try{hotList=await hotScan();hotAt=Date.now();hotDraw();hotMsg(`${hm(hotAt)} 기준 · 5분마다 새로 찾아요${hotList.length?'':' · 지금은 평소와 크게 다른 종목이 없어요'}${hotNoSr?' · 검색 순위는 못 불러왔어요':''}`)}
  catch(e){hotMsg(hotAt?`바이낸스에 연결하지 못했어요 · 아래는 ${hm(hotAt)} 목록이에요`:'바이낸스에 연결하지 못했어요')}
  hotBusy=false;$('hotRe').disabled=false}
// Top10 화면을 열거나 탭을 바꿀 때 그 탭만 불러오고, 열어 둔 동안은 5분마다 저절로 (실패하면 1분 뒤 다시)
function topTab(){if(pgCur!=='pgTop')return;if($('pgTop').dataset.pt==='tr')topLoad(false);else hotLoad(false)}
setInterval(()=>{if(pgCur!=='pgTop'||document.hidden)return;const n=Date.now();if($('pgTop').dataset.pt==='tr'){if(topAt&&n-topAt>=TOP_TTL)topLoad(false)}else if(n-hotAt>=TOP_TTL&&n-hotTry>=60e3)hotLoad(false)},15e3);

// 신호 봉 불러오기 (15분 차트의 단타에선 차트보다 앞쪽 봉으로 씀). 마감 안 된 마지막 봉도 포함 (분석은 마감 봉만 씀)
async function loadSig(){const k=await(dayOn?dayK(symbol,market):swingK(symbol,market));return k?k.map(toBar):[]}
// 신호 봉 새로 받기: 따로 쓸 때 15초마다. 새 봉이 생기면(= 신호 봉 하나가 마감) 다시 계산
let sigPollBusy=false;
async function sigPoll(){if((sameIv()&&sbars.length)||!bars.length||sigPollBusy)return;sigPollBusy=true;const my=token;
  try{if(!sbars.length){const s=await loadSig();if(my===token&&s&&s.length){sbars=s;render();head()}return} // 처음에 신호 봉을 못 받았으면 다시 받음
    const d=await klines(`&startTime=${(sbars[sbars.length-1].t-KST)*1000}`,modeIv());if(my!==token||!d||!d.length)return;
    const nb=d.map(toBar),n0=sbars.length;sbars=sbars.filter(b=>b.t<nb[0].t).concat(nb);if(sbars.length!==n0)render()}finally{sigPollBusy=false}}
function ivUi(){const box=$('ivBar');if(!box)return;
  if(!box.children.length)IVS.forEach(([v,n])=>{const b=document.createElement('button');b.dataset.iv=v;b.textContent=n;box.append(b)});
  [...box.children].forEach(b=>{b.setAttribute('aria-pressed',b.dataset.iv===interval);b.classList.toggle('sig',b.dataset.iv===modeIv());b.title=b.dataset.iv===modeIv()?`${dayOn?'단타':'스윙'} 신호를 계산하는 봉`:''});
  // 고른 시간대가 줄 가운데쯤 보이게 (옆으로 밀려서 가려지지 않게)
  const on=box.querySelector('[aria-pressed=true]');if(on&&box.scrollWidth>box.clientWidth)box.scrollLeft=Math.max(0,on.offsetLeft-box.offsetLeft-(box.clientWidth-on.offsetWidth)/2)}
function setIv(iv){if(allV&&IVS.some(x=>x[0]===iv)){if(iv===interval){ivKeep(iv);allLeave();return}allEnd()}if(iv===interval||!IVS.some(x=>x[0]===iv))return;interval=iv;ivKeep(iv);dayUi();setSymbol(symbol)}
// 종목을 바꿀 때 그 종목(또는 공통) 설정을 다시 읽어 차트·버튼·설정 화면에 반영
let symInit=false;
function profLoad(){
  let c=null;try{c=JSON.parse(lsGet('btcCfg')||'null');const a=JSON.parse(lsGet('btcAdxCfg')||'null');if(a&&!c)c={adxN:a.n,adxMin:a.min};if(c){if(c.dayMaD==null&&c.maD!=null)c.dayMaD=c.maD;if(c.dayAdxMin==null&&c.adxMin!=null)c.dayAdxMin=c.adxMin}}catch(e){}
  try{maOnD=(lsGet('btcMa30d')??lsGet('btcMa30'))!=='0'}catch(e){}
  cfgApply(c||{},false);maUi();
  let a=null,sh=null;try{myOn=lsGet('btcMyOn')!=='0';a=JSON.parse(lsGet('btcMyMa')||'null');sh=JSON.parse(lsGet('btcShow')||'null')}catch(e){}
  myMA=(Array.isArray(a)?a:MY_DEF).slice(0,MY_MAX).map(myFix);show200=!sh||sh.s200!==false;showVw=!sh||sh.vw!==false;myBuildSeries();myEd=null;myPanel();
  try{hmOn=lsGet('btcHm')==='1';netOn=lsGet('btcNet')==='1';mwOn=lsGet('btcMw')!=='0';mwLoadCfg();vpOn=lsGet('btcVp')!=='0';adxOn=lsGet('btcAdx')!=='0';mpOn=lsGet('btcMpoc')!=='0'}catch(e){}
  let n=null;try{n=JSON.parse(lsGet('btcNetCfg')||'null')}catch(e){}netApply(n||NET_DEF,false);
  [['mwBtn',mwOn],['hmBtn',hmOn],['vpBtn',vpOn],['mpBtn',mpOn]].forEach(([id,v])=>$(id).setAttribute('aria-pressed',v));
  adxLayout();ivSetUi();if(!vpOn)vpStatus(0);if(window.TA&&chart)taReload();mpDraw();mpLoad();
}
function symStratUi(){const nm=base(),ss=symStrat(),a=$('symE180'),b=$('symEbo');if(!a)return;a.checked=ss.e180;b.checked=ss.ebo;$('symStNm').textContent=nm;
  const dd=[ss.def.e180?'':'180선 단타 끔',ss.def.ebo?'':'8일 돌파 롱 끔'].filter(Boolean).join(' · ');
  const sc=SYM_CFG_DEF[symbol],scl={boSl:v=>`돌파 손절 ${v}R`,boD:v=>`돌파 ${v}일`,adxN:v=>`+DI·−DI ${v}봉`,dayBelowL:v=>`이평 아래 롱 ${v}%`};
  $('symStSub').textContent=`종목마다 따로, 누르면 바로 반영돼요 · 백테스트 기본값: ${dd||'둘 다 켬'}${sc&&Object.keys(sc).some(k=>scl[k])?` · ${nm} 설정 기본값: ${Object.entries(sc).filter(([k])=>scl[k]).map(([k,v])=>scl[k](v)).join(' · ')} (아래 칸에 보이는 값)`:''}${ss.e180!==ss.def.e180||ss.ebo!==ss.def.ebo?' · 지금은 직접 바꾼 값이에요':''}${!R_E180||!R_EBO?' · 아래 진입 규칙에서 끈 전략은 모든 종목에서 꺼져요':''}`;
  const ci=$('symChop');if(ci){const d=SYM_CHOP_DEF[symbol]||0;if(document.activeElement!==ci)ci.value=chopMaxNow();$('symChopSub').textContent=`ADX가 약해도 CHOP(${CHOP_N})이 이 값 이하면 180선 진입 허용 · 0이면 끔 · 기본값 ${d}${d?'':' (이 종목은 백테스트에서 효과가 없거나 나빠짐)'}${symChopV[symbol]!=null&&symChopV[symbol]!==d?' · 지금은 직접 바꾼 값이에요':''}`}}
function symChopSet(){const el=$('symChop');let v=parseFloat(el.value);if(!isFinite(v)||v<0)v=0;v=Math.min(100,Math.round(v));fixNote('CHOP 기준',el.value,v,0,100);const d=SYM_CHOP_DEF[symbol]||0;
  if(v===d)delete symChopV[symbol];else symChopV[symbol]=v;try{localStorage.setItem('btcSymChop',JSON.stringify(symChopV))}catch(e){}symStratUi();if(bars.length){render();head();btStale()}}
function symStratSet(){const s=symbol,ss=symStrat(),v={e180:$('symE180').checked?1:0,ebo:$('symEbo').checked?1:0};
  if(!!v.e180===ss.def.e180&&!!v.ebo===ss.def.ebo)delete symStratV[s];else symStratV[s]=v;try{localStorage.setItem('btcSymStrat',JSON.stringify(symStratV))}catch(e){}
  symStratUi();if(bars.length){render();head();btStale()}}
function profUi(){symStratUi()}
// ── 홈: 앱을 열면 먼저 보이는 화면. 스윙/단타 버튼과 하루 안의 경제 일정만.
// 버튼을 누르면 그 모드 화면(hsOpen)이 열림: 내 포지션 손익 + 신호 / 관심 종목(즐겨찾기 ☆) 탭. 거기서 종목을 누르면 그 모드 차트로
const HOME_MAX=20,HOME_FAST=8,HOME_IC=new Set(['BTC','ETH','SOL','XRP','BNB','DOGE','ADA','AVAX','LINK','DOT','LTC','TRX','BCH']);
let homeOn=false,homeTm=null,homeN=0,homeBusy=false,homePx={};const homeRes=new Map(); // homeRes: '종목|모드' → {key,sum} 또는 {key,err:시각}
const homeSyms=()=>[...new Set(symFav)].slice(0,HOME_MAX);
const hsSyms=()=>[...new Set([...homeSyms(),...alarmCfg.syms])]; // 신호 목록에서 보는 종목: 관심 종목 앞 20개 + 알람 감시 종목
let hsDay=null,hsTab='sig',hsHtml='',hsEdit=false,homeSlowT=0; // 열려 있는 신호 목록: null 닫힘 · false 스윙 · true 단타
// 봉이 새로 닫히거나 그 종목 설정이 바뀌면 달라지는 값
const homeKey=(sym,day)=>[Math.floor((Date.now()/1000-8)/(day?900:86400)),...['btcCfg','btcAdxCfg','btcMa30','btcMa30d'].map(k=>lsGetIv(k,sym,'1d')),lsGet('btcSymStrat'),lsGet('btcSymChop'),lsGetIv('btcTa',sym,'1d')].join('|');
function homeOpen(on,fromPop){if(on===homeOn)return;homeOn=on;$('homePage').hidden=!on;document.body.classList.toggle('homeOn',on);clearInterval(homeTm);homeTm=null;
  if(on){if(!fromPop)ovPop('chart');if(hsDay==null)$('homePage').scrollTop=0;homeN=0;homeTick();homeTm=setInterval(homeTick,2000)}
  else{ovPush('chart',()=>homeOpen(true,true));setTimeout(chartFit,0)}navUi();setTimeout(mwTick,0)}
function homeTick(){if(!homeOn||document.hidden)return;if(homeN++%5===0){if(pos.length)posPrices().then(homeDraw);homePrices()}homeDraw();homeScan()}
async function homePrices(){try{const r=await fetch('https://fapi.binance.com/fapi/v1/ticker/price');if(!r.ok)return;const s=new Set([...symFav,...hsSyms()]);(await r.json()).forEach(x=>{if(s.has(x.symbol))homePx[x.symbol]=+x.price});homeDraw()}catch(e){}}
// 분석 결과에서 화면에 쓸 것만: 지금 신호(T), 아직 안 끝난 신호 모두(O), 얼마 전 끝난 신호(E), 작은 선에 그릴 가격 (스윙 최근 1년 · 단타 최근 2일)
const homeSum=(a,B,day)=>({T:a?a.trades.filter(x=>!x.res).map(x=>({d:x.d,en:x.en})).pop()||null:null,few:!a,
  O:a?a.trades.filter(x=>!x.res).map(x=>({d:x.d,en:x.en,t:x.t,st:x.st,k:!day?'':x.k==='vb'?'변동성 돌파':x.k==='bo'?BO_D+'일 돌파':x.full?'확정 진입':x.cf?'선진입, 확정됨':'선진입'})):[],
  E:a?a.trades.filter(x=>x.res&&x.xt).slice(-6).map(x=>({d:x.d,en:x.en,t:x.t,xt:x.xt,ex:x.exit})):[],P:B.slice(day?-192:-365).map(b=>b.c)});
async function homeOne(sym,day){const [k,dd]=await Promise.all([day?dayK(sym,'futures',2):swingK(sym,'futures',2),swingK(sym,'futures',2).then(x=>x&&x.slice(-1000))]);if(!k||!dd)return null;
  const now=Date.now(),B=k.filter(x=>x[6]<now).map(toBar),D=dd.filter(x=>x[6]<now).map(toBar),g={symbol,daily};let a=null;
  if(B.length>=80){symCfgUse(sym);try{symbol=sym;daily=D;a=day?dayAnalyse(B):analyse(B)}finally{symbol=g.symbol;daily=g.daily;symCfgUse(viewSym)}} // 알람 검사와 같은 방식: 그 종목 설정으로 계산하고 바로 되돌림
  return homeSum(a,B,day)}
// 한 번에 하나씩, 지금 모드 목록부터 (보는 모드나 관심 종목이 바뀌면 다음 것부터 바로 따름). 차트 시세를 먼저 받게 기다렸다가 시작
// 처음 보는 종목은 예전 봉까지 받아 요청이 많으므로, 9번째 관심 종목부터는 3초에 하나씩 (바이낸스 요청 한도)
function homeNext(){for(const day of hsDay??dayOn?[true,false]:[false,true])for(const sym of hsSyms()){const id=sym+'|'+day,key=homeKey(sym,day),o=homeRes.get(id);if(!o||o.key!==key||(!o.sum&&Date.now()-o.err>=30e3))return{sym,day,id,key,o}}return null}
async function homeScan(){if(homeBusy||(!bars.length&&liveKind!=='off'))return;homeBusy=true;
  try{for(let q;homeOn&&!document.hidden&&(q=homeNext());){const {sym,day,id,key,o}=q;
      if(homeSyms().indexOf(sym)>=HOME_FAST&&!(day?dayHC:swC)[sym+'|futures']){if(Date.now()-homeSlowT<3e3){await new Promise(z=>setTimeout(z,500));continue}homeSlowT=Date.now()}
      let sum=null;try{sum=await homeOne(sym,day)}catch(e){}
      homeRes.set(id,sum?{key,sum}:{key,err:Date.now(),old:o&&(o.sum||o.old)});homeDraw()}}finally{homeBusy=false}}
// 차트에 열려 있는 종목·모드는 차트가 계산한 결과를 그대로 (두 화면이 다르게 보이지 않게)
const homePx1=(sym,s)=>sym===symbol&&bars.length?bars[bars.length-1].c:homePx[sym]??(s&&s.P.length?s.P[s.P.length-1]:null);
const homeIc=b=>`<span class="ic">${HOME_IC.has(b)?`<img src="icons/coins/${b.toLowerCase()}.svg" alt="">`:jnEsc(b[0])}</span>`;
const homeGet=(sym,day)=>{if(sym===symbol&&day===dayOn&&lastAn&&SB().length)return{sum:homeSum(lastAn,SB(),day)};const o=homeRes.get(sym+'|'+day);return o?{sum:o.sum||o.old,err:!!o.err}:null};
function homeSpark(P,c){const n=Math.max(1,Math.floor(P.length/60)),Q=P.filter((v,i)=>i%n===0||i===P.length-1);if(Q.length<2)return '';const lo=Math.min(...Q),hi=Math.max(...Q),L=Q.map((v,i)=>[2+i/(Q.length-1)*66,30-(v-lo)/(hi-lo||1)*26].map(z=>z.toFixed(1))),e=L[L.length-1];
  return `<svg viewBox="0 0 72 34" fill="none" aria-hidden="true"><polyline points="${L.map(z=>z.join()).join(' ')}" stroke="${c}" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"/><circle cx="${e[0]}" cy="${e[1]}" r="2.6" fill="${c}"/></svg>`}
function homeRow(sym){const b=sym.replace(/USDT$/,'');
  if(hsEdit)return `<div class="homeK ed">${homeIc(b)}<span><b>${jnEsc(NAMES[b]||b)}</b><small>${jnEsc(b)}</small></span><button type="button" class="del" data-del="${jnEsc(sym)}" aria-label="${jnEsc(NAMES[b]||b)} 삭제">삭제</button></div>`;
  const r=homeGet(sym,hsDay),s=r&&r.sum,T=s&&s.T,px=homePx1(sym,s);
  const m=T&&px!=null?(T.d==='up'?1:-1)*(px-T.en)/T.en*100:null,col=m==null?'#7f8898':m>=0?'#2fd39a':'#ff6b78';
  const v=m!=null?jnSign(m,2)+'%':!s?(r&&r.err?'못 불러옴':hsSyms().includes(sym)?'…':'—'):s.few?'자료 부족':'대기';
  return `<button type="button" class="homeK" data-s="${jnEsc(sym)}">${homeIc(b)}<span><b>${jnEsc(NAMES[b]||b)}</b><small>${px==null?'…':pfmt(px)}</small></span><span>${s?homeSpark(s.P,col):''}</span><span class="v"><b style="color:${m==null?'#9aa3b2':col}">${v}</b>${T?`<small>${T.d==='up'?'롱':'숏'} 신호</small>`:''}</span></button>`}
// ── 신호 목록: 홈에서 스윙·단타를 누르면. 방금 난 신호와 전에 나서 이어지는 신호를 나눠 보여 줌. 시각은 신호가 확정된 때(봉 마감)
const HS_NEW=day=>day?3600:86400,HS_END=day=>day?86400:30*86400; // 새 신호로 볼 시간 · 끝난 신호를 보여 줄 시간 (단타 / 스윙)
const hsAgo=s=>s<60?'방금':s<3600?`${Math.floor(s/60)}분 전`:s<86400?`${Math.floor(s/3600)}시간 전`:`${Math.floor(s/86400)}일 전`;
const hsAt=(t,day)=>{const d=new Date(t*1000),y=d.getUTCFullYear(),D=`${y!==new Date(Date.now()+KST*1000).getUTCFullYear()?y+'년 ':''}${d.getUTCMonth()+1}월 ${d.getUTCDate()}일`;if(!day)return D+' 일봉';const e=new Date((t+900)*1000);return `${e.getUTCMonth()+1}월 ${e.getUTCDate()}일 ${p2(e.getUTCHours())}:${p2(e.getUTCMinutes())}`}; // 스윙은 차트 화살표와 같은 봉 날짜, 단타는 봉이 닫힌 시각
const hsPct=(d,en,p)=>(d==='up'?1:-1)*(p-en)/en*100,hsCol=m=>m==null?'#9aa3b2':m>=0?'#2fd39a':'#ff6b78';
function hsOpen(day,fromPop){if(day===hsDay)return;const was=hsDay;hsDay=day;const on=day!=null;$('homeMain').hidden=on;$('homeSig').hidden=!on;$('homePage').scrollTop=0;
  if(on){if(was==null)ovPush('sig',()=>hsOpen(null,true));hsTabSet('sig');homeScan()}else if(!fromPop)ovPop('sig')}
function hsTabSet(t){hsTab=t;hsEdit=false;document.querySelectorAll('.hsTabs button').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===t));homeDraw()}
// 내 포지션 한 줄: 일지에 적은 포지션 전부의 손익 합 (모드와 상관없이 같음). 누르면 일지
function hsPos(){const e=$('homePos'),P=pos.map(posCalc).filter(c=>c.pnl!=null),sum=P.reduce((q,c)=>q+c.pnl,0);e.classList.toggle('none',!pos.length);
  e.textContent=!pos.length?'없음':P.length?jnSign(sum,2)+' USDT':'…';e.style.color=!P.length?'':sum>=0?'var(--up)':'var(--dn)';
  $('homePosS').textContent=!pos.length?'일지에 적으면 손익이 보여요':`${pos.length}개${P.length?'':' · 가격 불러오는 중'}`}
function hsDraw(){hsPos();$('hsTi').textContent=hsDay?'단타':'스윙';
  const fav=hsTab==='fav',L=[...new Set(symFav)];if(!L.length)hsEdit=false;
  $('hsFavH').hidden=!fav;$('hsDel').hidden=!L.length;$('hsDel').textContent=hsEdit?'완료':'삭제';$('hsDel').setAttribute('aria-pressed',hsEdit);
  const h=fav?L.map(homeRow).join('')+(L.length>HOME_MAX&&!hsEdit?`<p class="homeNo">신호는 앞에서 ${HOME_MAX}개까지만 확인해요.</p>`:'')||'<p class="homeNo">종목 추가를 눌러 관심 종목을 넣어 보세요.</p>':hsSigHtml();if(h!==hsHtml){hsHtml=h;$('hsList').innerHTML=h}}
function hsSigHtml(){const day=hsDay,bar=day?900:86400,now=Date.now()/1000+KST,S=hsSyms(),R=S.map(sym=>({sym,b:sym.replace(/USDT$/,''),r:homeGet(sym,day)})),nm=x=>jnEsc(NAMES[x.b]||x.b),mode=day?'단타':'스윙';
  const age=t=>Math.max(0,now-t-bar),O=R.flatMap(x=>x.r&&x.r.sum?x.r.sum.O.map(q=>({...x,q,px:homePx1(x.sym,x.r.sum)})):[]).sort((a,b)=>b.q.t-a.q.t);
  const E=R.flatMap(x=>x.r&&x.r.sum?x.r.sum.E.filter(q=>age(q.xt)<HS_END(day)).map(q=>({...x,q})):[]).sort((a,b)=>b.q.xt-a.q.xt);
  const wait=R.filter(x=>x.r&&x.r.sum&&!x.r.sum.O.length),bad=R.filter(x=>x.r&&!x.r.sum),left=R.filter(x=>!x.r).length;
  const card=({sym,b,q,px,...x})=>{const m=px==null?null:hsPct(q.d,q.en,px);
    return `<button type="button" class="hsC${age(q.t)<=HS_NEW(day)?' new':''}" data-s="${jnEsc(sym)}"><span class="hsT">${homeIc(b)}<span class="n"><b>${jnEsc(NAMES[b]||b)}</b><small><i class="${q.d}">${q.d==='up'?'롱':'숏'}</i>${q.k?' '+q.k:''}</small></span><span class="v"><b style="color:${hsCol(m)}">${m==null?'…':jnSign(m,2)+'%'}</b><small>신호 뒤 손익</small></span></span>`+
      `<span class="hsW">${hsAt(q.t,day)} 신호<em>${hsAgo(age(q.t))}</em></span>`+
      `<span class="hsP">${[['신호 가격',pfmt(q.en)],['지금 가격',px==null?'…':pfmt(px)],['손절가',q.st==null?'없음':pfmt(q.st)]].map(([k,v])=>`<span><small>${k}</small>${v}</span>`).join('')}</span></button>`};
  const sec=(t,d,h)=>h?`<div class="homeW"><b>${t}</b><small>${d}</small></div>${h}`:'';
  const N=O.filter(x=>age(x.q.t)<=HS_NEW(day)),K=O.filter(x=>age(x.q.t)>HS_NEW(day));
  let h=left?`<p class="homeNo">종목 확인 중 ${S.length-left} / ${S.length}</p>`:!S.length?'<p class="homeNo">관심 종목 탭에서 종목을 추가하면 신호를 확인해요.</p>':!O.length&&!bad.length?`<p class="homeNo">지금 ${mode} 신호가 난 종목이 없어요.</p>`:'';
  h+=sec('새 신호',day?'최근 1시간':'최근 하루',N.map(card).join(''))+sec('이어지는 신호','전에 난 신호, 새 진입 아님',K.map(card).join(''));
  h+=sec('끝난 신호',day?'최근 하루':'최근 30일',E.map(x=>{const m=hsPct(x.q.d,x.q.en,x.q.ex);return `<button type="button" class="hsE" data-s="${jnEsc(x.sym)}">${homeIc(x.b)}<span><b>${nm(x)}</b><small><i class="${x.q.d}">${x.q.d==='up'?'롱':'숏'}</i> ${hsAt(x.q.xt,day)}에 끝남</small></span><b style="color:${hsCol(m)}">${jnSign(m,2)}%</b></button>`}).join(''));
  const chips=L=>`<div class="hsN">${L.map(x=>`<button type="button" data-s="${jnEsc(x.sym)}">${nm(x)}</button>`).join('')}</div>`;
  if(wait.length)h+=sec('신호 없는 종목','누르면 차트',chips(wait));if(bad.length)h+=sec('못 불러온 종목','잠시 뒤 다시 확인',chips(bad));
  return h}
function hsGo(sym){const day=hsDay;homeOpen(false);if(day!==dayOn)setMode(day);if(sym!==symbol)setSymbol(sym);scrollTo(0,0)} // 목록은 열어 둔 채 차트만 위로: 뒤로 가면 목록, 한 번 더 가면 홈
function homeDraw(){if(!homeOn)return;if(hsDay!=null)return hsDraw();
  // 모드 버튼: 신호 목록에 나올, 아직 안 끝난 신호 수
  [['homeSw',false],['homeDay',true]].forEach(([id,day])=>{const b=$(id),G=hsSyms().map(x=>homeGet(x,day)),n=G.reduce((q,g)=>q+(g&&g.sum?g.sum.O.length:0),0);b.classList.toggle('on',day===dayOn);b.querySelector('em').textContent=G.some(g=>!g)?'신호 확인 중':n?`신호 ${n}개`:G.some(g=>!g.sum)?'신호 못 불러옴':'신호 기다리는 중'});
  // 경제 일정(econ.js, app.js보다 늦게 불림): 24시간 안에 주의할 것이 있을 때만
  if(typeof evHot!=='function')return;const now=Date.now()/1000,hot=evHot(now),n=hot[0],eb=$('homeEvBox');eb.hidden=!n;
  if(n)eb.replaceChildren(...[EV_INFO[n.k].n.replace(/\s*\(.*\)/,'')+(hot.length>1?` 외 ${hot.length-1}개`:''),n.t0&&n.t0<=now&&n.t>now?'진행 중':evLeft((n.t0||n.t)-now)].map(t=>{const x=document.createElement('span');x.textContent=t;return x}))}
function homeInit(skip){
  [['homeSw',false],['homeDay',true]].forEach(([id,day])=>$(id).addEventListener('click',()=>hsOpen(day)));
  $('hsBack').addEventListener('click',()=>hsOpen(null));$('hsAdd').addEventListener('click',()=>{hsEdit=false;homeDraw();symAdd=true;symOpen(true)});$('hsDel').addEventListener('click',()=>{hsEdit=!hsEdit;homeDraw()});
  $('hsList').addEventListener('click',e=>{const d=e.target.closest('[data-del]');if(d){favFlip(d.dataset.del);return}const b=e.target.closest('[data-s]');if(b)hsGo(b.dataset.s)});
  document.querySelectorAll('.hsTabs button').forEach(b=>b.addEventListener('click',()=>hsTabSet(b.dataset.t)));
  $('homeSym').addEventListener('click',()=>symOpen(true));$('homeBtn').addEventListener('click',()=>{homeOpen(true);hsOpen(null)});
  $('homePosBox').addEventListener('click',()=>{ptSet('pgJournal','pos',true);pgOpen('pgJournal')});$('homeEvBox').addEventListener('click',()=>pgOpen('pgMkt'));
  document.addEventListener('visibilitychange',homeTick);
  {const m=document.querySelector('meta[name=theme-color]'),c=document.body.classList,f=()=>{const v=c.contains('homeOn')&&!c.contains('setOn')?'#15181e':'#0b0e11';if(m&&m.content!==v)m.content=v};new MutationObserver(f).observe(document.body,{attributes:true,attributeFilter:['class']})} // 폰 맨 위 상태 줄 색도 홈 바탕과 같게
  if(skip){homeOn=true;homeOpen(false)}else homeOpen(true,true)}
function toast(m){const t=$('toast');if(!t)return;t.textContent=m;t.hidden=false;clearTimeout(t._h);t._h=setTimeout(()=>t.hidden=true,3000)}
// 맨 위 메뉴 바: 스크롤해도 종목과 함께 늘 보임. 화면 안 카드로 이동하거나 페이지·설정을 엶
function menuGo(el){if(!el)return;if($('chartWrap').classList.contains('fs'))setFs(false);
  const y=el.getBoundingClientRect().top+scrollY-$('stick').offsetHeight-8;scrollTo({top:Math.max(0,y),behavior:'smooth'});
  el.classList.remove('flash');void el.offsetWidth;el.classList.add('flash')}
// 오른쪽 위 종: 홈·차트·메뉴 페이지에 모두 있고, 알람이 꺼져 있으면 빗금
function alBell(){const l=alarmOn?'알람 켜짐':'알람 꺼짐';document.querySelectorAll('.albtn').forEach(b=>{b.setAttribute('aria-label',l);b.innerHTML=`<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>${alarmOn?'':'<path d="M3 3l18 18"/>'}</svg>`})}
// 지금 보고 있는 화면의 메뉴를 노랗게
function navUi(){const an=!$('anPage').hidden,g=an?'an':pgCur?{pgCalc:'calc',pgTrend:'trend',pgMkt:'mkt',pgTop:'top',pgJournal:'jn',pgPos:'jn'}[pgCur]:homeOn?'home':'';
  document.querySelectorAll('[data-go]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.go===g));document.querySelectorAll('.albtn').forEach(b=>b.setAttribute('aria-pressed',!an&&pgCur==='pgAlarm'))}
// 메뉴 페이지: 한 번에 하나만 열림, 휴대폰 뒤로 가기로 닫힘
let pgCur=null;
function pgOpen(id,fromPop){if(pgCur===id)return;const prev=pgCur;
  if(prev){$(prev).hidden=true;pgCur=null;if(!fromPop)ovPop('pg');if(prev==='pgJournal'){clearInterval(posTm);posTm=null}if(prev==='pgPos')pzHide();if(prev==='pgMkt'||prev==='pgTrend'){if(prev==='pgTrend')whStop(true);clearTimeout(mkTm);mkTm=null}}
  if(id){if($('chartWrap').classList.contains('fs'))setFs(false);const pg=$(id);pg.hidden=false;pg.scrollTop=0;pgCur=id;pgSub();ovPush('pg',()=>{pgOpen(null,true);if(id==='pgPos')pzBack()});if(id==='pgPos')pzShow();if(id==='pgTrend'){prepDraw(true);ciLoad();mktLoad()}if(id==='pgMkt')mktLoad();if(id==='pgJournal'){jnOpen=null;jnDraw();posDraw();posRun()}}
  navUi();
  document.body.classList.toggle('setOn',!!id||!$('setPage').hidden||!$('anPage').hidden);setTimeout(mwTick,0)}
function pgSub(){document.querySelectorAll('.pg .pgsub').forEach(el=>el.textContent=pgCur==='pgTop'?'바이낸스 선물 · 종목을 누르면 그 차트로 가요':`${(NAMES[base()]?NAMES[base()]+' ':'')+base()} · ${dayOn?'단타 15분봉':'스윙 일봉'} 기준`)}
// 휴대폰 세로: 차트가 아래 탭 바 바로 위까지 남은 높이를 꽉 채움 (거래소 앱처럼)
function chartFit(){const c=$('chart'),w=$('chartWrap');if(!c||!w)return;
  if(w.classList.contains('fs')||$('panes').classList.contains('split')||innerWidth>900||(innerWidth>innerHeight&&innerHeight<=520)){c.style.height='';return}
  const top=c.getBoundingClientRect().top+scrollY,below=($('ind').hidden?0:$('ind').offsetHeight)+($('scInd').hidden?0:$('scInd').offsetHeight)+($('taPanes').hidden?0:$('taPanes').offsetHeight),nav=$('menuBar').offsetHeight||0;
  c.style.height=Math.max(300,Math.round(innerHeight-top-below-nav-6))+'px'}
function menuInit(){
  addEventListener('resize',chartFit);if('ResizeObserver' in window){const ro=new ResizeObserver(()=>requestAnimationFrame(chartFit));['ind','taPanes','stick'].forEach(id=>$(id)&&ro.observe($(id)));ro.observe(document.querySelector('header.pxhead'))}setTimeout(chartFit,0);
  document.querySelectorAll('.anhead').forEach(h=>{const b=document.createElement('button');b.type='button';b.className='ico albtn';b.title='신호 알람 기록';(h.querySelector('.helpbtn')||h.querySelector('b')).after(b)});alBell();
  document.querySelectorAll('.albtn').forEach(b=>b.addEventListener('click',()=>{if(!$('anPage').hidden)$('anClose').click();pgOpen('pgAlarm')}));
  $('menuBar').addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(!b)return;const g=b.dataset.go;
    if(g!=='an'&&!$('anPage').hidden)$('anClose').click();
    if(g==='home'){if(homeOn&&!pgCur)$('homePage').scrollTop=0;pgOpen(null);homeOpen(true);hsOpen(null)}else if(g==='an'){pgOpen(null);nav('bt')}else if(g==='calc')pgOpen('pgCalc');else if(g==='trend')pgOpen('pgTrend');else if(g==='mkt')pgOpen('pgMkt');else if(g==='jn')pgOpen('pgJournal');else if(g==='top')nav('top')});
  document.querySelectorAll('.pg').forEach(pg=>{pg.querySelector('[data-close]').addEventListener('click',()=>pgOpen(null))});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&pgCur&&$('setPage').hidden&&$('symPage').hidden)pgOpen(null)});
  $('pgTop').addEventListener('click',e=>{if(e.target.closest('.toprow:not(.tophead)'))setTimeout(()=>pgOpen(null),0)}); // Top10에서 종목을 고르면 차트로
  ['symE180','symEbo'].forEach(id=>$(id)&&$(id).addEventListener('change',symStratSet));$('symChop')&&$('symChop').addEventListener('change',symChopSet);
  // 큰 가격이 화면 밖으로 나가면 메뉴 줄 옆에 작은 가격
  const px=$('px'),mini=$('pxMini'),cp=()=>{mini.textContent=px.textContent==='—'?'':px.textContent;mini.style.color=$('chg').style.color||''};
  new MutationObserver(cp).observe(px,{childList:true,characterData:true,subtree:true});new MutationObserver(cp).observe($('chg'),{attributes:true,childList:true,subtree:true});
  if('IntersectionObserver' in window)new IntersectionObserver(([en])=>mini.classList.toggle('on',!en.isIntersecting),{rootMargin:`-${$('stick').offsetHeight}px 0px 0px 0px`}).observe(px);
}
function setSymbol(v){if(allV){if(allV.go)allV.go=false;else allOff()}scaleSync(true);
  v=String(v||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(!v)return;if(!/USDT$/.test(v))v+='USDT';
  symInit=true;symbol=viewSym=v;profLoad();symCfgUse(v);profUi();riskLoad(); // 종목별 기본값이 있는 종목을 오가면 설정 칸 표시도 다시
  if(pgCur)setTimeout(pgSub,0);
  $('symBtnT').textContent=(NAMES[base()]?NAMES[base()]+' ':'')+base();symRecent(v);
  $('symName').textContent=NAMES[base()]||base();
  document.title=(NAMES[base()]||base())+' · Chart Signal';
  btTok++;$('btRun').disabled=false;lastData=null;plan=null;bars=[];sbars=[];daily=[];vpMap=new Map();sigVp=new Map();fundT=[];fundR=[];$('vpWhy').hidden=true;['btTab','btAll','rk','save','anWarn'].forEach(id=>$(id).hidden=true);anClear();anTabs();optDraw();$('btMsg').textContent='';$('btRun').textContent='과거 데이터 분석'; // 결과를 지웠으니 탭도 '설정'으로 (안 그러면 빈 성적 탭만 남음)
  ['plan','pal','pen','pst','pres','pstat','rAdx','rNext','state'].forEach(id=>{$(id).textContent='—';$(id).style.color=''});$('log').innerHTML='';
  // 앞 종목·모드의 신호가 새로 계산될 때까지(또는 신호 봉을 못 받았을 때) 남지 않게 모두 지움: 차트의 진입가·손절 가로선, 신호 봉 POC, 상태·점수 카드
  lastA=lastAn=sigCtx=null;plines.forEach(p=>candle.removePriceLine(p));plines=[];lqDraw();['nowSum','psSum'].forEach(id=>{$(id).textContent='계산 중…';$(id).style.color='var(--mute)'});['nowRows','psRows'].forEach(id=>$(id).replaceChildren());
  $('psL').textContent='롱 —';$('psS').textContent='숏 —';$('psBL').style.width=$('psBS').style.width='0%';calc();
  $('px').textContent='—';$('chg').textContent='';mwStop();mwKey='';mwHot=new Map();mwPaint={};mwS&&mwS.setData([]);candle.setData([]);candle.setMarkers([]);$('ohlc').innerHTML='';stopS.setData([]);d180S.setData([]);adxDraw();entS.setData([]);maS.setData([]);myS.forEach(x=>x.setData([]));weekly=[];vwS.setData([]);mpS&&mpS.setData([]);taDraw();['rMa','rVw','rPos'].forEach(id=>{$(id).textContent='—';$(id).style.color=''});
  if(topList.length)topDraw();if(hotList.length)hotDraw();
  homeDraw();load();
}
async function load(){
  const my=++token;
  ivUi();
  $('msg').hidden=false;$('msg').textContent='바이낸스에서 시세를 불러오는 중…';
  if(ws){ws.onclose=null;ws.close();ws=null}
  oldDone=false;loadingOld=false;$('hist').textContent='';
  // 선물 시세가 기본, 선물에 없는 코인만 현물로
  market='futures';let data=await klines('');
  if(my!==token)return;
  if(!data){const f=await klines('',interval,'spot');if(my!==token)return;if(f&&f.length){market='spot';data=f}}
  showMarket();
  const [dd,wk,sg]=await Promise.all([loadDaily(dyPages()),loadWeekly(),loadSig()]);
  if(my!==token)return;
  daily=dd;weekly=wk;sbars=sg||[];
  if(!data){$('msg').textContent=`${symbol} 시세를 불러오지 못했어요. 종목 이름이 맞는지, 인터넷이 연결됐는지 확인해 주세요. 인터넷 연결을 확인한 뒤 새로고침해 주세요.`;setLive('off','연결 안 됨');if(allV)allFail();return}
  bars=data.map(toBar);$('msg').hidden=true;try{lsSet('btcSym',symbol)}catch(e){}
  const lp=bars[bars.length-1].c;PD=lp>=1000?2:lp>=10?3:lp>=1?4:lp>=0.01?5:7;
  const pf={type:'price',precision:PD,minMove:+(10**-PD).toFixed(PD)};candle.applyOptions({priceFormat:pf});d180S.applyOptions({priceFormat:pf});stopS.applyOptions({priceFormat:pf});entS.applyOptions({priceFormat:pf});maS.applyOptions({priceFormat:pf});myS.forEach(x=>x.applyOptions({priceFormat:pf}));vwS.applyOptions({priceFormat:pf});mpS&&mpS.applyOptions({priceFormat:pf});
  // 새 종목에 맞게 화면 초기화: 세로 가격 눈금 자동 맞춤, 가로 확대·위치를 기본값으로 되돌리고 최신 봉으로
  chart.priceScale('right').applyOptions({autoScale:true});
  render();head();
  const ts=chart.timeScale();const bs=bsSaved(),g=rGap(bs);ts.applyOptions({barSpacing:bs,rightOffset:g});ts.resetTimeScale();ts.scrollToPosition(g,false);bsAt=Date.now(); // 움직이는 효과로 옮기면 칸끼리 맞추다 멈출 수 있어 한 번에
  if(allV)allLoad(my);
  connect(my);mwNote();setTimeout(mwTick,0);loadMacro();
}

// 실시간: 바이낸스 선물은 2026년부터 시세 스트림 주소가 /market 아래로 옮겨짐 (예전 /ws 주소는 캔들 데이터를 안 보냄)
let wsSeen=0,wsDog=null,wsTok=-1,liveKind='';
// 상태 동그라미: 초록=실시간 시세가 들어오는 중, 노랑=10초마다 직접 갱신, 회색=기다리는 중, 빨강=끊김
function setLive(kind,text){liveKind=kind;const e=$('live'),d=document.createElement('span');d.textContent='● ';d.style.color={on:'#0ecb81',poll:'#f0b90b',wait:'#848e9c',off:'#f6465d'}[kind];e.replaceChildren(d,text)}
function applyBar(my,b){
  if(my!==token)return;
  const last=bars[bars.length-1];if(last&&b.t<last.t)return;
  if(last&&last.t===b.t){bars[bars.length-1]=b;candle.update(mwRow(b));if(mwWhale())mwSoon();else mwLast();taSoon();if(ohlcT==null||ohlcT===b.t)ohlcMain()}
  else{const nd=last&&dayOf(b.t)!==dayOf(last.t);bars.push(b);render();if(allV&&allV.fit)allFit();if(nd)loadDaily(dyPages()).then(d=>{if(my===token&&d.length){daily=d;render()}})}
  head();calcSoon();
}
function connect(my){
  const host=market==='futures'?'wss://fstream.binance.com/market':'wss://data-stream.binance.vision';
  try{ws=new WebSocket(`${host}/ws/${symbol.toLowerCase()}@kline_${interval}`)}catch(e){setLive('off','실시간 끊김')}
  // 감시(종목마다 한 번만): 20초 넘게 실시간 데이터가 안 오면 REST로 최신 봉을 직접 받아와 갱신
  if(wsTok!==my){wsTok=my;wsSeen=Date.now();clearInterval(wsDog);wsDog=setInterval(async()=>{
    if(my!==token){clearInterval(wsDog);return}
    if(Date.now()-wsSeen<20e3||!bars.length)return;
    const d=await klines(`&startTime=${(bars[bars.length-1].t-KST)*1000}`);if(my!==token||!d)return;
    d.map(toBar).forEach(b=>applyBar(my,b));setLive('poll','10초마다 갱신');
  },10e3)}
  if(!ws)return;
  ws.onopen=()=>{if(Date.now()-wsSeen<20e3)setLive('wait','연결됨 · 시세 기다리는 중')};
  ws.onmessage=ev=>{
    if(my!==token)return;
    const k=JSON.parse(ev.data).k;if(!k)return;wsSeen=Date.now();if(liveKind!=='on')setLive('on','실시간');
    applyBar(my,{t:Math.floor(k.t/1000)+KST,o:+k.o,h:+k.h,l:+k.l,c:+k.c,v:+k.v,qv:+k.q,bv:+k.Q});
  };
  ws.onclose=()=>{if(my===token){if(Date.now()-wsSeen<20e3)setLive('off','재연결 중…');setTimeout(()=>my===token&&connect(my),3000)}};
}

// ───────── 사용성: 바이낸스·트레이딩뷰 휴대폰 앱처럼 ─────────
// 시간 글자를 한국식으로 (축: 2026 · 12월 · 14 · 21:00 / 십자선: 26/12/14 (월) 21:00)
const WD='일월화수목금토',p2=n=>String(n).padStart(2,'0');
function koTick(t,k){if(typeof t!=='number')return '';const d=new Date(t*1000);
  return k===0?String(d.getUTCFullYear()):k===1?(d.getUTCMonth()+1)+'월':k===2?String(d.getUTCDate()):`${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`}
function koTime(t,withTime){if(typeof t!=='number')return '';const d=new Date(t*1000);
  const day=`${p2(d.getUTCFullYear()%100)}/${p2(d.getUTCMonth()+1)}/${p2(d.getUTCDate())} (${WD[d.getUTCDay()]})`;
  return withTime?`${day} ${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}`:day}

// 휴대폰 뒤로 가기: 앱이 꺼지지 않고 열린 창(설정·종목·전체 화면)부터 닫힘
const ovStack=[];let ovSkip=0,ovPend=0; // ovPend: 닫았지만 아직 되돌리지 않은 방문 기록 수
function ovPush(name,close){ovStack.push({name,close});if(ovPend){ovPend--;return} // 창을 닫자마자 다른 화면을 열면(페이지 → 차트) 그 칸을 그대로 씀: 되돌리기와 새로 넣기가 엇갈리면 뒤로 가기에 앱이 꺼짐
  try{history.pushState({ov:ovStack.length},'')}catch(e){}}
function ovPop(name){const i=ovStack.map(o=>o.name).lastIndexOf(name);if(i<0)return;ovStack.splice(i,1);
  if(!ovPend++)setTimeout(()=>{const n=ovPend;ovPend=0;if(n){ovSkip++;history.go(-n)}},0)}
addEventListener('popstate',()=>{if(ovSkip){ovSkip--;return}const o=ovStack.pop();if(o)o.close()});

// 확대(봉 간격) 기억: 종목·시간대를 바꾸거나 다시 열어도 마지막으로 맞춘 확대 그대로
let bsAt=0;
function bsSaved(){let v=8;try{v=+lsGet('btcBs')||8}catch(e){}return Math.min(40,Math.max(2,v))}
function bsKeep(){if(!chart||allV||Date.now()-bsAt<1500)return;const ts=chart.timeScale(),r=ts.getVisibleLogicalRange(),w=ts.width();if(!r||!w)return;
  const v=w/Math.max(1,r.to-r.from);clearTimeout(bsKeep.h);bsKeep.h=setTimeout(()=>{try{lsSet('btcBs',v.toFixed(2))}catch(e){}},400)}

// 차트 위 떠 있는 버튼: 지난 봉을 보고 있으면 » (최신으로), 가격 눈금·확대·위치를 바꿨으면 자동 (기본 보기로 다시 맞춤)
function fabUpd(){if(!chart)return;allUi();
  if(allV&&allV.fit&&!allV.hold&&!allV.re){const q=chart.timeScale().getVisibleLogicalRange();if(q&&(q.from>0||allV.w!==chart.timeScale().width())){const V=allV;V.re=true;requestAnimationFrame(()=>{V.re=false;if(allV===V&&V.fit&&!V.hold)allFit()})}} // 손대지 않았는데 폭이 바뀌거나 아래 칸이 밀면 다시 맞춤
  const ts=chart.timeScale(),r=ts.getVisibleLogicalRange();
  const away=!!(r&&bars.length&&r.to<bars.length-1.5),manual=chart.priceScale('right').options().autoScale===false;
  if($('fabNow').hidden===away)$('fabNow').hidden=!away;const off=allV&&allV.fit?manual:manual||away||!!(r&&ts.width()&&Math.abs(ts.width()/Math.max(1,r.to-r.from)/8-1)>.15);if($('fabAuto').hidden===off)$('fabAuto').hidden=!off;
  const f=$('fab'),pw=chart.priceScale('right').width(),th=ts.height();if(pw&&f._pw!==pw){f._pw=pw;f.style.right=(pw+8)+'px'}if(th&&f._th!==th){f._th=th;f.style.bottom=(th+8)+'px'}}
// 최신 봉으로: 위아래 칸(ADX)이 서로 범위를 맞추느라 움직이는 애니메이션이 멈춰 버려서, 한 번에 이동
// 최신 봉 오른쪽 빈칸(봉 수): 가격 앞 선 이름이 최근 봉을 가리지 않게 최소 64px
const rGap=bs=>Math.max(6,Math.ceil(64/bs));
function goLatest(){if(chart){const ts=chart.timeScale();ts.scrollToPosition(rGap(ts.options().barSpacing),false)}fabUpd()}
// 자동: 화면 전체를 기본 보기로 되돌림. 가로(확대·위치)는 기본 봉 간격으로 최신 봉에 붙이고, 세로 가격 눈금은 보이는 봉에 맞춤
function autoFit(){if(allV){const iv=interval;allOff();if(iv!==interval){setSymbol(symbol);return}}
  [chart,ichart,schart,...mcCharts(),...[...taObj.values()].map(o=>o.pc)].forEach(c=>{if(c)c.priceScale('right').applyOptions({autoScale:true})});
  if(chart){const ts=chart.timeScale();bsAt=Date.now();try{lsSet('btcBs','8')}catch(e){}const g=rGap(8);ts.applyOptions({barSpacing:8,rightOffset:g});ts.resetTimeScale();ts.scrollToPosition(g,false)}
  mcCharts().forEach(c=>{try{c.timeScale().resetTimeScale();c.timeScale().scrollToRealTime()}catch(e){}});fabUpd()}

// 전 구간 보기: 상장 때부터 지금까지를 한 화면에. 다시 누르면 보던 시간대·위치로 돌아감
// 지금 시간대로 ALL_MAX봉이 넘으면(예: 비트코인 15분봉은 25만 봉) 일봉으로 잠깐 바꿔서 보여줌. 바꾼 시간대는 저장하지 않음
// allV={iv,r: 돌아갈 시간대와 보던 구간(끝 봉 기준), t0: 첫 봉 시각(ms), on: 다 불러와 맞춤, fit: 지금 전 구간이 보임}
const ALL_MAX=5000,ALL_MIN=.01;let allV=null;
const allMin=v=>[chart,ichart,schart,...[...taObj.values()].map(o=>o.pc)].forEach(c=>{if(c)c.timeScale().applyOptions({minBarSpacing:v})});
function allUi(){const b=$('allBtn'),on=!!(allV&&allV.fit),busy=!!(allV&&!allV.on);b.setAttribute('aria-pressed',on);b.setAttribute('aria-busy',busy);const t=on?'원래 보던 화면으로':'전 구간 보기: 상장 때부터 지금까지 한눈에';if(b.title!==t)b.title=t}
function allCov(){const r=chart.timeScale().getVisibleLogicalRange(),n=bars.length;return !!r&&n>1&&r.from<=n*.02&&r.to>=n-1-n*.02}
// 오른쪽 60px은 비워서 선 이름표(450일선 등)가 최근 봉을 가리지 않게
function allFit(){if(!allV||!bars.length)return;const n=bars.length;allV.on=allV.fit=true;const w=allV.w=chart.timeScale().width(),k=w>160?w/(w-60):1;chart.priceScale('right').applyOptions({autoScale:true});chart.timeScale().setVisibleLogicalRange({from:-.5,to:n*k-.5});fabUpd()}
// 넓게 본 확대가 '마지막 확대'로 저장되지 않게, 다시 불러올 때까지 bsKeep을 멈춤 (load가 bsAt을 다시 맞춤)
function allEnd(){allV=null;if(chart)allMin(.5);bsAt=Date.now()+60e3}
// 전 구간 보기 상태만 지우고 원래 시간대 값으로 (차트를 새로 불러오는 건 부르는 쪽에서)
function allOff(){if(!allV)return;const v=allV;allEnd();if(v.iv!==interval){interval=v.iv;dayUi()}allUi()}
// 시간대는 그대로 두고 전 구간 보기만 끝냄: 최신 봉, 저장된 확대로
function allLeave(){allEnd();bsAt=Date.now();const ts=chart.timeScale();const bs=bsSaved(),g=rGap(bs);ts.applyOptions({barSpacing:bs,rightOffset:g});ts.resetTimeScale();ts.scrollToPosition(g,false);fabUpd()}
async function allTap(){
  if(!chart||!bars.length||(allV&&!allV.on))return;
  if(allV){if(!allV.fit){allFit();return}
    const v=allV,same=v.iv===interval;allOff();if(!same){setSymbol(symbol);return}
    bsAt=Date.now();const n=bars.length;if(v.r)chart.timeScale().setVisibleLogicalRange({from:n+v.r.from,to:n+v.r.to});fabUpd();return}
  const my=token,r=chart.timeScale().getVisibleLogicalRange(),n=bars.length;
  const V=allV={iv:interval,r:r&&{from:r.from-n,to:r.to-n},t0:null,on:false,fit:false};allUi();
  const d=await klines('&startTime=0'),ok=my===token&&allV===V; // 이 종목의 첫 봉
  if(!ok){if(allV===V){allV=null;allUi()}return}
  if(!d||!d.length){allFail();return}
  V.t0=d[0][0];
  if(ivSec(interval)<86400&&(Date.now()-V.t0)/1000/ivSec(interval)>ALL_MAX){interval='1d';dayUi();V.go=true;setSymbol(symbol);toast(`${ivNm(V.iv)}봉은 너무 많아서 일봉으로 보여줘요 · 다시 누르면 돌아가요`)}
  else allLoad(my)}
function allFail(){const v=allV;if(!v)return;const same=v.iv===interval;allOff();toast('예전 봉을 못 불러왔어요. 잠시 뒤 다시 눌러 주세요');if(!same)setSymbol(symbol)}
// 첫 봉까지 모두 받은 뒤 한 번만 다시 그림
async function allLoad(my){const V=allV,live=()=>my===token&&allV===V;
  while(loadingOld&&live())await new Promise(z=>setTimeout(z,100));
  if(!live())return;loadingOld=true;$('hist').textContent='전 구간 불러오는 중…';
  try{
    const back=async(B,iv,till)=>{let a=B;while(a.length&&a[0].t>till){const d=await klinesR(`&endTime=${(a[0].t-KST)*1000-1}`,iv,3);if(!live()||!d)return null;const o=d.map(toBar).filter(b=>b.t<a[0].t);if(!o.length)break;a=o.concat(a);if(d.length<1000)break}return a};
    const old=oldDone?bars:await back(bars.slice(),interval,-Infinity);
    if(!live())return;if(!old){$('hist').textContent='';loadingOld=false;allFail();return}
    // 200일선에 필요한 일봉도 차트 시작점까지
    const dl=daily.length?await back(daily.slice(),'1d',old[0].t-200*86400):daily;if(!live())return;if(dl)daily=dl;
    // 받는 동안 실시간으로 바뀐 봉은 지금 것을 씀
    if(old[0].t<bars[0].t)bars=old.filter(b=>b.t<bars[0].t).concat(bars);
    oldDone=true;render();allMin(ALL_MIN);allFit();
    const d0=new Date((bars[0].t-KST)*1000);$('hist').textContent=`상장 시점까지 모두 불러왔어요 · ${d0.getUTCFullYear()}.${String(d0.getUTCMonth()+1).padStart(2,'0')}부터 ${bars.length.toLocaleString()}봉`;
  }finally{if(my===token){loadingOld=false;if(allV!==V)$('hist').textContent=''}}}

// 종목 고르기 시트: 검색 · 즐겨찾기(★) · 최근 본 종목 · 바이낸스 선물 전체(거래량 순)와 현재가·24시간 등락
const FAV_DEF=['BTCUSDT','ETHUSDT','SOLUSDT','XRPUSDT','BNBUSDT','DOGEUSDT','ADAUSDT','AVAXUSDT','LINKUSDT'];
let symFav=FAV_DEF.slice(),symRec=[],symTk=null,symTkAt=0,symTab='fav',symAdd=false; // symAdd: 관심 종목 화면의 '종목 추가'로 연 상태. 종목을 누르면 차트로 가지 않고 넣고 뺌
try{const f=JSON.parse(lsGet('btcFav')||'null');if(Array.isArray(f))symFav=f.filter(x=>typeof x==='string');const r=JSON.parse(lsGet('btcRecent')||'null');if(Array.isArray(r))symRec=r.filter(x=>typeof x==='string').slice(0,8)}catch(e){}
function symRecent(v){symRec=[v,...symRec.filter(x=>x!==v)].slice(0,8);try{lsSet('btcRecent',JSON.stringify(symRec))}catch(e){}}
// 관심 종목 넣기·빼기 (종목 검색의 ☆와 홈의 관심 종목 탭이 함께 씀)
function favFlip(s){const on=!symFav.includes(s),b=s.replace(/USDT$/,'');symFav=on?[...symFav,s]:symFav.filter(x=>x!==s);try{lsSet('btcFav',JSON.stringify(symFav))}catch(e){}
  if(!homeOn)return;if(hsDay!=null)toast(`${NAMES[b]||b} ${on?'추가했어요':'삭제했어요'}${!on&&alarmCfg.syms.includes(s)?' · 알람 종목이라 신호에는 계속 나와요':''}`);homeDraw();if(on){homePrices();homeScan()}}
async function symTickers(){if(symTk&&Date.now()-symTkAt<30e3)return;
  try{const r=await fetch('https://fapi.binance.com/fapi/v1/ticker/24hr');if(!r.ok)throw 0;const now=Date.now(),m=new Map();
    (await r.json()).forEach(x=>{if(/^[A-Z0-9]+USDT$/.test(x.symbol)&&now-x.closeTime<3600e3)m.set(x.symbol,{p:+x.lastPrice,c:+x.priceChangePercent,v:+x.quoteVolume})});
    if(m.size){symTk=m;symTkAt=now}}catch(e){if(!symTk)$('symInfo').textContent='가격 목록을 못 불러왔어요. 이름으로 검색하면 바로 열 수 있어요'}}
const pxFmt=p=>p>=1000?p.toLocaleString('en-US',{maximumFractionDigits:2}):p>=100?p.toFixed(2):p>=10?p.toFixed(3):p>=1?p.toFixed(4):p.toPrecision(4);
function symDraw(){const tab=symAdd?'all':symTab,el=$('symList'),q=$('symQ').value.trim().toUpperCase(),qn=$('symQ').value.trim();el.replaceChildren();
  document.querySelectorAll('#symTabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.t===symTab));
  let list;
  if(q){const all=new Set([...(symTk?symTk.keys():[]),...symFav,...symRec]);
    list=[...all].filter(s=>{const b=s.replace(/USDT$/,'');return b.includes(q.replace(/USDT$/,''))||(NAMES[b]||'').includes(qn)});
    const b0=q.replace(/[^A-Z0-9]/g,'').replace(/USDT$/,'');
    list.sort((a,b)=>{const A=a.replace(/USDT$/,''),B=b.replace(/USDT$/,'');return (B===b0)-(A===b0)||(B.startsWith(b0))-(A.startsWith(b0))||((symTk&&symTk.get(b)||{}).v||0)-((symTk&&symTk.get(a)||{}).v||0)});
    if(b0&&!list.includes(b0+'USDT')&&!(symAdd&&symTk))list.push(b0+'USDT')} // 목록에 없어도 직접 열기 (현물에만 있는 코인 등)
  else if(tab==='fav')list=[...symFav,...symRec.filter(x=>!symFav.includes(x))];
  else list=symTk?[...symTk.entries()].sort((a,b)=>b[1].v-a[1].v).map(x=>x[0]):[];
  list.slice(0,150).forEach(s=>{const b=s.replace(/USDT$/,''),t=symTk&&symTk.get(s),row=document.createElement('div');row.className='symrow'+(s===symbol?' cur':'');
    const st=document.createElement('button');st.className='star';st.dataset.fav=s;const fv=symFav.includes(s);st.setAttribute('aria-pressed',fv);st.setAttribute('aria-label',fv?'즐겨찾기 빼기':'즐겨찾기 넣기');st.textContent=fv?'★':'☆';
    const go=document.createElement('button');go.className='go';go.dataset.s=s;
    const nm=document.createElement('span');nm.className='nm';const bb=document.createElement('b');bb.textContent=b;const sm=document.createElement('small');sm.textContent=NAMES[b]||(t?'선물':(q?(symAdd?'':'목록에 없음 · 눌러서 열기'):''));nm.append(bb,sm);
    const px=document.createElement('span');px.className='px';px.textContent=t?pxFmt(t.p):'';
    const ch=document.createElement('span');ch.className='ch';if(t){const i=document.createElement('i');i.textContent=(t.c>=0?'+':'')+t.c.toFixed(2)+'%';i.style.background=t.c>=0?'var(--up)':'var(--dn)';ch.append(i)}
    go.append(nm,px,ch);row.append(st,go);el.append(row)});
  $('symInfo').textContent=!list.length?(tab==='all'&&!q?'불러오는 중…':'찾는 종목이 없어요'):(tab==='fav'&&!q?'☆를 누르면 즐겨찾기에 넣고 빼요 · 최근 본 종목도 여기 보여요':'')}
function symOpen(on,fromPop){const pg=$('symPage'),was=!pg.hidden;if(!on){mcPick=null;symAdd=false}pg.hidden=!on;document.body.classList.toggle('setOn',on||!$('setPage').hidden||!$('anPage').hidden);
  if(on&&!was){$('symQ').value='';$('symTitle').textContent=symAdd?'관심 종목 추가':'종목';$('symTabs').hidden=symAdd;$('symClose').textContent=symAdd?'완료':'닫기';symDraw();pg.scrollTop=0;ovPush('sym',()=>symOpen(false,true));symTickers().then(()=>{if(!pg.hidden)symDraw()})}
  if(!on&&was&&!fromPop)ovPop('sym')}

function uxInit(){
  chart.applyOptions({timeScale:{tickMarkFormatter:koTick}});
  // 차트 두 번 탭(더블클릭) = 가격 눈금 자동 맞춤
  chart.subscribeDblClick(autoFit);if(ichart&&ichart.subscribeDblClick)ichart.subscribeDblClick(autoFit);
  $('fabNow').addEventListener('click',e=>{e.stopPropagation();goLatest()});
  $('fabAuto').addEventListener('click',e=>{e.stopPropagation();autoFit()});
  chart.timeScale().subscribeVisibleLogicalRangeChange(()=>{fabUpd();bsKeep()});
  ['pointerup','touchend','wheel'].forEach(t=>$('chart').addEventListener(t,()=>setTimeout(fabUpd,50),{passive:true}));setInterval(fabUpd,1000);
  $('allBtn').addEventListener('click',allTap);
  // 전 구간 보기: 손으로 움직인 뒤 아직 전 구간이 보이는지 확인
  ['pointerdown','touchstart','wheel'].forEach(t=>$('mainPane').addEventListener(t,()=>{if(allV)allV.hold=true},{passive:true,capture:true}));
  ['pointerup','touchend','touchcancel','wheel'].forEach(t=>addEventListener(t,()=>setTimeout(()=>{if(allV&&allV.on&&allV.hold){allV.hold=false;allV.fit=allCov();fabUpd()}},80),{passive:true}));
  // 설정: 바깥(어두운 곳)을 눌러도 닫힘
  $('setPage').addEventListener('click',e=>{if(e.target===e.currentTarget)cfgOpen(false)});
  // 종목 시트
  $('symBtn').addEventListener('click',()=>symOpen(true));$('symClose').addEventListener('click',()=>symOpen(false));
  $('symPage').addEventListener('click',e=>{if(e.target===e.currentTarget){symOpen(false);return}
    const f=e.target.closest('[data-fav]');if(f){favFlip(f.dataset.fav);symDraw();return}
    const g=e.target.closest('[data-s]');if(g&&symAdd){favFlip(g.dataset.s);symDraw();return}if(g){const k=mcPick;mcPick=null;symOpen(false);if(k){mcPicked(k,g.dataset.s);return}homeOpen(false);if(g.dataset.s!==symbol)setSymbol(g.dataset.s)}});
  $('symQ').addEventListener('input',symDraw);
  $('symQ').addEventListener('keydown',e=>{if(e.key!=='Enter')return;if(symAdd){$('symQ').blur();return}const g=$('symList').querySelector('[data-s]');if(g){$('symQ').blur();g.click()}});
  $('symTabs').addEventListener('click',e=>{const b=e.target.closest('[data-t]');if(!b)return;symTab=b.dataset.t;symDraw();if(symTab==='all')symTickers().then(symDraw)});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('symPage').hidden)symOpen(false)});
}

// 오른쪽 가격축을 위아래로 밀면 봉 높이(세로 배율) 조정, 나머지 차트 영역은 화면 스크롤
// ── 트레이딩뷰 보조지표: 설정 > 보조지표 목록에서 체크하면 차트에 올라가고, ⚙ 로 설정값 바꾸기 (계산은 ta.js) ──
// 가격 위에 겹치는 지표는 메인 차트에, 나머지는 차트 아래 칸을 하나씩 만들어 그림. 켠 지표·설정값은 'btcTa'에 저장 (종목별·봉별 설정 대상)
let taSt=[],taObj=new Map(),taTimer=null,taAt=0,taBusy=false,taG='all',taEdit=null,taCross=null;
const TAL=window.TA?TA.LIST:[];
// 단순·지수 이동평균은 선을 여러 개: ls=[{n:기간,c:색}] (설정값 p.n은 첫 선의 기간과 같게 둠)
const TA_ML=new Set(['sma','ema']),TA_LMAX=10,TA_LC=['#2962ff','#ffd166','#ef476f','#06d6a0','#a78bfa','#f4a261','#4cc9f0','#ff6b9d','#2ecc71','#eaecef'],TA_LN=[20,60,120,200,5,10,50,100,150,300];
const taLsFix=(x,s)=>{const a=Array.isArray(s.ls)?s.ls.filter(l=>l&&typeof l==='object').slice(0,TA_LMAX):[];return(a.length?a:[{n:s.p&&s.p.n}]).map(l=>({n:TA.fix(x,{n:l.n}).n,c:/^#[0-9a-f]{6}$/i.test(l.c)?l.c:TA_LC[0]}))};
const trixSym=()=>interval==='1d'?symbol:null,taDef=x=>x.id==='trix'?trixFix(x,null,trixSym()):TA.fix(x,{});
const taNew=(x,on)=>{const p=taDef(x);return{id:x.id,on,p,...(TA_ML.has(x.id)?{ls:taLsFix(x,{p})}:{})}};
const taGet=x=>{let s=taOf(x.id);if(!s){s=taNew(x,false);taSt.push(s)}return s};
const taLabel=(x,st)=>st.ls?x.n+' '+st.ls.map(l=>l.n).join(' '):TA.label(x,st.p);
const taCalc=(x,st,ctx)=>st.ls?{plots:st.ls.map(l=>l.n>LH_N?{...TA.calc(x,[],{n:l.n},ctx).plots[0],d:lhMa(taKind(x.id),l.n),c:l.c}:{...TA.calc(x,bars,{n:l.n},ctx).plots[0],c:l.c})}:x.id==='trix'?trixCalc(x,st.p,ctx):TA.calc(x,bars,st.p,ctx);
// 일봉 차트의 트릭스는 스윙 신호와 같은 일봉(swingK: 바이낸스 선물 시작일부터)을 앞에 붙여 계산. 차트에 불러온 봉만 쓰면 교차 날짜가 며칠~몇 달 달라져서, 화살표보다 스윙 진입이 먼저 나온 것처럼 보였음
let dpAt=0;const DP={src:null,t0:0,B:[]};
function dayPre(){if(interval!=='1d'||!bars.length)return null;const H=swC[symbol+'|'+market];
  if(!H){if(Date.now()-dpAt>15e3){dpAt=Date.now();const my=token;swingK(symbol,market).then(k=>{if(k&&my===token)taSoon()}).catch(()=>{})}return null}
  const t0=bars[0].t;if(DP.src!==H||DP.t0!==t0){DP.src=H;DP.t0=t0;DP.B=H.map(toBar).filter(b=>b.t<t0)}return DP.B}
// 스윙 모드의 일봉 차트에서는 스윙이 보조지표 값으로 계산한 교차(lastA.sw.crosses)를 화살표로 그대로 그림. 노란 점과 화살표가 따로 계산돼 어긋날 수 없게
const trixSw=()=>!dayOn&&interval==='1d';
// 단기(최대 3600)나 시그널(최대 9999)이 TRIX_LN을 넘으면 봉이 2만 개 넘게 필요할 수 있어 차트에 봉을 늘리지 않고, 긴 이평선처럼 예전 종가만 따로 받아(lhLoad) 앞에 붙임. 일봉은 전체 자료를 이미 쓰므로 제외
const TRIX_LN=500,trixReq=p=>Math.ceil(p.n*6+p.g*2.5),trixBig=p=>p.n>TRIX_LN||p.g>TRIX_LN,trixLong=p=>trixBig(p)&&interval!=='1d';
const TRIX_SHORT='봉 부족 · 값 부정확';
const trixDayNote=(p,have)=>trixBig(p)&&have<trixReq(p)?TRIX_SHORT:'';
const trixWait=(have,w)=>LH.err&&!lhBusy?'예전 봉을 못 받았어요 · 잠시 뒤 다시 시도':`예전 봉 받는 중 ${Math.min(99,Math.floor(have/Math.min(lhMax(),w)*100))}%`;
function trixCalc(x,p,ctx){
  if(trixSw()){const A=sbars.length?sbars.filter(b=>b.t<bars[0].t):null,B=A?A.concat(bars):bars,k=B.length-bars.length,r=TA.calc(x,B,p,ctx),X=lastA&&lastA.sw,at=new Map(bars.map((b,i)=>[b.t,i]));
    return{...r,plots:r.plots.map(q=>({...q,d:A?q.d.slice(k):bars.map(()=>null)})),mk:p.mk&&X?X.crosses.filter(q=>at.has(q.t)).map(q=>({i:at.get(q.t),up:q.d==='up'})):[],note:A?trixDayNote(p,B.length):''}}
  if(trixLong(p)){const w=trixReq(p),A=lhPre(),all=lhAll(A),have=(A?A.k:0)+bars.length;
    if(!all&&(!A||A.k<w))return{...TA.calc(x,[],p,ctx),mk:[],note:trixWait(have,w)};
    const P=lhTail(A,w),k=P.length,r=TA.calc(x,P.concat(bars),p,ctx);
    return{...r,plots:r.plots.map(q=>({...q,d:q.d.slice(k)})),mk:r.mk.filter(m=>m.i>=Math.max(k,SW_I0)).map(m=>({...m,i:m.i-k})),note:all&&have<w?TRIX_SHORT:''}}
  const A=dayPre();if(!A)return TA.calc(x,bars,p,ctx);
  const k=A.length,r=TA.calc(x,A.concat(bars),p,ctx); // 화살표 자리는 스윙 신호와 같음 (SW_I0부터)
  return{...r,plots:r.plots.map(q=>({...q,d:q.d.slice(k)})),mk:r.mk&&r.mk.filter(m=>m.i>=Math.max(k,SW_I0)).map(m=>({...m,i:m.i-k})),note:trixDayNote(p,k+bars.length)}}
function taLoad(){let a=null;try{a=JSON.parse(lsGet('btcTa')||'null')}catch(e){}taSt=(Array.isArray(a)?a:[]).filter(s=>s&&TA.byId(s.id)).map(s=>({id:s.id,on:!!s.on,...(s.id==='trix'&&s.u?{u:1}:{}),p:s.id==='trix'?trixFix(TA.byId(s.id),s,trixSym()):TA.fix(TA.byId(s.id),s.p),...(TA_ML.has(s.id)?{ls:taLsFix(TA.byId(s.id),s)}:{})}))}
function taSave(){try{lsSet('btcTa',JSON.stringify(taSt))}catch(e){}}
const taOf=id=>taSt.find(s=>s.id===id);
const taFmt=v=>{const a=Math.abs(v);return a>=1e5?(v<0?'-':'')+fmtV(a):a>=100?v.toFixed(1):a>=1?v.toFixed(2):a===0?'0':v.toPrecision(3)};
function taDrop(id){const o=taObj.get(id);if(!o)return;if(o.pc){o.pc.remove();o.el.remove()}else o.ser.forEach(s=>{try{chart.removeSeries(s)}catch(e){}});taObj.delete(id)}
function taPane(x){const box=$('taPanes'),el=document.createElement('div');el.className='tapane';
  const lab=document.createElement('div');lab.className='talab';const nm=document.createElement('button');nm.type='button';nm.dataset.cfg=x.id;nm.title='설정값 바꾸기';
  const val=document.createElement('span');val.className='taval';const off=document.createElement('button');off.type='button';off.dataset.off=x.id;off.textContent='✕';off.title='차트에서 빼기';
  lab.append(nm,off,val);el.append(lab);box.append(el);
  const pc=LightweightCharts.createChart(el,{...CH_OPT,rightPriceScale:{borderColor:'#2b3139',minimumWidth:0,scaleMargins:{top:0.12,bottom:0.06}},timeScale:{borderColor:'#2b3139',timeVisible:true,rightOffset:6,barSpacing:8,minBarSpacing:allV&&allV.on?ALL_MIN:.5,visible:false},crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:{time:true,price:false},axisDoubleClickReset:true}});
  // 이 칸을 손으로 움직일 때만 메인 차트를 따라오게 (데이터를 새로 넣을 때 생기는 범위 변화는 무시)
  let act=0;['pointerdown','touchstart','wheel'].forEach(t=>el.addEventListener(t,()=>act=Date.now(),{passive:true,capture:true}));
  pc.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(taBusy||!r||Date.now()-act>4000)return;taBusy=true;try{chart.timeScale().setVisibleLogicalRange(r)}catch(e){}taBusy=false});
  pc.subscribeCrosshairMove(p=>taXs(pc,p));
  return{el,pc,nm,val}}
// 보이는 구간·십자선을 메인 차트와 모든 지표 칸이 같이 움직이게
function taXs(src,p){if(taBusy)return;taBusy=true;try{const t=p&&p.time!=null?p.time:null;taCross=t;xhShow();
  [{pc:chart,s:candle},...[...taObj.values()].filter(o=>o.pc&&o.ser.length).map(o=>({pc:o.pc,s:o.ser[o.ser.length-1]}))].forEach(({pc,s})=>{if(pc===src)return;
   if(t==null){pc.clearCrosshairPosition();return}const i=ohlcFind(bars,t),d=i>=0?(s===candle?{value:bars[i].c}:s.data()[i]):null,v=d&&d.value!=null?d.value:null;if(v!=null)pc.setCrosshairPosition(v,t,s);else pc.clearCrosshairPosition()});
  if(src!==chart){ohlcT=t;ohlcMain()}}catch(e){}taBusy=false;taLegend()}
function taSeries(o,x,pl,k){const host=o.pc||chart,ov=!o.pc,common={priceLineVisible:false,lastValueVisible:!ov,crosshairMarkerVisible:false,title:''};
  if(x.vol)common.priceScaleId='taVol';else if(ov)common.autoscaleInfoProvider=()=>null;
  const fmt=x.vol?{type:'custom',formatter:v=>fmtV(Math.abs(v))}:ov?{type:'price',precision:PD,minMove:+(10**-PD).toFixed(PD)}:{type:'custom',minMove:1e-9,formatter:taFmt};
  let s;if(pl.t==='hist')s=host.addHistogramSeries({...common,priceFormat:fmt,lastValueVisible:false});
  else if(pl.t==='pts')s=host.addLineSeries({...common,priceFormat:fmt,lineVisible:false,pointMarkersVisible:true,pointMarkersRadius:2,color:pl.c||'#2962FF',lastValueVisible:false});
  else s=host.addLineSeries({...common,priceFormat:fmt,color:pl.c,lineWidth:pl.w||1,lastValueVisible:!ov&&k<3});
  if(x.vol)chart.priceScale('taVol').applyOptions({scaleMargins:{top:0.8,bottom:0},visible:false});
  return s}
// 코인베이스 프리미엄 = 코인베이스 현물(USD) 종가 - 이 차트 종가. 코인베이스 공개 시세(키 필요 없음)를 받아 봉 시각에 맞춤
// 코인베이스는 1분·5분·15분·1시간·6시간·1일 봉만 있어서, 차트 봉 간격을 나누는 가장 큰 간격으로 받아 각 봉이 끝나는 순간의 값을 씀
const CB_G=[86400,21600,3600,900,300,60],CB={key:'',raw:new Map(),err:'',busy:false,at:0,stop:false,mk:'',mp:null};
const cbProd=()=>{const b=symbol.replace(/(USDT|USDC|FDUSD|BUSD|USD)$/,'');return b?b+'-USD':''};
const cbG=iv=>iv==='1M'?0:CB_G.find(g=>ivSec(iv)%g===0)||0;
async function cbPage(p,g,end){const st=end-299*g,u=`https://api.exchange.coinbase.com/products/${p}/candles?granularity=${g}&start=${new Date(st*1000).toISOString()}&end=${new Date(end*1000).toISOString()}`;
  const r=await fetch(u);if(r.status===404||r.status===400)throw new Error('nf');if(!r.ok)throw new Error('http');const a=await r.json();if(!Array.isArray(a))throw new Error('http');return a} // [시작 시각, 저가, 고가, 시가, 종가, 거래량]
async function cbEnsure(){const p=cbProd(),g=cbG(interval),key=p+'|'+g+'|'+interval;
  if(key!==CB.key){CB.key=key;CB.raw=new Map();CB.err='';CB.at=0;CB.stop=false;CB.mp=null}
  if(!g){CB.err='이 봉 간격은 코인베이스에 없어요';return}
  if(CB.busy||CB.stop||Date.now()-CB.at<60000||!bars.length)return;CB.busy=true;
  try{const first=!CB.raw.size,from=bars[0].t-KST;let end=Math.floor(Date.now()/1000);
    for(let k=0;k<(first?6:1);k++){const a=await cbPage(p,g,end);if(CB.key!==key)return;a.forEach(x=>CB.raw.set(+x[0],+x[4]));
      if(a.length<200)break;end=Math.min(...a.map(x=>+x[0]))-g;if(end<from)break}
    CB.err='';CB.mp=null}
  catch(e){if(CB.key!==key)return;if(e.message==='nf'){CB.stop=true;CB.err=`코인베이스에 ${p}가 없어요`}else CB.err='코인베이스 시세를 못 받았어요'}
  finally{if(CB.key===key){CB.at=Date.now();CB.busy=false;taSoon()}else CB.busy=false}}
// 봉 시각(차트 시각) → 그 봉이 끝나는 순간의 코인베이스 종가. 아직 안 끝난 마지막 봉은 지금까지 나온 가장 최근 값
function cbMap(){const g=cbG(interval),iv=ivSec(interval);if(!g||!CB.raw.size||!bars.length)return null;const mk=CB.raw.size+'|'+bars.length+'|'+bars[0].t+'|'+bars[bars.length-1].t;
  if(CB.mp&&CB.mk===mk)return CB.mp;const m=new Map(),last=bars.length-1;let latest=-1;CB.raw.forEach((v,k)=>{if(k>latest)latest=k});
  bars.forEach((b,i)=>{const s=b.t-KST;let v=CB.raw.get(s+iv-g);if(v==null&&i===last&&latest>=s&&latest<s+iv)v=CB.raw.get(latest);if(v!=null)m.set(b.t,v)});CB.mp=m;CB.mk=mk;return m}
// 선물 심리 종합 지표용 바이낸스 선물 공개 데이터: 펀딩비(8시간마다, 최근 1000번) · 미결제약정 · 롱숏 계정 비율 · 테이커 매수/매도 비율(최근 30일 안에서 500개)
// 받는 간격은 차트 봉 간격을 나누는 가장 큰 간격(5분~1일). 봉마다 그 봉이 끝나기 전에 나온 가장 최근 값을 씀
const FX_P=[['1d',86400],['12h',43200],['6h',21600],['4h',14400],['2h',7200],['1h',3600],['30m',1800],['15m',900],['5m',300]],FX={key:'',raw:null,err:'',busy:false,at:0,mk:'',mp:null};
const fxPer=iv=>(FX_P.find(x=>iv>=x[1]&&iv%x[1]===0)||FX_P[FX_P.length-1]);
async function fxEnsure(){const iv=ivSec(interval),[pn]=fxPer(iv),key=symbol+'|'+pn;
  if(key!==FX.key){FX.key=key;FX.raw=null;FX.err='';FX.at=0;FX.mp=null}
  if(FX.busy||Date.now()-FX.at<60000)return;FX.busy=true;
  try{const q=`symbol=${symbol}`,g=`${q}&period=${pn}&limit=500`,first=!FX.raw,old=FX.raw||{fr:[],oi:[],ls:[],tk:[]},A=(a,tk,vk)=>Array.isArray(a)?a.map(x=>[Math.floor(+x[tk]/1000),+x[vk]]).filter(x=>isFinite(x[1])):[];
    const mg=(a,b)=>{const m=new Map(a);b.forEach(x=>m.set(x[0],x[1]));return [...m].sort((x,y)=>x[0]-y[0])};
    // 처음엔 30일 전까지 거슬러 받기 (한 번에 500개, 최대 6번), 그 뒤엔 1분마다 최근 것만
    const hist=async(u,tk,vk)=>{let out=[],end=0;for(let k=0;k<(first?6:1);k++){const a=A(await mkJ(u+(end?`&endTime=${end}`:'')),tk,vk);out=mg(out,a);if(a.length<500)break;const t0=Math.min(...a.map(x=>x[0]));if(Date.now()/1000-t0>29.5*86400)break;end=t0*1000-1}return out};
    const [fr,oi,ls,tk]=await Promise.all([mkJ(`/fapi/v1/fundingRate?${q}&limit=1000`).then(a=>A(a,'fundingTime','fundingRate')),hist(`/futures/data/openInterestHist?${g}`,'timestamp','sumOpenInterest'),hist(`/futures/data/globalLongShortAccountRatio?${g}`,'timestamp','longShortRatio'),hist(`/futures/data/takerlongshortRatio?${g}`,'timestamp','buySellRatio')]);
    if(FX.key!==key)return;const r={fr:mg(old.fr,fr),oi:mg(old.oi,oi),ls:mg(old.ls,ls),tk:mg(old.tk,tk)};
    if(!r.fr.length&&!r.oi.length&&!r.tk.length)FX.err='바이낸스 선물에 이 종목 데이터가 없어요';else{FX.raw=r;FX.err=''}FX.mp=null}
  catch(e){if(FX.key===key)FX.err='선물 데이터를 못 받았어요'}
  finally{if(FX.key===key){FX.at=Date.now();FX.busy=false;taSoon()}else FX.busy=false}}
// 봉마다 값 배열로 맞춤 (그 봉이 끝나기 전에 나온 가장 최근 값, 데이터가 시작되기 전 봉은 비움)
function fxMap(){if(!FX.raw||!bars.length)return null;const mk=FX.at+'|'+bars.length+'|'+bars[0].t+'|'+bars[bars.length-1].t;if(FX.mp&&FX.mk===mk)return FX.mp;
  const iv=ivSec(interval),al=a=>{const o=Array(bars.length).fill(null);let j=-1;bars.forEach((b,i)=>{const e=b.t-KST+iv;while(j+1<a.length&&a[j+1][0]<e)j++;if(j>=0)o[i]=a[j][1]});return o};
  FX.mp={fr:al(FX.raw.fr),oi:al(FX.raw.oi),ls:al(FX.raw.ls),tk:al(FX.raw.tk)};FX.mk=mk;return FX.mp}
function fxNote(){if(FX.err)return' · '+FX.err;if(!FX.raw)return' · 선물 데이터 받는 중';const o=FX.raw.oi[0]||FX.raw.tk[0];if(!o)return'';const d=Math.max(1,Math.round((Date.now()/1000-o[0])/86400));return` · 최근 ${d}일 (바이낸스가 30일까지만 줘요)`}
// ── 아주 긴 이평선(기간 2000 초과, 최대 100000)용 예전 종가 ──
// 차트에 10만 봉을 넣으면 휴대폰이 느려지므로, 차트 첫 봉보다 앞의 시각·종가만 따로 받아 계산에만 씀. 받은 값은 기기(IndexedDB)에 보관해 다음엔 새 봉만 받음
// LH: key 종목|시장|봉, t·c 시각·종가(시간순, 빈틈 없음), to 여기까지 빈틈 없이 받음, done 상장 첫 봉까지 받음, err 마지막 실패 시각
const LH_N=2000,LH_CAP=300000,lhNew=key=>({key,t:new Float64Array(0),c:new Float64Array(0),to:0,done:false,err:0});
let LH=lhNew(''),lhBusy=0,LHC=null;
const lhKey=()=>symbol+'|'+market+'|'+interval,taKind=id=>id==='ema'?'E':'S';
// 필요한 봉 수: 단순은 기간만큼, 지수는 첫 값의 영향이 사라지도록 기간×3
const lhReq=(kind,n)=>kind==='E'?Math.min(n*3,LH_CAP):n;
// 이 봉 간격으로 있을 수 있는 최대 봉 수 (가장 이른 상장일 기준). 이보다 긴 기간은 받아 봐야 못 그림
const lhMax=()=>Math.min(LH_CAP,Math.ceil((Date.now()/1000-Date.parse(market==='spot'?'2017-08-17':FUT0[symbol]||'2019-09-08')/1000)/ivSec(interval)));
function lhWant(){const L=[];
  taSt.forEach(s=>{if(s.on&&s.ls)s.ls.forEach(l=>{if(l.n>LH_N)L.push([taKind(s.id),l.n])})});
  if(myOn)myMA.forEach(d=>{const rt=14400/ivSec(interval);if(d.on&&d.tf==='4h'&&d.n>LH_N&&rt>=1)L.push([d.kind,Math.round(d.n*rt)])});
  if(netOn)NET_P.forEach(p=>{if(p>LH_N)L.push([netCfg.kind,p])});
  const tr=taOf('trix'),mx=lhMax();return Math.max(tr&&tr.on&&trixLong(tr.p)?trixReq(tr.p):0,...L.filter(([,n])=>n<=mx).map(([k,n])=>lhReq(k,n)))}
// 차트 첫 봉 바로 앞까지의 종가: k 개수, ps 누적합, em 기간별 지수 이평 끝값. 아직 이어지지 않으면 null
function lhPre(){if(!bars.length||LH.key!==lhKey()||LH.to<bars[0].t)return null;const t0=bars[0].t;
  if(!LHC||LHC.c!==LH.c||LHC.t0!==t0){let a=0,b=LH.t.length;while(a<b){const m=(a+b)>>1;if(LH.t[m]<t0)a=m+1;else b=m}
    const ps=new Float64Array(a+1);for(let i=0;i<a;i++)ps[i+1]=ps[i]+LH.c[i];LHC={c:LH.c,t0,k:a,ps,em:new Map()}}
  return LHC}
// 차트 첫 봉 바로 앞의 종가 n개를 봉 모양으로 (트릭스 계산용)
function lhTail(A,n){if(!A)return[];if(!A.tail||A.tn!==n){A.tn=n;A.tail=Array.from(LH.c.subarray(Math.max(0,A.k-n),A.k),c=>({c}))}return A.tail}
const lhAll=A=>oldDone||!!(A&&LH.done); // 상장 첫 봉까지 다 있음
function lhMa(kind,n){const N=bars.length,o=Array(N).fill(null),A=lhPre(),k=A?A.k:0;
  if(kind==='E'){if(k+N<n||(k+N<lhReq(kind,n)&&!lhAll(A)))return o;const al=2/(n+1);let p=null;
    if(k){p=A.em.get(n);if(p==null){p=A.c[0];for(let i=1;i<k;i++)p+=al*(A.c[i]-p);A.em.set(n,p)}}
    for(let i=0;i<N;i++){p=p==null?bars[i].c:p+al*(bars[i].c-p);if(k+i+1>=n)o[i]=p}return o}
  const q=[0];for(let i=0;i<N;i++){q.push(q[i]+bars[i].c);const j=k+i+1-n;if(j<0)continue;o[i]=(j<k?A.ps[k]-A.ps[j]+q[i+1]:q[i+1]-q[j-k])/n}
  return o}
// 값이 아직 없을 때 보여줄 말 (받는 중 % · 봉 부족)
function lhWait(kind,n){const A=lhPre(),have=(A?A.k:0)+bars.length,mx=lhMax(),nf=v=>v.toLocaleString('en-US');
  if(lhAll(A))return have<n?`봉 부족 (${ivNm(interval)}봉이 ${nf(have)}개뿐)`:'';
  if(n>mx)return `봉 부족 (${ivNm(interval)}봉은 많아야 약 ${nf(mx)}개)`;
  if(LH.err&&!lhBusy)return '예전 봉을 못 받았어요 · 잠시 뒤 다시 시도';
  return `예전 봉 받는 중 ${Math.min(99,Math.floor(have/Math.min(mx,lhReq(kind,n))*100))}%`}
const lhDb=(mode,f)=>new Promise(ok=>{try{const q=indexedDB.open('btcLong',1);q.onupgradeneeded=()=>q.result.createObjectStore('h');q.onerror=()=>ok(null);
  q.onsuccess=()=>{const D=q.result;try{const tx=D.transaction('h',mode),g=f(tx.objectStore('h')),end=v=>{D.close();ok(v)};tx.oncomplete=()=>end(g?g.result:null);tx.onerror=tx.onabort=()=>end(null)}catch(e){D.close();ok(null)}}}catch(e){ok(null)}});
// 알람 서버(헤드리스)에선 안 받음: 신호와 무관하고 알람만 늦어짐
// 최대 8개(종목·봉 조합)까지 보관, 넘으면 비우고 새로 시작
const lhSave=H=>lhDb('readwrite',S=>{const c=S.count();c.onsuccess=()=>{if(c.result>=8)S.clear();S.put({t:H.t,c:H.c,to:H.to,done:H.done},H.key)}});
function lhWarm(){if(navigator.webdriver||!bars.length||oldDone||lhBusy===token||Date.now()-LH.err<10e3)return;const w=lhWant();if(!w)return;
  const A=lhPre();if(A&&(LH.done||A.k>=w))return;lhLoad()}
async function lhLoad(){const my=token,key=lhKey(),iv=interval,live=()=>my===token,join=(a,b)=>{const o=new Float64Array(a.length+b.length);o.set(a);o.set(b,a.length);return o};
  lhBusy=my;let H=null,ch=false;
  try{
    if(LH.key===key)H=LH;
    else{const s=await lhDb('readonly',S=>S.get(key));if(!live())return;H=lhNew(key);if(s&&s.t&&s.t.length&&s.t.length===s.c.length)Object.assign(H,{t:s.t,c:s.c,to:s.to,done:s.done});LH=H}
    H.err=0;const T=L=>Float64Array.from(L,b=>b.t),C=L=>Float64Array.from(L,b=>b.c);
    // 보관해 둔 마지막 봉부터 차트 첫 봉까지 잇기
    while(H.t.length&&H.to<bars[0].t){const e=H.t[H.t.length-1],d=await klinesR(`&startTime=${(e-KST)*1000+1}`,iv,3);if(!live())return;if(!d){H.err=Date.now();return}
      const t0=bars[0].t,o=d.map(toBar).filter(b=>b.t>e&&b.t<t0);ch=true;if(o.length){H.t=join(H.t,T(o));H.c=join(H.c,C(o))}
      if(d.length<1000||o.length<d.length)H.to=t0}
    if(!H.t.length)H.to=bars[0].t;
    while(!H.done&&!oldDone){const A=lhPre();if(A&&A.k>=lhWant())break;
      const e=H.t.length?H.t[0]:H.to,d=await klinesR(`&endTime=${(e-KST)*1000-1}`,iv,3);if(!live())return;if(!d){H.err=Date.now();return}
      const o=d.map(toBar).filter(b=>b.t<e);if(o.length){H.t=join(T(o),H.t);H.c=join(C(o),H.c)}ch=true;
      if(d.length<1000||!o.length)H.done=true;taSoon();await new Promise(z=>setTimeout(z,60));if(!live())return}
  }finally{if(lhBusy===my)lhBusy=0;if(ch&&H.t.length)lhSave(H);if(live()){taDraw();myDraw();netReq&&netReq()}}}
// 긴 기간 트릭스는 3중 EMA라 앞쪽 봉이 모자라면 값과 시그널 교차가 틀어짐 → 단기×6 + 시그널×2.5가 될 때까지 예전 봉을 더 받음 (실패하면 10초 뒤 다시)
// 단순·지수 이동평균도 긴 기간(예: 1400)이면 처음 받은 1000봉으로는 모자람 → 단순은 기간+500봉, 지수는 기간×3봉까지
// 2000봉이 넘는 기간은 차트에 봉을 더 넣지 않고 아래 lhLoad가 종가만 따로 받음
let taWarmAt=0;
const taNeed=s=>s.ls?Math.max(0,...s.ls.filter(l=>l.n<=LH_N).map(l=>s.id==='ema'?l.n*3:l.n+500)):s.id==='trix'&&!trixLong(s.p)&&!dayPre()?s.p.n*6+s.p.g*2.5:0;
function taWarm(on){if(!bars.length||bars.length>=Math.max(0,...on.map(taNeed))||oldDone||loadingOld||Date.now()-taWarmAt<10e3)return;
  taWarmAt=Date.now();const my=token,n=bars.length;loadOlder().then(()=>{if(my===token&&bars.length>n){taWarmAt=0;taDraw()}else if(my===token&&oldDone)taLegend()})}
function taDraw(){clearTimeout(taTimer);taTimer=null;taAt=Date.now();if(!chart||!window.TA)return;mwLayout();
  const on=taSt.filter(s=>s.on);if(on.some(s=>s.id==='cbp'))cbEnsure();if(on.some(s=>s.id==='cfut'))fxEnsure();taWarm(on);lhWarm();[...taObj.keys()].forEach(id=>{if(!on.some(s=>s.id===id))taDrop(id)});
  on.forEach(st=>{const x=TA.byId(st.id);let o=taObj.get(st.id);
    if(!o){o={ser:[],hl:null,res:null};if(!x.ov)Object.assign(o,taPane(x));taObj.set(st.id,o)}
    const r=bars.length?taCalc(x,st,{tz:KST,cb:x.id==='cbp'?cbMap():null,fx:x.id==='cfut'?fxMap():null}):{plots:[]};o.res=r;
    if(o.ser.length!==r.plots.length&&bars.length){if(o.pc)o.ser.forEach(s=>o.pc.removeSeries(s));else o.ser.forEach(s=>chart.removeSeries(s));o.ser=r.plots.map((pl,k)=>taSeries(o,x,pl,k));o.hl=null}
    r.plots.forEach((pl,k)=>{const s=o.ser[k];if(!s)return;if(st.ls)s.applyOptions({color:pl.c});s.setData(bars.map((b,i)=>{const v=pl.d[i];return v==null||(typeof v==='object'?!isFinite(v.v):!isFinite(v))?{time:b.t}:typeof v==='object'?{time:b.t,value:v.v,color:v.c}:{time:b.t,value:v}}))});
    if(o.ser.length&&r.mk)o.ser[0].setMarkers(r.mk.map(m=>({time:bars[m.i].t,position:m.up?'belowBar':'aboveBar',color:m.up?'#0ecb81':'#f6465d',shape:m.up?'arrowUp':'arrowDown',text:''})));
    if(!bars.length)o.ser.forEach(s=>s.setData([]));
    if(o.ser.length&&!o.hl&&r.hl){o.hl=r.hl.map(h=>o.ser[0].createPriceLine({price:h,color:'rgba(132,142,156,.45)',lineWidth:1,lineStyle:2,axisLabelVisible:false}))}
    if(!o.pc&&!x.vol&&o.pd!==PD&&o.ser.length){o.pd=PD;o.ser.forEach(z=>z.applyOptions({priceFormat:{type:'price',precision:PD,minMove:+(10**-PD).toFixed(PD)}}))}
    if(o.pc){o.nm.textContent=TA.label(x,st.p)+(x.id==='cbp'?cbNote(r):x.id==='cfut'?fxNote():'');const rg=chart.timeScale().getVisibleLogicalRange();if(rg){taBusy=true;try{o.pc.timeScale().setVisibleLogicalRange(rg)}catch(e){}taBusy=false}}});
  // 지표 칸 순서 = 켠 순서
  const box=$('taPanes');on.forEach(st=>{const o=taObj.get(st.id);if(o&&o.el)box.append(o.el)});box.hidden=!on.some(s=>!TA.byId(s.id).ov);
  taLegend()}
// 프리미엄 칸 이름 옆: 지금 값(USD · %) 또는 못 받은 이유
function cbNote(r){if(CB.err)return' · '+CB.err;const d=r.plots[0]&&r.plots[0].d;if(!d)return'';for(let i=d.length-1;i>=Math.max(0,d.length-3);i--){const v=d[i];if(v){const p=v.v/bars[i].c*100;return` · 지금 ${v.v>=0?'+':''}${taFmt(v.v)} USD (${p>=0?'+':''}${p.toFixed(3)}%)`}}return CB.busy||!CB.at?' · 코인베이스 시세 받는 중':''}
// 실시간 시세는 1초에 한 번만 다시 계산
function taSoon(){if(!taSt.some(s=>s.on)&&!taObj.size)return;if(taTimer)return;const w=Math.max(0,1000-(Date.now()-taAt));taTimer=setTimeout(taDraw,w)}
// 지표 이름 옆에 십자선 자리(없으면 마지막 봉) 값
function taLegend(){const leg=$('taLeg');if(!leg)return;const i0=taCross==null?bars.length-1:ohlcFind(bars,taCross),i=i0<0?bars.length-1:i0;leg.replaceChildren();
  const fv=(v,ov)=>v==null?'—':ov?fmt(v):taFmt(v);
  taSt.filter(s=>s.on).forEach(st=>{const x=TA.byId(st.id),o=taObj.get(st.id);if(!o||!o.res)return;
    const vals=o.res.plots.map(pl=>{const v=pl.d[i];const n=v&&typeof v==='object'?v.v:v;return{c:pl.c||(v&&v.c)||'#848e9c',n:N0(n)?null:n,lb:pl.n}}).filter(v=>v.n!=null).slice(0,st.ls?TA_LMAX:7);
    const spans=vals.map(v=>{const s=document.createElement('span');s.style.color=v.c;s.textContent=fv(v.n,x.ov&&!x.vol);return s});
    if(st.ls&&bars.length)st.ls.forEach((l,j)=>{const q=o.res.plots[j];if(l.n<=LH_N||!q||!N0(q.d[bars.length-1]))return;const t=lhWait(taKind(st.id),l.n);if(!t)return;const s=document.createElement('span');s.style.color='#848e9c';s.textContent=`${l.n} ${t}`;spans.push(s)}); // 아주 긴 기간: 받는 중이거나 봉이 모자람
    if(st.id==='sma'&&oldDone)st.ls.filter(l=>l.n<=LH_N&&l.n>bars.length).forEach(l=>{const s=document.createElement('span');s.style.color='#848e9c';s.textContent=`${l.n}은 봉 부족`;spans.push(s)}); // 상장한 지 얼마 안 된 코인
    if(o.res.note){const s=document.createElement('span');s.style.color='#848e9c';s.textContent=o.res.note;spans.push(s)} // 긴 트릭스: 받는 중이거나 봉이 모자람
    if(o.pc){o.val.replaceChildren(...spans)}
    else{const row=document.createElement('div');const b=document.createElement('button');b.type='button';b.dataset.cfg=x.id;b.textContent=taLabel(x,st);b.title='설정값 바꾸기';const off=document.createElement('button');off.type='button';off.dataset.off=x.id;off.textContent='✕';off.title='차트에서 빼기';if(st.ls&&st.ls.length>1)row.className='ml';row.append(b,off,...spans);leg.append(row)}});
  const oh=$('ohlc');leg.style.top=(oh?oh.offsetTop+oh.offsetHeight+2:22)+'px';leg.hidden=!leg.childElementCount}
const N0=v=>v==null||!isFinite(v);
function taSet(id,on,stay){let s=taOf(id);if(!s){s=taNew(TA.byId(id),on);taSt.push(s)}else{s.on=on;if(on){taSt=taSt.filter(z=>z!==s);taSt.push(s)}}taSave();taDraw();if(stay)taSync();else taListDraw()}
// 앱에 원래 있던 지표(ADX·이평선·그물망)도 같은 목록에 넣음. 켜고 끄기는 nav, 설정 칸(pane)은 ⚙ 를 누르면 그 줄 아래로 옮겨 오고 접으면 taHold에 보관
const TA_OWN=[
  {id:'@adx',n:'ADX (+DI·−DI)',e:'추세 힘',g:'trend',ov:0,q:'dmi di 방향성 지수',a:'adx',pane:'cfgI',on:()=>adxOn,note:'신호에도 쓰는 값이라 모든 봉에 같이 적용돼요. 바꾼 뒤 저장을 눌러야 반영돼요.'},
  {id:'@ma',n:'이평선',e:'4시간·일·주 기준 선 여러 개',g:'ma',ov:1,q:'이동평균 ma sma ema 200일선 vwap',a:'ma',pane:'maCfg',on:()=>myOn,note:'바꾸면 바로 반영돼요.'},
  {id:'@net',n:'그물망',e:'이동평균 여러 개를 겹친 선',g:'ma',ov:1,q:'이평선 ma sma ema',a:'net',pane:'netCfg',on:()=>netOn,note:'바꾸면 바로 반영돼요.'}];
const taIsOn=x=>x.pane?x.on():!!(taOf(x.id)||{}).on;
// 목록을 다시 그리지 않고 체크 표시와 켠 개수만 맞춤 (보던 자리에 그대로 머물게)
function taSync(){const el=$('taList');if(!el||!window.TA)return;const cnt=[...TA_OWN,...TAL].filter(taIsOn).length;$('taCnt').textContent=cnt?`켠 지표 ${cnt}개`:'켠 지표 없음';
  el.querySelectorAll('input[data-on]').forEach(i=>{const x=TA_OWN.find(o=>o.id===i.dataset.on)||TA.byId(i.dataset.on);if(x)i.checked=taIsOn(x)})}
// 설정 > 보조지표: 검색 · 묶음 · 목록 (체크 = 차트에 적용, ⚙ = 설정값)
function taListDraw(){const el=$('taList');if(!el||!window.TA)return;const q=$('taQ').value.trim().toLowerCase(),sp=$('setPage'),py=sp.scrollTop;TA_OWN.forEach(o=>$('taHold').append($(o.pane)));el.replaceChildren();
  document.querySelectorAll('#taTabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.g===taG));
  const L=[...TA_OWN,...TAL].filter(x=>(taG==='all'||(taG==='on'?taIsOn(x):x.g===taG))&&(!q||(x.n+' '+x.e+' '+(x.q||x.id)).toLowerCase().includes(q)));
  if(!L.length){const p=document.createElement('p');p.className='live';p.textContent=taG==='on'&&!q?'아직 켠 지표가 없어요. 전체에서 체크해 보세요':'찾는 지표가 없어요';el.append(p);taSync();return}
  L.forEach(x=>{const st=taOf(x.id),on=taIsOn(x),row=document.createElement('div');row.className='tarow';
    const lb=document.createElement('label');const cb=document.createElement('input');cb.type='checkbox';cb.checked=on;cb.dataset.on=x.id;
    const nm=document.createElement('span');nm.className='nm';const b=document.createElement('b');b.textContent=x.n;const sm=document.createElement('small');sm.textContent=x.e+' · '+(x.ov?'가격 위':'아래 칸')+' · '+TA.GROUPS[x.g];nm.append(b,sm);lb.append(cb,nm);
    const g=document.createElement('button');g.type='button';g.className='btn2 tagear';g.dataset.gear=x.id;g.textContent='⚙';g.title='설정값';g.setAttribute('aria-expanded',taEdit===x.id);g.disabled=!x.pane&&!x.p.length;if(g.disabled)g.title='바꿀 설정값이 없어요';
    row.append(lb,g);el.append(row);
    if(x.pane){if(taEdit===x.id){const box=document.createElement('div'),n=document.createElement('p');box.className='taown';n.className='live';n.textContent=x.note;box.append(n,$(x.pane));el.append(box)}return}
    if(taEdit===x.id&&x.p.length){const p=st?st.p:taDef(x),box=document.createElement('div');box.className='taedit';if(x.id==='trix'){const n=document.createElement('p');n.className='live';n.textContent=interval==='1d'?'이 값이 스윙 신호에도 쓰여요. 스윙은 일봉에서 이 지표의 매수·매도 화살표를 신호로 써요. 지표를 꺼도 신호는 이 값으로 계속 나와요. 단기이동평균이나 Signal을 500보다 크게 하면 일봉 수가 모자라 스윙 신호가 거의 안 나오거나 부정확해요.':`이 값은 ${ivNm(interval)}봉 차트에만 쓰여요. 스윙 신호는 일봉에서 정한 값(지금 ${SW_N} / ${SW_G})을 써요.`;box.append(n)}
      if(TA_ML.has(x.id))taLines(box,x,st||taNew(x,false));
      else x.p.forEach(q=>{const l=document.createElement('label');l.textContent=q.l+' ';const i=document.createElement('input');i.inputMode='decimal';i.value=p[q.k];i.dataset.pk=q.k;i.dataset.id=x.id;l.append(i);box.append(l)});
      const r=document.createElement('button');r.type='button';r.className='btn2';r.dataset.def=x.id;r.textContent='기본값';box.append(r);tfBox(box,x);el.append(box)}});
  taSync();sp.scrollTop=py}
// 묶음·검색을 바꾸면 목록 첫 줄부터 (검색 칸이 위에 붙어 있을 만큼 내려와 있을 때만)
function taTop(){const sp=$('setPage'),d=$('taList').getBoundingClientRect().top-$('taHead').getBoundingClientRect().bottom;if(d<0)sp.scrollTop+=d}
// 단순·지수 이동평균 설정: 선마다 기간 · 색상 변경 · 삭제, 아래에 선 추가
function taLines(box,x,st){
  st.ls.forEach((d,j)=>{const r=document.createElement('div');r.className='taline';
    const l=document.createElement('label');l.textContent=`선 ${j+1} 기간 `;const i=document.createElement('input');i.inputMode='numeric';i.value=d.n;i.dataset.ln=j;i.dataset.id=x.id;l.append(i);
    const c=document.createElement('label');c.className='btn2 tacol';const sw=document.createElement('i');sw.style.background=d.c;const ci=document.createElement('input');ci.type='color';ci.value=d.c;ci.dataset.lc=j;ci.dataset.id=x.id;ci.setAttribute('aria-label',`선 ${j+1} 색상 변경`);c.append(sw,'색상 변경',ci);
    const del=document.createElement('button');del.type='button';del.className='btn2';del.dataset.ldel=j;del.dataset.id=x.id;del.textContent='✕';del.title='이 선 빼기';del.setAttribute('aria-label',`선 ${j+1} 삭제`);del.disabled=st.ls.length<2;
    r.append(l,c,del);box.append(r)});
  const a=document.createElement('button');a.type='button';a.className='btn2';a.dataset.ladd=x.id;a.textContent='+ 선 추가';a.disabled=st.ls.length>=TA_LMAX;if(a.disabled)a.title=`선은 ${TA_LMAX}개까지예요`;box.append(a)}
function taLineAdd(id){const s=taGet(TA.byId(id));if(s.ls.length>=TA_LMAX)return;const free=(a,k)=>a.find(v=>!s.ls.some(l=>l[k]===v));
  s.ls.push({n:free(TA_LN,'n')||20,c:free(TA_LC,'c')||TA_LC[0]});if(s.on){taSave();taDraw();taListDraw()}else taSet(id,true)} // 꺼져 있었으면 켜서 바로 보이게
function taLineDel(id,j){const s=taOf(id);if(!s||s.ls.length<2)return;s.ls.splice(j,1);s.p.n=s.ls[0].n;taSave();if(s.on)taDraw();taListDraw()}
function taCfg(id){taEdit=id;taG='all';$('taQ').value='';cfgOpen(true);cfgTab('i');taListDraw();setTimeout(()=>{const b=document.querySelector(`#taList [data-gear="${id}"]`);if(b)b.closest('.tarow').scrollIntoView({block:'center'})},50)}
function taInit(){if(!window.TA)return;taLoad();
  chart.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(taBusy||!r)return;taBusy=true;taObj.forEach(o=>{if(o.pc)try{o.pc.timeScale().setVisibleLogicalRange(r)}catch(e){}});taBusy=false});
  chart.subscribeCrosshairMove(p=>taXs(chart,p));
  const tabs=$('taTabs');tabs.replaceChildren();[['all','전체'],['on','켠 것'],...Object.entries(TA.GROUPS)].forEach(([g,t])=>{const b=document.createElement('button');b.type='button';b.dataset.g=g;b.textContent=t;tabs.append(b)});
  $('taHd').textContent=`보조지표 ${TA_OWN.length+TAL.length}개`;
  tabs.addEventListener('click',e=>{const b=e.target.closest('[data-g]');if(!b)return;taG=b.dataset.g;taListDraw();taTop()});
  $('taQ').addEventListener('input',()=>{taListDraw();taTop()});
  const L=$('taList');
  L.addEventListener('change',e=>{const t=e.target;if(t.dataset.on){const o=TA_OWN.find(x=>x.id===t.dataset.on);if(o){if(o.on()!==t.checked)nav(o.a)}else taSet(t.dataset.on,t.checked,true);taSync();return}
    if(t.dataset.ln){const x=TA.byId(t.dataset.id),s=taGet(x),d=s.ls[+t.dataset.ln];if(String(t.value).trim()&&isFinite(+t.value))d.n=TA.fix(x,{n:t.value}).n;fixNote(x.n+' 기간',t.value,d.n,x.p[0].lo,x.p[0].hi);t.value=d.n;s.p.n=s.ls[0].n;taSave();if(s.on)taDraw();return}
    if(t.dataset.pk){const x=TA.byId(t.dataset.id),s=taGet(x),q=x.p.find(z=>z.k===t.dataset.pk);if(String(t.value).trim()&&isFinite(+t.value))s.p=TA.fix(x,{...s.p,[q.k]:t.value});fixNote(`${x.n} ${q.l}`,t.value,s.p[q.k],q.lo,q.hi);t.value=s.p[t.dataset.pk];if(x.id==='trix')s.u=1;taSave();if(x.id==='trix'&&interval==='1d')trixChanged();if(s.on)taDraw()}});
  // 색을 고르는 동안 차트 선 색도 바로 바뀜 (목록은 다시 그리지 않아야 색 고르기 창이 안 닫힘)
  L.addEventListener('input',e=>{const t=e.target;if(!t.dataset.lc)return;const s=taGet(TA.byId(t.dataset.id)),j=+t.dataset.lc;s.ls[j].c=t.value;t.parentNode.querySelector('i').style.background=t.value;taSave();
    const o=taObj.get(s.id);if(o&&o.res&&o.res.plots[j]){o.res.plots[j].c=t.value;if(o.ser[j])o.ser[j].applyOptions({color:t.value});taLegend()}});
  L.addEventListener('click',e=>{const la=e.target.closest('[data-ladd]'),ld=e.target.closest('[data-ldel]');if(la){taLineAdd(la.dataset.ladd);return}if(ld){taLineDel(ld.dataset.id,+ld.dataset.ldel);return}
    const g=e.target.closest('[data-gear]'),d=e.target.closest('[data-def]');
    if(g){taEdit=taEdit===g.dataset.gear?null:g.dataset.gear;taListDraw();return}
    if(d){const x=TA.byId(d.dataset.def),s=taOf(x.id);if(s){s.p=taDef(x);delete s.u;if(s.ls)s.ls=taLsFix(x,{p:s.p});taSave();if(x.id==='trix'&&interval==='1d')trixChanged();if(s.on)taDraw()}taListDraw()}});
  L.addEventListener('click',tfClick);L.addEventListener('change',tfPick);
  const pick=e=>{const c=e.target.closest('[data-cfg]'),o=e.target.closest('[data-off]');if(c)taCfg(c.dataset.cfg);else if(o)taSet(o.dataset.off,false)};
  $('taLeg').addEventListener('click',pick);$('taPanes').addEventListener('click',pick);
  taListDraw();taDraw()}
function taReload(){if(TF.key&&TF.key!==tfKey(TF.id))tfStop();taLoad();taDraw();taListDraw()}
// ── 이 차트에 맞는 값 찾기 (지표 ⚙ 칸 안): 지금 종목·봉의 과거 봉으로 설정값 조합을 비교. 계산은 taopt.js를 Worker로 돌려 화면이 안 멈춤 ──
// TF: 돌고 있는 작업과 마지막 결과 하나. key(종목·시장·봉·지표)가 지금 화면과 다르면 안 보여 줌
const TF={key:'',id:'',w:null,tok:0,busy:false,msg:'',out:null,ln:0,done:false,undo:null,sure:0},tfDir={v:0},tfMode={},tfBarsC={key:'',B:null};
const TF_MAX=12000,TF_G={good:['확인 통과','var(--up)'],mid:['보통','var(--warn)'],bad:['과최적화 의심','var(--dn)']};
const tfKey=id=>[symbol,market,interval,id].join('|'),tfSwing=id=>id==='trix'&&interval==='1d';
const tfCur=(x,s)=>s.ls?{n:s.ls[Math.min(TF.ln,s.ls.length-1)].n}:s.p;
function tfStop(m=''){TF.tok++;if(TF.w){TF.w.terminate();TF.w=null}TF.busy=false;TF.key='';TF.msg=m;TF.out=null;TF.done=false;TF.undo=null;TF.sure=0}
// 마감된 봉만. 일봉은 선물 시작일부터 전부(스윙 신호와 같은 봉), 나머지는 최근 12,000개까지
async function tfBars(say){const key=[symbol,market,interval].join('|'),iv=ivSec(interval),c=tfBarsC;
  if(c.key===key&&Date.now()/1000<c.B[c.B.length-1].t-KST+2*iv)return c.B;
  const sym=symbol,mk=market,itv=interval;let K=[];
  if(itv==='1d')K=await swingK(sym,mk)||[];
  else{const bk=key+'|tf',sec=ivSec(itv),D=sec<604800?await bdLoad(bk):null; // 저장한 봉이 있으면 새 봉만
    if(D&&D.L.length>=300&&Date.now()/1000-(D.L[D.L.length-1].t-KST)<900*sec){K=D.L.map(x=>fromBar(x,sec));const z=K[K.length-1],d=await klinesR(newQ(z[0],itv).q,itv,3,sym,mk);if(!d)return null;
      if(d.length&&d[0][0]===z[0]&&bdSame(toBar(d[0]),toBar(z)))K=K.slice(0,-1).concat(d);else{K=[];await bdDel(bk)}}
    if(!K.length)for(let end='';K.length<TF_MAX;){const d=await klinesR(end,itv,3,sym,mk);if(!d)return null;const o=K.length?d.filter(k=>k[0]<K[0][0]):d;if(!o.length)break;K=o.concat(K);end=`&endTime=${K[0][0]-1}`;if(!say(K.length))return null;if(d.length<1000)break}
    if(sec<604800)bdSave(bk,K.filter(x=>x[6]<Date.now()).slice(-TF_MAX).map(toBar),true)}
  const B=K.filter(k=>k[6]<Date.now()).slice(-TF_MAX).map(toBar);if(B.length){c.key=key;c.B=B}return B}
async function tfRun(id){const x=TA.byId(id),s=taOf(id)||taNew(x,false),ln=TF.ln,cur={...tfCur(x,s)};tfStop();TF.ln=ln;TF.id=id;TF.key=tfKey(id);
  const my=TF.tok,say=m=>{if(my!==TF.tok)return false;TF.msg=m;const e=$('tfMsg');if(e&&e.dataset.id===id)e.textContent=m;return true},end=m=>{if(my!==TF.tok)return;if(TF.w){TF.w.terminate();TF.w=null}TF.busy=false;TF.msg=m;taListDraw()};
  TF.busy=true;TF.msg='과거 봉 받는 중…';taListDraw();
  let B=null;try{B=await tfBars(n=>say(`과거 봉 받는 중… ${n.toLocaleString('en-US')}개`))}catch(e){}
  if(my!==TF.tok)return;
  if(!B||!B.length)return end('과거 봉을 못 받았어요. 잠시 뒤 다시 눌러 주세요.');
  if(B.length<TAO.MINB)return end(`${ivNm(interval)}봉이 ${B.length}개뿐이라 비교할 수 없어요 (${TAO.MINB}개부터). 더 짧은 봉에서 해 보세요.`);
  say('값 비교 중… 0%');
  try{const w=TF.w=new Worker(document.querySelector('script[src^="taopt.js"]').src);
    w.onerror=()=>end('계산하지 못했어요. 앱을 새로 고친 뒤 다시 눌러 주세요.');
    w.onmessage=e=>{const m=e.data;if(my!==TF.tok)return;if(m.pc!=null)return say(`값 비교 중… ${Math.min(99,Math.floor(m.pc*100))}%`);if(m.err)return w.onerror();TF.out=m.out;end('')};
    w.postMessage({ta:document.querySelector('script[src^="ta.js"]').src,job:{id,mode:tfMode[id]||0,dir:tfDir.v,cur,def:taDef(x),B,tz:KST}})}
  catch(e){end('이 브라우저에서는 계산할 수 없어요.')}}
const tfPc=v=>`${v>=0?'+':'−'}${Math.abs(v*100).toLocaleString('en-US',{maximumFractionDigits:Math.abs(v)<.1?1:0})}%`;
const tfVals=(x,p)=>x.p.filter(q=>(TAO.rules[x.id].sc||TAO.rules[x.id].k).includes(q.k)).map(q=>[q.l,p[q.k]]);
function tfBox(box,x){if(!window.TAO)return;const mk=(t,c,tx)=>{const e=document.createElement(t);if(c)e.className=c;if(tx!=null)e.textContent=tx;return e};
  const el=mk('div','tafind');box.append(el);el.append(mk('b','','이 차트에 맞는 값 찾기'));
  if(!TAO.can(x.id)){el.append(mk('p','live',TAO.why(x)));return}
  const R=TAO.rules[x.id],s=taOf(x.id)||taNew(x,false),here=TF.key===tfKey(x.id),busy=here&&TF.busy,row=mk('div','tfnrow');
  const sel=(k,nm,opts,v)=>{const l=mk('label','',nm+' '),e=mk('select');e.dataset.tf=k;e.dataset.id=x.id;e.disabled=busy;opts.forEach(([a,b])=>{const o=mk('option','',b);o.value=a;o.selected=a===v;e.append(o)});l.append(e);row.append(l)};
  if(s.ls&&s.ls.length>1)sel('ln','바꿀 선',s.ls.map((l,j)=>[j,`선 ${j+1} (${l.n})`]),Math.min(TF.ln,s.ls.length-1));
  if(R.m.length>1)sel('mode','쓰는 방법',R.m.map((m,j)=>[j,m.s]),tfMode[x.id]||0);
  sel('dir','방향',[[0,'롱 + 숏'],[1,'롱만'],[-1,'숏만']],tfDir.v);el.append(row);
  el.append(mk('p','live',`${base()} ${ivNm(interval)}봉에서 이렇게 매매했다고 보고 비교해요: ${tfRule(R.m[tfMode[x.id]||0].t)}`));
  const go=mk('div','tfnrow'),b=mk('button',busy||(here&&TF.out)?'btn2':'btn',busy?'멈추기':here&&TF.out?'다시 찾기':'값 찾기');b.type='button';b.dataset.tfgo=x.id;const m=mk('span','live',here?TF.msg:'');m.id='tfMsg';m.dataset.id=x.id;m.setAttribute('role','status');go.append(b,m);el.append(go);
  if(here&&TF.out)tfOut(el,x,s,mk)}
const tfRule=t=>tfDir.v>0?t.replace(/숏/,'청산'):tfDir.v<0?t.replace(/롱/,'청산'):t;
function tfOut(el,x,s,mk){const o=TF.out,b=o.best,nm=p=>tfVals(x,p).map(v=>v[1]).join(' / '),same=(p,q)=>JSON.stringify(p)===JSON.stringify(q);
  const h=mk('p','tfhead');
  if(TF.done)h.append(`${nm(b.p)} 값을 적용했어요.`);
  else if(!b){h.append('쓸 만한 값을 못 찾았어요. 지금 값을 그대로 두세요.')}
  else if(o.keep)h.append(o.same?'지금 값이 이미 가장 좋은 값이에요.':'지금 값을 그대로 두는 편이 나아요.');
  else{const bad=b.grade==='bad';h.append(bad?'지금 값을 그대로 두는 걸 추천해요. 앞 기간 1등: ':'추천 값: ',mk('strong','',tfVals(x,b.p).map(v=>v.join(' ')).join(' · ')),' ');const g=TF_G[b.grade],t=mk('span','tfgrade',g[0]);t.style.color=g[1];h.append(t)}
  el.append(h);
  const why=!b?(o.few?`앞 기간에 10번 이상 거래한 값이 없어요${o.nl?` (비교한 ${o.n}개 중 ${o.nl}개는 숏이 강제청산)`:''}.`:'앞 기간에 꾸준히 번 값이 없어요.')+(o.nl&&!o.dir?' 방향을 롱만으로 바꿔 다시 찾아보세요.':o.few?' 더 짧은 봉에서 해 보세요.':''):
    o.keep&&!o.same&&!TF.done?`찾은 값(${nm(b.p)})보다 지금 값이 앞 기간과 뒤 기간 모두 더 벌었어요.${o.now.r.n<30?` 다만 거래가 ${o.now.r.n}번뿐이라 우연일 수 있어요.`:''}`:'';
  if(why)el.append(mk('p','live',why));
  const T=mk('table','tab'),hd=mk('tr');['값','전체 수익','뒤 기간','최대 낙폭'].forEach(t=>hd.append(mk('th','',t)));const th=mk('thead');th.append(hd);const tb=mk('tbody');T.append(th,tb);
  const line=(n,p,r,cur)=>{const tr=mk('tr',cur?'cur':''),a=mk('td','',n);if(p)a.append(mk('br'),mk('small','',nm(p)+(r&&r.n?` · ${r.n}번 · 승률 ${Math.round(r.win*100)}%`:'')));tr.append(a);const c=(v,col)=>{const d=mk('td','',v);if(col!=null)d.style.color=col>0?'var(--up)':col<0?'var(--dn)':'';tr.append(d)};
    if(!r||r.n===0){c('거래 없음');c('—');c('—')}else if(r.liq){c('강제청산',-1);c('—');c(tfPc(-1))}else{c(tfPc(r.ret),r.ret);c(tfPc(r.b),r.b);c(tfPc(-r.dd))}tb.append(tr)};
  if(b&&!o.same)line(o.keep?'찾은 값':b.grade==='bad'?'앞 기간 1등':'추천',b.p,b.r,!o.keep&&b.grade!=='bad');
  line((TF.done?'바꾸기 전 값':'지금 값')+(same(o.now.p,o.def.p)?' (기본값)':''),o.now.p,o.now.r,o.keep||!!(b&&b.grade==='bad'));
  if(!same(o.now.p,o.def.p)&&!(b&&same(b.p,o.def.p)))line('기본값',o.def.p,o.def.r);
  if(o.first&&!(b&&same(b.p,o.first.p))&&!same(o.now.p,o.first.p)&&!(o.now.r&&!o.now.r.liq&&o.now.r.ret>=o.first.r.ret))line('수익만 1등',o.first.p,o.first.r);
  line('사서 계속 보유',null,{...o.hold,n:null});
  const sc=mk('div','scroll');sc.append(T);el.append(sc);
  if(b&&!o.keep){const u=mk('ul','tfck');b.ck.forEach(c=>{const l=mk('li','',(c.ok?'✓ ':'✗ ')+c.t);l.style.color=c.ok?'':'var(--dn)';u.append(l)});el.append(u)}
  el.append(mk('p','live',`${fmtD(o.t0)}~${fmtD(o.t1)}, 값 ${o.n}가지를 비교했어요. 앞 70% 기간(~${fmtD(o.ts)})만 보고 고른 뒤, 나머지 뒤 기간으로 확인했어요. 레버리지 1배, 수수료와 미끄러짐(한 번에 0.07%)을 뺀 값이고 펀딩비는 안 넣었어요. 과거 성적이라 앞으로도 맞는다는 보장은 없어요.`));
  const r=mk('div','tfnrow'),bt=(k,t,c)=>{const e=mk('button',c,t);e.type='button';e.dataset[k]=x.id;r.append(e)};
  if(TF.done){if(TF.undo)bt('tfundo','되돌리기','btn2')}
  else if(b&&!o.keep){if(tfSwing(x.id))el.append(mk('p','live tfwarn','일봉 트릭스 값은 스윙 신호에도 쓰여서, 적용하면 스윙 진입·청산 신호와 알람도 바뀌어요. 위 성적은 트릭스가 교차할 때마다 매매한 결과라 스윙 규칙의 성적과는 달라요. 알람 서버를 쓰면 설정 복사도 다시 보내야 해요.'));
    bt('tfapply',TF.sure?'스윙 신호도 바뀌어요 · 한 번 더 누르면 적용':b.grade==='bad'?'그래도 적용':'이 값 적용',b.grade==='bad'?'btn2':'btn')}
  if(r.childElementCount)el.append(r)}
function tfApply(id){const x=TA.byId(id),o=TF.out;if(TF.key!==tfKey(id)||!o||!o.best||TF.done)return;
  if(tfSwing(id)&&!TF.sure){TF.sure=1;taListDraw();return}
  const s=taGet(x);TF.undo=JSON.stringify(s);
  if(s.ls){s.ls[Math.min(TF.ln,s.ls.length-1)].n=o.best.p.n;s.p.n=s.ls[0].n}else s.p=TA.fix(x,{...s.p,...o.best.p});
  if(id==='trix')s.u=1;TF.done=true;tfSaved(id);
  if(s.on)taDraw();else taSet(id,true);taListDraw();toast(`${x.n} 값을 바꿨어요`)}
function tfUndo(id){if(TF.key!==tfKey(id)||!TF.undo)return;const i=taSt.findIndex(q=>q.id===id);if(i<0)return;taSt[i]=JSON.parse(TF.undo);TF.undo=null;TF.done=false;TF.sure=0;tfSaved(id);taDraw();taListDraw();toast('바꾸기 전 값으로 되돌렸어요')}
function tfSaved(id){taSave();if(tfSwing(id))trixChanged()}
function tfClick(e){const g=e.target.closest('[data-tfgo]'),a=e.target.closest('[data-tfapply]'),u=e.target.closest('[data-tfundo]');
  if(g){const id=g.dataset.tfgo;if(TF.busy&&TF.key===tfKey(id)){tfStop();taListDraw()}else tfRun(id)}else if(a)tfApply(a.dataset.tfapply);else if(u)tfUndo(u.dataset.tfundo)}
function tfPick(e){const t=e.target;if(!t.dataset.tf)return;const v=+t.value;if(t.dataset.tf==='dir')tfDir.v=v;else if(t.dataset.tf==='mode')tfMode[t.dataset.id]=v;tfStop();if(t.dataset.tf==='ln')TF.ln=v;taListDraw()}
// ── 봉별 보조지표 설정: 설정 > 보조지표 맨 위에서 봉을 고르면 차트도 그 봉으로 바뀌고, 아래 설정은 그 봉에만 저장됨 ──
// 저장 안 한 변경이 있으면 봉을 바꿀 때 사라지므로 먼저 저장하게 함
function ivPick(iv){if(iv===interval)return true;if(cfgDirty){toast('저장하지 않은 변경이 있어요. 먼저 저장해 주세요');return false}setIv(iv);return true}
let ivCopyTm=null;
function ivCopyOff(){clearTimeout(ivCopyTm);ivCopyTm=null;const b=$('ivCopy');if(b)b.textContent='이 설정을 모든 봉에 똑같이 적용'}
function ivSetUi(){const box=$('ivSet');if(!box)return;ivCopyOff();$('ivSetNm').textContent=`${ivNm(interval)}봉 보조지표 설정`;
  if(!box.children.length)IVS.forEach(([v,n])=>{const b=document.createElement('button');b.type='button';b.dataset.iv=v;b.textContent=n;box.append(b)});
  [...box.children].forEach(b=>b.setAttribute('aria-pressed',b.dataset.iv===interval));ivSetSee()}
function ivSetSee(){const box=$('ivSet'),on=box&&box.querySelector('[aria-pressed=true]');if(on&&box.scrollWidth>box.clientWidth)box.scrollLeft=Math.max(0,on.offsetLeft-box.offsetLeft-(box.clientWidth-on.offsetWidth)/2)}
// 지금 봉의 보조지표 설정을 나머지 봉에 덮어씀. 일봉의 트릭스 값은 스윙 신호라서 다른 봉에서 복사할 땐 그대로 둠 (켜고 끄기만 따라감)
function ivCopyAll(){const cur=[...IK].map(k=>[k,lsGet(k)]),x=window.TA&&TA.byId('trix');
  const list=v=>{try{const a=JSON.parse(v||'null');return Array.isArray(a)?a.filter(q=>q&&typeof q==='object'):[]}catch(e){return []}};
  const put=(k,iv,v)=>{const key=lsKey(k,iv);if(v==null)localStorage.removeItem(key);else localStorage.setItem(key,v)};
  try{IVS.forEach(([iv])=>{if(iv===interval)return;cur.forEach(([k,v])=>{
    if(k==='btcTa'&&iv==='1d'&&x){const o=list(lsGetIv(k,symbol,'1d')).find(q=>q.id==='trix'),p=trixFix(x,o,symbol),a=list(v);let t=a.find(q=>q.id==='trix');if(t)t.p=p;else a.push(t={id:'trix',on:false,p});if(o&&o.u)t.u=1;else delete t.u;v=JSON.stringify(a)}
    put(k,iv,v)})});toast(`${ivNm(interval)}봉 설정을 모든 봉에 적용했어요`)}catch(e){toast('저장 공간이 모자라 모두 적용하지 못했어요')}}
function ivSetInit(){ivSetUi();$('ivSet').addEventListener('click',e=>{const b=e.target.closest('[data-iv]');if(b)ivPick(b.dataset.iv)});
  $('ivCopy').addEventListener('click',()=>{if(cfgDirty){toast('저장하지 않은 변경이 있어요. 먼저 저장해 주세요');return}
    if(!ivCopyTm){$('ivCopy').textContent='다른 봉 설정을 덮어써요 · 한 번 더 누르면 적용';ivCopyTm=setTimeout(ivCopyOff,5000);return}ivCopyOff();ivCopyAll()})}
function axisTouch(el,get){el.addEventListener('touchstart',e=>{const c=get();if(!c||$('chartWrap').classList.contains('fs'))return;
  const t=e.touches[0],r=el.getBoundingClientRect();c.applyOptions({handleScroll:{vertTouchDrag:t.clientX>r.right-c.priceScale('right').width()}})},{capture:true,passive:true})}
axisTouch($('chart'),()=>chart);
function init(){
  if(!window.LightweightCharts){$('msg').textContent='차트 라이브러리를 불러오지 못했습니다.';return}
  const el=$('chart');
  chart=LightweightCharts.createChart(el,{...CH_OPT,localization:{...CH_OPT.localization,priceFormatter:pxAxis},rightPriceScale:{borderColor:'#2b3139',minimumWidth:0},timeScale:{borderColor:'#2b3139',timeVisible:true,rightOffset:6,barSpacing:8},crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:true,axisDoubleClickReset:true},kineticScroll:{touch:true,mouse:false}});
  stopS=chart.addLineSeries({color:'#f6465d',lineWidth:2,lineStyle:2,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  entS=chart.addLineSeries({color:'rgba(234,236,239,.7)',lineWidth:1,lineStyle:1,priceLineVisible:false,lastValueVisible:false,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  maS=chart.addLineSeries({title:'200일',color:'rgba(79,140,255,.85)',lineWidth:1,priceLineVisible:false,lastValueVisible:true,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  d180S=chart.addLineSeries({color:'#ffd166',lineWidth:2,priceLineVisible:false,lastValueVisible:true,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  ichart=LightweightCharts.createChart($('ind'),{...CH_OPT,rightPriceScale:{borderColor:'#2b3139',minimumWidth:0,scaleMargins:{top:0.1,bottom:0.05}},timeScale:{borderColor:'#2b3139',timeVisible:true,rightOffset:6,barSpacing:8,visible:false},crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:{time:true,price:false},axisDoubleClickReset:true}});
  {const o={lineType:2,priceLineVisible:false,crosshairMarkerVisible:false,priceFormat:{type:'price',precision:1,minMove:0.1}};
   adxS=ichart.addLineSeries({...o,title:'ADX',color:'#ffffff',lineWidth:2,lastValueVisible:true});
   pdiS=ichart.addLineSeries({...o,title:'+DI',color:'rgba(22,199,132,.8)',lineWidth:1,lastValueVisible:false});
   mdiS=ichart.addLineSeries({...o,title:'−DI',color:'rgba(234,57,67,.8)',lineWidth:1,lastValueVisible:false});
  paneSync(chart,ichart);
  schart=LightweightCharts.createChart($('scInd'),{...CH_OPT,rightPriceScale:{borderColor:'#2b3139',minimumWidth:0,scaleMargins:{top:0.12,bottom:0.06}},timeScale:{borderColor:'#2b3139',timeVisible:true,rightOffset:6,barSpacing:8,visible:false},crosshair:{mode:0},handleScroll:{mouseWheel:true,pressedMouseMove:true,horzTouchDrag:true,vertTouchDrag:false},handleScale:{mouseWheel:true,pinch:true,axisPressedMouseMove:{time:true,price:false},axisDoubleClickReset:true}});
  {const o={priceLineVisible:false,lineWidth:2,priceFormat:{type:'price',precision:0,minMove:1},autoscaleInfoProvider:()=>({priceRange:{minValue:0,maxValue:100}})};
   scLA=schart.addCustomSeries(smoothLine(),{...o,lineWidth:3,color:'#00e5ff',lastValueVisible:false});scSA=schart.addCustomSeries(smoothLine(),{...o,lineWidth:3,color:'#c13cff',lastValueVisible:false});
   const raw={...o,lineWidth:1,alpha:.45,curve:false,lastValueVisible:true};scLS=schart.addCustomSeries(smoothLine(),{...raw,title:'롱 점수',color:'#00e5ff'});scSS=schart.addCustomSeries(smoothLine(),{...raw,title:'숏 점수',color:'#c13cff'});
   scLS.createPriceLine({price:100,color:'#0ecb81',lineWidth:1,lineStyle:2,axisLabelVisible:false,title:'확정 100'})}
  paneSync(chart,schart);
  // 십자선도 두 칸이 같이 움직이게
  {let busy=false;const xs=(src,dst,ser)=>src.subscribeCrosshairMove(p=>{if(busy)return;busy=true;try{const d=p&&p.time!=null&&p.logical!=null&&ser().dataByIndex(p.logical);const v=d&&(d.value!=null?d.value:d.close);if(v!=null)dst.setCrosshairPosition(v,p.time,ser());else dst.clearCrosshairPosition()}catch(e){}busy=false});xs(chart,ichart,()=>adxS);xs(ichart,chart,()=>candle);xs(chart,schart,()=>scLS);xs(schart,chart,()=>candle)}
  chart.subscribeCrosshairMove(p=>{ohlcT=p&&p.time!=null?p.time:null;ohlcMain()});ichart.subscribeCrosshairMove(p=>{ohlcT=p&&p.time!=null?p.time:null;ohlcMain()})
}
  vwS=chart.addLineSeries({title:'VWAP',color:'rgba(255,159,67,.85)',lineWidth:1,priceLineVisible:false,lastValueVisible:true,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  mpS=chart.addLineSeries({title:'월봉 POC',color:'#2dd4bf',lineWidth:2,lineStyle:2,priceLineVisible:false,lastValueVisible:true,crosshairMarkerVisible:false,autoscaleInfoProvider:()=>null});
  {let a=null,sh=null;try{a=JSON.parse(lsGet('btcMyMa')||'null');sh=JSON.parse(lsGet('btcShow')||'null')}catch(e){}
   myMA=(Array.isArray(a)?a:MY_DEF).slice(0,MY_MAX).map(myFix);if(sh){show200=sh.s200!==false;showVw=sh.vw!==false}myBuildSeries();myPanel()}
  $('myList').addEventListener('change',e=>{const r=e.target.closest('.myrow'),f=e.target.dataset.f;if(!r||!f)return;const d=myEd.l[+r.dataset.j],v=e.target.value;
    if(f==='n'){const o=d.n;d.n=String(v).trim()&&isFinite(+v)?Math.min(MA_NMAX,Math.max(2,Math.round(+v))):o;e.target.value=d.n;fixNote('이평선 기간',v,d.n,2,MA_NMAX)}else d[f]=f==='on'?e.target.checked:v;myEdit(true)});
  $('myList').addEventListener('click',e=>{const b=e.target.closest('[data-del]');if(!b)return;myEd.l.splice(+b.dataset.del,1);myEdit()});
  $('myAdd').addEventListener('click',()=>{if(myEd.l.length>=MY_MAX)return;const cs=['#ffd166','#06d6a0','#ef476f','#a78bfa','#f4a261','#4cc9f0'];myEd.l.push({tf:'1d',kind:'S',n:50,color:cs[myEd.l.length%cs.length],w:1,on:true});myEdit()});
  twoTap($('myReset'),'지금 이평선을 지워요 · 한 번 더',()=>{myEd={l:MY_DEF.map(d=>({...d})),s200:true,vw:true};myEdit()});
  $('my200').addEventListener('change',e=>{myEd.s200=e.target.checked;myEdit(true)});$('myVw').addEventListener('change',e=>{myEd.vw=e.target.checked;myEdit(true)});
  chart.timeScale().subscribeVisibleLogicalRangeChange(r=>{if(r&&r.from<40)loadOlder()});

  tick();setInterval(tick,1000);
  try{maOnD=(lsGet('btcMa30d')??lsGet('btcMa30'))!=='0'}catch(e){} // 예전엔 하나였던 켜기를 단타에도 그대로 이어받음
  try{dayOn=lsGet('btcDay')==='1'}catch(e){}
  try{const v=lsGet('btcIv');if(IVS.some(x=>x[0]===v)&&lsGet('btcIvD')==null&&lsGet('btcIvS')==null)lsSet(ivKey(),v)}catch(e){} // 예전엔 두 모드가 같이 쓰던 봉: 지금 모드가 이어받음
  // 알림을 눌러 열면 주소에 ?s=종목&m=day|swing 이 붙어 옴: 그 차트로 열고 주소는 깨끗하게
  let goSym=null,goChart=false;try{const q=new URLSearchParams(location.search),qs=(q.get('s')||'').toUpperCase(),qm=q.get('m');
    if(/^[A-Z0-9]+USDT$/.test(qs))goSym=qs;if(qm==='day'||qm==='swing'){dayOn=qm==='day';lsSet('btcDay',dayOn?'1':'0')}
    if(q.has('s')||q.has('m'))goChart=true;if(goChart)history.replaceState(history.state,'',location.pathname+location.hash)}catch(e){}
  interval=ivOfMode();
  dayUi();$('ivBar').addEventListener('click',e=>{const b=e.target.closest('[data-iv]');if(b)setIv(b.dataset.iv)});setInterval(sigPoll,15e3);
  try{adxOn=lsGet('btcAdx')!=='0';scpOn=lsGet('btcScp')!=='0'}catch(e){}$('scpBtn').setAttribute('aria-pressed',scpOn);adxLayout();scpLayout();$('mcAdd').addEventListener('click',()=>{mcPick='new';symOpen(true)});try{if(lsGet('btcSplit')==='1')sideSet(true)}catch(e){}alarmPanel();nearUi();$('nearOn').addEventListener('change',nearRead);$('nearPct').addEventListener('change',nearRead);volaUi();$('volaOn').addEventListener('change',volaRead);$('srvCopy').addEventListener('click',srvCopy);$('volaT').addEventListener('change',volaRead);$('alarmCfg').addEventListener('change',alarmCfgRead);$('alarmAdd').addEventListener('click',()=>{const v=String($('alarmIn').value||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(!v)return;const sym=/USDT$/.test(v)?v:v+'USDT';if(!alarmCfg.syms.includes(sym))alarmCfg.syms.push(sym);$('alarmIn').value='';alarmSave();alarmPanel();alarmDraw()});$('alarmTest').addEventListener('click',alarmTestRun);try{if(lsGet('btcAlarm')==='1')alarmSet(true);else alarmDraw()}catch(e){}
  ivSetInit();cfgBuild();{let c=null;try{c=JSON.parse(lsGet('btcCfg')||'null');const a=JSON.parse(lsGet('btcAdxCfg')||'null');if(a&&!c)c={adxN:a.n,adxMin:a.min};if(c){if(c.dayMaD==null&&c.maD!=null)c.dayMaD=c.maD;if(c.dayAdxMin==null&&c.adxMin!=null)c.dayAdxMin=c.adxMin}}catch(e){}cfgApply(c||{},false);maUi()} // 예전 공통값은 15분 필터에도 그대로 이어받음
  ['setBtn','setBtnTop'].forEach(id=>$(id).addEventListener('click',()=>cfgOpen(true)));menuInit();jnInit();pzInit();sigInit();$('setClose').addEventListener('click',()=>cfgOpen(false));
  $('cfgReset').addEventListener('click',()=>{CFG.forEach(c=>{const e=$('cfg_'+c.k);if(e.closest('[data-tab]').dataset.tab===cfgCur){cfgPut(c,e,cfgDef(c));cfgFixed.delete(c.l)}});if(cfgCur==='day')$('maTog_day').checked=true;cfgSubUi();cfgMark();toast(`${cfgCur==='i'?'ADX':CFG_TABNM[cfgCur]} 값만 기본값으로 채웠어요 · 저장을 눌러야 반영돼요`)});$('cfgSave').addEventListener('click',cfgSave);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('setPage').hidden)cfgOpen(false)});
  chart.timeScale().subscribeVisibleLogicalRangeChange(()=>placeCd());
  uxInit();
  $('btRun').addEventListener('click',backtest);$('anClose').addEventListener('click',()=>anOpen(false));
  $('trClose').addEventListener('click',()=>trOpen(-1));$('trPrev').addEventListener('click',()=>trStep(-1));$('trNext').addEventListener('click',()=>trStep(1));
  $('trPage').addEventListener('click',e=>{if(e.target===e.currentTarget)trOpen(-1)});
  $('wlTabs').addEventListener('click',e=>{const b=e.target.closest('button[data-f]');if(!b)return;wlF=b.dataset.f;wlN=40;document.querySelectorAll('#wlTabs button').forEach(x=>x.setAttribute('aria-pressed',x===b));wlList()});
  $('tdN').addEventListener('change',trendDraw);$('wlSort').addEventListener('change',()=>{wlN=40;wlList()});$('wlKind').addEventListener('change',()=>{wlN=40;wlList()});$('wlMore').addEventListener('click',()=>{wlN+=40;wlList()});$('anSave').addEventListener('click',anExport);
  $('opList').addEventListener('click',e=>{const b=e.target.closest('.wlrow');if(b)trOpen(+b.dataset.n)});
  $('wlList').addEventListener('click',e=>{const b=e.target.closest('.wlrow');if(b)trOpen(+b.dataset.n,false,wlF==='all'?null:wlSeq,wlF==='win'?'이익 거래':wlF==='loss'?'손실 거래':'')});
  document.addEventListener('keydown',e=>{if(e.key!=='Escape')return;if(!$('trPage').hidden)trOpen(-1);else if(!$('anPage').hidden&&$('setPage').hidden&&$('symPage').hidden)anOpen(false)});
  $('topRe').addEventListener('click',()=>topLoad(true));
  $('hotRe').addEventListener('click',()=>hotLoad(true));
  ['topList','hotList'].forEach(id=>$(id).addEventListener('click',e=>{const b=e.target.closest('[data-s]');if(b&&b.dataset.s){if(homeOn){pgOpen(null);homeOpen(false)}setSymbol(b.dataset.s);$('chart').scrollIntoView({block:'nearest',behavior:'smooth'})}}));
  try{riskLoad();const cs=lsGet('btcCompSeed');if(cs)$('compSeed').value=cs;const cm=lsGet('btcCompMode');if(cm)$('compMode').value=cm;const cz=lsGet('btcCompSize');if(cz)$('compSize').value=cz;const cl=lsGet('btcCompLev');if(cl)$('compLev').value=cl}catch(e){}
  foldPages();slimInit();try{const per=lsGet('btcCompPer');if(per)$('compPer').value=per;const f=lsGet('btcCompFrom');if(f)$('compFrom').value=f;const ck=lsGet('btcCompKind');if(ck==='simple'||ck==='comp')$('compKind').value=ck;const t=lsGet('btcCompTo');if(t)$('compTo').value=t}catch(e){}
  ['compPer','compFrom','compTo','compKind'].forEach(id=>$(id).addEventListener('change',compTable));
  $('compPct').addEventListener('input',()=>{riskSet('a',$('compPct').value);compTable()});$('compSeed').addEventListener('input',compTable);$('compLev').addEventListener('input',compTable);$('compSize').addEventListener('input',compTable);$('compMode').addEventListener('change',compTable);compUi();
  calcInit();
  $('btSave').addEventListener('click',saveData);
  $('btCopy').addEventListener('click',copySummary);
  $('nav').addEventListener('click',e=>{const b=e.target.closest('button');if(b)nav(b.dataset.a)});$('tfTools').addEventListener('click',e=>{const b=e.target.closest('button[data-a]');if(b)nav(b.dataset.a)});['indTog','alarmTog'].forEach(id=>$(id).addEventListener('click',e=>{const b=e.target.closest('button[data-a]');if(b)nav(b.dataset.a)}));
  $('modeTabs').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setMode(b.dataset.m==='day')});
  candle=chart.addCandlestickSeries({title:'현재가',autoscaleInfoProvider:lqScale,upColor:'#9aa3ad',downColor:'#535b67',borderVisible:false,wickUpColor:'#9aa3ad',wickDownColor:'#535b67'});
  mwInit();taInit();candle.attachPrimitive(netPrim);candle.attachPrimitive(hmPrim);candle.attachPrimitive(vpPrim);candle.attachPrimitive(sigPrim);
  try{hmOn=lsGet('btcHm')==='1';netOn=lsGet('btcNet')==='1'}catch(e){}taSync();
  {let c=null;try{c=JSON.parse(lsGet('btcNetCfg')||'null')}catch(e){}netApply(c||NET_DEF,false)}
  $('netCfg').addEventListener('change',e=>{const id=e.target.id,raw=e.target.value,num=v=>String(v).trim()&&isFinite(+v)?+v:null;
    const lim={netStart:['그물망 시작','start',2,MA_NMAX],netStep:['그물망 간격','step',1,MA_NMAX],netCount:['그물망 개수','count',1,NET_MAX]}[id],c={...netCfg};
    if(id==='netKind')c.kind=raw;else if(lim){const v=num(raw);if(v!=null)c[lim[1]]=Math.min(lim[3],Math.max(lim[2],Math.round(v)))}
    netApply(c,true);if(lim)fixNote(lim[0],raw,netCfg[lim[1]],lim[2],lim[3])});
  $('netReset').addEventListener('click',()=>netApply(NET_DEF,true));
  $('hmBtn').setAttribute('aria-pressed',hmOn);
  try{vpOn=lsGet('btcVp')!=='0'}catch(e){}$('vpBtn').setAttribute('aria-pressed',vpOn);
  try{mpOn=lsGet('btcMpoc')!=='0'}catch(e){}$('mpBtn').setAttribute('aria-pressed',mpOn);
  chart.timeScale().subscribeVisibleLogicalRangeChange(vpSchedule);
  chart.subscribeClick(vpExplain);
  let sv='BTCUSDT';try{sv=lsGet('btcSym')||sv}catch(e){}
  homeInit(goChart);setSymbol(goSym||sv);
}
// ── 데이터 분석 > 최적화: 불러온 과거 봉으로 지금 규칙의 숫자 설정값을 하나씩 흔들어 더 나은 값을 찾음 ──
// 과최적화 막기: 앞 기간·뒤 기간(기본 2025년 1월 1일로 나눔)에서 둘 다 나아진 값만 고르고, 낙폭이 크게 늘거나 거래가 크게 줄면 버림.
// 고른 뒤엔 값마다 '이 값 하나만 되돌리면'(기여도)과 '이웃 값'(바로 옆 값도 좋은지)을 다시 확인해 믿을 만한 정도를 매김.
// 설정은 분석 한 번 할 때만 잠깐 바꾸고 같은 순간에 되돌려요 (그 사이 차트·알람이 바뀐 설정을 보지 않게)
const OPT_SKIP=new Set(['boSz','pyrR','pyrSz','pyrMax','diSm']); // 물량·추가 진입(위험을 더 지는 값)와 화면 표시용 값은 안 건드림
const OPT_MUL=[0.6,0.8,1.25,1.5];
let optTok=0,optBusy=false,optSt=null,optPrev=null;
const optSleep=()=>new Promise(r=>setTimeout(r,0));
// 설정 화면의 항목 번호(예: 2-1)와 같은 번호
function optNos(pg){const o={};let G=0;for(const [,items] of LAY[pg])for(const [head,...subs] of items){G++;if(!MA_TOG[head])o[head]=G+'';subs.forEach((k,j)=>{if(Array.isArray(k)){o[k[0]]=o[k[1]]=`${G}-${j+1}`}else o[k]=`${G}-${j+1}`})}return o}
// 지금 켜 둔 규칙의 숫자 값만 (끈 규칙 아래 값은 결과를 안 바꾸니 뺌)
function optParams(dm){const pg=dm?'day':'sw',by=Object.fromEntries(CFG.map(c=>[c.k,c])),ss=symStrat(),out=[];
  const on=h=>MA_TOG[h]?maOnD:!by[h].b||!!cfgV[h];
  const off180=dm&&!ss.e180,offBo=dm&&!ss.ebo;
  for(const [,items] of LAY[pg])for(const [head,...subs] of items){if(!on(head))continue;if(head==='rE180'&&off180)continue;if(head==='rEbo'&&offBo)continue;
    const ks=[];if(!MA_TOG[head]&&!by[head].b)ks.push(head);subs.forEach(k=>Array.isArray(k)?ks.push(k[0],k[1]):ks.push(k));
    ks.forEach(k=>{const c=by[k];if(!c||c.b||OPT_SKIP.has(k))return;if((k==='avF2'&&!cfgV.avR2)||(k==='avF3'&&!cfgV.avR3))return;
      if(dm&&off180&&['dayScore','hsK','holdE','hrGap','avT','avD','avF','avMin','avR2','avF2','avR3','avF3','pyrR'].includes(k))return;out.push(c)})}
  ['adxN','adxS'].forEach(k=>out.push(by[k])); // ADX·DI 기간 (보조지표 탭에 있지만 진입·청산에 씀)
  return out.filter(c=>cfgEff(c)!==0)} // 0 = 그 기능을 안 쓰는 값: 켜고 끄는 건 따로 판단할 일이라 뺌
const optSnap=(c,v)=>{v=Math.round(v/c.st)*c.st;v=Math.min(c.hi,Math.max(c.lo,v));return +v.toFixed(4)};
function optCands(c,v){const s=new Set();OPT_MUL.forEach(m=>{const x=optSnap(c,v*m);if(x!==v&&x>0)s.add(x)});
  for(let k=1;s.size<4&&k<=3;k++)[v-k*c.st,v+k*c.st].forEach(x=>{x=optSnap(c,x);if(x!==v&&x>0&&s.size<4)s.add(x)});return [...s].sort((a,b)=>a-b)}
// 거래 목록 → 성적 (앞·뒤 기간, 세 구간, 낙폭, 가장 큰 1건 뺀 R)
function optStats(T,sp,th){let R=0,A=0,Bk=0,pk=0,dd=0,w=0,mx=-1e9;const t3=[0,0,0];
  T.slice().sort((x,y)=>(x.xt||x.t)-(y.xt||y.t)).forEach(x=>{const r=rOf(x);R+=r;pk=Math.max(pk,R);dd=Math.max(dd,pk-R);if(r>0)w++;mx=Math.max(mx,r);
    if(x.t<sp)A+=r;else Bk+=r;t3[x.t<th[0]?0:x.t<th[1]?1:2]+=r});
  return{n:T.length,R,A,B:Bk,dd,win:T.length?w/T.length*100:0,top:T.length?R-mx:0,t3}}
function optEval(S,ov){ // ov: 바꿀 값만 {키: 값}. 바꾸고 → 분석 → 바로 되돌림 (한 번에)
  const vals=Object.assign(Object.fromEntries(CFG.map(c=>[c.k,cfgEff(c)])),ov);let T; // 종목별 기본값(PR 168)까지 들어간 실제 값
  try{CFG.forEach(c=>c.set(cfgFix(c,vals[c.k])));T=(S.dm?dayAnalyse(S.B):analyse(S.B)).trades.filter(x=>x.res)}
  finally{CFG.forEach(c=>c.set(cfgEff(c)))}
  S.runs++;return optStats(T,S.sp,S.th)}
// 기준(base)보다 나아졌나: 앞·뒤 기간 둘 다 +, 낙폭은 처음 낙폭의 1.25배까지, 거래 수는 처음의 60% 이상
const optBetter=(S,x,ref)=>x.A>ref.A+0.5&&x.B>ref.B+0.5&&x.dd<=S.base.dd*1.25+1&&x.n>=S.base.n*0.6;
async function optRun(){
  if(optBusy){optTok++;return} // 멈추기
  if(!dayOn){$('optMsg').textContent='스윙은 거래가 몇 년에 한 번꼴이라 숫자를 맞추면 과거에만 맞아요. 최적화는 단타 모드에서만 돼요.';return}
  const B=lastData&&lastData['4h'];if(!B||B.length<300){$('optMsg').textContent='먼저 설정 탭에서 과거 데이터 분석을 눌러 주세요.';return}
  const my=++optTok,sym=symbol,dm=dayOn,cfg0=JSON.stringify(cfgV);
  const gone=()=>my!==optTok||sym!==symbol||dm!==dayOn||cfg0!==JSON.stringify(cfgV);
  optBusy=true;optSt=null;$('optRes').hidden=true;$('optRun').textContent='멈추기';$('btRun').disabled=true;
  const msg=$('optMsg'),t0=Date.now();
  try{
    // 나누는 날: 2025-01-01 (양쪽에 거래가 25% 이상 있을 때). 아니면 데이터 기간의 60% 지점
    const S={B,dm,runs:0,sym,cfg0},T0=lastData.a.trades.filter(x=>x.res),y25=Date.UTC(2025,0,1)/1000,f0=B[0].t,f1=B[B.length-1].t;
    const nA=T0.filter(x=>x.t<y25).length;S.sp=nA>=T0.length*0.25&&T0.length-nA>=T0.length*0.25?y25:Math.round(f0+(f1-f0)*0.6);
    S.th=[f0+(f1-f0)/3,f0+(f1-f0)*2/3];
    const P=optParams(dm),nos=optNos(dm?'day':'sw'),C=P.map(c=>({c,v:cfgEff(c),xs:optCands(c,cfgEff(c))}));
    const total=1+C.reduce((a,x)=>a+x.xs.length,0);
    const tick=async(t)=>{msg.textContent=t;await optSleep();if(gone())throw 'stop'};
    await tick('지금 설정 계산 중…');S.base=optEval(S,{});
    // 1단계: 값 하나씩 흔들기
    const tried=[];let k=0;
    for(const x of C)for(const v of x.xs){k++;
      const el=Date.now()-t0,eta=k>3?Math.round(el/k*(total-k)/1000):null;
      await tick(`1/3 값 하나씩 바꿔 보는 중… ${k}/${total-1}${eta!=null?` · 약 ${eta>=60?Math.round(eta/60)+'분':eta+'초'} 남음`:''}`);
      tried.push({c:x.c,v0:x.v,v,s:optEval(S,{[x.c.k]:v})})}
    const good=tried.filter(t=>optBetter(S,t.s,S.base)).sort((a,b)=>(b.s.A+b.s.B)-(a.s.A+a.s.B));
    const oneSide=tried.filter(t=>!optBetter(S,t.s,S.base)&&t.s.R>S.base.R+1).sort((a,b)=>b.s.R-a.s.R);
    // 2단계: 좋아진 값을 좋은 순서로 하나씩 쌓기 (쌓은 뒤에도 앞·뒤 둘 다 나아질 때만)
    const ch={};let cur=S.base,gk=0;const order=[],seen=new Set();
    good.forEach(t=>{if(!seen.has(t.c.k)){seen.add(t.c.k);order.push(good.filter(g=>g.c.k===t.c.k).slice(0,2))}});
    for(const opts of order){for(const t of opts){gk++;await tick(`2/3 좋아진 값 합쳐 보는 중… ${gk}`);
      const s=optEval(S,Object.assign({},ch,{[t.c.k]:t.v}));if(optBetter(S,s,cur)){ch[t.c.k]=t.v;cur=s;break}}}
    // 3단계: 고른 값마다 확인 (그 값 하나만 되돌리면 · 이웃 값)
    const keys=Object.keys(ch),rows=[];let ck=0;
    for(const key of keys){const c=CFG.find(z=>z.k===key),v0=cfgEff(c),v=ch[key];ck++;
      await tick(`3/3 과최적화 확인 중… ${ck}/${keys.length}`);
      const rest=Object.assign({},ch);delete rest[key];const drop=optEval(S,rest);
      const nb=[...new Set([optSnap(c,(v0+v)/2),optSnap(c,v+(v-v0)/2)])].filter(x=>x!==v&&x!==v0&&x>0);
      const ns=[];for(const x of nb){ns.push({v:x,s:optEval(S,Object.assign({},ch,{[key]:x}))})}
      const dA=cur.A-drop.A,dB=cur.B-drop.B,nbOk=ns.every(n=>n.s.R>drop.R),cont=dA>0&&dB>0;
      rows.push({c,no:nos[key]||'',v0,v,dA,dB,dR:cur.R-drop.R,ns,drop,grade:cont&&nbOk?'good':cont||(dA+dB>0&&nbOk)?'mid':'bad'})}
    S.cur=cur;S.ch=ch;S.rows=rows;S.oneSide=oneSide;S.nTried=tried.length;S.nGood=new Set(good.map(t=>t.c.k)).size;S.nParam=P.length;S.sec=Math.round((Date.now()-t0)/1000);
    S.sel=new Set(rows.filter(r=>r.grade!=='bad').map(r=>r.c.k));S.selS=null;
    if(S.sel.size!==rows.length){await tick('고른 값만으로 다시 계산 중…');S.selS=optEval(S,optSelOv(S))}
    optSt=S;optDraw();msg.textContent=`끝났어요 · 분석 ${S.runs}번 · ${S.sec>=60?Math.floor(S.sec/60)+'분 '+(S.sec%60)+'초':S.sec+'초'}`;
  }catch(e){if(e!=='stop')throw e;msg.textContent=my!==optTok&&sym===symbol&&dm===dayOn&&cfg0===JSON.stringify(cfgV)?'멈췄어요.':'종목·모드·설정이 바뀌어서 멈췄어요. 다시 시작해 주세요.'}
  finally{optBusy=false;$('optRun').textContent='최적화 시작';$('btRun').disabled=false}
}
const optSelOv=S=>Object.fromEntries([...S.sel].map(k=>[k,S.ch[k]]));
const optL=c=>c.l.replace(/\s*\((0|100) = [^)]*\)/g,'');
const optFmt=(c,v)=>`${+v.toFixed(4)}${(c.u||'').replace(/\s*(이상|초과|지킴)$/,'').trim()}`;
const optR=v=>`${v>=0?'+':'−'}${Math.abs(v).toFixed(0)}R`;
const optC=v=>`<span style="color:${v>0.05?'var(--up)':v<-0.05?'var(--dn)':'var(--mute)'}">${optR(v)}</span>`;
function optDraw(){const S=optSt,box=$('optRes');
  if(!S||S.sym!==symbol||S.dm!==dayOn||S.cfg0!==JSON.stringify(cfgV)||!lastData){box.hidden=true;return}box.hidden=false;
  const spD=fmtD(S.sp),b=S.base,n=S.selS||S.cur,has=S.sel.size>0;
  $('optInfo').textContent=`${S.dm?'단타 15분봉':'스윙 일봉'} · 켜 둔 규칙의 숫자 값 ${S.nParam}개 × 4가지 = ${S.nTried}번 시험 · 앞 기간 ~${spD} / 뒤 기간 ${spD}~`;
  const row=(nm,a,c,f,lowGood)=>{const d=c-a,good=lowGood?d<-0.05:d>0.05,bad=lowGood?d>0.05:d<-0.05;return `<tr><td>${nm}</td><td>${f(a)}</td><td>${has?f(c):'—'}</td><td style="color:${!has?'':good?'var(--up)':bad?'var(--dn)':'var(--mute)'}">${has?(z=>/^0\D*$/.test(z)?z:(d>=0?'+':'−')+z)(f(Math.abs(d)).replace(/^[+−]/,'')):''}</td></tr>`};
  const fr=v=>optR(v),fn=v=>Math.round(v)+'',fp=v=>v.toFixed(0)+'%',fd=v=>v.toFixed(0)+'R';
  $('optSum').innerHTML=`<thead><tr><th></th><th>지금</th><th>추천</th><th>차이</th></tr></thead><tbody>${
    row('누적',b.R,n.R,fr)+row(`앞 기간 (~${spD})`,b.A,n.A,fr)+row(`뒤 기간 (${spD}~)`,b.B,n.B,fr)+row('최대 낙폭',b.dd,n.dd,fd,true)+row('가장 큰 1건 빼면',b.top,n.top,fr)+
    row('구간 1 (처음 1/3)',b.t3[0],n.t3[0],fr)+row('구간 2 (가운데 1/3)',b.t3[1],n.t3[1],fr)+row('구간 3 (마지막 1/3)',b.t3[2],n.t3[2],fr)+row('거래 수',b.n,n.n,fn)+row('승률',b.win,n.win,fp)}</tbody>`;
  const G={good:['믿을 만함','var(--up)'],mid:['보통','var(--warn)'],bad:['과최적화 의심','var(--dn)']};
  $('optTab').innerHTML=S.rows.length?`<thead><tr><th>설정</th><th>지금</th><th>추천</th><th>이 값의 몫<br><small>앞 / 뒤</small></th><th>믿음</th><th>적용</th></tr></thead><tbody>${S.rows.map(r=>{const g=G[r.grade],
      nb=r.ns.length?r.ns.map(x=>`${optFmt(r.c,x.v)} ${x.s.R>r.drop.R?'✓':'✗'}`).join(' · '):'이웃 값 없음';
      return `<tr><td>${r.no?`<em class="cfgno">${r.no}</em>`:''}${optL(r.c)}<br><small>이웃 값: ${nb}</small></td><td>${optFmt(r.c,r.v0)}</td><td><b>${optFmt(r.c,r.v)}</b></td><td>${optC(r.dA)} / ${optC(r.dB)}</td><td style="color:${g[1]}">${g[0]}${r.grade==='bad'?'<br>'+vfTag:''}</td><td><input type="checkbox" data-k="${r.c.k}" ${S.sel.has(r.c.k)?'checked':''} aria-label="${r.c.l} 적용"></td></tr>`}).join('')}</tbody>`:'';
  const os=S.oneSide.filter(t=>!(t.c.k in S.ch)),osK=[...new Set(os.map(t=>t.c.k))];
  $('optNote').innerHTML=(S.rows.length?'':`<b style="color:var(--ink)">지금 설정보다 앞·뒤 기간 둘 다 나아지는 값을 못 찾았어요.</b> 지금 값이 이미 좋은 자리이거나, 나아 보이는 값이 한쪽 기간에서만 좋아졌다는 뜻이에요. `)+
    (osK.length?`전체 R은 늘었지만 한쪽 기간에서만 좋아져서 뺀 값 ${osK.length}개: ${os.filter((t,i)=>os.findIndex(o=>o.c.k===t.c.k)===i).slice(0,4).map(t=>`${optNos(S.dm?'day':'sw')[t.c.k]||''} ${optL(t.c).replace(/^.*? · /,'')} ${optFmt(t.c,t.v0)}→${optFmt(t.c,t.v)} (앞 ${optR(t.s.A-b.A)} / 뒤 ${optR(t.s.B-b.B)})`).join(' · ')}${osK.length>4?' 등':''}.`:'');
  $('optApply').disabled=!has;$('optApply').textContent=has?`체크한 ${S.sel.size}개 적용·저장`:'적용할 값이 없어요';
}
async function optToggle(k,on){const S=optSt;if(!S||optBusy)return;on?S.sel.add(k):S.sel.delete(k);
  if(S.sel.size===Object.keys(S.ch).length)S.selS=null;else if(S.sel.size){$('optMsg').textContent='체크한 값으로 다시 계산 중…';await optSleep();
    if(S.sym!==symbol||S.dm!==dayOn||!lastData)return;S.selS=optEval(S,optSelOv(S))}else S.selS=null;$('optMsg').textContent='체크한 값 기준으로 다시 계산했어요.';optDraw()}
function optApply(){const S=optSt;if(!S||!S.sel.size||optBusy)return;// 최적화 값은 그 종목에만 저장 (설정은 늘 종목별)
  optPrev={v:Object.assign({},cfgV),sym:S.sym};
  const nv=Object.assign({},cfgV);Object.entries(optSelOv(S)).forEach(([k,v])=>{const c=CFG.find(z=>z.k===k);nv[k]=v===cfgDef(c)?c.d:v});cfgApply(nv,true); // 종목 기본값과 같으면 공통 기본값으로 (cfgSave와 같게)
  const n=S.sel.size;optSt=null;optDraw();$('optUndo').hidden=false;
  $('optMsg').textContent=`${n}개 값을 ${base()} 설정에만 저장했어요 (다른 종목은 그대로). 새 설정으로 과거 데이터 분석을 다시 계산하고 있어요.`;toast(`최적화 값 ${n}개를 ${base()} 전용 설정에 저장했어요`);backtest()}
function optUndo(){if(!optPrev||optPrev.sym!==symbol){$('optUndo').hidden=true;return}cfgApply(optPrev.v,true);optPrev=null; // 적용 전 값으로 되돌림
  $('optUndo').hidden=true;
  $('optMsg').textContent='적용 전 설정으로 되돌렸어요. 과거 데이터 분석을 다시 계산하고 있어요.';toast('최적화 전 설정으로 되돌렸어요');backtest()}
['vfChip','vfIco'].forEach(i=>$(i)&&$(i).addEventListener('click',vfTap));
(function optInit(){const r=$('optRun');if(!r)return;r.addEventListener('click',optRun);$('optApply').addEventListener('click',optApply);$('optUndo').addEventListener('click',optUndo);
  $('optTab').addEventListener('change',e=>{const i=e.target.closest('input[data-k]');if(i)optToggle(i.dataset.k,i.checked)})})();
init();
{const t=$('toast');if(t)t.addEventListener('click',()=>{t.hidden=true})}
alPopInit();
// 알림을 누르면 sw.js가 열린 창에 알려 줌
if('serviceWorker' in navigator)navigator.serviceWorker.addEventListener('message',e=>{const m=e.data;if(m&&m.type==='alarmGo')alarmGo(m.sym,m.day)});
}
// 페이지 화면 전체가 확대·축소되는 것 막기. viewport·touch-action 설정은 아이폰 사파리나
// 안드로이드 크롬·삼성 인터넷의 '강제 확대' 설정에서 무시되므로 터치에서도 직접 막음.
// 차트 안 봉 확대는 차트가 터치를 직접 읽어서 하므로 여기서 막아도 그대로 됨
{
  const inChart=e=>e.target&&e.target.closest&&e.target.closest('#chart');
  const stop=e=>{if(e.cancelable)e.preventDefault()},opt={passive:false,capture:true};
  // 사파리 전용 핀치 이벤트
  ['gesturestart','gesturechange','gestureend'].forEach(t=>document.addEventListener(t,stop,opt));
  // 두 손가락 터치. 한 손가락으로 스크롤하던 중이면 touchmove는 못 막으므로 두 번째 손가락이 닿는 순간(touchstart)에 막음
  ['touchstart','touchmove'].forEach(t=>document.addEventListener(t,e=>{if(e.touches.length>1)stop(e)},opt));
  // 차트 밖 빠른 두 번 탭 확대 막기
  let lastTap=0;document.addEventListener('touchend',e=>{if(inChart(e)||e.touches.length)return;const now=Date.now();if(now-lastTap<300&&!e.target.closest('input,select,textarea,button,a,label'))e.preventDefault();lastTap=now},{passive:false});
  // 노트북 Ctrl+휠·트랙패드 확대
  document.addEventListener('wheel',e=>{if(e.ctrlKey)stop(e)},opt);
}
// 줄 전체를 감싼 label 때문에 글자나 빈 곳만 눌러도 입력칸이 선택되고 키보드가 뜨던 것 막기.
// 체크박스는 글자를 눌러도 켜지고 꺼지게 그대로 두고, 숫자·글자 입력칸과 고르기 칸은 그 칸을 직접 눌렀을 때만 선택됨
document.addEventListener('click',e=>{const t=e.target;if(!t||!t.closest)return;const lb=t.closest('label');if(!lb||t.closest('input,select,textarea,button,a'))return;
  const c=lb.control;if(c&&(c.tagName==='SELECT'||c.tagName==='TEXTAREA'||(c.tagName==='INPUT'&&!/^(checkbox|radio|color|button|submit|reset|file)$/.test(c.type))))e.preventDefault()},true);
// 새 버전이 올라오면 자동으로 받아서 새로고침 (앱을 켜 둔 채로 다시 열 때도 확인). 과거 분석이 돌고 있으면 끝난 뒤에
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))addEventListener('load',()=>{
  const had=!!navigator.serviceWorker.controller;let want=false;
  const go=()=>{const b=document.getElementById('btRun');if(b&&b.disabled){setTimeout(go,3000);return}location.reload()};
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!want){want=true;go()}});
  navigator.serviceWorker.register('sw.js').then(reg=>{const up=()=>reg.update().catch(()=>{});
    document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')up()});setInterval(up,30*60e3)}).catch(()=>{})});
