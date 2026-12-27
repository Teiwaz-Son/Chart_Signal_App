// 보조지표 최적값 찾기: 지금 종목·봉의 과거 봉에서 지표 설정값 조합을 비교해 가장 잘 맞는 값을 고름 (화면은 app.js, 지표 계산은 ta.js)
// 같은 파일을 화면(어떤 지표가 되는지·규칙 설명)과 Worker(계산, 화면이 안 멈추게)가 같이 씀
// 과최적화 막기: 앞 70% 기간만 보고 값을 고르고, 고를 때 안 쓴 뒤 30%로 확인. 앞 기간 점수에서 가장 크게 번 거래 1건은 빼고, 바로 옆 값들의 점수를 반 섞음
'use strict';
self.TAO=(()=>{
const FEE=0.0007;    // 한쪽 체결 비용 (수수료 0.05% + 미끄러짐 0.02%)
const SPLIT=0.7;     // 앞 기간 비율
const MIN_T=10;      // 앞 기간에 이만큼은 거래해야 후보
const LIQ=-1;        // 강제청산된 값의 점수
const MINB=300;      // 이보다 봉이 적으면 안 함
const N=x=>x==null||!isFinite(x);
const val=v=>v!=null&&typeof v==='object'?v.v:v;
// ── 매매 규칙: r = 지표 계산 결과, B = 봉. 봉마다 1 롱 · -1 숏 · 0 그대로 ──
const D=(r,k)=>r.plots[k].d.map(val);
const each=(B,f)=>{const o=new Int8Array(B.length);for(let i=1;i<B.length;i++)o[i]=f(i);return o};
const cmp=(a,b)=>N(a)||N(b)?0:a>b?1:a<b?-1:0;
const price=(k=0)=>({t:'종가가 선 위로 올라오면 롱, 아래로 내려가면 숏',f:(r,B)=>{const a=D(r,k);return each(B,i=>cmp(B[i].c,a[i]))}});
const cross=(a,b,na,nb)=>({t:`${na} 선이 ${nb} 선 위로 올라오면 롱, 아래로 내려가면 숏`,f:(r,B)=>{const x=D(r,a),y=D(r,b);return each(B,i=>cmp(x[i],y[i]))}});
const mid=(k,m)=>({t:`${m} 위로 올라오면 롱, 아래로 내려가면 숏`,s:'추세 따라가기',f:(r,B)=>{const a=D(r,k);return each(B,i=>cmp(a[i],m))}});
// 되돌림: 과매도에서 다시 올라오면 롱, 과매수에서 다시 내려오면 숏
const back=(k,lo,hi)=>({t:`${lo} 아래로 갔다가 다시 올라오면 롱, ${hi} 위로 갔다가 다시 내려오면 숏`,s:'과매도·과매수 되돌림',f:(r,B)=>{const a=D(r,k);return each(B,i=>N(a[i])||N(a[i-1])?0:a[i-1]<=lo&&a[i]>lo?1:a[i-1]>=hi&&a[i]<hi?-1:0)}});
const brk=(u,d,pv=0)=>({t:'종가가 위 선을 넘으면 롱, 아래 선을 깨면 숏',s:'돌파 따라가기',f:(r,B)=>{const x=D(r,u),y=D(r,d);return each(B,i=>{const a=x[i-pv],b=y[i-pv];return N(a)||N(b)?0:B[i].c>a?1:B[i].c<b?-1:0})}});
const bandBack=(u,d)=>({t:'종가가 아래 선 밑으로 갔다가 다시 올라오면 롱, 위 선 위로 갔다가 다시 내려오면 숏',s:'되돌림',f:(r,B)=>{const x=D(r,u),y=D(r,d);return each(B,i=>[x[i],y[i],x[i-1],y[i-1]].some(N)?0:B[i-1].c<=y[i-1]&&B[i].c>y[i]?1:B[i-1].c>=x[i-1]&&B[i].c<x[i]?-1:0)}});
const stack=(ks,t)=>({t,f:(r,B)=>{const a=ks.map(k=>D(r,k));return each(B,i=>{let u=true,d=true;for(let j=1;j<a.length;j++){const c=cmp(a[j-1][i],a[j][i]);if(c<=0)u=false;if(c>=0)d=false}return u?1:d?-1:0})}});
// ── 지표마다: m 쓰는 방법(첫 번째가 기본), k 바꿔 볼 설정값, lt 앞 값이 뒤 값보다 작아야 하는 짝, sc 모든 기간을 같은 배로 늘리고 줄일 값들 ──
const one=m=>({m:[].concat(m),k:['n']});
const R={
  sma:one(price()),ema:one(price()),wma:one(price()),hma:one(price()),vwma:one(price()),smma:one(price()),dema:one(price()),tema:one(price()),alma:one(price()),lsma:one(price()),mcg:one(price()),
  ribbon:{m:[stack([0,1,2,3],'짧은 선부터 차례로 위에 놓이면 롱, 거꾸로 놓이면 숏')],sc:['a','b','c','d']},
  macross:{m:[cross(0,1,'짧은','긴')],k:['a','b'],lt:['a','b']},emacross:{m:[cross(0,1,'짧은','긴')],k:['a','b'],lt:['a','b']},
  alli:{m:[stack([2,1,0],'입술 > 이빨 > 턱 순서면 롱, 거꾸로면 숏')],sc:['j','t','l']},
  bb:{m:[brk(1,2),bandBack(1,2)],k:['n','k']},kc:{m:[brk(1,2),bandBack(1,2)],k:['n','k']},env:{m:[brk(1,2),bandBack(1,2)],k:['n','k']},
  dc:one({...brk(0,2,1),t:'종가가 직전까지의 위 선을 넘으면 롱, 아래 선을 깨면 숏'}),mac:one(brk(0,1)),
  ichi:{m:[cross(0,1,'전환','기준')],k:['a','b'],lt:['a','b']},
  psar:{m:[price()],k:['s','i','m'],lt:['s','m']},vstop:{m:[price()],k:['n','k']},
  st:{m:[{t:'상승 선으로 바뀌면 롱, 하락 선으로 바뀌면 숏',f:(r,B)=>{const u=D(r,0),d=D(r,1);return each(B,i=>!N(u[i])?1:!N(d[i])?-1:0)}}],k:['a','k']},
  cks:{m:[{t:'종가가 두 선 위로 올라오면 롱, 두 선 아래로 내려가면 숏',f:(r,B)=>{const u=D(r,0),d=D(r,1);return each(B,i=>N(u[i])||N(d[i])?0:B[i].c>Math.max(u[i],d[i])?1:B[i].c<Math.min(u[i],d[i])?-1:0)}}],k:['p','x','q']},
  rsi:one([back(0,30,70),mid(0,50)]),
  stoch:{m:[{...back(0,20,80)},{...cross(0,1,'%K','%D'),s:'선 교차'}],k:['k','s','d'],drop:{0:['d']}},
  srsi:{m:[{...back(0,20,80)},{...cross(0,1,'K','D'),s:'선 교차'}],k:['r','s','k'],tie:{s:'r'}},
  macd:{m:[cross(1,2,'MACD','시그널')],k:['f','s','g'],lt:['f','s']},ppo:{m:[cross(1,2,'PPO','시그널')],k:['f','s','g'],lt:['f','s']},
  cci:one([back(0,-100,100),mid(0,0)]),willr:one([back(0,-80,-20),mid(0,-50)]),mom:one(mid(0,0)),roc:one(mid(0,0)),
  dmi:{m:[cross(1,2,'+DI','−DI')],k:['n']},aroon:one(cross(0,1,'위','아래')),vortex:one(cross(0,1,'VI+','VI−')),bbp:one(mid(0,0)),
  cmo:one([back(0,-50,50),mid(0,0)]),crsi:{m:[back(0,30,70),mid(0,50)],k:['r','u']},
  cop:{m:[mid(0,0)],sc:['w','l','s']},fisher:one(cross(0,1,'피셔','트리거')),
  kst:{m:[cross(0,1,'KST','시그널')],sc:['r1','r2','r3','r4','g']},
  po:{m:[mid(0,0)],k:['f','s'],lt:['f','s']},rvgi:one(cross(0,1,'RVGI','시그널')),
  smi:{m:[cross(0,1,'SMI','시그널')],k:['s','l','g'],lt:['s','l']},smio:{m:[mid(0,0)],k:['s','l','g'],lt:['s','l']},
  trix:{m:[cross(0,1,'TRIX','시그널')],k:['n','g'],ax:{n:[5,7,10,14,20,30,40,60,80,120,170,240,350,500],g:[5,7,10,14,20,30,40,60,90,130]}},
  tsi:{m:[cross(0,1,'TSI','시그널')],k:['s','l','g'],lt:['s','l']},
  uo:{m:[back(0,30,70),mid(0,50)],sc:['a','b','c']},rci:one([back(0,-80,80),mid(0,0)]),maj:one(mid(0,50)),
  cmf:one(mid(0,0)),cho:{m:[mid(0,0)],k:['f','s'],lt:['f','s']},efi:one(mid(0,0)),eom:one(mid(0,0)),
  kvo:{m:[cross(0,1,'KVO','시그널')],k:['f','s','g'],lt:['f','s']},mfi:one([back(0,20,80),mid(0,50)]),
  bbpb:{m:[{...brk(0,0),t:'1 위로 올라가면 롱, 0 아래로 내려가면 숏',f:(r,B)=>{const a=D(r,0);return each(B,i=>N(a[i])?0:a[i]>1?1:a[i]<0?-1:0)}},back(0,0,1)],k:['n','k']},
  rvol:{m:[mid(0,50)],k:['s','n']},
  ctrend:{m:[mid(0,0)],sc:['f','s','l','a','t']},cmom:{m:[mid(0,0)],sc:['r','k','c','w']},cvol:{m:[mid(0,0)],sc:['o','w','m','c','L']},
};
// 못 하는 지표와 이유
const NO={zz:1,frac:1,lrc:1,dpo:1};
const why=x=>NO[x.id]?'지난 봉의 선이 나중에 바뀌는 지표라 과거 성적이 실제보다 좋게 나와요. 그래서 최적값 찾기를 안 해요.':
  x.id==='cfut'?'바이낸스가 최근 30일 자료만 줘서 값을 비교하기에 모자라요.':
  x.id==='adx'?'방향(롱·숏)을 알려 주지 않는 지표라 어떤 값이 맞는지 비교할 수 없어요. 방향까지 보는 값은 DMI에서 찾을 수 있어요.':
  x.id==='vwap'?'설정값이 밴드 폭뿐이라 비교할 값이 없어요.':'방향(롱·숏)을 알려 주지 않는 지표라 어떤 값이 맞는지 비교할 수 없어요.';
// ── 바꿔 볼 값 ──
const nice=v=>v>=100?Math.round(v/10)*10:v>=30?Math.round(v/5)*5:Math.round(v);
const uniq=a=>[...new Set(a)].sort((x,y)=>x-y);
const M1=[.2,.3,.4,.5,.6,.75,.9,1,1.2,1.4,1.7,2,2.5,3,3.5,4,5,6,7,8.5,10,12,15,18,22],M2=[.4,.6,.8,1,1.35,1.8,2.5,3.5,5,7,10],M3=[.5,.75,1,1.5,2.2,3.3,5];
const REAL={k:[.6,.8,1,1.25,1.5],x:[.5,1,2,3]};
function axis(x,rule,k,cap){const q=x.p.find(z=>z.k===k);let a;
  if(rule.ax&&rule.ax[k])a=rule.ax[k];
  else if(x.id==='psar')a=k==='m'?[.1,.2,.3,.4]:[.01,.015,.02,.03,.04,.06];
  else if(q.st<1)a=(REAL[k]||REAL.k).map(m=>k==='x'?m*q.d:+(m*q.d).toFixed(1)); // 배수·폭
  else a=(rule.k.length===1?M1:rule.k.length===2?M2:M3).map(m=>nice(q.d*m));
  return uniq(a.filter(v=>v>=Math.max(q.lo,q.st>=1?2:0)&&v<=q.hi&&(q.st<1||v<=cap)))}
// 후보 = {p: 설정값, ix: 축마다 몇 번째}. 축에 없는 설정값은 지금 값 그대로
function grid(x,rule,mode,cur,nb){const cap=Math.max(20,Math.floor(nb/8));
  if(rule.sc){const seen=new Set(),out=[];M1.forEach(m=>{const p={...cur};let ok=true;rule.sc.forEach(k=>{const q=x.p.find(z=>z.k===k),v=Math.max(2,nice(q.d*m));if(v>q.hi||v>cap)ok=false;p[k]=v});const s=JSON.stringify(p);if(ok&&!seen.has(s)){seen.add(s);out.push({p,ix:[out.length]})}});return out}
  const ks=rule.k.filter(k=>!(rule.drop&&rule.drop[mode]||[]).includes(k)&&!(rule.tie&&rule.tie[k])),A=ks.map(k=>axis(x,rule,k,cap));let out=[{p:{...cur},ix:[]}];
  ks.forEach((k,j)=>{out=out.flatMap(o=>A[j].map((v,i)=>({p:{...o.p,[k]:v},ix:[...o.ix,i]})))});
  if(rule.tie)out.forEach(o=>Object.entries(rule.tie).forEach(([a,b])=>o.p[a]=o.p[b]));
  if(rule.lt)out=out.filter(o=>o.p[rule.lt[0]]<o.p[rule.lt[1]]);
  return out}
// ── 매매 흉내: 신호 봉 종가에 1배로 진입, 반대 신호에서 청산(롱+숏이면 뒤집기). 첫 신호는 방향이 처음 '바뀌는' 봉부터 ──
// dir: 0 롱+숏 · 1 롱만 · -1 숏만. 숏은 가격이 2배가 되면 강제청산(그 뒤 0)
function trade(B,sig,dir,sp){const n=B.length;let st=0,pos=0,e=0,eq=1,q0=1,pk=1,dd=0,liq=false,ea=1,li=0,big=0,bs=0,bss=0,wins=0,nt=0,nA=0,sA=0,ssA=0,tS=0,tSS=0,tA=false;
  const shut=()=>{if(!pos)return;const g=Math.log(Math.max(eq,1e-12)/q0);if(eq>q0)wins++;if(tA&&tS>big){big=tS;bs=tS;bss=tSS}li=Math.max(li,g);pos=0};
  let prev=1;const mark=i=>{if(eq>pk)pk=eq;dd=Math.max(dd,1-eq/pk);const g=Math.log(Math.max(eq,1e-12)/prev);if(i<=sp){sA+=g;ssA+=g*g;if(pos){tS+=g;tSS+=g*g}}prev=eq;if(i===sp)ea=eq};
  for(let i=1;i<n&&!liq;i++){const b=B[i];
    if(pos){if(pos<0&&b.h>=2*e){eq=1e-12;liq=true;dd=1;nt=nt||1;if(i<=sp)ea=eq;break}eq=q0*(1-FEE)*(pos>0?b.c/e:2-b.c/e)}
    const s=sig[i],flip=s&&st&&s!==st;if(s)st=s;
    if(flip&&pos)eq*=1-FEE;
    mark(i);
    if(flip){shut();if(!dir||dir===s){pos=s;e=b.c;q0=eq;nt++;if(i<sp)nA++;tA=i<sp;tS=0;tSS=0}}}
  const open=pos!==0;shut();
  const vs=Math.sqrt(Math.max(ssA-bss,1e-12)),sc=liq&&ea<1e-9?LIQ:(sA-bs)/vs; // 앞 기간: 가장 크게 번 거래를 뺀 수익 ÷ 출렁임
  return{ret:(liq?0:eq)-1,a:(ea<1e-9?0:ea)-1,b:ea<1e-9?-1:(liq?0:eq)/ea-1,dd,n:nt,nA,win:nt?wins/nt:0,top:liq?-1:eq/Math.exp(li)-1,liq,open,sc}}
// ── 찾기 (제너레이터: 하나 계산할 때마다 진행률을 내줌) ──
function*find({id,mode=0,dir=0,cur,def:d0={},B,tz=0}){const x=TA.byId(id),rule=R[id],m=rule.m[mode]||rule.m[0],sp=Math.floor(B.length*SPLIT),fx=p=>TA.fix(x,p);
  const G=grid(x,rule,mode,fx(cur),B.length),ev=p=>{const r=TA.calc(x,B,p,{tz});return r.plots.length?trade(B,m.f(r,B),dir,sp):null};
  const at=new Map();for(let i=0;i<G.length;i++){const g=G[i];g.r=ev(g.p);at.set(g.ix.join(),g);yield (i+1)/(G.length+2)}
  const ok=g=>g.r&&!g.r.liq&&g.r.nA>=MIN_T;
  G.forEach(g=>{if(!g.r)return;g.nb=[];g.ix.forEach((v,j)=>[-1,1].forEach(d=>{const k=g.ix.slice();k[j]=v+d;const h=at.get(k.join());if(h&&h.r)g.nb.push(h)}));
    g.s=g.nb.length?(g.r.sc+g.nb.reduce((a,h)=>a+h.r.sc,0)/g.nb.length)/2:g.r.sc});
  const C=G.filter(ok),pos=C.filter(g=>g.s>0&&g.r.a>0).sort((a,b)=>b.s-a.s),best=pos[0]||null;
  const pick=p=>({p:fx(p),r:ev(p)}),now=pick(cur),def=pick(d0);
  const first=G.filter(g=>g.r&&!g.r.liq).sort((a,b)=>b.r.ret-a.r.ret)[0]||null;
  const c0=B[0].c,cs=B[sp].c,c1=B[B.length-1].c;let pk=0,hd=0;B.forEach(b=>{pk=Math.max(pk,b.c);hd=Math.max(hd,1-b.c/pk)});
  const out={id,mode,dir,n:G.length,bars:B.length,t0:B[0].t,ts:B[sp].t,t1:B[B.length-1].t,now,def,hold:{ret:c1/c0-1,a:cs/c0-1,b:c1/cs-1,dd:hd},first:first&&{p:fx(first.p),r:first.r},best:null,few:!C.length,nl:G.filter(g=>g.r&&g.r.liq).length};
  if(best){const r=best.r,nbOk=best.nb.length?best.nb.filter(h=>!h.r.liq&&h.r.ret>0).length/best.nb.length:0,rk=C.filter(g=>g.r.b>r.b).length/C.length; // rk: 뒤 기간에서 후보 중 위에서 몇 %
    const ck=[['고를 때 안 쓴 뒤 기간에도 벌었어요',r.b>0,'고를 때 안 쓴 뒤 기간에는 잃었어요'],
      ['가장 크게 번 거래를 빼도 벌었어요',r.top>0,'가장 크게 번 거래 하나를 빼면 손해예요'],
      ['바로 옆 값들도 대부분 벌었어요',nbOk>=0.7,'바로 옆 값으로 바꾸면 결과가 나빠져요'],
      [`거래가 충분해요 (${r.n}번)`,r.n>=30,`거래가 ${r.n}번뿐이라 우연일 수 있어요`],
      ['뒤 기간 성적이 다른 후보들보다 좋은 편이에요',rk<=0.35,'뒤 기간 성적이 다른 후보들보다 낫지 않아요']].map(([a,k,b])=>({ok:k,t:k?a:b}));
    const bad=!ck[0].ok||!ck[1].ok||!ck[2].ok;
    out.best={p:fx(best.p),r,ck,grade:bad?'bad':ck.every(c=>c.ok)?'good':'mid'};
    const nr=now.r;out.same=JSON.stringify(out.best.p)===JSON.stringify(now.p);
    // 지금 값이 앞·뒤 기간 모두 추천 값 이상이면 그대로 두는 편이 나음
    out.keep=out.same||!!(nr&&!nr.liq&&nr.a>=r.a&&nr.b>=r.b)}
  return out}
return{rules:R,can:id=>!!R[id],why,find,trade,grid,MINB,SPLIT,FEE}})();
// Worker로 열렸을 때: {ta: ta.js 주소, job} 을 받아 계산하고 {pc} 진행률 · {out} 결과를 돌려줌
if(typeof importScripts==='function'){self.onmessage=e=>{try{if(!self.TA){self.window=self;importScripts(e.data.ta)}
  const g=TAO.find(e.data.job);let r,at=0;while(!(r=g.next()).done)if(Date.now()-at>100){at=Date.now();postMessage({pc:r.value})}postMessage({out:r.value})}catch(err){postMessage({err:String(err&&err.message||err)})}}}
