// 앱이 닫혀 있어도 알림: 깃허브 Actions가 주기적으로 앱을 헤드리스로 띄워 같은 규칙으로 신호를 검사하고 ntfy로 푸시
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CFG = JSON.parse(fs.readFileSync(path.join(ROOT, 'server/alarm.json'), 'utf8'));
const TOPIC = process.env.NTFY_TOPIC || CFG.topic || '';
const SEEN_F = process.env.SEEN_FILE || path.join(ROOT, '.alarm-seen.json');
const DRY = process.env.DRY === '1';
const MOCK = process.env.MOCK_KLINES || ''; // 테스트용: 이 폴더의 CSV로 시세 흉내
const SPOT = 'https://data-api.binance.vision/api/v3/klines';
const OKX = 'https://www.okx.com/api/v5/market/'; // candles = 최근 1,440개, history-candles = 그 앞까지
const used = new Set(); // 지금 검사 중인 신호에 쓴 대체 시세: 'okx'(OKX 선물) · 'spot'(OKX도 안 돼서 현물) · 'swing'(스윙용 전체 일봉은 늘 현물)
const src15 = new Map(); // 종목별 15분봉을 받은 곳: 'fut' · 'okx' · 'spot'
let okxCount = 0, spotCount = 0;

let seen = {};
try { seen = JSON.parse(fs.readFileSync(SEEN_F, 'utf8')); } catch (e) {}
const nowS = Date.now() / 1000;
for (const k in seen) if (nowS - seen[k] > 3 * 86400) delete seen[k];

