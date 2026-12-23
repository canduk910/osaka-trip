import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../docs/sw.js', import.meta.url), 'utf8');
const BASE = 'https://example.test/osaka-trip/';

// 서비스 워커를 가짜 캐시와 네트워크로 돌린다. network(url)은 응답을 돌려주거나 실패한다.
const start = (network, stores = new Map()) => {
  const handlers = {};
  const open = async (name) => {
    if (!stores.has(name)) stores.set(name, new Map());
    const store = stores.get(name);
    return {
      match: async (key) => store.get(key.url ?? key)?.clone(),
      put: async (url, response) => { store.set(url, response); },
      keys: async () => [...store.keys()].map((url) => ({ url })),
      delete: async (key) => store.delete(key.url ?? key),
      addAll: async (requests) => {
        const found = await Promise.all(requests.map((request) => network(request.url)));
        requests.forEach((request, index) => store.set(request.url, found[index]));
      },
    };
  };
  const self = {
    registration: { scope: BASE }, clients: { claim: async () => {} }, skipWaiting: async () => {},
    addEventListener: (name, handler) => { handlers[name] = handler; },
  };
  vm.runInNewContext(source, {
    self, URL, Request, Response, Map, Promise, Error,
    fetch: async (request) => network(request.url ?? request),
    caches: { open, keys: async () => [...stores.keys()], delete: async (key) => stores.delete(key) },
    setTimeout: (run) => setTimeout(run, 20), // 3초 제한을 짧게 줄인다.
  });
  const run = async (name, extra = {}) => {
    const waits = [];
    let answer;
    handlers[name]({ ...extra, waitUntil: (p) => waits.push(p), respondWith: (p) => { answer = p; } });
    return { response: answer && await answer, answered: Boolean(answer), waits };
  };
  const get = (path, from = '', mode = 'no-cors') => run('fetch', {
    request: { method: 'GET', url: BASE + path, referrer: from && BASE + from, mode },
  });
  const photo = (url, destination = 'image') => run('fetch', { request: { method: 'GET', url, referrer: '', mode: 'no-cors', destination } });
  return { stores, run, get, photo };
};
const names = (stores, prefix) => [...stores.keys()].filter((key) => key.startsWith(prefix));
const ok = async (url) => new Response(`new ${url}`);

test('안내 파일을 못 받아도 지갑은 설치된다', async () => {
  const sw = start(async (url) => { if (url.includes('itinerary')) throw new Error('offline'); return ok(url); });
  await Promise.all((await sw.run('install')).waits);
  await Promise.all((await sw.run('message', { data: 'save-guide' })).waits);
  assert.equal(sw.stores.get(names(sw.stores, 'osaka-wallet-shell-')[0]).size, 5);
});
test('새 안내를 다 받기 전에는 예전 안내를 지우지 않는다', async () => {
  const old = () => new Map([['osaka-guide-old', new Map([[`${BASE}itinerary.html`, new Response('old')]])]]);
  const failing = start(async () => { throw new Error('offline'); }, old());
  await Promise.all((await failing.run('message', { data: 'save-guide' })).waits);
  assert.equal(await (await failing.get('itinerary.html?now=1', '', 'navigate')).response.text(), 'old');
  const working = start(ok, old());
  await Promise.all((await working.run('message', { data: 'save-guide' })).waits);
  assert.deepEqual(names(working.stores, 'osaka-guide-').length, 1);
  assert.ok(!working.stores.has('osaka-guide-old'));
});
test('연결이 느리면 안내는 저장본을 보여 주고 지갑은 기존처럼 네트워크를 기다린다', async () => {
  const slow = (url) => new Promise((resolve) => { setTimeout(() => resolve(new Response(`slow ${url}`)), 120); });
  const sw = start(slow, new Map([['osaka-guide-old', new Map([[`${BASE}styles.css`, new Response('saved')]])]]));
  assert.equal(await (await sw.get('styles.css', 'itinerary.html')).response.text(), 'saved');
  assert.match(await (await sw.get('styles.css', 'tickets.html')).response.text(), /^slow/);
});
test('저장본이 없으면 느려도 네트워크 응답을 기다리고, 모르는 파일은 건드리지 않는다', async () => {
  const sw = start(ok);
  assert.match(await (await sw.get('', '', 'navigate')).response.text(), /^new/);
  assert.equal((await sw.get('credits.html', '', 'navigate')).answered, false);
});
test('한 번 본 사진은 연결이 없어도 나오고, 다른 크기로 본 사진도 대신 쓴다', async () => {
  const at = (width, name = 'castle.jpg') => `https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/${name}/${width}px-${name}`;
  let online = true;
  let asked = 0;
  const sw = start(async (url) => { asked += 1; if (!online) throw new Error('offline'); return new Response(`photo ${url}`); });
  const first = await sw.photo(at(960));
  await Promise.all(first.waits);
  online = false;
  assert.equal(await (await sw.photo(at(960))).response.text(), `photo ${at(960)}`);
  assert.equal(asked, 1);
  assert.equal(await (await sw.photo(at(1280))).response.text(), `photo ${at(960)}`);
  await assert.rejects(sw.photo(at(960, 'tower.jpg')));
  assert.equal((await sw.photo(at(960), '')).answered, false);
  assert.equal((await sw.photo('https://example.test/other.jpg')).answered, false);
});
test('사진 서버가 거절하면 같은 사진을 두 번 부르지 않는다', async () => {
  let asked = 0;
  const sw = start(async () => { asked += 1; return new Response('', { status: 429 }); });
  assert.equal((await sw.photo('https://upload.wikimedia.org/960px-busy.jpg')).response.status, 429);
  assert.equal(asked, 1);
});
test('사진은 받다가 끊겨도 그대로 두고, 자리가 모자랄 때만 먼저 넣은 것부터 지우며, 새 버전이 나와도 남는다', async () => {
  const at = (name) => `https://upload.wikimedia.org/960px-${name}.jpg`;
  const saved = new Map(Array.from({ length: 300 }, (_, i) => [at(i), new Response('old')]));
  const sw = start(ok, new Map([['osaka-photos', saved]]));
  await Promise.all((await sw.photo(at('new'))).waits);
  assert.equal(saved.size, 301);
  saved.set = () => { throw new Error('cut'); };
  await Promise.all((await sw.photo(at('cut'))).waits);
  assert.equal(saved.size, 301);
  saved.set = () => { throw Object.assign(new Error('full'), { name: 'QuotaExceededError' }); };
  assert.match(await (await sw.photo(at('late'))).response.text(), /^new/);
  await new Promise((resolve) => { setTimeout(resolve, 5); });
  assert.ok(saved.size === 300 && !saved.has(at(0)) && saved.has(at('new')));
  await Promise.all((await sw.run('activate')).waits);
  assert.ok(sw.stores.has('osaka-photos'));
});
