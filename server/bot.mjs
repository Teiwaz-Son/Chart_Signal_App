// 자동매매 봇: 앱과 같은 규칙으로 '지금 들고 있어야 할 포지션'을 계산하고, 바이낸스 선물 계좌를 그 상태에 맞춘다.
// 기본은 테스트넷(데모). 실제 돈 계좌는 bot.json의 network를 "live"로 바꾸고 환경 변수 BOT_LIVE=YES까지 줘야만 켜진다.
//
// 한 번 실행 = 한 번 점검 (15분봉 마감 1~2분 뒤에 실행하도록 스케줄)
//  1) 앱을 헤드리스로 띄워 종목마다 현재 거래(방향·진입가·손절선·1R)를 받는다
//  2) 계좌 포지션과 비교해서
//     - 신호가 끝났거나 다른 거래로 바뀌면 시장가로 정리
//     - 새 거래가 막 나왔고(기본 30분 이내) 가격이 크게 벗어나지 않았으면 1R 손실 크기에 맞춰 시장가 진입
//     - 거래소에 손절 주문(STOP_MARKET, closePosition)을 걸어 두고 손절선이 움직이면 옮긴다
//  봇이 열지 않은 포지션(직접 연 것)은 건드리지 않는다.
//
// 환경 변수
//  BINANCE_API_KEY / BINANCE_API_SECRET  거래 권한만 있는 키 (출금 권한 끄기)
//  BOT_LIVE=YES                          network가 live일 때만 필요한 두 번째 안전장치
//  DRY=1                                 주문은 보내지 않고 할 일만 출력 (조회는 함, 상태 파일도 안 바꿈)
//  MOCK_EXCHANGE=파일                    가짜 거래소(파일에 상태 저장)로 시험. 키 필요 없음
//  MOCK_KLINES=폴더, SIM_FROM/SIM_TO     과거 CSV로 여러 번 돌려 보는 시뮬레이션 (ms, 15분 간격)
//  NTFY_TOPIC                            주문할 때 휴대폰 알림
//  BOT_STATE                             봇 상태 파일 (기본 .bot-state.json)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const CFG = JSON.parse(fs.readFileSync(process.env.BOT_CONFIG || path.join(ROOT, 'server/bot.json'), 'utf8'));
const LIVE = CFG.network === 'live';
if (LIVE && process.env.BOT_LIVE !== 'YES') { console.error('network가 live인데 BOT_LIVE=YES가 없어 멈춥니다 (실제 돈 안전장치)'); process.exit(2); }
const BASE = LIVE ? 'https://fapi.binance.com' : 'https://demo-fapi.binance.com';
const TAG = LIVE ? '[실계좌]' : '[테스트넷]';
const DAY = CFG.mode !== 'swing';
const IVS = DAY ? 900 : 14400;
const DRY = process.env.DRY === '1';
const MOCK = process.env.MOCK_KLINES || '';
const STATE_F = process.env.BOT_STATE || path.join(ROOT, '.bot-state.json');
const TOPIC = process.env.NTFY_TOPIC || '';
const NAMES = { BTC: '비트코인', ETH: '이더리움', SOL: '솔라나', XRP: '리플', BNB: '바이낸스코인', DOGE: '도지코인', ADA: '에이다', AVAX: '아발란체', LINK: '체인링크' };
const nm = s => NAMES[s.replace(/USDT$/, '')] || s;
const log = (...a) => console.log(new Date(nowMs()).toISOString().slice(0, 16), ...a);
const nowMs = () => process.env.MOCK_END ? +process.env.MOCK_END : Date.now();

