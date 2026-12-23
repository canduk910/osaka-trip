import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8');
const P = 'osaka-winter-2027:';
const open = (store, search = '') => {
  const window = new EventTarget();
  const context = vm.createContext({
    window, Date, URLSearchParams, CustomEvent, Map, location: { search },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) },
  });
  for (const file of ['schedule.js', 'checks.js']) vm.runInContext(read(file), context);
  let heard = 0;
  window.addEventListener('osaka:checks', () => { heard += 1; });
  return { checks: window.OsakaChecks, heard: () => heard };
};

test('화면 설정은 이 휴대폰에 남고, 바뀌면 화면에 알린다', () => {
  const store = new Map();
  const phone = open(store);
  assert.equal(phone.checks.pref('drop:d2-donki'), '');
  phone.checks.setPref('drop:d2-donki', '0');
  assert.equal(phone.heard(), 1);
  assert.equal(open(store).checks.pref('drop:d2-donki'), '0');
  phone.checks.setPref('drop:d2-donki', '');
  assert.equal(open(store).checks.pref('drop:d2-donki'), '');
  assert.equal(phone.checks.isDone('d2-donki'), false);
});
test('미리보기와 여행 전에 눌러 본 설정은 이번 방문만 기억한다', () => {
  const store = new Map();
  const preview = open(store, '?now=2027-02-01T13:40').checks;
  preview.setPref('rain:2', '1');
  assert.equal(preview.pref('rain:2'), '1');
  const early = open(store).checks;
  early.setPref('rain:2', '1', false);
  assert.equal(early.pref('rain:2'), '1');
  assert.equal(store.size, 0);
  early.setPref('rain:2', '1');
  assert.equal(store.get(`${P}rain:2`), '1');
});
