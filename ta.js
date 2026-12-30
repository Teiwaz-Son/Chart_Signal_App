// 트레이딩뷰 기본 보조지표 계산 모음 (차트 한 종목의 시가·고가·저가·종가·거래량만으로 계산되는 것 전부)
// 계산식은 트레이딩뷰 기본 지표(Pine 원본)와 같게 맞춤. 화면 그리기는 app.js
// 지표 하나 = {id, n: 한글 이름, e: 영문 이름, g: 묶음, ov: 가격 위에 겹쳐 그리기(true) / 아래 칸(false), p: 설정값, f: 계산}
// f(B,p,ctx)는 {plots:[{n,c,t,d,w}], hl:[기준선]}을 돌려줌. t: line(선) · hist(막대) · pts(점) · step(계단선). d: 봉마다 값(없으면 null) 또는 {v,c}(봉마다 색)
'use strict';
window.TA=(()=>{
const N=x=>x==null||!isFinite(x);
const nz=(x,d=0)=>N(x)?d:x;
const z=(f,...as)=>as[0].map((_,i)=>{const v=as.map(a=>a[i]);return v.some(N)?null:f(...v,i)}); // 봉마다 계산 (값이 하나라도 없으면 null)
const sh=(a,n)=>a.map((_,i)=>i-n>=0&&i-n<a.length?a[i-n]:null); // n봉 전 값 (음수면 n봉 뒤 값)
function sma(a,n){const o=Array(a.length).fill(null);let s=0,c=0;for(let i=0;i<a.length;i++){const v=a[i];if(N(v)){s=0;c=0;continue}s+=v;c++;if(c>n){s-=a[i-n];c=n}if(c===n)o[i]=s/n}return o}
function ema(a,n){const k=2/(n+1);const o=Array(a.length).fill(null);let p=null;for(let i=0;i<a.length;i++){const v=a[i];if(N(v))continue;p=p==null?v:k*v+(1-k)*p;o[i]=p}return o}
function rma(a,n){const o=Array(a.length).fill(null);let p=null,s=0,c=0;for(let i=0;i<a.length;i++){const v=a[i];if(N(v))continue;if(p==null){s+=v;c++;if(c===n){p=s/n;o[i]=p}}else{p=(p*(n-1)+v)/n;o[i]=p}}return o}
function win(a,n,f){const o=Array(a.length).fill(null);if(n<1)return o;for(let i=n-1;i<a.length;i++){const w=a.slice(i-n+1,i+1);if(w.some(N))continue;o[i]=f(w,i)}return o}
const wma=(a,n)=>{const d=n*(n+1)/2;return win(a,n,w=>{let s=0;for(let j=0;j<n;j++)s+=w[j]*(j+1);return s/d})};
const sum=(a,n)=>win(a,n,w=>w.reduce((s,v)=>s+v,0));
const stdev=(a,n)=>win(a,n,w=>{const m=w.reduce((s,v)=>s+v,0)/n;return Math.sqrt(w.reduce((s,v)=>s+(v-m)**2,0)/n)});
// n봉 최고(g=1)·최저(g=-1): 후보만 남겨 두고 한 번에 훑음 (기간이 길어도 빠름). 구간에 빈 값이 있으면 null
function ext(a,n,g){const o=Array(a.length).fill(null);if(n<1)return o;const q=[];let h=0,bad=-1;for(let i=0;i<a.length;i++){const v=a[i];if(N(v)){bad=i;q.length=h=0;continue}while(q.length>h&&(a[q[q.length-1]]-v)*g<=0)q.pop();q.push(i);if(q[h]<=i-n)h++;if(i-n>=bad&&i>=n-1)o[i]=a[q[h]]}return o}
const hh=(a,n)=>ext(a,n,1),ll=(a,n)=>ext(a,n,-1);
const linreg=(a,n,off=0)=>win(a,n,w=>{let sx=0,sy=0,sxy=0,sxx=0;for(let j=0;j<n;j++){sx+=j;sy+=w[j];sxy+=j*w[j];sxx+=j*j}const d=n*sxx-sx*sx,sl=d?(n*sxy-sx*sy)/d:0,ic=(sy-sl*sx)/n;return ic+sl*(n-1-off)});
const chg=(a,n=1)=>z((x,y)=>x-y,a,sh(a,n));
const cum=a=>{let s=0;return a.map(v=>N(v)?null:(s+=v))};
const swma=a=>z((x0,x1,x2,x3)=>x3/6+x2/3+x1/3+x0/6,a,sh(a,1),sh(a,2),sh(a,3));
const S=B=>({o:B.map(b=>b.o),h:B.map(b=>b.h),l:B.map(b=>b.l),c:B.map(b=>b.c),v:B.map(b=>b.v),hl2:B.map(b=>(b.h+b.l)/2),hlc3:B.map(b=>(b.h+b.l+b.c)/3),ohlc4:B.map(b=>(b.o+b.h+b.l+b.c)/4)});
const trA=B=>B.map((b,i)=>i?Math.max(b.h-b.l,Math.abs(b.h-B[i-1].c),Math.abs(b.l-B[i-1].c)):b.h-b.l);
const atr=(B,n)=>rma(trA(B),n);
function rsi(a,n){const u=rma(z((x,y)=>Math.max(x-y,0),a,sh(a,1)),n),d=rma(z((x,y)=>Math.max(y-x,0),a,sh(a,1)),n);return z((x,y)=>y===0?100:x===0?0:100-100/(1+x/y),u,d)}
const stoch=(c,h,l,n)=>z((x,a,b)=>a===b?null:100*(x-b)/(a-b),c,hh(h,n),ll(l,n));
const dc=(h,l,n)=>z((a,b)=>(a+b)/2,hh(h,n),ll(l,n));
function dmi(B,n,sm){const up=B.map((b,i)=>i?b.h-B[i-1].h:null),dn=B.map((b,i)=>i?B[i-1].l-b.l:null);
  const pm=z((u,d)=>u>d&&u>0?u:0,up,dn),mm=z((u,d)=>d>u&&d>0?d:0,up,dn),tr=rma(trA(B),n);
  const p=z((a,t)=>t?100*a/t:0,rma(pm,n),tr),m=z((a,t)=>t?100*a/t:0,rma(mm,n),tr);
  const adx=rma(z((a,b)=>a+b===0?0:100*Math.abs(a-b)/(a+b),p,m),sm);return{p,m,adx}}
const tsi=(a,r,s)=>{const pc=chg(a),ds=x=>ema(ema(x,r),s);return z((x,y)=>y?x/y:0,ds(pc),ds(pc.map(v=>N(v)?null:Math.abs(v))))};
const roc=(a,n)=>z((x,y)=>y?100*(x-y)/y:null,a,sh(a,n));
const sgnV=(B,a)=>B.map((b,i)=>i&&!N(a[i])&&!N(a[i-1])?(a[i]>a[i-1]?b.v:a[i]<a[i-1]?-b.v:0):null);
const adl=B=>cum(B.map(b=>b.h===b.l?0:((b.c-b.l)-(b.h-b.c))/(b.h-b.l)*b.v));
// 색 (트레이딩뷰 기본 색)
const C={b:'#2962FF',o:'#FF6D00',p:'#7E57C2',r:'#F23645',g:'#089981',t:'#00BCD4',y:'#FFEB3B',gr:'#787B86',pk:'#E91E63',lb:'#2196F3'};
const L=(n,d,c=C.b,w=2)=>({n,d,c,t:'line',w});
const H=(n,d,col)=>({n,t:'hist',d:d.map((v,i)=>N(v)?null:{v,c:col(v,i,d)})});
const updn=(v,i,d)=>v>=0?(i&&d[i-1]!=null&&v<d[i-1]?'#B2DFDB':'#26A69A'):(i&&d[i-1]!=null&&v>d[i-1]?'#FFCDD2':'#FF5252');
const P=(k,l,d,lo=1,hi=500,st=1)=>({k,l,d,lo,hi,st});
const len=(d,l='기간')=>P('n',l,d);
// ── 지표 목록 ──
const G={comp:'종합',ma:'이동평균',band:'밴드·채널',trend:'추세',osc:'오실레이터',vol:'거래량',vola:'변동성',mkt:'거래소 비교'};
// ── 종합 지표 도우미 ──
const cl=(x,a=1)=>Math.max(-a,Math.min(a,x)),sg=x=>x>0?1:x<0?-1:0;
const run=(id,B,q,ctx)=>{const x=X.find(y=>y.id===id);return x.f(B,fix(x,q||{}),ctx||{tz:0})}; // 다른 지표 계산 그대로 빌려 쓰기
const pl=(r,n)=>((r.plots.find(q=>q.n===n)||r.plots[0]||{d:[]}).d).map(v=>v&&typeof v==='object'?v.v:v);
const pr=(a,n)=>a.map((v,i)=>{if(N(v)||i<n-1)return null;let k=0,m=0;for(let j=i-n+1;j<=i;j++){const u=a[j];if(N(u))continue;m++;if(u<=v)k++}return m?100*k/m:null}); // 지난 n봉 중 몇 % 자리
function poc(B,n,bins=24){const o=Array(B.length).fill(null);for(let i=n-1;i<B.length;i++){let lo=Infinity,hi=-Infinity;for(let j=i-n+1;j<=i;j++){if(B[j].l<lo)lo=B[j].l;if(B[j].h>hi)hi=B[j].h}
  if(!(hi>lo))continue;const v=new Float64Array(bins),w=(hi-lo)/bins;for(let j=i-n+1;j<=i;j++){const b=B[j],k=Math.min(bins-1,Math.floor(((b.h+b.l+b.c)/3-lo)/w));v[k]+=b.v}
  let m=0;for(let k=1;k<bins;k++)if(v[k]>v[m])m=k;o[i]=lo+(m+0.5)*w}return o} // 지난 n봉 매물대에서 거래가 가장 많은 가격(POC)
const CC=['#2962FF','#FF6D00','#AB47BC','#00BCD4','#FFEB3B','#E91E63'],CP=P('cp','구성 지표 선 보기 (1=켬)',0,0,1);
const scCol=v=>v>=50?'#26A69A':v>=0?'#B2DFDB':v>-50?'#FFCDD2':'#FF5252';
function comp(cs,nm,p,hl){const sc=cs[0].map((_,i)=>{let s=0,k=0;cs.forEach(a=>{const v=a[i];if(!N(v)){s+=v;k++}});return k*2>cs.length?100*s/k:null});
  const o=[H('점수',sc,scCol),L('평균',ema(sc,p.g),'#EAECEF',1)];if(p.cp)cs.forEach((a,k)=>o.push(L(nm[k],a.map(v=>N(v)?null:100*v),CC[k%CC.length],1)));return{plots:o,hl}}
const L1=(f,c)=>(B,p)=>({plots:[L('',f(S(B).c,p.n,B),c)]});
const X=[
// 이동평균 (가격 위)
{id:'sma',n:'단순 이동평균',e:'Moving Average (SMA)',g:'ma',ov:1,p:[P('n','기간',9,1,100000)],f:L1(sma)},
{id:'ema',n:'지수 이동평균',e:'Moving Average Exponential (EMA)',g:'ma',ov:1,p:[P('n','기간',9,1,100000)],f:L1(ema)},
{id:'wma',n:'가중 이동평균',e:'Moving Average Weighted (WMA)',g:'ma',ov:1,p:[len(9)],f:L1(wma)},
{id:'hma',n:'헐 이동평균',e:'Hull Moving Average',g:'ma',ov:1,p:[len(9)],f:L1((c,n)=>wma(z((a,b)=>2*a-b,wma(c,Math.max(1,Math.floor(n/2))),wma(c,n)),Math.max(1,Math.floor(Math.sqrt(n)))))},
{id:'vwma',n:'거래량 가중 이동평균',e:'Volume Weighted Moving Average',g:'ma',ov:1,p:[len(20)],f:L1((c,n,B)=>z((a,b)=>b?a/b:null,sma(z((x,v)=>x*v,c,S(B).v),n),sma(S(B).v,n)))},
{id:'smma',n:'평활 이동평균',e:'Smoothed Moving Average',g:'ma',ov:1,p:[len(7)],f:L1(rma,'#673AB7')},
{id:'dema',n:'이중 지수 이동평균',e:'Double EMA',g:'ma',ov:1,p:[len(9)],f:L1((c,n)=>{const e=ema(c,n);return z((a,b)=>2*a-b,e,ema(e,n))},'#43A047')},
{id:'tema',n:'삼중 지수 이동평균',e:'Triple EMA',g:'ma',ov:1,p:[len(9)],f:L1((c,n)=>{const e=ema(c,n),e2=ema(e,n);return z((a,b,d)=>3*a-3*b+d,e,e2,ema(e2,n))},'#F44336')},
{id:'alma',n:'아르노 르구 이동평균',e:'Arnaud Legoux Moving Average',g:'ma',ov:1,p:[len(9),P('off','오프셋',0.85,0,1,0.01),P('sig','시그마',6,0.1,50,0.1)],
 f:(B,p)=>{const n=p.n,m=p.off*(n-1),s=n/p.sig,w=Array.from({length:n},(_,j)=>Math.exp(-((j-m)**2)/(2*s*s))),ws=w.reduce((a,b)=>a+b,0);return{plots:[L('',win(S(B).c,n,x=>x.reduce((a,v,j)=>a+v*w[j],0)/ws))]}}},
{id:'lsma',n:'최소제곱 이동평균',e:'Least Squares Moving Average',g:'ma',ov:1,p:[len(25),P('off','오프셋',0,0,100)],f:(B,p)=>({plots:[L('',linreg(S(B).c,p.n,p.off))]})},
{id:'mcg',n:'맥긴리 다이내믹',e:'McGinley Dynamic',g:'ma',ov:1,p:[len(14)],f:(B,p)=>{let m=null;return{plots:[L('',S(B).c.map(c=>m=m==null?c:m+(c-m)/(0.6*p.n*Math.pow(c/m,4))))]}}},
{id:'ribbon',n:'이동평균 리본',e:'Moving Average Ribbon',g:'ma',ov:1,p:[P('a','기간 1',20),P('b','기간 2',50),P('c','기간 3',100),P('d','기간 4',200)],
 f:(B,p)=>{const c=S(B).c;return{plots:[L('',sma(c,p.a),'#F6C309',1),L('',sma(c,p.b),'#FB9800',1),L('',sma(c,p.c),'#FB6500',1),L('',sma(c,p.d),'#F60C0C',1)]}}},
{id:'macross',n:'이동평균 크로스',e:'MA Cross',g:'ma',ov:1,p:[P('a','짧은 기간',9),P('b','긴 기간',21)],f:(B,p)=>{const c=S(B).c;return{plots:[L('',sma(c,p.a),C.r),L('',sma(c,p.b),C.g)]}}},
{id:'emacross',n:'EMA 크로스',e:'EMA Cross',g:'ma',ov:1,p:[P('a','짧은 기간',9),P('b','긴 기간',26)],f:(B,p)=>{const c=S(B).c;return{plots:[L('',ema(c,p.a),C.r),L('',ema(c,p.b),C.g)]}}},
{id:'gmma',n:'거피 다중 이동평균',e:'Guppy Multiple Moving Average',g:'ma',ov:1,p:[],f:B=>{const c=S(B).c;return{plots:[3,5,8,10,12,15].map(n=>L('',ema(c,n),'#00BCD4',1)).concat([30,35,40,45,50,60].map(n=>L('',ema(c,n),'#F23645',1)))}}},
{id:'alli',n:'윌리엄스 앨리게이터',e:'Williams Alligator',g:'ma',ov:1,p:[P('j','턱 기간',13),P('t','이빨 기간',8),P('l','입술 기간',5)],
 f:(B,p)=>{const m=S(B).hl2;return{plots:[L('턱',sh(rma(m,p.j),8),C.lb),L('이빨',sh(rma(m,p.t),5),C.r),L('입술',sh(rma(m,p.l),3),'#66BB6A')]}}},
// 밴드·채널 (가격 위)
{id:'bb',n:'볼린저 밴드',e:'Bollinger Bands',g:'band',ov:1,p:[len(20),P('k','표준편차 배수',2,0.1,10,0.1)],
 f:(B,p)=>{const c=S(B).c,m=sma(c,p.n),s=stdev(c,p.n);return{plots:[L('기준',m,'#2962FF',1),L('위',z((a,b)=>a+p.k*b,m,s),C.r,1),L('아래',z((a,b)=>a-p.k*b,m,s),C.g,1)]}}},
{id:'kc',n:'켈트너 채널',e:'Keltner Channels',g:'band',ov:1,p:[len(20),P('k','배수',2,0.1,10,0.1),P('a','ATR 기간',10)],
 f:(B,p)=>{const m=ema(S(B).c,p.n),r=atr(B,p.a);return{plots:[L('기준',m,C.b,1),L('위',z((a,b)=>a+p.k*b,m,r),C.b,1),L('아래',z((a,b)=>a-p.k*b,m,r),C.b,1)]}}},
{id:'dc',n:'돈치안 채널',e:'Donchian Channels',g:'band',ov:1,p:[len(20)],f:(B,p)=>{const s=S(B);return{plots:[L('위',hh(s.h,p.n),C.b,1),L('기준',dc(s.h,s.l,p.n),C.o,1),L('아래',ll(s.l,p.n),C.b,1)]}}},
{id:'env',n:'엔벨로프',e:'Envelope',g:'band',ov:1,p:[len(20),P('k','폭 %',10,0.1,100,0.1)],
 f:(B,p)=>{const m=sma(S(B).c,p.n);return{plots:[L('기준',m,C.o,1),L('위',m.map(v=>N(v)?null:v*(1+p.k/100)),C.b,1),L('아래',m.map(v=>N(v)?null:v*(1-p.k/100)),C.b,1)]}}},
{id:'mac',n:'이동평균 채널',e:'Moving Average Channel',g:'band',ov:1,p:[len(20)],f:(B,p)=>{const s=S(B);return{plots:[L('위',sma(s.h,p.n),C.b,1),L('아래',sma(s.l,p.n),C.o,1)]}}},
{id:'ichi',n:'일목균형표',e:'Ichimoku Cloud',g:'band',ov:1,p:[P('a','전환선',9),P('b','기준선',26),P('c','선행 스팬 2',52),P('d','이동',26)],
 f:(B,p)=>{const s=S(B),t=dc(s.h,s.l,p.a),k=dc(s.h,s.l,p.b),o=p.d-1;return{plots:[L('전환선',t,C.lb,1),L('기준선',k,'#801922',1),L('후행스팬',sh(s.c,-o),'#43A047',1),L('선행스팬 1',sh(z((a,b)=>(a+b)/2,t,k),o),'#A5D6A7',1),L('선행스팬 2',sh(dc(s.h,s.l,p.c),o),'#EF9A9A',1)]}}},
{id:'lrc',n:'선형 회귀 채널',e:'Linear Regression Channel',g:'band',ov:1,p:[P('n','봉 수',100,2,2000),P('k','편차 배수',2,0.1,10,0.1)],
 f:(B,p)=>{const c=S(B).c,n=Math.min(p.n,c.length),m=Array(c.length).fill(null),u=m.slice(),d=m.slice();if(n<2)return{plots:[]};const w=c.slice(-n);let sx=0,sy=0,sxy=0,sxx=0;w.forEach((v,j)=>{sx+=j;sy+=v;sxy+=j*v;sxx+=j*j});
  const sl=(n*sxy-sx*sy)/(n*sxx-sx*sx),ic=(sy-sl*sx)/n,dev=Math.sqrt(w.reduce((a,v,j)=>a+(v-(ic+sl*j))**2,0)/n);w.forEach((_,j)=>{const i=c.length-n+j,y=ic+sl*j;m[i]=y;u[i]=y+p.k*dev;d[i]=y-p.k*dev});
  return{plots:[L('기준',m,C.r,1),L('위',u,C.b,1),L('아래',d,C.b,1)]}}},
// 추세 (가격 위)
{id:'psar',n:'파라볼릭 SAR',e:'Parabolic SAR',g:'trend',ov:1,p:[P('s','시작',0.02,0.001,1,0.001),P('i','증가',0.02,0.001,1,0.001),P('m','최대',0.2,0.01,1,0.01)],
 f:(B,p)=>{const o=Array(B.length).fill(null);if(B.length<3)return{plots:[]};let up=B[1].c>=B[0].c,af=p.s,ep=up?B[0].h:B[0].l,sar=up?B[0].l:B[0].h;
  for(let i=1;i<B.length;i++){const b=B[i];sar=sar+af*(ep-sar);
   if(up){sar=Math.min(sar,B[i-1].l,i>1?B[i-2].l:B[i-1].l);if(b.l<sar){up=false;sar=ep;ep=b.l;af=p.s}else if(b.h>ep){ep=b.h;af=Math.min(af+p.i,p.m)}}
   else{sar=Math.max(sar,B[i-1].h,i>1?B[i-2].h:B[i-1].h);if(b.h>sar){up=true;sar=ep;ep=b.h;af=p.s}else if(b.l<ep){ep=b.l;af=Math.min(af+p.i,p.m)}}
   o[i]={v:sar,c:up?C.g:C.r}}return{plots:[{n:'',t:'pts',d:o}]}}},
{id:'st',n:'슈퍼트렌드',e:'Supertrend',g:'trend',ov:1,p:[P('a','ATR 기간',10),P('k','배수',3,0.1,20,0.1)],
 f:(B,p)=>{const r=atr(B,p.a),u=Array(B.length).fill(null),d=u.slice();let fu=null,fl=null,dir=1;
  B.forEach((b,i)=>{if(N(r[i]))return;const m=(b.h+b.l)/2,bu=m+p.k*r[i],bl=m-p.k*r[i],pc=i?B[i-1].c:b.c;
   const nu=fu==null||bu<fu||pc>fu?bu:fu,nl=fl==null||bl>fl||pc<fl?bl:fl;
   if(fu==null)dir=1;else if(dir===-1&&b.c>fu)dir=1;else if(dir===1&&b.c<fl)dir=-1;fu=nu;fl=nl;if(dir===1)d[i]=fl;else u[i]=fu});
  return{plots:[L('상승',d,C.g),L('하락',u,C.r)]}}},
{id:'vwap',n:'VWAP (하루 기준)',e:'VWAP',g:'trend',ov:1,p:[P('k','밴드 배수 (0=끔)',1,0,10,0.1)],
 f:(B,p,x)=>{let day=null,sv=0,spv=0,spv2=0;const m=[],u=[],d=[];B.forEach(b=>{const dd=Math.floor((b.t-x.tz)/86400);if(dd!==day){day=dd;sv=0;spv=0;spv2=0}const s=(b.h+b.l+b.c)/3;sv+=b.v;spv+=s*b.v;spv2+=s*s*b.v;
  const vw=sv?spv/sv:s,sd=sv?Math.sqrt(Math.max(0,spv2/sv-vw*vw)):0;m.push(vw);u.push(p.k?vw+p.k*sd:null);d.push(p.k?vw-p.k*sd:null)});
  return{plots:[L('VWAP',m,C.b,2),L('위',u,C.g,1),L('아래',d,C.g,1)]}}},
{id:'vstop',n:'변동성 스톱',e:'Volatility Stop',g:'trend',ov:1,p:[len(20),P('k','배수',2,0.1,20,0.1)],
 f:(B,p)=>{const r=atr(B,p.n),tr=trA(B),o=Array(B.length).fill(null);let mx=null,mn=null,stop=null,up=true;
  B.forEach((b,i)=>{const s=b.c,a=N(r[i])?tr[i]:r[i]*p.k;mx=Math.max(nz(mx,s),s);mn=Math.min(nz(mn,s),s);const pu=up;
   stop=pu?Math.max(nz(stop,s),mx-a):Math.min(nz(stop,s),mn+a);up=s-stop>=0;if(up!==pu){mx=s;mn=s;stop=up?mx-a:mn+a}if(!N(r[i]))o[i]={v:stop,c:up?C.g:C.r}});
  return{plots:[{n:'',t:'pts',d:o}]}}},
{id:'cks',n:'샹드 크롤 스톱',e:'Chande Kroll Stop',g:'trend',ov:1,p:[P('p','ATR 기간',10),P('x','배수',1,0.1,20,0.1),P('q','스톱 기간',9)],
 f:(B,p)=>{const s=S(B),r=atr(B,p.p),fh=z((a,b)=>a-p.x*b,hh(s.h,p.p),r),fl=z((a,b)=>a+p.x*b,ll(s.l,p.p),r);return{plots:[L('숏 스톱',hh(fh,p.q),C.r,1),L('롱 스톱',ll(fl,p.q),C.g,1)]}}},
{id:'piv',n:'피벗 포인트 (기본형)',e:'Pivot Points Standard',g:'trend',ov:1,p:[],
 f:(B,p,x)=>{if(B.length<2)return{plots:[]};const sec=B[1].t-B[0].t,key=t=>{const d=new Date((t-x.tz)*1000);if(sec<=900)return Math.floor((t-x.tz)/86400);if(sec<86400)return Math.floor(((t-x.tz)/86400+3)/7);if(sec<604800)return d.getUTCFullYear()*12+d.getUTCMonth();return d.getUTCFullYear()};
  const ks=['P','R1','S1','R2','S2','R3','S3'],o={};ks.forEach(k=>o[k]=Array(B.length).fill(null));let ck=null,H=-Infinity,Lw=Infinity,Cl=null,lv=null;
  B.forEach((b,i)=>{const k=key(b.t);if(k!==ck){if(ck!=null){const pp=(H+Lw+Cl)/3;lv={P:pp,R1:2*pp-Lw,S1:2*pp-H,R2:pp+(H-Lw),S2:pp-(H-Lw),R3:H+2*(pp-Lw),S3:Lw-2*(H-pp),st:i}}ck=k;H=-Infinity;Lw=Infinity}H=Math.max(H,b.h);Lw=Math.min(Lw,b.l);Cl=b.c;
   if(lv)ks.forEach(k=>{o[k][i]=lv[k];const q=o[k][i-1];if(i===lv.st&&typeof q==='number')o[k][i-1]={v:q,c:'rgba(0,0,0,0)'}})}); // 기간이 바뀌는 자리는 세로 연결선을 안 그림
  return{plots:ks.map(k=>({n:k,d:o[k],c:k==='P'?C.o:k[0]==='R'?C.r:C.g,t:'line',w:1}))}}},
{id:'zz',n:'지그재그',e:'Zig Zag',g:'trend',ov:1,p:[P('d','반전 폭 %',5,0.1,50,0.1)],
 f:(B,p)=>{if(B.length<2)return{plots:[]};const k=p.d/100,pv=[];let dir=0,ext=null,hiE={i:0,v:B[0].h},loE={i:0,v:B[0].l};
  B.forEach((b,i)=>{if(dir===0){if(b.h>hiE.v)hiE={i,v:b.h};if(b.l<loE.v)loE={i,v:b.l};if(b.h>=loE.v*(1+k)&&loE.i<i){pv.push(loE);dir=1;ext={i,v:b.h}}else if(b.l<=hiE.v*(1-k)&&hiE.i<i){pv.push(hiE);dir=-1;ext={i,v:b.l}}}
   else if(dir===1){if(b.h>ext.v)ext={i,v:b.h};else if(b.l<=ext.v*(1-k)){pv.push(ext);dir=-1;ext={i,v:b.l}}}
   else{if(b.l<ext.v)ext={i,v:b.l};else if(b.h>=ext.v*(1+k)){pv.push(ext);dir=1;ext={i,v:b.h}}}});
  if(ext)pv.push(ext);const o=Array(B.length).fill(null);for(let j=1;j<pv.length;j++){const a=pv[j-1],b=pv[j];for(let i=a.i;i<=b.i;i++)o[i]=b.i===a.i?b.v:a.v+(b.v-a.v)*(i-a.i)/(b.i-a.i)}
  return{plots:[L('',o,C.r,2)]}}},
{id:'frac',n:'윌리엄스 프랙탈',e:'Williams Fractals',g:'trend',ov:1,p:[P('n','양옆 봉 수',2,1,20)],
 f:(B,p)=>{const n=p.n,u=Array(B.length).fill(null),d=u.slice();for(let i=n;i<B.length-n;i++){let up=true,dn=true;for(let j=1;j<=n;j++){if(!(B[i].h>B[i-j].h&&B[i].h>B[i+j].h))up=false;if(!(B[i].l<B[i-j].l&&B[i].l<B[i+j].l))dn=false}if(up)u[i]={v:B[i].h,c:C.r};if(dn)d[i]={v:B[i].l,c:C.g}}
  return{plots:[{n:'위',t:'pts',d:u},{n:'아래',t:'pts',d:d}]}}},
{id:'vol',n:'거래량',e:'Volume',g:'vol',ov:1,vol:1,p:[P('m','이동평균 기간',20)],
 f:(B,p)=>({plots:[{n:'',t:'hist',d:B.map(b=>({v:b.v,c:b.c>=b.o?'rgba(8,153,129,.35)':'rgba(242,54,69,.35)'}))},L('MA',sma(S(B).v,p.m),C.lb,1)]})},
// 오실레이터 (아래 칸)
{id:'rsi',n:'상대강도지수 RSI',e:'Relative Strength Index',g:'osc',p:[len(14),P('m','이동평균 기간',14)],
 f:(B,p)=>{const r=rsi(S(B).c,p.n);return{plots:[L('RSI',r,C.p),L('MA',sma(r,p.m),'#F7B924',1)],hl:[70,50,30]}}},
{id:'stoch',n:'스토캐스틱',e:'Stochastic',g:'osc',p:[P('k','%K 기간',14),P('s','%K 평활',1),P('d','%D 평활',3)],
 f:(B,p)=>{const s=S(B),k=sma(stoch(s.c,s.h,s.l,p.k),p.s);return{plots:[L('%K',k,C.b),L('%D',sma(k,p.d),C.o)],hl:[80,50,20]}}},
{id:'srsi',n:'스토캐스틱 RSI',e:'Stochastic RSI',g:'osc',p:[P('k','K',3),P('d','D',3),P('r','RSI 기간',14),P('s','스토캐스틱 기간',14)],
 f:(B,p)=>{const r=rsi(S(B).c,p.r),k=sma(stoch(r,r,r,p.s),p.k);return{plots:[L('K',k,C.b),L('D',sma(k,p.d),C.o)],hl:[80,50,20]}}},
{id:'macd',n:'MACD',e:'MACD',g:'osc',p:[P('f','빠른 기간',12),P('s','느린 기간',26),P('g','시그널',9)],
 f:(B,p)=>{const c=S(B).c,m=z((a,b)=>a-b,ema(c,p.f),ema(c,p.s)),g=ema(m,p.g),h=z((a,b)=>a-b,m,g);return{plots:[H('히스토그램',h,updn),L('MACD',m,C.lb),L('시그널',g,C.o)],hl:[0]}}},
{id:'cci',n:'CCI',e:'Commodity Channel Index',g:'osc',p:[len(20)],
 f:(B,p)=>{const s=S(B).hlc3,m=sma(s,p.n),md=win(s,p.n,w=>{const a=w.reduce((x,y)=>x+y,0)/p.n;return w.reduce((x,y)=>x+Math.abs(y-a),0)/p.n});return{plots:[L('CCI',z((x,a,d)=>d?(x-a)/(0.015*d):0,s,m,md),C.b)],hl:[100,0,-100]}}},
{id:'willr',n:'윌리엄스 %R',e:'Williams %R',g:'osc',p:[len(14)],f:(B,p)=>{const s=S(B);return{plots:[L('%R',z((c,a,b)=>a===b?null:100*(c-a)/(a-b),s.c,hh(s.h,p.n),ll(s.l,p.n)),C.p)],hl:[-20,-50,-80]}}},
{id:'mom',n:'모멘텀',e:'Momentum',g:'osc',p:[len(10)],f:(B,p)=>({plots:[L('',chg(S(B).c,p.n),C.b)],hl:[0]})},
{id:'roc',n:'변화율 ROC',e:'Rate Of Change',g:'osc',p:[len(9)],f:(B,p)=>({plots:[L('',roc(S(B).c,p.n),C.b)],hl:[0]})},
{id:'ao',n:'오썸 오실레이터',e:'Awesome Oscillator',g:'osc',p:[],f:B=>{const m=S(B).hl2,a=z((x,y)=>x-y,sma(m,5),sma(m,34));return{plots:[H('',a,(v,i,d)=>i&&d[i-1]!=null&&v<d[i-1]?C.r:C.g)],hl:[0]}}},
{id:'ac',n:'가속 오실레이터',e:'Accelerator Oscillator',g:'osc',p:[],f:B=>{const m=S(B).hl2,a=z((x,y)=>x-y,sma(m,5),sma(m,34)),c=z((x,y)=>x-y,a,sma(a,5));return{plots:[H('',c,(v,i,d)=>i&&d[i-1]!=null&&v<d[i-1]?C.r:C.g)],hl:[0]}}},
{id:'adx',n:'평균 방향 지수 ADX',e:'Average Directional Index',g:'trend',p:[P('s','ADX 평활',14),P('n','DI 기간',14)],f:(B,p)=>({plots:[L('ADX',dmi(B,p.n,p.s).adx,C.r)]})},
{id:'dmi',n:'방향성 지수 DMI',e:'Directional Movement Index',g:'trend',p:[P('s','ADX 평활',14),P('n','DI 기간',14)],f:(B,p)=>{const d=dmi(B,p.n,p.s);return{plots:[L('ADX',d.adx,C.r),L('+DI',d.p,C.lb),L('−DI',d.m,C.o)]}}},
{id:'aroon',n:'아룬',e:'Aroon',g:'trend',p:[len(14)],
 f:(B,p)=>{const n=p.n,u=Array(B.length).fill(null),d=u.slice();for(let i=n;i<B.length;i++){let hi=i,lo=i;for(let j=i-n;j<=i;j++){if(B[j].h>=B[hi].h&&(B[j].h>B[hi].h||j>hi))hi=j;if(B[j].l<=B[lo].l&&(B[j].l<B[lo].l||j>lo))lo=j}u[i]=100*(n-(i-hi))/n;d[i]=100*(n-(i-lo))/n}
  return{plots:[L('위',u,C.o),L('아래',d,C.b)]}}},
{id:'vortex',n:'보텍스 지표',e:'Vortex Indicator',g:'trend',p:[len(14)],
 f:(B,p)=>{const vp=B.map((b,i)=>i?Math.abs(b.h-B[i-1].l):null),vm=B.map((b,i)=>i?Math.abs(b.l-B[i-1].h):null),t=sum(trA(B),p.n);return{plots:[L('VI+',z((a,b)=>a/b,sum(vp,p.n),t),C.lb),L('VI−',z((a,b)=>a/b,sum(vm,p.n),t),C.pk)]}}},
{id:'chop',n:'초피니스 지수',e:'Choppiness Index',g:'trend',p:[len(14)],f:(B,p)=>{const s=S(B);return{plots:[L('CHOP',z((a,h,l)=>h===l?null:100*Math.log10(a/(h-l))/Math.log10(p.n),sum(trA(B),p.n),hh(s.h,p.n),ll(s.l,p.n)),C.b)],hl:[61.8,38.2]}}},
{id:'bop',n:'힘의 균형',e:'Balance of Power',g:'osc',p:[],f:B=>({plots:[L('',B.map(b=>b.h===b.l?0:(b.c-b.o)/(b.h-b.l)),C.r)],hl:[0]})},
{id:'bbp',n:'강세·약세 힘',e:'Bull Bear Power',g:'osc',p:[len(13)],f:(B,p)=>{const s=S(B),e=ema(s.c,p.n);return{plots:[H('',z((h,l,m)=>h+l-2*m,s.h,s.l,e),v=>v>=0?'#26A69A':'#FF5252')],hl:[0]}}},
{id:'cmo',n:'샹드 모멘텀 오실레이터',e:'Chande Momentum Oscillator',g:'osc',p:[len(9)],
 f:(B,p)=>{const m=chg(S(B).c),u=sum(m.map(v=>N(v)?null:Math.max(v,0)),p.n),d=sum(m.map(v=>N(v)?null:Math.max(-v,0)),p.n);return{plots:[L('',z((a,b)=>a+b?100*(a-b)/(a+b):0,u,d),C.b)],hl:[50,0,-50]}}},
{id:'crsi',n:'코너스 RSI',e:'Connors RSI',g:'osc',p:[P('r','RSI 기간',3),P('u','연속 기간',2),P('k','순위 기간',100)],
 f:(B,p)=>{const c=S(B).c;let ud=0;const st=c.map((v,i)=>i?(ud=v===c[i-1]?0:v>c[i-1]?(ud<=0?1:ud+1):(ud>=0?-1:ud-1)):0),r1=roc(c,1);
  const pr=r1.map((v,i)=>{if(N(v)||i<p.k)return null;let n=0;for(let j=i-p.k;j<i;j++)if(!N(r1[j])&&r1[j]<=v)n++;return 100*n/p.k});
  const v=z((a,b,d)=>(a+b+d)/3,rsi(c,p.r),rsi(st,p.u),pr);return{plots:[L('CRSI',v,C.b)],hl:[70,50,30]}}},
{id:'cop',n:'코폭 곡선',e:'Coppock Curve',g:'osc',p:[P('w','WMA 기간',10),P('l','긴 ROC',14),P('s','짧은 ROC',11)],f:(B,p)=>{const c=S(B).c;return{plots:[L('',wma(z((a,b)=>a+b,roc(c,p.l),roc(c,p.s)),p.w),C.b)],hl:[0]}}},
{id:'dpo',n:'추세 제거 가격 오실레이터',e:'Detrended Price Oscillator',g:'osc',p:[len(21)],f:(B,p)=>{const c=S(B).c;return{plots:[L('',z((a,b)=>a-b,c,sh(sma(c,p.n),Math.floor(p.n/2)+1)),'#43A047')],hl:[0]}}},
{id:'fisher',n:'피셔 변환',e:'Fisher Transform',g:'osc',p:[len(9)],
 f:(B,p)=>{const m=S(B).hl2,h=hh(m,p.n),l=ll(m,p.n),f1=Array(B.length).fill(null),f2=f1.slice();let v=0,f=0;
  m.forEach((x,i)=>{if(N(h[i]))return;const pf=f;v=.66*((x-l[i])/((h[i]-l[i])||1e-9)-.5)+.67*v;v=v>.99?.999:v<-.99?-.999:v;f=.5*Math.log((1+v)/(1-v))+.5*f;f1[i]=f;f2[i]=pf});
  return{plots:[L('피셔',f1,C.b),L('트리거',f2,C.o)],hl:[1.5,0.75,0,-0.75,-1.5]}}},
{id:'kst',n:'KST',e:'Know Sure Thing',g:'osc',p:[P('r1','ROC 1',10),P('r2','ROC 2',15),P('r3','ROC 3',20),P('r4','ROC 4',30),P('g','시그널',9)],
 f:(B,p)=>{const c=S(B).c,k=z((a,b,d,e)=>a+2*b+3*d+4*e,sma(roc(c,p.r1),10),sma(roc(c,p.r2),10),sma(roc(c,p.r3),10),sma(roc(c,p.r4),15));return{plots:[L('KST',k,'#089981'),L('시그널',sma(k,p.g),C.r)],hl:[0]}}},
{id:'ppo',n:'퍼센트 가격 오실레이터 PPO',e:'Percentage Price Oscillator',g:'osc',p:[P('f','빠른 기간',12),P('s','느린 기간',26),P('g','시그널',9)],
 f:(B,p)=>{const c=S(B).c,m=z((a,b)=>b?100*(a-b)/b:null,ema(c,p.f),ema(c,p.s)),g=ema(m,p.g);return{plots:[H('히스토그램',z((a,b)=>a-b,m,g),updn),L('PPO',m,C.lb),L('시그널',g,C.o)],hl:[0]}}},
{id:'po',n:'가격 오실레이터',e:'Price Oscillator',g:'osc',p:[P('f','짧은 기간',10),P('s','긴 기간',21)],f:(B,p)=>{const c=S(B).c;return{plots:[L('',z((a,b)=>b?100*(a-b)/b:null,sma(c,p.f),sma(c,p.s)),'#089981')],hl:[0]}}},
{id:'rvgi',n:'상대 활력 지수',e:'Relative Vigor Index',g:'osc',p:[len(10)],
 f:(B,p)=>{const s=S(B),r=z((a,b)=>b?a/b:0,sum(swma(z((c,o)=>c-o,s.c,s.o)),p.n),sum(swma(z((h,l)=>h-l,s.h,s.l)),p.n));return{plots:[L('RVGI',r,'#089981'),L('시그널',swma(r),C.r)],hl:[0]}}},
{id:'smi',n:'SMI 에르고딕 지표',e:'SMI Ergodic Indicator',g:'osc',p:[P('s','짧은 기간',5),P('l','긴 기간',20),P('g','시그널',5)],f:(B,p)=>{const e=tsi(S(B).c,p.s,p.l);return{plots:[L('SMI',e,C.b),L('시그널',ema(e,p.g),C.o)],hl:[0]}}},
{id:'smio',n:'SMI 에르고딕 오실레이터',e:'SMI Ergodic Oscillator',g:'osc',p:[P('s','짧은 기간',5),P('l','긴 기간',20),P('g','시그널',5)],f:(B,p)=>{const e=tsi(S(B).c,p.s,p.l);return{plots:[H('',z((a,b)=>a-b,e,ema(e,p.g)),updn)],hl:[0]}}},
// 나무증권 앱 트릭스 설정 화면과 같은 칸·색. 매매 신호 = TRIX가 시그널을 뚫은 봉 (마감된 봉만)
{id:'trix',n:'트릭스 TRIX',e:'TRIX',g:'osc',p:[P('n','단기이동평균',350,1,3600),P('g','Signal',60,1,9999),{...P('mk','TRIX 매매 신호 보기 (1=켬)',1,0,1),hide:1}],
 f:(B,p)=>{const e=ema(ema(ema(S(B).c.map(Math.log),p.n),p.n),p.n),t=chg(e).map(v=>N(v)?null:v*10000),g=ema(t,p.g),mk=[];
  if(p.mk)for(let i=2;i<B.length-1;i++){const a=t[i-1]-g[i-1],b=t[i]-g[i];if(a<=0&&b>0)mk.push({i,up:true});else if(a>=0&&b<0)mk.push({i,up:false})}
  return{plots:[L('TRIX',t,'#FF0010',1),L('시그널',g,'#BF00FF',1)],hl:[0],mk}}},
{id:'tsi',n:'진정한 강도 지수 TSI',e:'True Strength Index',g:'osc',p:[P('l','긴 기간',25),P('s','짧은 기간',13),P('g','시그널',13)],f:(B,p)=>{const t=tsi(S(B).c,p.s,p.l).map(v=>N(v)?null:100*v);return{plots:[L('TSI',t,C.b),L('시그널',ema(t,p.g),C.r)],hl:[0]}}},
{id:'uo',n:'궁극 오실레이터',e:'Ultimate Oscillator',g:'osc',p:[P('a','기간 1',7),P('b','기간 2',14),P('c','기간 3',28)],
 f:(B,p)=>{const bp=B.map((b,i)=>i?b.c-Math.min(b.l,B[i-1].c):null),tr=B.map((b,i)=>i?Math.max(b.h,B[i-1].c)-Math.min(b.l,B[i-1].c):null),av=n=>z((a,b)=>b?a/b:0,sum(bp,n),sum(tr,n));
  return{plots:[L('UO',z((a,b,c)=>100*(4*a+2*b+c)/7,av(p.a),av(p.b),av(p.c)),C.r)],hl:[70,50,30]}}},
{id:'rci',n:'순위 상관 지수 RCI',e:'Rank Correlation Index',g:'osc',p:[len(10)],
 f:(B,p)=>{const n=p.n;return{plots:[L('RCI',win(S(B).c,n,w=>{const r=w.map((v,j)=>{let a=1,e=0;w.forEach((u,k)=>{if(u>v)a++;else if(u===v&&k!==j)e++});return a+e/2});let d=0;r.forEach((x,j)=>d+=((n-j)-x)**2);return (1-6*d/(n*(n*n-1)))*100}),C.b)],hl:[80,0,-80]}}},
{id:'maj',n:'다수결 규칙',e:'Majority Rule',g:'osc',p:[len(14)],f:(B,p)=>{const c=S(B).c;return{plots:[L('',sum(c.map((v,i)=>i?(v>c[i-1]?1:0):null),p.n).map(v=>N(v)?null:100*v/p.n),C.b)],hl:[50]}}},
// 거래량 (아래 칸)
{id:'obv',n:'온밸런스 볼륨 OBV',e:'On Balance Volume',g:'vol',p:[],f:B=>{const c=S(B).c;return{plots:[L('OBV',cum(sgnV(B,c).map(v=>nz(v))),C.b)]}}},
{id:'ad',n:'누적·분산 A/D',e:'Accumulation/Distribution',g:'vol',p:[],f:B=>({plots:[L('A/D',adl(B),'#999915')]})},
{id:'cmf',n:'차이킨 자금 흐름',e:'Chaikin Money Flow',g:'vol',p:[len(20)],f:(B,p)=>{const mv=B.map(b=>b.h===b.l?0:((b.c-b.l)-(b.h-b.c))/(b.h-b.l)*b.v);return{plots:[L('CMF',z((a,b)=>b?a/b:0,sum(mv,p.n),sum(S(B).v,p.n)),'#43A047')],hl:[0]}}},
{id:'cho',n:'차이킨 오실레이터',e:'Chaikin Oscillator',g:'vol',p:[P('f','빠른 기간',3),P('s','느린 기간',10)],f:(B,p)=>{const a=adl(B);return{plots:[L('',z((x,y)=>x-y,ema(a,p.f),ema(a,p.s)),'#EC407A')],hl:[0]}}},
{id:'efi',n:'엘더 강도 지수',e:"Elder's Force Index",g:'vol',p:[len(13)],f:(B,p)=>{const s=S(B);return{plots:[L('',ema(z((a,v)=>a*v,chg(s.c),s.v),p.n),C.r)],hl:[0]}}},
{id:'eom',n:'이동 용이성',e:'Ease of Movement',g:'vol',p:[len(14),P('d','나누는 수',10000,1,1e9)],f:(B,p)=>{const s=S(B);return{plots:[L('',sma(z((m,h,l,v)=>v?p.d*m*(h-l)/v:0,chg(s.hl2),s.h,s.l,s.v),p.n),'#43A047')],hl:[0]}}},
{id:'kvo',n:'클링거 오실레이터',e:'Klinger Oscillator',g:'vol',p:[P('f','빠른 기간',34),P('s','느린 기간',55),P('g','시그널',13)],
 f:(B,p)=>{const s=S(B),c=chg(s.hlc3),sv=B.map((b,i)=>N(c[i])?null:c[i]>=0?b.v:-b.v),k=z((a,b)=>a-b,ema(sv,p.f),ema(sv,p.s));return{plots:[L('KVO',k,C.b),L('시그널',ema(k,p.g),'#43A047')],hl:[0]}}},
{id:'mfi',n:'자금 흐름 지수 MFI',e:'Money Flow Index',g:'vol',p:[len(14)],
 f:(B,p)=>{const s=S(B),c=chg(s.hlc3),u=sum(B.map((b,i)=>N(c[i])?null:c[i]<=0?0:b.v*s.hlc3[i]),p.n),d=sum(B.map((b,i)=>N(c[i])?null:c[i]>=0?0:b.v*s.hlc3[i]),p.n);
  return{plots:[L('MFI',z((a,b)=>b===0?100:100-100/(1+a/b),u,d),C.p)],hl:[80,50,20]}}},
{id:'nv',n:'순거래량',e:'Net Volume',g:'vol',p:[],f:B=>({plots:[L('',sgnV(B,S(B).c),C.b)],hl:[0]})},
{id:'pvt',n:'가격·거래량 추세 PVT',e:'Price Volume Trend',g:'vol',p:[],f:B=>{const c=S(B).c;return{plots:[L('PVT',cum(B.map((b,i)=>i&&c[i-1]?(c[i]-c[i-1])/c[i-1]*b.v:0)),C.b)]}}},
{id:'vo',n:'거래량 오실레이터',e:'Volume Oscillator',g:'vol',p:[P('f','짧은 기간',5),P('s','긴 기간',10)],f:(B,p)=>{const v=S(B).v;return{plots:[L('',z((a,b)=>b?100*(a-b)/b:0,ema(v,p.f),ema(v,p.s)),C.b)],hl:[0]}}},
// 변동성 (아래 칸)
{id:'atr',n:'평균 실제 범위 ATR',e:'Average True Range',g:'vola',p:[len(14)],f:(B,p)=>({plots:[L('ATR',atr(B,p.n),C.r)]})},
{id:'adr',n:'평균 일간 범위 ADR',e:'Average Day Range',g:'vola',p:[len(14)],f:(B,p)=>({plots:[L('ADR',sma(B.map(b=>b.h-b.l),p.n),C.b)]})},
{id:'bbpb',n:'볼린저 %B',e:'Bollinger Bands %B',g:'vola',p:[len(20),P('k','표준편차 배수',2,0.1,10,0.1)],
 f:(B,p)=>{const c=S(B).c,m=sma(c,p.n),s=stdev(c,p.n);return{plots:[L('%B',z((x,a,d)=>d?(x-(a-p.k*d))/(2*p.k*d):null,c,m,s),'#22AB94')],hl:[1,0.5,0]}}},
{id:'bbw',n:'볼린저 밴드폭',e:'Bollinger BandWidth',g:'vola',p:[len(20),P('k','표준편차 배수',2,0.1,10,0.1)],f:(B,p)=>{const c=S(B).c;return{plots:[L('BBW',z((a,d)=>a?100*2*p.k*d/a:null,sma(c,p.n),stdev(c,p.n)),C.b)]}}},
{id:'hv',n:'역사적 변동성',e:'Historical Volatility',g:'vola',p:[len(10)],
 f:(B,p)=>{const c=S(B).c,sec=B.length>1?B[1].t-B[0].t:86400,per=sec<=86400?1:7;return{plots:[L('HV',stdev(c.map((v,i)=>i?Math.log(v/c[i-1]):null),p.n).map(v=>N(v)?null:100*v*Math.sqrt(365/per)),C.b)]}}},
{id:'mass',n:'매스 인덱스',e:'Mass Index',g:'vola',p:[len(10)],f:(B,p)=>{const r=B.map(b=>b.h-b.l),e=ema(r,9);return{plots:[L('',sum(z((a,b)=>b?a/b:null,e,ema(e,9)),p.n),C.b)]}}},
{id:'rvol',n:'상대 변동성 지수',e:'Relative Volatility Index',g:'vola',p:[P('s','표준편차 기간',10),len(14)],
 f:(B,p)=>{const c=S(B).c,sd=stdev(c,p.s),d=chg(c),u=ema(z((x,s)=>x<=0?0:s,d,sd),p.n),w=ema(z((x,s)=>x>0?0:s,d,sd),p.n);return{plots:[L('RVI',z((a,b)=>a+b?100*a/(a+b):50,u,w),'#7E57C2')],hl:[80,50,20]}}},
{id:'sd',n:'표준편차',e:'Standard Deviation',g:'vola',p:[len(20)],f:(B,p)=>({plots:[L('',stdev(S(B).c,p.n),C.b)]})},
{id:'ui',n:'궤양 지수',e:'Ulcer Index',g:'vola',p:[len(14)],f:(B,p)=>{const c=S(B).c,dd=z((x,h)=>100*(x-h)/h,c,hh(c,p.n));return{plots:[L('',sum(dd.map(v=>N(v)?null:v*v),p.n).map(v=>N(v)?null:Math.sqrt(v/p.n)),C.b)]}}},
// ── 그룹 종합 (아래 칸): 같은 그룹 지표 여러 개를 하나의 점수로 묶음 ──
// 구성 지표마다 −1(숏 쪽)~+1(롱 쪽)으로 바꾼 뒤 평균해서 ×100. 구성 지표가 절반 넘게 계산될 때부터 그림. 변동성은 방향이 없어서 0~100(지금 변동성이 최근 몇 % 자리인지)
{id:'ctrend',n:'추세 종합',e:'Trend Composite (MA·MACD·ADX/DI·Ichimoku·SAR·TRIX)',g:'comp',p:[P('f','짧은 이평',20),P('s','중간 이평',50),P('l','긴 이평',200),P('a','ADX 기간',14),P('t','TRIX 기간',18),P('g','평균선',5),CP],
 f:(B,p,x)=>{const s=S(B),c=s.c,e1=ema(c,p.f),e2=ema(c,p.s),e3=sma(c,p.l);
  const ma=c.map((v,i)=>{const a=[N(e1[i])?null:sg(v-e1[i]),N(e1[i])||N(e2[i])?null:sg(e1[i]-e2[i]),N(e2[i])||N(e3[i])?null:sg(e2[i]-e3[i])].filter(q=>q!=null);return a.length?a.reduce((q,r)=>q+r,0)/a.length:null});
  const m=run('macd',B,{},x),macd=z((a,b)=>0.5*sg(a-b)+0.5*sg(a),pl(m,'MACD'),pl(m,'시그널'));
  const d=dmi(B,p.a,p.a),di=z((a,b,v)=>sg(a-b)*Math.min(1,v/30),d.p,d.m,d.adx);
  const ic=run('ichi',B,{},x),ich=z((v,t,k,a,b)=>0.7*(v>Math.max(a,b)?1:v<Math.min(a,b)?-1:0)+0.3*sg(t-k),c,pl(ic,'전환선'),pl(ic,'기준선'),pl(ic,'선행스팬 1'),pl(ic,'선행스팬 2'));
  const sar=z((v,q)=>sg(v-q),c,pl(run('psar',B,{},x),''));
  const tr=pl(run('trix',B,{n:p.t},x),'TRIX'),trx=z((a,b)=>0.5*sg(a)+0.5*sg(a-b),tr,sh(tr,1));
  return comp([ma,macd,di,ich,sar,trx],['이평','MACD','ADX/DI','일목','SAR','TRIX'],p,[50,0,-50])}},
{id:'cmom',n:'모멘텀 종합',e:'Momentum Composite (RSI·Stochastic·CCI·Williams %R)',g:'comp',p:[P('r','RSI 기간',14),P('k','스토캐스틱 기간',14),P('c','CCI 기간',20),P('w','윌리엄스 %R 기간',14),P('g','평균선',5),CP],
 f:(B,p,x)=>{const s=S(B);
  const r=rsi(s.c,p.r).map(v=>N(v)?null:cl((v-50)/33.3)),st=sma(stoch(s.c,s.h,s.l,p.k),3).map(v=>N(v)?null:cl((v-50)/50));
  const cc=pl(run('cci',B,{n:p.c},x),'CCI').map(v=>N(v)?null:cl(v/166.7)),wr=pl(run('willr',B,{n:p.w},x),'%R').map(v=>N(v)?null:cl((v+50)/50));
  return comp([r,st,cc,wr],['RSI','스토캐스틱','CCI','%R'],p,[60,0,-60])}},
{id:'cvola',n:'변동성 종합',e:'Volatility Composite (ATR·Bollinger·Keltner)',g:'comp',p:[P('a','ATR 기간',14),P('b','볼린저 기간',20),P('k','켈트너 기간',20),P('L','비교할 지난 봉 수',100,20,1000),CP],
 f:(B,p)=>{const c=S(B).c,a=atr(B,p.a),sd=stdev(c,p.b),mb=sma(c,p.b),ke=ema(c,p.k),ka=atr(B,10);
  const at=pr(z((q,v)=>v?q/v:null,a,c),p.L),bw=pr(z((m,d)=>m?d/m:null,mb,sd),p.L),kw=pr(z((e,q)=>e?q/e:null,ke,ka),p.L);
  const sc=at.map((_,i)=>{const v=[at[i],bw[i],kw[i]].filter(q=>!N(q));return v.length>=2?v.reduce((q,r)=>q+r,0)/v.length:null});
  const sq=B.map((_,i)=>N(sd[i])||N(ka[i])||N(sc[i])?null:2*sd[i]<1.5*ka[i]?{v:0,c:'#FF6D00'}:null); // 스퀴즈: 볼린저(2σ)가 켈트너(1.5 ATR) 안쪽 = 곧 크게 움직일 수 있음
  const o=[H('점수',sc,v=>v>=80?'#F23645':v>=50?'#F7A600':v>=20?'#5D7FB9':'#2B3E66'),{n:'스퀴즈',t:'pts',d:sq,c:'#FF6D00'}];
  if(p.cp)[at,bw,kw].forEach((d,k)=>o.push(L(['ATR','볼린저 폭','켈트너 폭'][k],d,CC[k],1)));
  return{plots:o,hl:[80,50,20]}}},
// 변동성 (BTC 맞춤): 다음 3봉 평균 움직임 크기를 예측. BTC 2017~2022 15분봉에서 고른 계수(봉 크기별)로 12개 값을 더하고, 지난 L봉 중 몇 % 자리인지 0~100
// 검증(BTC 2025~, 80↑ vs 20↓ 다음 3봉 움직임): 15분 2.6배 · 1시간 2.4 · 4시간 2.0 · 일봉 1.7 (변동성 종합은 1.8 · 1.8 · 1.6 · 1.4)
{id:'cvolx',n:'변동성 (BTC 맞춤)',e:'Volatility Forecast (BTC-fitted)',g:'comp',p:[P('L','비교할 지난 봉 수',500,50,2000)],
 f:(B,p)=>{const n=B.length;if(n<3)return{plots:[]};const dt=[];for(let i=1;i<Math.min(n,50);i++)dt.push(B[i].t-B[i-1].t);dt.sort((a,b)=>a-b);const iv=dt[dt.length>>1];
  // [상수, |수익률| 1·5·20·100봉, 고저 폭 1·5·20봉, ATR14, 볼린저 폭20, 거래량/100봉 평균, 스퀴즈(볼린저÷켈트너)] — 로그값에 곱함
  const W=iv<=1800?[-0.594,0.001,0.026,-0.02,0.442,0.002,0.093,-0.191,0.35,0.278,0.089,-0.237]:iv<=7200?[-1.004,0.004,-0.033,-0.016,0.312,0.011,0.164,0.232,1.141,-0.818,0.163,0.861]
   :iv<=43200?[-1.197,-0.002,0.039,-0.306,0.325,-0.068,0.174,0.286,1.262,-0.713,0.207,0.79]:[-1.541,0.005,-0.163,0.194,-0.071,-0.05,0.352,-0.323,0.142,0.664,0.071,-0.57];
  const s=S(B),c=s.c,ar=c.map((v,i)=>i&&v>0&&c[i-1]>0?Math.abs(Math.log(v/c[i-1])):null),pk=B.map(b=>b.l>0?Math.log(b.h/b.l):null);
  const lm=(a,k)=>sma(a,k).map(v=>N(v)?null:Math.log(v+1e-9)),sd=stdev(c,20).map(v=>N(v)?null:v*Math.sqrt(20/19)),mb=sma(c,20),a14=atr(B,14),a10=atr(B,10),mv=sma(s.v,100);
  const F=[lm(ar,1),lm(ar,5),lm(ar,20),lm(ar,100),lm(pk,1),lm(pk,5),lm(pk,20),z((a,q)=>a>0&&q>0?Math.log(a/q):null,a14,c),z((d,m)=>d>0&&m>0?Math.log(d/m):null,sd,mb),
   z((v,m)=>m>0?Math.log(v/m+1e-9):null,s.v,mv),z((d,a)=>d>0&&a>0?Math.log(2*d/(1.5*a)):null,sd,a10)];
  const pv=c.map((_,i)=>{let t=W[0];for(let k=0;k<F.length;k++){const v=F[k][i];if(N(v))return null;t+=W[k+1]*v}return t});
  const sc=pr(pv,p.L);
  return{plots:[H('점수',sc,v=>v>=80?'#F23645':v>=50?'#F7A600':v>=20?'#5D7FB9':'#2B3E66')],hl:[80,50,20]}}},
{id:'cvol',n:'거래량 종합',e:'Volume Composite (OBV·VWAP·MFI·CMF·Volume Profile)',g:'comp',p:[P('o','OBV 평균',20),P('w','VWAP 기간(봉)',20),P('m','MFI 기간',14),P('c','CMF 기간',20),P('L','매물대 기간(봉)',100,20,1000),P('g','평균선',5),CP],
 f:(B,p,x)=>{const s=S(B),c=s.c,a=atr(B,14),ob=cum(sgnV(B,c).map(v=>nz(v))),obv=z((q,r)=>sg(q-r),ob,ema(ob,p.o));
  const vw=z((q,r)=>r?q/r:null,sum(z((h,v)=>h*v,s.hlc3,s.v),p.w),sum(s.v,p.w)),vwp=z((v,w,t)=>t?cl((v-w)/t):0,c,vw,a);
  const mf=pl(run('mfi',B,{n:p.m},x),'MFI').map(v=>N(v)?null:cl((v-50)/33.3)),cf=pl(run('cmf',B,{n:p.c},x),'CMF').map(v=>N(v)?null:cl(v/0.25));
  const pc=poc(B,p.L),vp=z((v,q,t)=>t?cl((v-q)/(2*t)):0,c,pc,a);
  return comp([obv,vwp,mf,cf,vp],['OBV','VWAP','MFI','CMF','매물대'],p,[50,0,-50])}},
// 선물 데이터(펀딩비·미결제약정·롱숏 계정 비율·테이커 매수/매도)는 app.js가 바이낸스에서 받아 ctx.fx(봉마다 값)로 넘겨줌. 펀딩 말고는 바이낸스가 최근 30일만 줌
{id:'cfut',n:'선물 심리 종합',e:'Futures Composite (Funding·Open Interest·Long/Short·Taker)',g:'comp',p:[P('n','미결제약정 비교 봉 수',12,1,200),P('g','평균선',3),CP],
 f:(B,p,x)=>{const f=x&&x.fx;if(!f)return{plots:[]};const c=S(B).c;
  const fr=f.fr.map(v=>N(v)?null:cl(-(v-0.0001)/0.0004)); // 펀딩 높음 = 롱 몰림 = 반대로 봄 (0.01% 보통)
  const oi=z((a,b,o,q)=>sg(a-b)*(o>=q?1:0.5),c,sh(c,p.n),f.oi,sh(f.oi,p.n)); // 값 오르며 미결제 늘면 새 롱 유입(+1), 줄면 숏 정리(+0.5)
  const ls=f.ls.map(v=>N(v)||v<=0?null:cl(-Math.log(v)/Math.log(2.5))); // 롱 계정 많음 = 반대로 봄
  const tk=ema(f.tk,3).map(v=>N(v)||v<=0?null:cl(Math.log(v)/Math.log(1.3))); // 시장가 매수가 많으면 +
  return comp([fr,oi,ls,tk],['펀딩','미결제약정','롱숏 비율','테이커'],p,[50,0,-50])}},
// 코인베이스 프리미엄: 코인베이스 현물(USD) 종가 - 이 차트 종가. 코인베이스 시세는 app.js가 받아 ctx.cb(봉 시각 → 종가)로 넘겨줌
{id:'cbp',n:'코인베이스 프리미엄',e:'Coinbase Premium',g:'mkt',p:[],
 f:(B,p,ctx)=>{const m=ctx&&ctx.cb;return{plots:[{n:'프리미엄',t:'hist',d:B.map(b=>{const v=m?m.get(b.t):null;return N(v)?null:{v:v-b.c,c:v-b.c>=0?'#0ecb81':'#f6465d'}})}],hl:[0]}}},
];
X.forEach(x=>{if(x.ov==null)x.ov=0});
// 기본값 채워서 계산 (잘못된 값은 범위 안으로)
const fix=(x,p)=>{const o={};x.p.forEach(q=>{let v=p&&p[q.k]!=null?+p[q.k]:q.d;if(!isFinite(v))v=q.d;v=Math.min(q.hi,Math.max(q.lo,v));if(q.st>=1)v=Math.round(v);o[q.k]=+v.toFixed(4)});return o};
const label=(x,p)=>{const v=x.p.filter(q=>!q.hide).map(q=>p[q.k]);return x.n+(v.length?' '+v.join(' '):'')};
return{LIST:X,GROUPS:G,byId:id=>X.find(x=>x.id===id),fix,label,calc:(x,B,p,ctx)=>{try{return x.f(B,fix(x,p),ctx||{tz:0})}catch(e){console.error(x.id,e);return{plots:[]}}}};
})();