// ── 바이낸스 USDⓈ-M 선물 REST ──
class Binance {
  constructor(key, secret) { this.key = key; this.secret = secret; this.off = 0; }
  async req(method, p, params = {}, signed = true) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)]));
    if (signed) {
      q.set('recvWindow', '10000'); q.set('timestamp', String(Date.now() + this.off));
      q.set('signature', crypto.createHmac('sha256', this.secret).update(q.toString()).digest('hex'));
    }
    for (let k = 0; ; k++) {
      const r = await fetch(`${BASE}${p}?${q}`, { method, headers: { 'X-MBX-APIKEY': this.key } });
      const t = await r.text(); let j; try { j = JSON.parse(t); } catch (e) { j = t; }
      if (r.ok) return j;
      if ((r.status === 429 || r.status >= 500) && k < 2) { await new Promise(z => setTimeout(z, 3000 * (k + 1))); continue; }
      const err = new Error(`${method} ${p} → ${r.status} ${typeof j === 'object' ? j.code + ' ' + j.msg : String(j).slice(0, 200)}`); err.status = r.status; err.code = j && j.code; throw err;
    }
  }
  async init() { const t = await this.req('GET', '/fapi/v1/time', {}, false); this.off = t.serverTime - Date.now(); }
  async hedge() { return (await this.req('GET', '/fapi/v1/positionSide/dual')).dualSidePosition; }
  async filters(syms) {
    const info = await this.req('GET', '/fapi/v1/exchangeInfo', {}, false), o = {};
    for (const s of info.symbols) if (syms.includes(s.symbol)) {
      const f = Object.fromEntries(s.filters.map(x => [x.filterType, x]));
      const lot = f.MARKET_LOT_SIZE || f.LOT_SIZE;
      o[s.symbol] = { step: +lot.stepSize, minQty: +lot.minQty, maxQty: +lot.maxQty, tick: +f.PRICE_FILTER.tickSize, minNotional: +(f.MIN_NOTIONAL?.notional || 5) };
    }
    return o;
  }
  async balance() { const b = await this.req('GET', '/fapi/v3/balance'); const u = b.find(x => x.asset === 'USDT'); return u ? +u.availableBalance : 0; }
  async positions() { const o = {}; for (const p of await this.req('GET', '/fapi/v3/positionRisk')) if (+p.positionAmt) o[p.symbol] = { amt: +p.positionAmt, entry: +p.entryPrice, mark: +p.markPrice }; return o; }
  async price(sym) { return +(await this.req('GET', '/fapi/v1/ticker/price', { symbol: sym }, false)).price; }
  async leverage(sym, lev) { return this.req('POST', '/fapi/v1/leverage', { symbol: sym, leverage: lev }); }
  async market(sym, side, qty, reduceOnly) {
    const r = await this.req('POST', '/fapi/v1/order', { symbol: sym, side, type: 'MARKET', quantity: qty, reduceOnly: reduceOnly ? 'true' : null, newOrderRespType: 'RESULT' });
    return { qty: +r.executedQty, price: +r.avgPrice };
  }
  // 2025-12부터 STOP_MARKET 같은 조건부 주문은 Algo Order API로만 받는다
  async stops(sym) { return (await this.req('GET', '/fapi/v1/openAlgoOrders', { symbol: sym })).map(x => ({ id: x.algoId, side: x.side, trigger: +x.triggerPrice })); }
  async placeStop(sym, side, trigger) {
    return this.req('POST', '/fapi/v1/algoOrder', { algoType: 'CONDITIONAL', symbol: sym, side, type: 'STOP_MARKET', triggerPrice: trigger, closePosition: 'true', workingType: 'MARK_PRICE', priceProtect: 'true', clientAlgoId: `cs_${sym}_${Date.now()}` });
  }
  async cancelStops(sym) { return this.req('DELETE', '/fapi/v1/algoOpenOrders', { symbol: sym }); }
}

