import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const DEPLOY = 'AKfycb_trial-deployment-0001';
const P = 'osaka-winter-2027:';

// 실제 Code.gs를 가짜 시트 위에서 돌린다.
const startServer = () => {
  const props = {};
  let rows = null;
  const clock = { now: Date.parse('2027-01-20T10:00:00+09:00') };
  class FakeDate extends Date { static now() { return clock.now; } }
  const sheet = {
    getLastRow: () => rows.length,
    getRange: (row, col, count) => ({
      setValues: (values) => { values.forEach((value, i) => { rows[row - 1 + i] = [...value]; }); },
      getValues: () => rows.slice(row - 1, row - 1 + count).map((value) => [...value]),
    }),
  };
  const book = { getId: () => 'sheet-1', getSheetByName: () => (rows ? sheet : null), insertSheet: () => { rows = []; return sheet; } };
  let web = false;
  let uuid = 0;
  const context = vm.createContext({
    Date: FakeDate, console: { log() {} },
    Utilities: { getUuid: () => String(uuid += 1).padStart(32, 'a') },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
    SpreadsheetApp: { flush() {}, getActiveSpreadsheet: () => { if (web) throw new Error('웹 앱에서는 쓸 수 없음'); return book; }, openById: (id) => { assert.equal(id, 'sheet-1'); return book; } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ setMimeType: () => text }) },
  });
  vm.runInContext(read('apps-script/Code.gs'), context);
  const setup = () => { web = false; vm.runInContext('setup()', context); web = true; return props.FAMILY_KEY; };
  return {
    clock, setup, rows: () => rows,
    post: (body) => JSON.parse(context.doPost({ postData: { contents: typeof body === 'string' ? body : JSON.stringify(body) } })),
  };
};

const startPhone = (server, clock = server.clock) => {
  const store = new Map();
  const net = { up: true, during: null, calls: 0 };
  class FakeDate extends Date { static now() { return clock.now; } }
  const window = new EventTarget();
  const document = Object.assign(new EventTarget(), { hidden: false, querySelector: () => null });
  const context = vm.createContext({
    window, document, Date: FakeDate, URLSearchParams, CustomEvent, AbortController, Map, location: { search: '' },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    setTimeout: () => 0, clearTimeout() {}, // 시간에 맡기지 않고 테스트가 직접 sync()를 부른다.
    fetch: async (url, options) => {
      net.calls += 1;
      if (!net.up) throw new TypeError('offline');
      assert.equal(url, `https://script.google.com/macros/s/${DEPLOY}/exec`);
      const answer = server.post(options.body);
      net.during?.();
      return { json: async () => answer };
    },
  });
  const boot = () => { for (const file of ['schedule.js', 'checks.js', 'sync.js']) vm.runInContext(read(`docs/${file}`), context); };
  boot();
  return { store, net, get checks() { return window.OsakaChecks; }, get sync() { return window.OsakaSync; } };
};
const family = async (count = 2) => {
  const server = startServer();
  const code = `${DEPLOY}.${server.setup()}`;
  const phones = Array.from({ length: count }, () => startPhone(server));
  for (const phone of phones) { assert.equal(phone.sync.connect(code), true); await phone.sync.sync(); }
  return { server, code, phones };
};

