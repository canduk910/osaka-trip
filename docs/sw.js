// 오프라인 티켓 지갑과 안내 페이지 서비스 워커.
// 지갑과 안내는 캐시를 따로 쓴다. 안내 저장이 실패하거나 느려도 지갑 준비에는 영향이 없어야 한다.
// 범위: 이 파일이 놓인 경로(지금은 https://osaka-trip.aiap.co.kr/) 아래로 자동 한정된다.
// 지갑 셸(SHELL_FILES), 안내 파일(GUIDE_FILES), 위키미디어 사진만 다룬다. 다른 요청은 respondWith를 호출하지 않아 가로채지 않는다.
// 캐시 이름은 'osaka-wallet-shell-' 접두사 + 버전이다. activate에서는 이 접두사가 붙은 예전 캐시만 지워서
// 같은 오리진의 다른 캐시(무관한 캐시 저장소)는 절대 삭제하지 않는다.
// 셸 파일은 경로(pathname) 기준으로 판별해서, HTML의 ?v= 쿼리가 바뀌어도 새 JS/CSS도 오프라인에서 동작한다.
const VERSION = '20261226-1';
const CACHE_PREFIX = 'osaka-wallet-shell-';
const CACHE = `${CACHE_PREFIX}${VERSION}`;

const scopeUrl = new URL(self.registration.scope);
const scopePath = scopeUrl.pathname.replace(/\/$/, '');
const WALLET_URL = new URL('tickets.html', scopeUrl).href;
const WALLET_PATH = `${scopePath}/tickets.html`;

// 쿼리와 무관하게 같은 경로면 셸 파일로 본다.
const SHELL_FILES = ['tickets.html', 'tickets.js', 'guide.js', 'styles.css', 'assets/favicon.png'];
// 경로(pathname) -> 정규(쿼리 없는) URL. 캐시는 정규 URL 하나만 유지한다.
const SHELL_PATHS = new Map(SHELL_FILES.map((file) => [`${scopePath}/${file}`, new URL(file, scopeUrl).href]));
const SHELL_URLS = SHELL_FILES.map((file) => new URL(file, scopeUrl).href);

// 안내 페이지. 설치를 기다리게 하지 않고, 페이지가 'save-guide' 메시지를 보내면 저장한다.
const GUIDE_PREFIX = 'osaka-guide-';
const GUIDE_CACHE = `${GUIDE_PREFIX}${VERSION}`;
const GUIDE_TIMEOUT_MS = 3000;
const GUIDE_FILES = [
  'index.html', 'itinerary.html', 'places.html', 'food.html', 'shopping.html', 'transport.html', 'checklist.html', 'characters.html', 'family.html', 'say.html',
  'styles.css', 'guide.js', 'schedule.js', 'checks.js', 'today.js', 'sync.js', 'family.js', 'characters.js', 'model.js', 'map.js', 'leaflet.js', 'leaflet.css', 'castle.js', 'say.js', 'finder.js', 'assets/favicon.png',
];
const GUIDE_PATHS = new Map(GUIDE_FILES.map((file) => [`${scopePath}/${file}`, new URL(file, scopeUrl).href]));
GUIDE_PATHS.set(`${scopePath}/`, new URL('index.html', scopeUrl).href);

const saveGuide = async () => {
  const cache = await caches.open(GUIDE_CACHE);
  await Promise.all(GUIDE_FILES.map(async (file) => {
    const url = new URL(file, scopeUrl).href;
    if (await cache.match(url)) return;
    const response = await fetch(new Request(url, { cache: 'reload' }));
    if (!response.ok) throw new Error(`${file} ${response.status}`);
    await cache.put(url, response);
  }));
  // 새 버전을 모두 받은 뒤에만 예전 안내 캐시를 지운다.
  const keys = await caches.keys();
  await Promise.all(keys
    .filter((key) => key.startsWith(GUIDE_PREFIX) && key !== GUIDE_CACHE)
    .map((key) => caches.delete(key)));
};

// 이번 버전에서 먼저 찾고, 아직 못 받았으면 예전 버전에서 찾는다.
const findGuide = async (url) => {
  const hit = await (await caches.open(GUIDE_CACHE)).match(url);
  if (hit) return hit;
  for (const key of await caches.keys()) {
    if (!key.startsWith(GUIDE_PREFIX)) continue;
    const old = await (await caches.open(key)).match(url);
    if (old) return old;
  }
  return undefined;
};

// 첫 방문에는 알림이 두 번 온다. 저장하는 동안 온 것은 같은 저장을 함께 기다린다.
let saving = null;
self.addEventListener('message', (event) => {
  if (event.data !== 'save-guide') return;
  saving ??= saveGuide().catch(() => {}).finally(() => { saving = null; });
  event.waitUntil(saving);
});