// ── 가짜 거래소: 키 없이 흐름 시험용. 마지막 종가로 체결, 손절은 점검 시점 가격이 넘었으면 체결 ──
class MockEx {
  constructor(f) { this.f = f; try { this.s = JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { this.s = { bal: 1000, pos: {}, stops: {}, fills: [] }; } this.px = {}; }
  save() { fs.writeFileSync(this.f, JSON.stringify(this.s, null, 1)); }
  async init() {} async hedge() { return false; }
  async filters(syms) { return Object.fromEntries(syms.map(s => [s, { step: 0.001, minQty: 0.001, maxQty: 1e9, tick: 0.01, minNotional: 5 }])); }
  async balance() { return this.s.bal; }
  setBar(sym, b) { // 이번 15분 동안 손절가를 건드렸으면 그 가격에 체결된 것으로
    this.px[sym] = b.c; const st = this.s.stops[sym], p = this.s.pos[sym];
    if (st && p && (st.side === 'SELL' ? b.l <= st.trigger : b.h >= st.trigger)) { this.fill(sym, st.side, Math.abs(p.amt), st.trigger, 'stop'); delete this.s.stops[sym]; }
  }
  fill(sym, side, qty, price, why) {
    const p = this.s.pos[sym] || { amt: 0, entry: 0 }, sg = side === 'BUY' ? 1 : -1;
    if (p.amt && Math.sign(p.amt) !== sg) { this.s.bal += (price - p.entry) * Math.sign(p.amt) * Math.min(qty, Math.abs(p.amt)) - price * qty * 0.0005; p.amt += sg * qty; if (Math.abs(p.amt) < 1e-12) delete this.s.pos[sym]; }
    else { this.s.bal -= price * qty * 0.0005; p.entry = (p.entry * Math.abs(p.amt) + price * qty) / (Math.abs(p.amt) + qty); p.amt += sg * qty; this.s.pos[sym] = p; }
    this.s.fills.push({ t: nowMs(), sym, side, qty, price, why }); this.save();
  }
  async positions() { const o = {}; for (const [k, p] of Object.entries(this.s.pos)) o[k] = { ...p, mark: this.px[k] }; return o; }
  async price(sym) { return this.px[sym]; }
  async leverage() {}
  async market(sym, side, qty) { this.fill(sym, side, qty, this.px[sym], 'market'); return { qty, price: this.px[sym] }; }
  async stops(sym) { const s = this.s.stops[sym]; return s ? [{ id: 1, ...s }] : []; }
  async placeStop(sym, side, trigger) { this.s.stops[sym] = { side, trigger }; this.save(); }
  async cancelStops(sym) { delete this.s.stops[sym]; this.save(); }
}

const fl = (x, s) => { const d = Math.max(0, Math.round(-Math.log10(s))); return +(Math.floor(x / s + 1e-9) * s).toFixed(d); };
const rd = (x, s) => { const d = Math.max(0, Math.round(-Math.log10(s))); return +(Math.round(x / s) * s).toFixed(d); };

async function push(title, body) {
  log('🔔', title, '·', body);
  if (!TOPIC || DRY) return;
  try { await fetch('https://ntfy.sh/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: TOPIC, title: `${TAG} ${title}`, message: body, tags: ['robot'], priority: 4 }) }); } catch (e) { log('ntfy 실패', e.message); }
}

// 손절 주문 가격: 장중에 닿으면 끝나는 손절(스윙 ATR 손절)은 그 가격 그대로,
// 종가 기준으로 끝나는 거래(단타 180선, 스윙 30일선)는 봇이 다음 점검 때 시장가로 정리하고,
// 거래소에는 봇이 멈춘 경우를 대비한 비상 손절만 손절선에서 emergencyStopR×1R 더 떨어진 곳에 둔다.
const stopOf = c => { const u = c.d === 'up' ? 1 : -1, e = c.closeStop ? (CFG.emergencyStopR ?? 1) * c.r0 : 0; return c.st - u * e; };

async function runOnce(page, ex, F, st) {
  const S = {};
  for (const sym of CFG.syms) {
    try { S[sym] = await page.evaluate(([s, d]) => window.chartState(s, d), [sym, DAY]); } catch (e) { log('분석 실패', sym, e.message); }
    if (process.env.BOT_DEBUG) log(sym, JSON.stringify(S[sym] && { cur: S[sym].cur, last: S[sym].last, price: S[sym].price, recent: S[sym].recent }));
    if (S[sym] && ex.setBar) { const b = S[sym].bar; if (b) ex.setBar(sym, b); }
  }
  const pos = await ex.positions(), now = nowMs() / 1000;
  let open = Object.keys(pos).length;
  for (const sym of CFG.syms) {
    const s = S[sym], f = F[sym]; if (!f) { log(sym, '거래소에 없는 종목'); continue; }
    const p = pos[sym], dir = p ? (p.amt > 0 ? 'up' : 'down') : null, held = st.held[sym], side = d => d === 'up' ? 'BUY' : 'SELL', opp = d => d === 'up' ? 'SELL' : 'BUY';
    if (dir && !held) { log(sym, '봇이 열지 않은 포지션이라 건드리지 않음', p.amt); continue; }
    if (!s) { log(sym, '시세를 못 받아 이번엔 건너뜀 (손절 주문은 그대로)'); continue; }
    const want = s.cur;
    if (!dir && held) { // 거래소 손절이 체결됐거나 직접 정리함
      if (!DRY) await ex.cancelStops(sym);
      st.done[sym] = held.t; delete st.held[sym];
      await push(`${nm(sym)} 포지션 종료`, '거래소 손절 주문 체결 (또는 직접 정리)');
      continue;
    }
    if (dir && held) {
      if (!want || want.t !== held.t || want.d !== dir) {
        const why = !want ? (s.last && s.last.t === held.t && s.last.res) || '신호 종료' : want.d !== dir ? '반대 신호로 전환' : '새 신호로 교체';
        log(sym, '정리', why);
        if (!DRY) { await ex.cancelStops(sym); const r = await ex.market(sym, opp(dir), Math.abs(p.amt), true); held.exit = r.price; }
        await push(`${nm(sym)} ${dir === 'up' ? '롱' : '숏'} 청산`, `${why} · ${s.price}`);
        st.done[sym] = held.t; delete st.held[sym]; open--;
      } else {
        const sp = rd(stopOf(want), f.tick), mk = p.mark || s.price;
        if (dir === 'up' ? mk <= sp : mk >= sp) { // 이미 손절선 밖: 바로 정리
          log(sym, '가격이 손절선을 넘어 시장가 정리', mk, sp);
          if (!DRY) { await ex.cancelStops(sym); await ex.market(sym, opp(dir), Math.abs(p.amt), true); }
          await push(`${nm(sym)} 손절`, `손절선 ${sp} 넘음 · ${mk}`); st.done[sym] = held.t; delete st.held[sym]; open--; continue;
        }
        const cur = await ex.stops(sym);
        if (cur.length !== 1 || Math.abs(cur[0].trigger - sp) / sp > 0.0005) {
          log(sym, '손절 주문', cur.map(x => x.trigger).join(',') || '없음', '→', sp);
          if (!DRY) { await ex.cancelStops(sym); await ex.placeStop(sym, opp(dir), sp); }
        }
        continue;
      }
    }
    // 여기부터 포지션 없음
    if (!want) continue;
    if (st.done[sym] === want.t) continue; // 이미 한 번 들어갔다 나온 거래
    const age = now - want.entryClose;
    if (age > CFG.maxEntryAgeMin * 60) { if (st.skip[sym] !== want.t) { log(sym, `진입 신호가 ${Math.round(age / 60)}분 지나 건너뜀`); st.skip[sym] = want.t; } continue; }
    if (open >= CFG.maxPositions) { log(sym, `동시 포지션 ${CFG.maxPositions}개 한도라 건너뜀`); continue; }
    const px = await ex.price(sym);
    if (Math.abs(px - want.en) > CFG.maxSlipR * want.r0) { log(sym, `가격이 신호가에서 ${(Math.abs(px - want.en) / want.r0).toFixed(2)}R 벗어나 이번엔 안 들어감`); continue; }
    const sp = rd(stopOf(want), f.tick);
    if (want.d === 'up' ? px <= sp : px >= sp) { log(sym, '가격이 이미 손절선 밖'); continue; }
    const qty = Math.min(fl(CFG.riskUsdt / want.r0, f.step), f.maxQty);
    if (qty < f.minQty || qty * px < f.minNotional) { log(sym, `1R ${CFG.riskUsdt} USDT로는 최소 주문(${f.minNotional} USDT)보다 작아 건너뜀`); continue; }
    log(sym, `진입 ${want.d === 'up' ? '롱' : '숏'} ${qty} @${px} · 손절 ${sp} · 1R=${want.r0.toFixed(4)}`);
    if (!DRY) {
      if (st.lev[sym] !== CFG.leverage) { await ex.leverage(sym, CFG.leverage); st.lev[sym] = CFG.leverage; }
      const r = await ex.market(sym, side(want.d), qty, false);
      try { await ex.placeStop(sym, opp(want.d), sp); }
      catch (e) { log(sym, '손절 주문 실패, 바로 정리', e.message); await ex.market(sym, opp(want.d), r.qty || qty, true); st.done[sym] = want.t; await push(`${nm(sym)} 진입 취소`, '손절 주문을 못 걸어 바로 정리했어요: ' + e.message); continue; }
      st.held[sym] = { t: want.t, d: want.d, qty: r.qty || qty, en: r.price || px };
    } else st.held[sym] = { t: want.t, d: want.d, qty, en: px, dry: true };
    open++;
    await push(`${nm(sym)} ${want.d === 'up' ? '롱' : '숏'} 진입`, `${DAY ? '단타' : '스윙'} · ${qty}개 @${px} · 손절 ${sp} · 1R ${CFG.riskUsdt} USDT`);
  }
}

// 시뮬레이션에서 쓰는 과거 CSV → klines (alarm.mjs와 같은 형식)
const IV = { '15m': 900e3, '4h': 14400e3, '1d': 86400e3, '1h': 3600e3 }, mcache = {};
function mockKlines(url) {
  const u = new URL(url), s = u.searchParams.get('symbol'), iv = u.searchParams.get('interval'), lim = +u.searchParams.get('limit') || 500;
  const f = path.join(MOCK, s + '.csv'); if (!fs.existsSync(f) || !IV[iv]) return [];
  const src = mcache[s] || (mcache[s] = fs.readFileSync(f, 'utf8').trim().split('\n').map(l => l.split(',').map(Number)));
  const P = IV[iv], out = []; let cur = null;
  for (const r of src) { const t = Math.floor(r[0] / P) * P; if (!cur || cur[0] !== t) { cur = [t, r[1], r[2], r[3], r[4], r[5]]; out.push(cur); } else { cur[2] = Math.max(cur[2], r[2]); cur[3] = Math.min(cur[3], r[3]); cur[4] = r[4]; cur[5] += r[5]; } }
  const end = nowMs();
  return out.filter(x => x[0] + P <= end).slice(-lim).map(x => [x[0], ...x.slice(1).map(String), x[0] + P - 1]);
}

async function openApp() {
  let pw; try { pw = await import('playwright-core'); } catch (e) { pw = await import('playwright'); }
  const browser = await pw.chromium.launch(process.env.CHROME_CHANNEL ? { channel: process.env.CHROME_CHANNEL } : {});
  const page = await browser.newPage();
  page.on('pageerror', e => log('PAGEERROR', e.message));
  await page.addInitScript(c => { localStorage.setItem('btcCfg', JSON.stringify(c.cfg || {})); localStorage.setItem('btcVp', '0'); localStorage.setItem('btcNet', '0'); localStorage.setItem('btcHm', '0'); localStorage.setItem('btcMa30', c.ma30 === false ? '0' : '1'); }, CFG);
  await page.route('**/*', async route => {
    const url = route.request().url(), u = new URL(url);
    if (u.hostname === 'app.local') {
      const f = path.join(ROOT, u.pathname === '/' ? 'index.html' : decodeURIComponent(u.pathname));
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || f.endsWith('sw.js')) return route.fulfill({ status: 404, body: '' });
      return route.fulfill({ path: f });
    }
    if (u.pathname.endsWith('/klines')) {
      if (MOCK) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(mockKlines(url)) });
      try { const r = await route.fetch({ timeout: 15000 }); return route.fulfill({ response: r, headers: { ...r.headers(), 'access-control-allow-origin': '*' } }); } catch (e) { return route.abort(); }
    }
    return route.fulfill({ status: 503, body: '' });
  });
  await page.routeWebSocket(/.*/, ws => ws.close()).catch(() => {});
  await page.goto('http://app.local/');
  await page.waitForFunction(() => typeof window.chartState === 'function', null, { timeout: 30000 });
  return { browser, page };
}

