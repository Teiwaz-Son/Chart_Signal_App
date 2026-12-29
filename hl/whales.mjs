// 하이퍼리퀴드 고래 지갑 목록 만들기: 공개 순위표에서 계좌가 큰 지갑을 골라 종목별로 큰 포지션과 익절 주문이 있는지 확인하고 JSON으로 저장
// 순위표가 40MB라 폰에서 받기엔 커서 깃허브 Actions가 대신 만들어 둠. 가격·수량은 앱이 볼 때마다 하이퍼리퀴드에서 새로 받으므로 여기엔 '누구를 볼지'만 담음
import fs from 'node:fs';

const OUT = process.argv[2] || 'hl-whales.json';
const TOP = +process.env.TOP || 3000;   // 계좌 크기 상위 몇 명까지 볼지
const PER = 100, MIN = 1e5;             // 종목마다 큰 포지션 100개까지 주문을 확인, 10만 달러 이상만
const MS_PER_WEIGHT = 60;               // 한도(1분 1200)보다 느리게: 1분 1000

const sleep = ms => new Promise(r => setTimeout(r, ms));
let slot = 0;
async function info(body, weight) {
  for (let k = 0; k < 4; k++) {
    const at = Math.max(Date.now(), slot); slot = at + weight * MS_PER_WEIGHT;
    await sleep(at - Date.now());
    try {
      const r = await fetch('https://api.hyperliquid.xyz/info', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) });
      if (r.ok) return await r.json();
      if (r.status === 429) slot = Math.max(slot, Date.now() + 10000 * (k + 1));
    } catch (e) {}
    await sleep(1000 * (k + 1));
  }
  return null;
}
async function each(list, fn) { let i = 0; await Promise.all(Array.from({ length: 8 }, async () => { while (i < list.length) await fn(list[i++]); })); }

const lb = await (await fetch('https://stats-data.hyperliquid.xyz/Mainnet/leaderboard')).json();
const users = lb.leaderboardRows.map(r => ({ a: r.ethAddress, v: +r.accountValue })).filter(x => /^0x[0-9a-f]{40}$/i.test(x.a) && x.v > 0).sort((a, b) => b.v - a.v).slice(0, TOP);
if (users.length < Math.min(TOP, 100)) throw new Error('순위표 형식이 바뀐 것 같음');

const byCoin = {}; let bad = 0;
await each(users, async u => {
  const s = await info({ type: 'clearinghouseState', user: u.a }, 2);
  if (!s || !Array.isArray(s.assetPositions)) { bad++; return; }
  for (const { position: p } of s.assetPositions) if (+p.positionValue >= MIN) (byCoin[p.coin] ||= []).push({ a: u.a, v: Math.round(+p.positionValue), long: +p.szi > 0 });
});
if (bad > users.length * 0.2) throw new Error(`포지션을 못 받은 지갑이 너무 많음: ${bad}/${users.length}`);

for (const c in byCoin) byCoin[c] = byCoin[c].sort((a, b) => b.v - a.v).slice(0, PER);
const need = [...new Set(Object.values(byCoin).flat().map(x => x.a))], orders = {};
let badO = 0;
await each(need, async a => { const o = await info({ type: 'frontendOpenOrders', user: a }, 20); if (Array.isArray(o)) orders[a] = o; else badO++; });
if (badO > need.length * 0.2) throw new Error(`주문을 못 받은 지갑이 너무 많음: ${badO}/${need.length}`);

// 앱(app.js hlIsTp)과 같은 기준: 포지션을 줄이는 방향의 익절(Take Profit) 주문 또는 줄이기 전용 지정가
const isTp = (o, coin, long) => o.coin === coin && o.side === (long ? 'A' : 'B') && (o.isTrigger ? /^Take Profit/.test(o.orderType) : !!o.reduceOnly);
const coins = {};
for (const c in byCoin) {
  const all = byCoin[c].map(x => { const o = orders[x.a] || []; return [x.a, x.v, o.some(q => isTp(q, c, x.long)) ? 1 : 0, o.length]; }); // [지갑, 포지션 달러, 익절 주문 있음, 전체 주문 수]
  coins[c] = [...all.filter(x => x[2]).slice(0, 30), ...all.filter(x => !x[2]).slice(0, 15)].sort((a, b) => b[1] - a[1]);
}
fs.writeFileSync(OUT, JSON.stringify({ t: Date.now(), coins }));
console.log(`지갑 ${users.length}명(실패 ${bad}) · 주문 확인 ${need.length}명(실패 ${badO}) · 종목 ${Object.keys(coins).length}개 · 익절 있는 자리 ${Object.values(coins).flat().filter(x => x[2]).length}개`);