// 네트워크를 먼저 쓰되, 3초 안에 답이 없거나 실패하면 저장본을 보여 준다.
const respondGuide = (event, guideUrl, shellUrl) => {
  const network = fetch(event.request);
  const store = network.then(async (response) => {
    if (!response.ok) return;
    const copies = [[GUIDE_CACHE, guideUrl]];
    if (shellUrl) copies.push([CACHE, shellUrl]); // 함께 쓰는 파일은 지갑 캐시도 기존처럼 갱신한다.
    await Promise.all(copies.map(([name, url]) => {
      const copy = response.clone();
      return caches.open(name).then((cache) => cache.put(url, copy));
    }));
  });
  event.waitUntil(store.catch(() => {}));
  const timeout = new Promise((resolve) => { setTimeout(resolve, GUIDE_TIMEOUT_MS); });
  event.respondWith(
    Promise.race([network, timeout])
      .then(async (response) => response || (await findGuide(guideUrl)) || network)
      .catch(async () => (await findGuide(guideUrl)) || Response.error()),
  );
};

// 한 번 본 사진은 남겨 두고 다음부터 그것을 보여 준다. 지하철처럼 연결이 약한 곳에서도 사진이 나온다.
// 사진은 주소가 같으면 바뀌지 않으므로 버전과 상관없이 둔다. 저장할 자리가 모자랄 때만 먼저 넣은 것부터 지운다.
const PHOTO_CACHE = 'osaka-photos';
const PHOTO_ORIGIN = 'https://upload.wikimedia.org';

const respondPhoto = async (event) => {
  const { url } = event.request;
  const cache = await caches.open(PHOTO_CACHE).catch(() => null);
  const saved = await cache?.match(url, { ignoreVary: true }).catch(() => null);
  if (saved) return saved;
  // cors로 받아야 성공했는지 알 수 있고, 저장 공간도 실제 크기만큼만 쓴다. 답이 아예 없을 때만 원래 요청을 보낸다.
  const response = await fetch(url, { mode: 'cors', credentials: 'omit' }).catch(() => null);
  if (!response?.ok) {
    // 같은 사진을 다른 크기로 본 적이 있으면 그것을 보여 준다.
    const file = url.split('/').pop().replace(/^\d+px-/, '');
    const other = (await cache?.keys().catch(() => []) ?? []).find((key) => key.url.endsWith(`-${file}`));
    return (other && await cache.match(other, { ignoreVary: true })) || response || fetch(event.request);
  }
  if (cache) {
    const copy = response.clone();
    event.waitUntil(cache.put(url, copy)
      .catch(async (error) => { if (error.name === 'QuotaExceededError') await cache.delete((await cache.keys())[0]); }) // 받다가 끊긴 것은 지우지 않는다.
      .catch(() => {}));
  }
  return response;
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    // addAll은 원자적이라 셸 파일 하나라도 실패하면 캐시를 만들지 않는다.
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL_URLS.map((url) => new Request(url, { cache: 'reload' }))))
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
  if (url.origin === PHOTO_ORIGIN && request.destination === 'image') {
    event.respondWith(respondPhoto(event));
    return;
  }
  if (url.origin !== scopeUrl.origin) return; // 다른 오리진 요청은 건드리지 않는다.

  // 지갑이 요청한 공용 파일(또는 요청한 페이지를 알 수 없는 것)은 아래 지갑 방식으로 처리한다.
  const guideUrl = GUIDE_PATHS.get(url.pathname);
  const shellUrl = SHELL_PATHS.get(url.pathname);
  const fromWallet = !request.referrer || new URL(request.referrer).pathname === WALLET_PATH;
  if (guideUrl && (!shellUrl || !fromWallet)) {
    respondGuide(event, guideUrl, shellUrl);
    return;
  }

  const isWalletNavigation = request.mode === 'navigate' && url.pathname === WALLET_PATH;
  const isShellAsset = SHELL_PATHS.has(url.pathname);
  if (!isWalletNavigation && !isShellAsset) return; // 지갑 셸이 아닌 요청은 브라우저 기본 동작으로 둔다.

  // 셸은 네트워크 우선으로 가져온다. 성공하면 정규 URL로 캐시를 waitUntil 안에서 갱신한다.
  // 새 ?v=로 가져온 응답이 같은 경로의 예전 캐시를 덮어쓰게 된다.
  // 실패하면(비행기 모드) 지갑 캐시 안에서만 찾는다. 내비게이션에는 지갑 HTML만, 셸 파일에는 해당
  // 정규 경로의 캐시만 돌려주고, 없으면 Response.error()로 실패시키며 절대 HTML을 대신 보내지 않는다.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.ok && isShellAsset) {
          const copy = response.clone();
          const canonical = SHELL_PATHS.get(url.pathname);
          event.waitUntil(caches.open(CACHE).then((cache) => cache.put(canonical, copy)));
        }
        return response;
      })
      .catch(() => {
        const canonical = isWalletNavigation ? WALLET_URL : SHELL_PATHS.get(url.pathname);
        return caches.open(CACHE)
          .then((cache) => cache.match(canonical))
          .then((hit) => hit || Response.error());
      }),
  );
});
