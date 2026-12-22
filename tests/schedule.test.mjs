import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const docs = new URL('../docs/', import.meta.url);
const read = (name) => readFileSync(new URL(name, docs), 'utf8');
export const load = (search = '') => {
  const window = {};
  vm.runInNewContext(read('schedule.js'), { window, location: { search }, URLSearchParams, Date });
  return window.OsakaTrip;
};
const trip = load();
const at = (text) => Date.parse(`${text}:00+09:00`);
const state = (text, done = []) => trip.stateAt(at(text), (id) => done.includes(id));

test('일정 한가운데에서는 지금과 다음을 보여 준다', () => {
  const s = state('2027-02-01T13:40');
  assert.equal(s.phase, 'during');
  assert.equal(s.day, 2);
  assert.equal(s.current.id, 'd2-harukas');
  assert.equal(s.next.id, 'd2-shinsekai');
  assert.equal(s.total, 7);
  assert.equal(s.missed.length, 3);
});
test('지금 일정을 일찍 끝내면 다음만 남는다', () => {
  const s = state('2027-02-01T13:40', ['d2-harukas']);
  assert.equal(s.current, null);
  assert.equal(s.next.id, 'd2-shinsekai');
  assert.equal(s.done, 1);
});
test('끝나는 순간 다음 일정으로 넘어간다', () => {
  assert.equal(state('2027-02-01T14:59').current.id, 'd2-harukas');
  assert.equal(state('2027-02-01T15:00').current.id, 'd2-shinsekai');
});
test('일정 사이 빈 시간에는 다음만 보여 준다', () => {
  const s = state('2027-01-31T11:00');
  assert.equal(s.current, null);
  assert.equal(s.next.id, 'd1-rapit');
});
test('끝 시각이 없으면 다음 필수 일정까지 이어진다', () => {
  assert.equal(state('2027-01-31T08:30').current.id, 'd1-lucua-ticket');
  assert.equal(state('2027-02-02T15:50').current.id, 'd3-nintendo-gate');
  assert.equal(state('2027-02-02T22:00').current.id, 'd3-citywalk');
});
test('자정과 여행 처음·끝 경계', () => {
  assert.equal(state('2027-01-30T23:59').phase, 'before');
  assert.equal(state('2027-01-31T00:00').next.id, 'd1-airport');
  assert.equal(state('2027-01-31T23:59').day, 1);
  assert.equal(state('2027-02-01T00:00').day, 2);
  assert.equal(state('2027-02-03T23:59').phase, 'during');
  assert.equal(state('2027-02-04T00:00').phase, 'after');
});
test('마지막 일정에서는 내일 첫 일정을 알려 준다', () => {
  const s = state('2027-01-31T20:00');
  assert.equal(s.current.id, 'd1-rest');
  assert.equal(s.next.id, 'd2-tanimachi');
  assert.equal(s.nextIsTomorrow, true);
});
test('마지막 날을 다 마치면 지금도 다음도 없다', () => {
  const s = state('2027-02-03T18:20', trip.items.map((i) => i.id));
  assert.equal(s.current, null);
  assert.equal(s.next, null);
  assert.equal(s.done, s.total);
});
test('선택 일정은 개수에서 빠지고, 대안은 원래 일정을 대신한다', () => {
  const s = state('2027-02-03T11:00', ['d4-sumiyoshi']);
  assert.equal(s.total, 5);
  assert.equal(s.done, 1);
  assert.equal(s.current, null);
});
test('미리보기 시각은 올바른 형식만 받는다', () => {
  const p = load('?now=2027-02-01T13:40');
  assert.equal(p.preview, true);
  assert.ok(Math.abs(p.now() - at('2027-02-01T13:40')) < 1000);
  for (const bad of ['?now=', '?now=abc', '?now=2027-02-31T10', '?now=2027-13-01T10:00']) assert.equal(load(bad).preview, false);
});
test('준비 항목은 기한이 가까운 미완료 순서로 나온다', () => {
  assert.deepEqual([...trip.pendingPrep((id) => id === 'cafe')].slice(0, 2).map((p) => p.id), ['usj', 'day2-hours']);
});

const html = read('itinerary.html');
test('상세 일정 HTML과 데이터가 같다', () => {
  const found = [];
  for (const [, day, body] of html.matchAll(/<article class="itinerary" id="day-(\d)"([\s\S]*?)<\/article>/g)) {
    const list = body.match(/<ol class="day-list">([\s\S]*?)<\/ol>/)[1];
    for (const li of list.split(/\n\s*(?=<li)/).slice(1)) {
      const id = li.match(/^<li id="([^"]+)"/)?.[1];
      const item = trip.items.find((i) => i.id === id);
      assert.ok(item, `데이터에 없는 항목: ${li.slice(0, 90)}`);
      assert.equal(item.day, Number(day), id);
      const time = li.match(/<span class="time">([^<]+)</)[1];
      assert.equal(item.time, time, id);
      const first = time.match(/^\d\d:\d\d/)?.[0];
      if (first) assert.equal(item.start, first, id);
      const end = time.match(/~(\d\d:\d\d)$/)?.[1];
      if (end) assert.equal(item.end, end, id);
      const map = li.match(/class="map-link" href="([^"]+)"/)?.[1].replaceAll('&amp;', '&');
      assert.ok(map, `지도 링크 없음: ${id}`);
      assert.equal(item.mapUrl, map, id);
      const routes = [...li.matchAll(/<li><a href="([^"]+)"><span>([^<]+)<\/span> ([^<]+) 경로<\/a>/g)].map((m) => [m[2], m[3], m[1].replaceAll('&amp;', '&')]);
      assert.deepEqual(routes, [...(item.routes ?? [])].map((r) => [r.how, r.label, r.url]), id);
      found.push(id);
    }
  }
  assert.deepEqual(found, [...trip.items].map((i) => i.id));
});
test('준비 목록과 홈의 항목이 데이터와 같다', () => {
  const ids = [...trip.prep].map((p) => p.id);
  assert.deepEqual([...read('checklist.html').matchAll(/type="checkbox" id="([^"]+)"/g)].map((m) => m[1]), ids);
  assert.deepEqual(read('index.html').match(/data-check-ids="([^"]+)"/)[1].split(' ').sort(), [...ids].sort());
});
test('모든 페이지가 같은 캐시 버전을 쓴다', () => {
  const pages = ['index', 'itinerary', 'transport', 'checklist', 'characters', 'credits', 'tickets', 'family'];
  const versions = new Set(pages.flatMap((p) => [...read(`${p}.html`).matchAll(/\?v=([\w-]+)/g)].map((m) => m[1])));
  assert.equal(versions.size, 1);
});