async function klinesFetch(route, url) {
  if (MOCK) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(mockKlines(url)) });
  // 단타 15분봉은 여러 번에 나눠 받으므로, 한 종목은 처음 받은 곳에서 끝까지 받음 (거래소가 섞이면 없는 신호가 생길 수 있음)
  const qp = new URL(url).searchParams, k15 = qp.get('interval') === '15m' ? qp.get('symbol') : null, from = k15 && src15.get(k15);
  if (!from || from === 'fut') try {
    const r = await route.fetch({ timeout: 15000 });
    if (r.ok()) { if (k15) src15.set(k15, 'fut'); return route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); }
  } catch (e) {}
  if (from === 'fut') return route.abort();
  // 미국 서버에서는 바이낸스 선물 API가 막혀 있음. 앱 차트는 선물 시세라서 OKX 선물로 대신하고, 그것도 안 되면 현물로
  const o = from === 'spot' ? null : await okxKlines(url);
  if (o) { if (k15) src15.set(k15, 'okx'); used.add('okx'); okxCount++; return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) }); }
  if (from === 'okx') return route.abort();
  if (k15) src15.set(k15, 'spot');
  // 앱 화면이 따로 받는 봉(1시간봉·주봉 등)은 신호와 상관없어 알림 문구에 반영하지 않음
  if (qp.get('interval') === '1d' && +qp.get('limit') > 500) used.add('swing'); else if (okxCan(qp)) used.add('spot');
  spotCount++;
  const u = new URL(url), s = new URL(SPOT);
  u.searchParams.forEach((v, k) => s.searchParams.set(k, v));
  try {
    const r = await fetch(s);
    return route.fulfill({ status: r.status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: await r.text() });
  } catch (e) { return route.abort(); }
}
// OKX 무기한 선물 봉을 바이낸스 모양으로. 15분봉은 앞쪽 봉(endTime)과 새 봉(startTime)도, 일봉은 최근 500개까지 줌
// 스윙용 전체 일봉은 선물 시작일부터 필요한데 OKX는 그만큼 없어서 null → 현물을 씀 (앱의 FUT0 참고)
const OKX_BAR = { '15m': '15m', '1d': '1Dutc' };
const sleep = ms => new Promise(z => setTimeout(z, ms));
let okxNext = 0;
async function okxGet(q, old) {
  for (let k = 0; k < 4; k++) {
    // 요청 한도(history-candles 2초에 20번)를 넘지 않게 간격을 둠
    const at = Math.max(Date.now(), okxNext); okxNext = at + 110; await sleep(at - Date.now());
    try {
      const r = await fetch(`${OKX}${old ? 'history-candles' : 'candles'}?${q}`, { signal: AbortSignal.timeout(15000) });
      if (r.ok) { const j = await r.json(); if (j.code === '0') return j.data; if (j.code === '51001') return null; } // 51001 = OKX에 없는 종목
    } catch (e) {}
    await sleep(500 * (k + 1));
  }
  return null;
}
const okxCan = p => !!OKX_BAR[p.get('interval')] && (p.get('symbol') || '').endsWith('USDT') && (p.get('interval') === '15m' || !p.has('startTime') && !p.has('endTime') && !(+p.get('limit') > 500));
async function okxKlines(url) {
  const p = new URL(url).searchParams, sym = p.get('symbol') || '', iv = p.get('interval'), lim = +p.get('limit') || 500, end = +p.get('endTime') || 0, st = +p.get('startTime') || 0;
  if (!okxCan(p)) return null;
  const rows = new Map(); let after = end ? `&after=${end + 1}` : '';
  while (rows.size < lim) {
    const d = await okxGet(`instId=${sym.slice(0, -4)}-USDT-SWAP&bar=${OKX_BAR[iv]}&limit=300${after}`, end > 0);
    if (!d) return null;
    for (const x of d) rows.set(+x[0], [+x[0], x[1], x[2], x[3], x[4], x[6], +x[0] + IV[iv] - 1]); // x[6] = 코인 수량 거래량 (x[5]는 계약 수)
    if (d.length < 300 || +d[d.length - 1][0] <= st) break;
    after = `&after=${d[d.length - 1][0]}`;
  }
  const out = [...rows.values()].filter(x => x[0] >= st).sort((a, b) => a[0] - b[0]);
  return out.length || end || st ? (st ? out.slice(0, lim) : out.slice(-lim)) : null;
}
const IV = { '15m': 900e3, '4h': 14400e3, '1d': 86400e3, '1h': 3600e3 };
const mcache = {};
function mockKlines(url) {
  const u = new URL(url), s = u.searchParams.get('symbol'), iv = u.searchParams.get('interval'), lim = +u.searchParams.get('limit') || 500;
  const f = path.join(MOCK, s + '.csv'); if (!fs.existsSync(f) || !IV[iv]) return [];
  const src = mcache[s] || (mcache[s] = fs.readFileSync(f, 'utf8').trim().split('\n').map(l => l.split(',').map(Number)));
  const P = IV[iv], out = []; let cur = null;
  for (const r of src) { const t = Math.floor(r[0] / P) * P; if (!cur || cur[0] !== t) { cur = [t, r[1], r[2], r[3], r[4], r[5]]; out.push(cur); } else { cur[2] = Math.max(cur[2], r[2]); cur[3] = Math.min(cur[3], r[3]); cur[4] = r[4]; cur[5] += r[5]; } }
  const end = +process.env.MOCK_END || Infinity, st = +u.searchParams.get('startTime') || 0, en = +u.searchParams.get('endTime') || Infinity;
  const r = out.filter(x => x[0] + P <= end && x[0] >= st && x[0] <= en);
  return (st ? r.slice(0, lim) : r.slice(-lim)).map(x => [x[0], ...x.slice(1).map(String), x[0] + P - 1]);
}

