// 실시간 암호화폐 뉴스: 차트 아래 한 줄 띠 + 눌러서 펼치는 목록
// 소스: cryptocurrency.cv (무료, API 키 없음). 1분마다 새로 받고, 고른 종목 이름이 들어간 기사를 먼저 보여 줌
(() => {
  const SRC = 'https://cryptocurrency.cv/api/news?limit=50';
  const EVERY = 60e3;
  // 영어 기사에서 찾을 이름 (없는 종목은 티커로만 찾음)
  const EN = {BTC:['bitcoin','btc'],ETH:['ethereum','ether','eth'],SOL:['solana','sol'],XRP:['xrp','ripple'],BNB:['bnb','binance coin'],
    DOGE:['dogecoin','doge'],ADA:['cardano','ada'],AVAX:['avalanche','avax'],LINK:['chainlink','link'],SUI:['sui'],TRX:['tron','trx'],
    TON:['toncoin','ton'],DOT:['polkadot','dot'],LTC:['litecoin','ltc'],SHIB:['shiba inu','shib'],PEPE:['pepe'],NEAR:['near protocol','near'],
    APT:['aptos','apt'],ARB:['arbitrum','arb'],OP:['optimism'],UNI:['uniswap','uni'],BCH:['bitcoin cash','bch'],ETC:['ethereum classic','etc']};
  const el = id => document.getElementById(id);
  let items = [], sym = '', open = false, on = true, timer = null, seen = 0, busy = false, failed = false;
  try { on = localStorage.getItem('btcNews') !== '0'; seen = +localStorage.getItem('btcNewsSeen') || 0 } catch (e) {}

  // 지금 고른 종목: app.js 안쪽 변수는 밖에서 안 보이므로 종목 선택 칸에서 읽음 (직접 입력 종목은 입력칸 값)
  const cur = () => { const s = el('sym'), v = s && s.value === 'custom' ? (el('symIn') || {}).value : s && s.value;
    return String(v || 'BTC').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/USDT$/, '') || 'BTC' };
  const words = b => EN[b] || [b.toLowerCase()];
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hits = (a, b) => { const re = new RegExp('(^|[^a-z0-9])(' + words(b).map(esc).join('|') + ')([^a-z0-9]|$)', 'i'); return re.test(a.title) || re.test(a.desc) };
  const ago = t => { const m = Math.max(0, Math.round((Date.now() - t) / 60e3)); return m < 1 ? '방금' : m < 60 ? m + '분 전' : m < 1440 ? Math.floor(m / 60) + '시간 전' : Math.floor(m / 1440) + '일 전' };
  const safeUrl = u => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : '' } catch (e) { return '' } };

  function norm(d) {
    const arr = Array.isArray(d) ? d : (d && (d.articles || d.data || d.results || d.news)) || [];
    return arr.map(a => ({
      title: String(a.title || '').trim(),
      desc: String(a.description || a.summary || '').slice(0, 400),
      url: safeUrl(a.link || a.url || ''),
      src: String(a.source || a.source_name || (a.source_info && a.source_info.name) || ''),
      t: Date.parse(a.pubDate || a.published_at || a.publishedAt || a.date || '') || (a.published_on ? a.published_on * 1000 : 0)
    })).filter(a => a.title && a.url).sort((x, y) => y.t - x.t);
  }

  async function pull() {
    if (!on || busy || document.hidden) return;
    busy = true;
    try {
      const r = await fetch(SRC, { cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (!r.ok) throw 0;
      const n = norm(await r.json());
      if (n.length) { items = n; failed = false } else if (!items.length) failed = true;
    } catch (e) { failed = true }
    busy = false; draw();
  }

  function row(a, fresh) {
    const li = document.createElement('a');
    li.className = 'nw' + (fresh ? ' new' : ''); li.href = a.url; li.target = '_blank'; li.rel = 'noopener noreferrer';
    const m = document.createElement('span'); m.className = 'nm'; m.textContent = (a.t ? ago(a.t) : '') + (a.src ? ' · ' + a.src : '');
    const h = document.createElement('span'); h.className = 'nt'; h.textContent = a.title;
    li.append(m, h); return li;
  }

  function draw() {
    const box = el('news'); if (!box) return;
    box.hidden = !on; if (!on) return;
    const b = cur(), mine = items.filter(a => hits(a, b)), list = (mine.length ? mine : items).slice(0, 15);
    const tag = el('newsTag'), line = el('newsLine'), ul = el('newsList');
    tag.textContent = mine.length ? b + ' 뉴스' : '코인 뉴스';
    line.replaceChildren();
    if (!list.length) { line.textContent = failed ? '뉴스를 불러오지 못했어요. 잠시 뒤 다시 시도해요.' : '뉴스 불러오는 중…'; ul.replaceChildren(); return }
    line.append(row(list[0], list[0].t > seen));
    ul.replaceChildren(...list.map(a => row(a, a.t > seen)));
    if (!mine.length && items.length) { const p = document.createElement('div'); p.className = 'live nx'; p.textContent = b + ' 이름이 들어간 최근 기사가 없어 전체 코인 뉴스를 보여 줘요.'; ul.prepend(p) }
    ul.hidden = !open; el('newsMore').textContent = open ? '접기' : '더보기';
  }

  function toggleOpen() {
    open = !open;
    if (open && items.length) { seen = Math.max(seen, items[0].t); try { localStorage.setItem('btcNewsSeen', seen) } catch (e) {} }
    draw();
  }
  function setOn(v) {
    on = v; const btn = el('newsBtn'); if (btn) btn.setAttribute('aria-pressed', on);
    try { localStorage.setItem('btcNews', on ? '1' : '0') } catch (e) {}
    clearInterval(timer); timer = null;
    if (on) { timer = setInterval(pull, EVERY); pull() }
    draw();
  }

  function init() {
    if (!el('news')) return;
    el('newsMore').addEventListener('click', toggleOpen);
    el('newsTag').addEventListener('click', toggleOpen);
    const btn = el('newsBtn'); if (btn) btn.addEventListener('click', () => setOn(!on));
    // 종목을 바꾸면 그 종목 뉴스로 바로 다시 거름 (받아 둔 기사로 즉시, 새 기사는 다음 갱신 때)
    setInterval(() => { const b = cur(); if (b !== sym) { sym = b; draw() } }, 1000);
    // 앱으로 돌아오면 바로 새로 받기
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pull() });
    setOn(on);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
