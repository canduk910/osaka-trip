import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8');
const window = {};
vm.runInNewContext(read('schedule.js'), { window, location: { search: '' }, URLSearchParams, Date });
const { items } = window.OsakaTrip;
const days = vm.runInNewContext(`(${read('map.js').match(/const DAYS = (\{[\s\S]*?\n {2}\});/)[1]})`);
const ids = (page) => new Set([...read(page).matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
const meters = (a, b) => Math.hypot((a[0] - b[0]) * 111000, (a[1] - b[1]) * 91300);

test('지도의 거점은 그날 일정, 맛집, 쇼핑, 타는 곳으로 이어지고 시각 순서대로다', () => {
  const food = ids('food.html');
  const shopping = ids('shopping.html');
  const rides = ids('transport.html');
  const pages = { eat: food, shop: shopping, move: rides };
  for (const [day, { stops, more }] of Object.entries(days)) {
    const times = Array.from(stops, ([, , , name, kind, id, shop]) => {
      const item = items.find((entry) => entry.id === id);
      assert.equal(item?.day, Number(day), name);
      if (kind === 'eat' || shop) assert.ok(pages[kind].has(shop), `${name} ${shop}`);
      return item.start;
    });
    assert.equal(times.join(' '), times.toSorted().join(' '), `${day}일째`);
    for (const [name, , , kind, ref] of more) if (ref) assert.ok(pages[kind].has(ref), `${name} ${ref}`);
  }
});
test('맛집 화면의 가게는 공항 두 곳과 파크 간식만 빼고 모두 지도에 있다', () => {
  const shops = [...read('food.html').matchAll(/<(?:article|details) class="(?:food-shop|more food-more)[^"]*" id="([^"]+)"/g)].map((m) => m[1]);
  const shown = new Set(Object.values(days).flatMap(({ stops, more }) => [...stops.map((s) => s[6]), ...more.map((m) => m[4])]));
  assert.deepEqual(shops.filter((id) => !shown.has(id)).sort(), ['kamukura', 'onigiri', 'snack']);
});
test('쇼핑 화면의 가게는 가는 곳이 하나로 정해지지 않은 것만 빼고 모두 지도에 있다', () => {
  const shops = [...read('shopping.html').matchAll(/<article class="food-shop[^"]*" id="([^"]+)"/g)].map((m) => m[1]);
  const shown = new Set(Object.values(days).flatMap(({ stops, more }) => [...stops.filter((s) => s[4] === 'shop').map((s) => s[6]), ...more.filter((m) => m[3] === 'shop').map((m) => m[4])]));
  // 루쿠아 이레에 있는 두 곳은 오 파라디와 같은 건물이다
  assert.deepEqual(shops.filter((id) => !shown.has(id)).sort(), ['dartisan', 'hanalangue', 'jscent', 'karl', 'starbucks', 'usj']);
});
test('지도의 길은 끊기지 않고 모든 거점을 지난다', () => {
  for (const [day, { stops, legs }] of Object.entries(days)) {
    legs.slice(1).forEach(([, path], n) => {
      if (legs[n][0] === 'l') return; // 유니버설 안에서 입구로 돌아오는 길은 겹쳐 그리지 않는다
      const gap = meters(legs[n][1].at(-1), path[0]);
      assert.ok(gap < 250, `${day}일째 ${n + 1}번째 길 뒤 ${Math.round(gap)}m`);
    });
    for (const [, lat, lon, name] of stops) assert.ok(legs.some(([, path]) => path.some((p) => meters(p, [lat, lon]) < 250)), `${day}일째 ${name}`);
  }
});
test('지도 파일은 인터넷 없이도 열리게 함께 저장한다', () => {
  for (const file of ['map.js', 'leaflet.js', 'leaflet.css']) assert.ok(read('sw.js').includes(`'${file}'`), file);
});
