// 앱 껍데기만 저장해 두고, 시세(바이낸스)는 항상 인터넷에서 새로 받음
const CACHE = 'chart-v217';
const SHELL = ['./', 'index.html', 'ta.js?v=10', 'taopt.js?v=1', 'app.js?v=187', 'econ.js?v=1', 'manifest.webmanifest', 'vendor/pretendard/pretendard.css', 'vendor/lightweight-charts-4.1.3.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return; // 시세·글꼴은 건드리지 않음
  // 모두 새 버전 우선, 인터넷이 없을 때만 저장본 사용
  // 브라우저 HTTP 캐시를 건너뛰고 항상 서버에 새 버전이 있는지 확인
  e.respondWith(fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(r => {
    if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); }
    return r;
  }).catch(() => caches.match(req).then(r => r || (req.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});

// 알람 알림을 누르면 앱 창을 열고 그 종목·모드의 차트로
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const g = e.notification.data || {}, sym = /^[A-Z0-9]+USDT$/.test(g.sym || '') ? g.sym : '';
  const url = sym ? `./?s=${sym}&m=${g.day ? 'day' : 'swing'}` : './';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs[0];
    if (!c) return self.clients.openWindow(url);
    if (sym) c.postMessage({ type: 'alarmGo', sym, day: !!g.day });
    return c.focus();
  }));
});
