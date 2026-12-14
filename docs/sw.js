// 오프라인 티켓 지갑 서비스 워커.
// 범위: 이 파일이 놓인 프로젝트 경로(예: https://사용자.github.io/osaka-trip/) 아래로 자동 한정된다.
// 지갑 화면(tickets.html)과 그 셸 파일만 다룬다. 다른 요청은 respondWith를 호출하지 않아 가로채지 않는다.
// 캐시 이름에 버전을 붙이고 activate에서 예전 캐시를 지워, 업데이트 뒤에도 오래된 파일이 남지 않는다.
// 셸 파일 목록이 바뀌면 아래 SHELL와 tickets.html의 ?v= 값을 함께 바꿔야 한다.
const VERSION = '20261214-1';
const CACHE = `osaka-wallet-shell-${VERSION}`;

const scopeUrl = new URL(self.registration.scope);
const WALLET_URL = new URL('tickets.html', scopeUrl).href;
const WALLET_PATH = scopeUrl.pathname.replace(/\/$/, '') + '/tickets.html';

const SHELL = [
  'tickets.html',
  'tickets.js?v=20261214',
  'guide.js?v=20261208',
  'styles.css?v=20261214',
  'assets/favicon.png',
].map((path) => new URL(path, scopeUrl).href);

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== scopeUrl.origin) return; // 다른 오리진 요청은 건드리지 않는다.

  const isShell = SHELL.includes(request.url)
    || (request.mode === 'navigate' && url.pathname === WALLET_PATH);
  if (!isShell) return; // 지갑 셸이 아닌 요청은 브라우저 기본 동작으로 둔다.

  // 셸은 네트워크 우선으로 가져와서 캐시를 갱신하고, 실패하면(비행기 모드) 캐시로응답한다.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request).then((hit) => hit || caches.match(WALLET_URL))),
  );
});
