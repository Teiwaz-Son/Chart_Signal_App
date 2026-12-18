// ── 시황 분석 > 경제 일정: FOMC·CPI·고용지표·PCE·네 마녀의 날·코인 옵션 만기 ──
// 발표일은 공식 일정표(연준·미국 노동통계국·경제분석국)를 그대로 옮겨 둠. 네 마녀의 날(3·6·9·12월 셋째 금요일)과
// 데리비트 옵션 만기(매달 마지막 금요일 08:00 UTC)는 날짜 규칙으로 계산. 시각은 미국 동부 시각 → 한국 시각으로 바꿔 보여 줌
// 중요도: 3 = 크게 흔들림(FOMC·CPI·고용), 2 = 주의(PCE·네 마녀·분기 옵션 만기), 1 = 참고(월간 옵션 만기)
const EV_END='2027-12-31'; // 이 날짜까지 일정이 들어 있음 (지나면 새 일정표로 갱신 필요)
const EV_SRC={
  fomc:['2026-12-09','2027-01-27','2027-03-17*','2027-04-28','2027-06-09*','2027-07-28','2027-09-15*','2027-10-27','2027-11-17*'],
  cpi:['2026-12-10','2027-01-13','2027-02-11','2027-03-10','2027-04-13','2027-05-12','2027-06-10','2027-07-14','2027-08-11','2027-09-14','2027-10-14','2027-11-10','2027-12-10'],
  nfp:['2026-12-04','2027-01-08','2027-02-05','2027-03-05','2027-04-02','2027-05-07','2027-06-04','2027-07-02','2027-08-06','2027-09-03','2027-10-08','2027-11-05','2027-12-03'],
  pce:['2027-01-28','2027-02-25','2027-03-31','2027-04-29','2027-05-27','2027-06-25','2027-07-29','2027-08-25','2027-09-30','2027-10-28','2027-11-24','2027-12-22']};
const EV_INFO={
  fomc:{n:'FOMC 금리 결정',lv:3,why:'미국 기준금리 결정이에요. 발표와 30분 뒤 연준 의장 기자회견 앞뒤로 코인도 크게 흔들려요. 발표 전엔 거래가 줄었다가, 발표 직후 위아래로 긴 꼬리가 나오는 일이 많아요.'},
  cpi:{n:'미국 CPI (소비자물가)',lv:3,why:'예상보다 높으면 금리 인하 기대가 줄어 코인엔 악재로, 낮으면 호재로 받는 편이에요. 발표 직후 몇 분 동안 급하게 움직이고 손절이 연달아 걸리기 쉬워요.'},
  nfp:{n:'미국 고용지표 (비농업 일자리·실업률)',lv:3,why:'금리 전망을 바꾸는 지표라 발표 직후 크게 움직여요. 매달 첫째 주 금요일 밤이에요.'},
  pce:{n:'미국 PCE 물가·GDP',lv:2,why:'연준이 가장 중요하게 보는 물가 지표예요. 같은 시각에 GDP도 나와요. CPI보단 덜하지만 예상과 많이 다르면 흔들려요.'},
  qw:{n:'네 마녀의 날 (미국 선물·옵션 동시 만기)',lv:2,why:'미국 주가지수·주식의 선물과 옵션이 한꺼번에 만기돼요. 코인 상품의 만기는 아니지만, 미국 장중(밤 11시 30분 ~ 새벽) 증시가 흔들리면 코인도 같이 흔들릴 수 있어요.'},
  optq:{n:'비트코인 분기 옵션 만기 (데리비트)',lv:2,why:'1년에 네 번 있는 큰 옵션 만기예요. 만기 전 며칠은 가격이 옵션이 가장 많이 몰린 가격 쪽으로 끌리고, 만기 뒤 방향이 풀리는 일이 있어요.'},
  optm:{n:'비트코인 월간 옵션 만기 (데리비트)',lv:1,why:'매달 마지막 금요일 오후 5시 만기예요. 분기 만기보다 작아서 영향은 덜해요.'}};
const $e=id=>document.getElementById(id);
const evPad=n=>String(n).padStart(2,'0');
// 미국 동부 시각 → UTC 초 (서머타임: 3월 둘째 일요일 ~ 11월 첫째 일요일)
function evEt(y,m,d,h,mi){const sun=(mm,k)=>{const w=new Date(Date.UTC(y,mm-1,1)).getUTCDay();return 1+(7-w)%7+7*(k-1)};
  const md=m*100+d,dst=md>=300+sun(3,2)&&md<1100+sun(11,1);return Date.UTC(y,m-1,d,h+(dst?4:5),mi)/1000}
// n번째(또는 마지막) 금요일
function evFri(y,m,k){if(k<0){const last=new Date(Date.UTC(y,m,0)),w=last.getUTCDay();return last.getUTCDate()-((w+2)%7)}
  const w=new Date(Date.UTC(y,m-1,1)).getUTCDay();return 1+(5-w+7)%7+7*(k-1)}
let EV=null;
function evList(){if(EV)return EV;const L=[],ymd=s=>s.slice(0,10).split('-').map(Number);
  EV_SRC.fomc.forEach(s=>{const [y,m,d]=ymd(s);L.push({k:'fomc',t:evEt(y,m,d,14,0),sep:s.endsWith('*')})});
  EV_SRC.cpi.forEach(s=>{const [y,m,d]=ymd(s);L.push({k:'cpi',t:evEt(y,m,d,8,30)})});
  EV_SRC.nfp.forEach(s=>{const [y,m,d]=ymd(s);L.push({k:'nfp',t:evEt(y,m,d,8,30)})});
  EV_SRC.pce.forEach(s=>{const [y,m,d]=ymd(s);L.push({k:'pce',t:evEt(y,m,d,8,30)})});
  for(let y=2026;y<=2027;y++)for(let m=1;m<=12;m++){const q=m%3===0;
    if(q)L.push({k:'qw',t:evEt(y,m,evFri(y,m,3),16,0),t0:evEt(y,m,evFri(y,m,3),9,30)});
    L.push({k:q?'optq':'optm',t:Date.UTC(y,m-1,evFri(y,m,-1),8,0)/1000})}
  return EV=L.sort((a,b)=>a.t-b.t)}