const st = (() => { try { return JSON.parse(fs.readFileSync(STATE_F, 'utf8')); } catch (e) { return {}; } })();
st.held ||= {}; st.done ||= {}; st.skip ||= {}; st.lev ||= {};
const saveSt = () => DRY || fs.writeFileSync(STATE_F, JSON.stringify(st, null, 1));

let ex;
if (process.env.MOCK_EXCHANGE) ex = new MockEx(process.env.MOCK_EXCHANGE);
else {
  const k = process.env.BINANCE_API_KEY, s = process.env.BINANCE_API_SECRET;
  if (!k || !s) { console.error('BINANCE_API_KEY / BINANCE_API_SECRET가 없어요'); process.exit(2); }
  ex = new Binance(k, s);
}
const { browser, page } = await openApp();
let code = 0;
try {
  await ex.init();
  if (await ex.hedge()) throw new Error('계좌가 양방향(헤지) 모드예요. 바이낸스 선물 설정에서 단방향(One-way) 모드로 바꿔 주세요');
  const F = await ex.filters(CFG.syms);
  log(`${TAG} ${DAY ? '단타 15분봉' : '스윙 4시간봉'} · ${CFG.syms.length}종목 · 1R ${CFG.riskUsdt} USDT · 레버리지 ${CFG.leverage}배 · 최대 ${CFG.maxPositions}개${DRY ? ' · DRY(주문 안 함)' : ''} · 잔고 ${(await ex.balance()).toFixed(2)} USDT`);
  if (process.env.SIM_FROM) {
    for (let t = +process.env.SIM_FROM; t <= +process.env.SIM_TO; t += IVS * 1000) { process.env.MOCK_END = String(t + 60e3); await runOnce(page, ex, F, st); }
    log('시뮬레이션 끝 · 잔고', (await ex.balance()).toFixed(2));
  } else await runOnce(page, ex, F, st);
} catch (e) { log('오류', e.message); await push('봇 오류', e.message); code = 1; }
finally { saveSt(); await browser.close(); }
process.exit(code);