test('한 휴대폰의 체크와 해제가 다른 휴대폰에 보인다', async () => {
  const { server, phones: [a, b] } = await family();
  a.checks.setDone('cafe', true); await a.sync.sync(); await b.sync.sync();
  assert.equal(b.checks.isDone('cafe'), true);
  server.clock.now += 1000;
  b.checks.setDone('cafe', false); await b.sync.sync(); await a.sync.sync();
  assert.equal(a.checks.isDone('cafe'), false);
});
test('나베야 예약이 안 됐다는 표시도 다른 휴대폰에 보인다', async () => {
  const { phones: [a, b] } = await family();
  a.checks.setDone('nabeya-unbooked', true);
  await a.sync.sync();
  await b.sync.sync();
  assert.equal(b.checks.isDone('nabeya-unbooked'), true);
});
test('오프라인 체크는 남아 있다가 연결되면 보내고, 나중에 누른 쪽이 이긴다', async () => {
  const { server, phones: [a, b] } = await family();
  a.net.up = false;
  a.checks.setDone('usj', true); a.checks.setDone('d1-lunch', true); await a.sync.sync();
  assert.equal(a.checks.isDone('usj'), true);
  assert.equal(a.sync.status().waiting, 2);
  assert.equal(a.sync.describe(), '연결되면 가족에게 보낼게요');
  server.clock.now += 5000;
  b.checks.setDone('usj', true); b.checks.setDone('usj', false); await b.sync.sync();
  a.net.up = true; await a.sync.sync(); await b.sync.sync();
  assert.equal(a.checks.isDone('usj'), false);
  assert.equal(b.checks.isDone('d1-lunch'), true);
  assert.equal(a.sync.status().waiting, 0);
});
test('예전 체크는 완료만 올리고 가족의 완료를 지우지 않는다', async () => {
  const server = startServer();
  const code = `${DEPLOY}.${server.setup()}`;
  const [a, b] = [startPhone(server), startPhone(server)];
  a.store.set(`${P}check:cafe`, 'false'); a.store.set(`${P}check:airport`, 'true');
  b.store.set(`${P}check:cafe`, 'true');
  for (const phone of [a, b, a]) { phone.sync.connect(code); await phone.sync.sync(); }
  for (const phone of [a, b]) assert.deepEqual(['cafe', 'airport'].map(phone.checks.isDone), [true, true]);
});
test('응답을 기다리는 사이 다시 누른 체크를 잃지 않는다', async () => {
  const { server, phones: [a, b] } = await family();
  a.checks.setDone('cafe', true);
  a.net.during = () => { a.net.during = null; server.clock.now += 10; a.checks.setDone('cafe', false); };
  await a.sync.sync();
  assert.equal(a.checks.isDone('cafe'), false);
  await a.sync.sync(); await b.sync.sync();
  assert.equal(b.checks.isDone('cafe'), false);
});
test('시계가 빠르거나 느린 휴대폰도 함께 쓸 수 있다', async () => {
  const server = startServer();
  const code = `${DEPLOY}.${server.setup()}`;
  const fast = startPhone(server, { now: server.clock.now + 3600000 });
  const slow = startPhone(server, { now: server.clock.now - 3600000 });
  for (const phone of [fast, slow]) { phone.sync.connect(code); await phone.sync.sync(); }
  fast.checks.setDone('cafe', true); await fast.sync.sync(); await slow.sync.sync();
  server.clock.now += 1000;
  slow.checks.setDone('cafe', false); await slow.sync.sync(); await fast.sync.sync();
  assert.equal(fast.checks.isDone('cafe'), false);
  assert.equal(fast.sync.status().waiting, 0);
});
test('암호가 바뀌면 멈추고 체크는 남으며, 새 링크로 이어진다', async () => {
  const { server, phones: [a] } = await family(1);
  const key = server.setup();
  a.checks.setDone('cafe', true); await a.sync.sync();
  assert.equal(a.sync.status().problem, 'bad-key');
  assert.equal(a.checks.isDone('cafe'), true);
  a.sync.connect(`${DEPLOY}.${key}`); await a.sync.sync();
  assert.equal(a.sync.status().problem, null);
  assert.deepEqual(server.rows()[1].slice(0, 2), ['cafe', true]);
});
test('연결하지 않으면 아무것도 보내지 않고, 잘못된 링크는 거절한다', async () => {
  const phone = startPhone(startServer());
  phone.checks.setDone('cafe', true); await phone.sync.sync();
  for (const bad of [null, '', 'x.y', `${DEPLOY}.short`, `../evil/path-long-enough-x.${'a'.repeat(64)}`]) assert.equal(phone.sync.connect(bad), false);
  assert.equal(phone.net.calls, 0);
});
test('해제하면 체크는 남고 더 보내지 않는다', async () => {
  const { phones: [a] } = await family(1);
  a.checks.setDone('cafe', true); await a.sync.sync();
  const { calls } = a.net;
  a.sync.disconnect(); await a.sync.sync();
  assert.equal(a.net.calls, calls);
  assert.equal(a.checks.isDone('cafe'), true);
  assert.ok(![...a.store.keys()].some((k) => k.includes('family') || k.includes('synced')));
});
test('스크립트는 암호와 형식을 확인한다', () => {
  const server = startServer();
  assert.equal(server.post({ key: null }).error, 'bad-key');
  const key = server.setup();
  const send = (change) => server.post({ key, changes: [change] });
  assert.equal(server.post({ key: 'wrong' }).items, undefined);
  assert.equal(server.post('{').error, 'bad-request');
  for (const bad of [null, { id: '=A1', done: true, at: 1 }, { id: 'cafe', done: 'yes', at: 1 }, { id: 'cafe', done: true, at: -1 }, { id: 'cafe', done: true, at: 1.5 }]) {
    assert.equal(send(bad).error, 'bad-request');
  }
  for (let i = 0; i < 200; i += 1) assert.equal(send({ id: `a${i}`, done: true, at: 1 }).ok, true);
  assert.equal(send({ id: 'one-more', done: true, at: 1 }).error, 'too-many');
});
test('저장소에 배포 주소나 암호가 없다', () => {
  for (const file of ['apps-script/Code.gs', 'docs/family.html', 'docs/family.js', 'docs/sync.js']) {
    assert.doesNotMatch(read(file), /macros\/s\/[\w-]{20,}|[a-f0-9]{64}/, file);
  }
});