async function push(e) {
  const body = { topic: TOPIC, title: e.title, message: e.body + (used.has(e.day === false ? 'swing' : 'spot') ? ' (현물 시세 기준)' : used.has('okx') ? ' (OKX 선물 시세 기준)' : ''), tags: [e.kind === 'vola' ? 'zap' : e.kind === 'near' ? 'hourglass_flowing_sand' : e.kind === 'conf' ? 'white_check_mark' : e.kind === 'exit' ? 'checkered_flag' : e.d === 'up' ? 'chart_with_upwards_trend' : 'chart_with_downwards_trend'], priority: e.kind === 'exit' || e.kind === 'vola' ? 3 : 4 };
  // 알림을 누르면 앱이 그 종목·모드의 차트로 열림
  if (CFG.click) { const u = new URL(CFG.click); if (e.sym) { u.searchParams.set('s', e.sym); u.searchParams.set('m', e.day ? 'day' : 'swing'); } body.click = u.toString(); }
  if (DRY || !TOPIC) { console.log('[DRY]', JSON.stringify(body)); return; }
  const r = await fetch('https://ntfy.sh/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  console.log('ntfy', r.status, e.key);
}

const browser = await chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
const page = await browser.newPage();
page.on('pageerror', e => console.log('PAGEERROR', e.message));
await page.addInitScript(c => { localStorage.setItem('btcCfg', JSON.stringify(c.cfg || {})); if (c.acct) localStorage.setItem('btcCalcAcct', JSON.stringify(c.acct)); localStorage.setItem('btcVp', '0'); localStorage.setItem('btcNet', '0'); localStorage.setItem('btcHm', '0');
  // 앱 설정 > 알람 > '알람 서버용 설정 복사'로 받은 저장값 (종목별 필터·이평·전략 켜기 등). 앱은 다른 종목을 계산할 때 그 종목 값(btcP.<종목>.btcCfg)을 씀
  for (const [k, v] of Object.entries(c.ls || {})) if (/^btc[A-Za-z0-9.]*$/.test(k) && typeof v === 'string') localStorage.setItem(k, v);
}, CFG);
await page.route('**/*', async route => {
  const url = route.request().url(), u = new URL(url);
  if (u.hostname === 'app.local') {
    const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || f.endsWith('sw.js')) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ path: f });
  }
  if (u.pathname.endsWith('/klines')) return klinesFetch(route, url);
  return route.fulfill({ status: 503, body: '' }); // 그 밖의 요청(펀딩·뉴스 등)은 검사에 필요 없음
});
await page.routeWebSocket(/.*/, ws => ws.close()).catch(() => {});
await page.goto('http://app.local/');
await page.waitForFunction(() => typeof window.chartScan === 'function', null, { timeout: 30000 });

const back = (CFG.backMinutes || 45) * 60;
let sent = 0;
for (const mode of CFG.modes) {
  const day = mode === 'day';
  for (const sym of CFG.syms) {
    let ev = []; used.clear();
    try { ev = await page.evaluate(([s, d, x, b]) => window.chartScan(s, d, x, b), [sym, day, !!CFG.exit, day ? back : Math.max(back, 4 * 3600)]); } catch (e) { console.log('scan fail', sym, mode, e.message); continue; }
    for (const e of ev) {
      if (seen[e.key]) continue;
      seen[e.key] = Math.floor(nowS);
      if ((e.early && CFG.early === false) || (e.kind === 'conf' && CFG.conf === false)) continue; // 선진입·확정 알림을 꺼 두면 건너뜀
      await push(e); sent++;
    }
  }
}
// 신호 임박: 단타 180선 진입가까지 near% 이내이고 거래량 말고 필터가 모두 통과하면 미리 알림. 같은 쪽은 앱과 같은 규칙으로 다시 켜질 때까지 한 번만
const NEAR = +CFG.near || 0;
if (NEAR > 0 && CFG.modes.includes('day')) {
  const st = seen._near || {};
  for (const sym of CFG.syms) {
    let r = null; used.clear();
    try { r = await page.evaluate(([s, p, x]) => window.chartNear(s, p, x), [sym, NEAR, st[sym] || null]); } catch (e) { console.log('near fail', sym, e.message); continue; }
    st[sym] = r.st;
    for (const e of r.ev) { if (seen[e.key]) continue; seen[e.key] = Math.floor(nowS); await push(e); sent++; }
  }
  seen._near = st;
}
// 변동성 알람: 15분 변동성 (BTC 맞춤) 점수가 vola점을 위로 넘은 봉 (앱과 같은 함수, 기준−10 아래로 내려갔다 와야 다시)
const VOLA = +CFG.vola || 0;
if (VOLA > 0) {
  for (const sym of CFG.syms) {
    let ev = []; used.clear();
    try { ev = await page.evaluate(([s, t, b]) => window.chartVola(s, t, b), [sym, VOLA, back]); } catch (e) { console.log('vola fail', sym, e.message); continue; }
    for (const e of ev) { if (seen[e.key]) continue; seen[e.key] = Math.floor(nowS); await push(e); sent++; }
  }
}
used.clear();
if (process.env.TEST === '1') await push({ kind: 'test', d: 'up', key: 'test', title: '알람 서버 켜짐', body: `앱이 닫혀 있어도 이렇게 알려 드려요 · ${CFG.syms.length}종목 감시` });
await browser.close();
fs.writeFileSync(SEEN_F, JSON.stringify(seen));
console.log(`done · 보낸 알림 ${sent}개${okxCount ? ` · OKX 선물 시세 ${okxCount}번` : ''}${spotCount ? ` · 현물 시세 ${spotCount}번` : ''}`);
