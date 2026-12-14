// 오프라인 티켓 지갑 서비스 워커.
// 범위: 이 파일이 놓인 프로젝트 경로(예: https://사용자.github.io/osaka-trip/) 아래로 자동 한정된다.
// 지갑 화면(tickets.html)과 그 셸 파일만 다룬다. 다른 요청은 respondWith를 호출하지 않아 가로채지 않는다.
// 캐시 이름은 'osaka-wallet-shell-' 접두사 + 버전이다. activate에서는 이 접두사가 붙은 예전 캐시만 지워서
// 같은 오리진의 다른 캐시(무관한 캐시 저장소)는 절대 삭제하지 않는다.
// 셸 파일 목록이 바뀌면 아래 SHELL와 tickets.html의 ?v= 값을 함께 바꿔야 한다.
const VERSION = '20261214-1';
const CACHE_PREFIX = 'osaka-wallet-shell-';
const CACHE = `${CACHE_PREFIX}${VERSION}`;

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
      // 지갑 캐시 접두사가 붙은 것만 지운다. 다른 이름의 캐시는 그대로 둔다.
      .then((keys) => Promise.all(
        keys
          .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== scopeUrl.origin) return; // 다른 오리진 요청은 건드리지 않는다.

  const isWalletNavigation = request.mode === 'navigate' && url.pathname === WALLET_PATH;
  const isShellAsset = SHELL.includes(request.url);
  if (!isWalletNavigation && !isShellAsset) return; // 지갑 셸이 아닌 요청은 브라우저 기본 동작으로 둔다.

  // 셸은 네트워크 우선으로 가져온다. 성공하면 캐시를 waitUntil로 갱신한다.
  // 실패하면(비행기 모드) 지갑 내비게이션에는 지갑 HTML만, 셸 파일에는 해당 파일의 캐시만 돌려준다.
  // 셸 파일 캐시가 없으면 Response.error()로 실패시키며, 절대 HTML을 대신 보내지 않는다.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && isShellAsset) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
        }
        return response;
      })
      .catch(() => {
        if (isWalletNavigation) {
          return caches.match(WALLET_URL).then((hit) => hit || Response.error());
        }
        return caches.match(request).then((hit) => hit || Response.error());
      }),
  );
});