// 한국 시각 글자: 12월 19일(금) 22:30
const EV_WD='일월화수목금토';
function evKst(t){const d=new Date((t+9*3600)*1000);return `${d.getUTCMonth()+1}월 ${d.getUTCDate()}일(${EV_WD[d.getUTCDay()]}) ${evPad(d.getUTCHours())}:${evPad(d.getUTCMinutes())}`}
function evLeft(s){if(s<0){const m=Math.round(-s/60);return m<60?`${m}분 전 발표`:`${Math.round(m/60)}시간 전`}
  const m=Math.round(s/60);if(m<60)return `${m}분 뒤`;const h=Math.floor(m/60);if(h<24)return `${h}시간 ${m%60?m%60+'분 ':''}뒤`;
  const dd=d=>Math.floor((d+9*3600)/86400),dn=dd(Date.now()/1000+s)-dd(Date.now()/1000);return dn===1?'내일':`D-${dn}`}
const evName=e=>EV_INFO[e.k].n+(e.k==='fomc'&&e.sep?' · 점도표':'');
// 지금 주의할 일정: 앞으로 24시간 안(중요도 2 이상) 또는 발표 뒤 2시간 안(중요도 3)
function evHot(now=Date.now()/1000){return evList().filter(e=>{const lv=EV_INFO[e.k].lv,s=e.t-now,s0=(e.t0||e.t)-now;return lv>=2&&s0<=86400&&s>=-(lv>=3?7200:0)})}
function evBadge(){const b=document.querySelector('[data-go="mkt"]');if(!b)return;const n=evHot().length;let s=b.querySelector('.nbadge.ev');
  if(!n){s&&s.remove();return}if(!s){s=document.createElement('i');s.className='nbadge ev';s.title='주의할 경제 일정';b.append(s)}s.textContent='!'}
function evDraw(){evBadge();const w=$e('evWarn'),box=$e('evRows');if(!w||!box)return;const now=Date.now()/1000,hot=evHot(now);
  // 위쪽 주의 띠 (어느 탭에서나 보임)
  w.replaceChildren();w.hidden=false;
  if(hot.length){w.className='evwarn';hot.forEach(e=>{const p=document.createElement('div'),lv=EV_INFO[e.k].lv,s=e.t-now,live=e.t0&&e.t0<=now&&s>0;
      const b=document.createElement('b');b.textContent=(s<0?'방금 발표: ':live?'진행 중: ':'주의: ')+evName(e);
      const sm=document.createElement('small');sm.textContent=`${evKst(e.t0||e.t)} · ${live?'미국 장 마감까지 '+evLeft(s):evLeft((e.t0||e.t)-now)}`+(s<=0?'':lv>=3?' · 발표 앞뒤로 변동성이 커져요. 손절 폭과 진입을 조심하세요':e.k==='qw'?' · 미국 장 시작부터 마감(새벽 6시)까지 흔들릴 수 있어요':e.k==='optq'?' · 만기 전후로 가격이 크게 움직일 수 있어요':'');
      p.append(b,sm);w.append(p)})}
  else{const nx=evList().find(e=>EV_INFO[e.k].lv>=3&&e.t>now);w.className='evwarn calm';const p=document.createElement('div');
    p.textContent=nx?`24시간 안에 큰 경제 일정은 없어요 · 다음: ${evName(nx)} ${evKst(nx.t)} (${evLeft(nx.t-now)})`:'넣어 둔 경제 일정이 끝났어요. 앱 업데이트가 필요해요';w.append(p)}
  // 경제 일정 탭: 오늘부터 60일
  box.replaceChildren();const until=now+60*86400,up=evList().filter(e=>e.t>now-7200&&e.t<until);let lastDay='';
  up.forEach(e=>{const I=EV_INFO[e.k],day=evKst(e.t0||e.t).split(') ')[0]+')';
    if(day!==lastDay){lastDay=day;const h=document.createElement('div');h.className='evday';h.textContent=day;box.append(h)}
    const r=document.createElement('details');r.className='evi lv'+I.lv;const su=document.createElement('summary');
    const nm=document.createElement('span'),tm=document.createElement('span');nm.textContent=evName(e);
    tm.textContent=`${evKst(e.t0||e.t).split(') ')[1]} · ${evLeft((e.t0||e.t)-now)}`;su.append(nm,tm);
    const ex=document.createElement('p');ex.textContent=I.why+(e.k==='fomc'&&e.sep?' 이번엔 위원들의 금리 전망(점도표)도 같이 나와서 더 크게 움직일 수 있어요.':'');
    r.append(su,ex);box.append(r)});
  if(!up.length){const p=document.createElement('p');p.className='cnote';p.textContent='앞으로 60일 안에 넣어 둔 일정이 없어요';box.append(p)}
  $e('evEnd').textContent=`일정은 ${EV_END.slice(0,4)}년 말까지 들어 있어요`}
evBadge();setInterval(()=>{evBadge();if(!$e('pgMkt').hidden)evDraw()},60000);
