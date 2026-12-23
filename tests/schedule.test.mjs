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
const state = (text, done = [], dropped = []) => trip.stateAt(at(text), (id) => done.includes(id), (id) => dropped.includes(id));
const find = (id) => trip.items.find((item) => item.id === id);
const EVE = at('2027-01-30T21:00'); // 전날 밤에 '비 오는 날'을 누르면 모든 일정이 바뀐다.

test('일정 한가운데에서는 지금과 다음을 보여 준다', () => {
  const s = state('2027-02-01T13:40');
  assert.equal(s.phase, 'during');
  assert.equal(s.day, 2);
  assert.equal(s.current.id, 'd2-harukas');
  assert.equal(s.next.id, 'd2-donki');
  assert.equal(s.total, 8);
  assert.equal(s.missed.length, 3);
});
test('지금 일정을 일찍 끝내면 다음만 남는다', () => {
  const s = state('2027-02-01T13:40', ['d2-harukas']);
  assert.equal(s.current, null);
  assert.equal(s.next.id, 'd2-donki');
  assert.equal(s.done, 1);
});
test('끝나는 순간 다음 일정으로 넘어간다', () => {
  assert.equal(state('2027-02-01T14:59').current.id, 'd2-harukas');
  assert.equal(state('2027-02-01T15:00').current.id, 'd2-donki');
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
  assert.equal(s.total, 8);
  assert.equal(s.done, 2);
  assert.equal(s.current, null);
  assert.equal(s.next.id, 'd4-lunch');
});
test('스미요시를 다녀오면 신사와 덴덴타운 두 일정이 끝난 것이 된다', () => {
  assert.deepEqual([...find('d4-sumiyoshi').insteadOf], ['d4-yasaka', 'd4-denden']);
  const open = (done) => [...state('2027-02-03T09:00', done).open].map((item) => item.id);
  assert.deepEqual(open([]).filter((id) => !open(['d4-sumiyoshi']).includes(id)), ['d4-yasaka', 'd4-denden']);
});
test('뺀 일정은 개수와 지금·다음에서 빠지고, 되돌리면 그대로다', () => {
  const before = state('2027-02-01T14:20');
  const s = state('2027-02-01T14:20', [], ['d2-donki']);
  assert.equal(before.next.id, 'd2-donki');
  assert.equal(s.next.id, 'd2-shinsekai');
  assert.equal(s.total, before.total - 1);
  assert.equal(state('2027-02-01T15:30', [], ['d2-donki']).current, null);
  assert.equal(state('2027-02-01T16:00', [], ['d2-donki']).missed.some((item) => item.id === 'd2-donki'), false);
});
test('빼면 실제로 머무는 시간만큼 벌고, 그곳으로 가는 이동도 함께 빠진다', () => {
  const plan = (id, text) => {
    const { ids, savedMs } = trip.dropPlan(find(id), at(text));
    return [[...ids], savedMs / 60000];
  };
  assert.deepEqual(plan('d2-donki', '2027-02-01T14:00'), [['d2-donki'], 35]);
  assert.deepEqual(plan('d2-harukas', '2027-02-01T14:20'), [['d2-harukas'], 40]);
  assert.deepEqual(plan('d4-parks', '2027-02-03T12:00'), [['d4-parks'], 80]);
  assert.deepEqual(plan('d1-lucua', '2027-01-31T13:30'), [['d1-umeda', 'd1-lucua'], 110]);
  assert.deepEqual(plan('d1-lucua', '2027-01-31T14:40'), [['d1-lucua'], 70]);
  assert.deepEqual([...trip.dropGroup('d1-umeda')], ['d1-lucua', 'd1-umeda']);
});
test('빼는 순서가 있는 일정에는 끝 시각이 있고, 예약과 열차에는 없다', () => {
  for (const item of trip.items.filter((i) => i.drop)) assert.ok(item.start && item.end && !item.leave, item.id);
  for (const id of ['d1-flight', 'd1-rapit', 'd2-nabeya', 'd3-nintendo-gate', 'd3-mariokart', 'd3-yoshi', 'd4-rapit', 'd4-flight']) assert.equal(find(id).drop, undefined, id);
});
test('나설 시각은 두 시간 안에서 가장 가까운 것만 나오고, 지나면 사라진다', () => {
  assert.equal(find('d2-nabeya').leaveMs, at('2027-02-01T17:45'));
  const leave = (text, ...rest) => state(text, ...rest).leave?.id ?? null;
  assert.equal(leave('2027-02-01T15:44'), null);
  assert.equal(leave('2027-02-01T15:45'), 'd2-nabeya');
  assert.equal(leave('2027-02-01T17:44'), 'd2-nabeya');
  assert.equal(leave('2027-02-01T17:45'), null);
  assert.equal(leave('2027-02-01T17:20', ['d2-nabeya']), null);
  assert.equal(leave('2027-02-03T15:30'), 'd4-flight');
  assert.equal(leave('2027-02-03T14:40'), 'd4-rapit');
});
test('비 오는 날에는 제목·설명·지도·경로가 바뀌고, 경로가 없으면 원래 경로를 보이지 않는다', () => {
  const castle = find('d2-castle');
  const potter = { ...find('d3-potter'), routes: castle.rain.routes };
  assert.equal(trip.shown(castle, 0), castle);
  assert.equal(trip.shown(find('d2-donki'), EVE), find('d2-donki'));
  const rainy = trip.shown(castle, EVE);
  assert.deepEqual([rainy.id, rainy.time, rainy.title, rainy.mapUrl], ['d2-castle', castle.time, castle.rain.title, castle.rain.mapUrl]);
  assert.equal(rainy.routes, castle.rain.routes);
  assert.equal(trip.shown(potter, EVE).routes, undefined);
});

// 2026-12-23 05:00 발표를 줄이고 날짜를 여행 날로 옮긴 것. 배열 순서는 실제와 같다.
const forecast = [
  { timeSeries: [
    { timeDefines: ['2027-02-01T05:00:00+09:00', '2027-02-02T00:00:00+09:00'], areas: [{ area: { name: '大阪府' }, weatherCodes: ['112', '102'] }] },
    { timeDefines: ['2027-02-01T06:00:00+09:00', '2027-02-01T12:00:00+09:00', '2027-02-01T18:00:00+09:00', '2027-02-02T00:00:00+09:00', '2027-02-02T06:00:00+09:00'], areas: [{ area: { name: '大阪府' }, pops: ['80', '10', '60', '90', '0'] }] },
    { timeDefines: ['2027-02-01T09:00:00+09:00', '2027-02-01T00:00:00+09:00', '2027-02-02T00:00:00+09:00', '2027-02-02T09:00:00+09:00'], areas: [{ area: { name: '大阪' }, temps: ['8', '3', '1', '11'] }] },
  ] },
  { timeSeries: [
    { timeDefines: ['2027-02-01T00:00:00+09:00', '2027-02-03T00:00:00+09:00'], areas: [{ area: { name: '大阪府' }, pops: ['', '50'] }] },
    { timeDefines: ['2027-02-01T00:00:00+09:00', '2027-02-02T00:00:00+09:00', '2027-02-03T00:00:00+09:00'], areas: [{ area: { name: '大阪' }, tempsMin: ['', '', '2'], tempsMax: ['', '', '9'] }] },
  ] },
];
test('앞 일정에 가지 않으면 다음 경로의 출발점이 달라진다', () => {
  const item = (id) => trip.items.find((entry) => entry.id === id);
  const route = (id, rainAt, gone = []) => trip.shown(item(id), rainAt, (other) => gone.includes(other)).routes?.[0];
  const first = (...args) => route(...args)?.label;
  assert.equal(first('d1-shinsaibashi', 0), '루쿠아 사우스 → 다이마루 신사이바시');
  assert.equal(first('d1-shinsaibashi', 0, ['d1-lucua']), '지금 있는 곳 → 다이마루 신사이바시');
  assert.equal(first('d2-shinsekai', 0, ['d2-donki']), '지금 있는 곳 → 센나리야 커피');
  assert.equal(first('d4-denden', EVE), '지금 있는 곳 → 조신 슈퍼키즈랜드');
  assert.equal(first('d4-bags', 0, ['d4-parks']), '지금 있는 곳 → 숙소');
  assert.equal(first('d1-rest', EVE), undefined);
  // 출발점을 적지 않아야 구글맵이 지금 있는 곳에서 길을 찾는다.
  assert.doesNotMatch(route('d4-denden', EVE).url, /origin/);
  assert.match(route('d4-denden', 0).url, /[?&]origin=/);
  for (const { id, day, without } of trip.items.filter((entry) => entry.without)) assert.equal(item(without[0])?.day, day, id);
});
test('비 오는 날 신사를 뺀 일정은 다시 뺄 수 없다', () => {
  const yasaka = trip.items.find(({ id }) => id === 'd4-yasaka');
  assert.equal(trip.shown(yasaka, EVE).drop, undefined);
  assert.equal(trip.shown(yasaka, 0).drop, 1);
});
test('비가 와도 같은 곳에 있었으면 다음 경로의 출발점은 그대로다', () => {
  assert.equal(trip.shown(find('d4-bags'), EVE).routes[0].label, '난바파크스 → 숙소');
});
test("여행 중에 '비 오는 날'을 누르면 끝난 일정과 이미 들어가 있는 실내는 바꾸지 않는다", () => {
  const changed = (text) => trip.items.filter((item) => item.day === state(text).day && trip.rained(item, at(text))).map(({ id }) => id);
  assert.deepEqual([...changed('2027-02-01T08:00')], ['d2-tanimachi', 'd2-castle', 'd2-lunch', 'd2-harukas']);
  assert.deepEqual([...changed('2027-02-01T10:10')], ['d2-castle', 'd2-lunch', 'd2-harukas']);
  assert.deepEqual([...changed('2027-02-01T10:30')], ['d2-lunch', 'd2-harukas']);
  assert.deepEqual([...changed('2027-02-01T12:50')], ['d2-harukas']);
  assert.deepEqual([...changed('2027-02-01T15:00')], []);
  assert.deepEqual([...changed('2027-01-31T18:05')], ['d1-dotonbori']);
  assert.deepEqual([...changed('2027-02-03T10:40')], ['d4-lunch', 'd4-parks']);
  assert.deepEqual([...changed('2027-02-03T13:35')], ['d4-parks']);
  // 신사를 이미 다녀왔으면 덴덴타운 길은 신사에서 출발하는 그대로다.
  assert.equal(trip.shown(find('d4-denden'), at('2027-02-03T10:40')).routes[0].label, '난바 야사카 신사 → 나니와 구청 화장실');
});
test('나베야 예약이 안 된 날에는 오후와 저녁 세 곳이 바뀌고, 비 오는 날의 다른 일정은 그대로다', () => {
  const none = () => false;
  const changed = trip.items.filter((item) => item.unbooked);
  assert.deepEqual([...changed].map(({ id }) => id), ['d2-shinsekai', 'd2-nabeya', 'd2-return']);
  for (const item of changed) {
    const view = trip.shown(item, 0, none, true);
    assert.deepEqual([view.title, view.note, view.short], [item.unbooked.title, item.unbooked.note, undefined]);
    assert.ok(view.routes.length, item.id);
    assert.equal(trip.shown(item, 0, none, false), item);
  }
  assert.match(trip.shown(find('d2-nabeya'), 0, none, true).leave[1], /잔잔/);
  const dropped = trip.shown(find('d2-shinsekai'), 0, (id) => id === 'd2-donki', true);
  assert.deepEqual([dropped.title, dropped.routes[0].label], [find('d2-shinsekai').unbooked.title, '지금 있는 곳 → 센나리야 커피']);
  assert.equal(trip.shown(find('d2-castle'), EVE, none, true).title, find('d2-castle').rain.title);
});
test('자기 전에 챙길 것은 저녁 7시부터 그날만 나오고, 마친 준비는 빠진다', () => {
  const texts = (time, done = [], unbooked = false) => [...trip.tonight(at(time), (id) => done.includes(id), unbooked)].map(({ id, text }) => id ?? text);
  assert.deepEqual(texts('2027-01-31T18:59'), []);
  assert.equal(texts('2027-01-31T19:00')[0], 'harukas-ticket');
  assert.equal(texts('2027-01-31T19:00').length, 2);
  assert.ok(!texts('2027-01-31T23:59', ['harukas-ticket']).includes('harukas-ticket'));
  assert.equal(texts('2027-01-31T20:00', [], true).length, 3);
  assert.deepEqual(texts('2027-02-01T00:00'), []);
  for (const { id } of trip.nights) if (id) assert.ok(trip.prep.some((item) => item.id === id), id);
});
test('바로 열 화면은 시각에 맞고, 가지 않는 가게는 나오지 않으며, 열 곳이 실제로 있다', () => {
  const cue = (time, ...rest) => trip.cueAt(at(time), ...rest)?.href ?? null;
  assert.equal(cue('2027-02-01T12:00'), './say.html#order-natura');
  assert.equal(cue('2027-02-01T12:00', EVE), './say.html#order-doria');
  assert.equal(cue('2027-02-01T12:55', at('2027-02-01T12:50')), './say.html#order-natura');
  assert.equal(cue('2027-02-03T12:50', EVE), null);
  assert.equal(cue('2027-02-01T18:10'), './say.html#order-nabeya');
  assert.equal(cue('2027-02-01T18:10', 0, true), './say.html#order-janjan');
  assert.equal(cue('2027-02-01T17:20', 0, true), './say.html#order-janjan');
  assert.equal(cue('2027-02-01T16:50', 0, true), null);
  assert.equal(cue('2027-02-01T21:00'), './say.html#night');
  assert.equal(cue('2027-02-01T09:30'), null);
  for (const { href, from, to } of trip.cues) {
    assert.ok(from < to, href);
    const [, page, id] = href.match(/^\.\/([\w.]+)#(.+)$/) ?? [];
    if (id) assert.match(read(page), new RegExp(`<(li|details|section|div)[^>]* id="${id}"`), href);
  }
});
test('날씨는 오늘 낮 최고 기온과 지금부터의 가장 큰 강수확률을 찾는다', () => {
  const read = (text, data = forecast) => ({ ...trip.readForecast(data, at(text)) });
  assert.deepEqual(read('2027-02-01T09:20'), { max: 8, rain: 80 });
  assert.deepEqual(read('2027-02-01T12:00'), { max: 8, rain: 60 });
  assert.deepEqual(read('2027-02-02T07:00'), { max: 11, rain: 0 });
  assert.deepEqual(read('2027-02-03T09:00'), { max: 9, rain: null });
  assert.deepEqual(read('2027-02-04T09:00'), { max: null, rain: null });
});
test('날씨 배열의 순서가 바뀌거나 모양이 달라도 틀린 값을 내지 않는다', () => {
  const turned = structuredClone(forecast);
  for (const series of turned.flatMap((report) => report.timeSeries)) {
    series.timeDefines.reverse();
    for (const area of series.areas) for (const key of Object.keys(area)) if (key !== 'area') area[key].reverse();
  }
  assert.deepEqual({ ...trip.readForecast(turned.reverse(), at('2027-02-01T12:00')) }, { max: 8, rain: 60 });
  for (const bad of [null, undefined, {}, [], [null], [{}], [{ timeSeries: [{}] }],
    [{ timeSeries: [null] }], [{ timeSeries: [{ timeDefines: ['2027-02-01T12:00:00+09:00'], areas: { a: 1 } }] }], [{ timeSeries: [{ areas: [null] }] }],
    [{ timeSeries: [{ timeDefines: ['2027-02-01T12:00:00+09:00'], areas: [{ area: { name: '大阪府' }, pops: '80' }] }] }],
    [{ timeSeries: [{ timeDefines: ['2027-02-01T12:00:00+09:00'], areas: [{ area: { name: '大阪府' }, pops: [null] }] }] }]]) assert.deepEqual({ ...trip.readForecast(bad, at('2027-02-01T12:00')) }, { max: null, rain: null });
});
test('미리보기 시각은 올바른 형식만 받는다', () => {
  const p = load('?now=2027-02-01T13:40');
  assert.equal(p.preview, true);
  assert.ok(Math.abs(p.now() - at('2027-02-01T13:40')) < 1000);
  for (const bad of ['?now=', '?now=abc', '?now=2027-02-31T10', '?now=2027-13-01T10:00']) assert.equal(load(bad).preview, false);
});
test('준비 항목은 기한이 가까운 미완료 순서로 나온다', () => {
  assert.deepEqual([...trip.pendingPrep((id) => id === 'passport')].slice(0, 2).map((p) => p.id), ['day2-hours', 'usj']);
});
test('홈에는 오늘까지인 준비가 모두 맨 위에 나오고, 나머지는 두 개만 나온다', () => {
  const ids = (time, done = []) => [...trip.homePrep(at(time), (id) => done.includes(id))].map((p) => p.id);
  assert.deepEqual(ids('2026-12-24T09:00'), ['passport', 'day2-hours']);
  assert.deepEqual(ids('2026-12-31T00:00'), ['passport', 'day2-hours', 'usj', 'rapit-ticket', 'rapit-back', 'lucua']);
  assert.deepEqual(ids('2027-01-03T09:30', ['passport', 'day2-hours', 'usj', 'rapit-ticket']), ['rapit-back', 'lucua', 'usj-entry']);
  assert.deepEqual(ids('2027-01-30T21:00').slice(0, 3), ['airport', 'meds', 'cash']);
  assert.equal(ids('2027-01-30T21:00').length, 5);
  assert.ok(!ids('2026-12-31T09:00', ['passport', 'day2-hours']).includes('cafe'));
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
const stopHtml = (id) => html.match(new RegExp(`<li id="${id}"[\\s\\S]*?(?=\\n\\s*<li id="|</ol>)`))?.[0] ?? '';
test('비 오는 날 대안이 있는 일정에는 그 글이 있다', () => {
  for (const item of trip.items) {
    const note = stopHtml(item.id).match(/<p class="rain-alt">([\s\S]*?)<\/p>/)?.[1] ?? '';
    if (item.rain) assert.ok(note.includes(item.rain.title), `${item.id}에 비 오는 날 글이 없음`);
    else assert.equal(note, '', `${item.id}의 비 오는 날 글이 데이터에 없음`);
  }
});
test('오늘의 발견은 날마다 세 개이고 사진·질문이 데이터와 같다', () => {
  const found = [...html.matchAll(/<section class="finds" data-finds="(\d)"([\s\S]*?)<\/section>/g)].flatMap(([, day, body]) => {
    assert.ok(body.includes(`id="finds-${day}-title"`), `${day}일째 제목`);
    return [...body.matchAll(/<li id="([^"]+)">([\s\S]*?)<h5>([^<]+)<\/h5>/g)].map(([, id, , title]) => ({ id, day: Number(day), title }));
  });
  assert.deepEqual(found, Array.from(trip.finds, (item) => ({ ...item })));
  for (const day of [1, 2, 3, 4]) assert.equal(trip.finds.filter((item) => item.day === day).length, 3);
});
test('홈의 요약 시간표가 그날 일정의 시각을 순서대로 쓴다', () => {
  const panels = [...read('index.html').matchAll(/data-panel="(\d)"[\s\S]*?<ol class="panel-list">([\s\S]*?)<\/ol>/g)];
  assert.equal(panels.length, 4);
  for (const [, day, list] of panels) {
    const today = trip.items.filter((item) => item.day === Number(day));
    const times = [...list.matchAll(/<span class="time">([^<]+)</g)].map((m) => m[1]);
    assert.ok(times.length >= 5, `${day}일째`);
    for (const time of times) assert.ok(today.some((item) => item.time === time), `${day}일째 ${time}`);
    const order = times.map((time) => today.findIndex((item) => item.time === time));
    assert.deepEqual(order, order.toSorted((a, b) => a - b), `${day}일째 순서`);
  }
});
test('준비 목록과 홈의 항목이 데이터와 같다', () => {
  const ids = [...trip.prep].map((p) => p.id);
  assert.deepEqual([...read('checklist.html').matchAll(/type="checkbox" id="([^"]+)"/g)].map((m) => m[1]), ids);
  assert.deepEqual(read('index.html').match(/data-check-ids="([^"]+)"/)[1].split(' ').sort(), [...ids].sort());
});
test('모든 페이지가 같은 캐시 버전을 쓴다', () => {
  const pages = ['index', 'itinerary', 'places', 'transport', 'checklist', 'characters', 'credits', 'tickets', 'family', 'say'];
  const versions = new Set(pages.flatMap((p) => [...read(`${p}.html`).matchAll(/\?v=([\w-]+)/g)].map((m) => m[1])));
  assert.equal(versions.size, 1);
});
test('들어간 지 20분이 지난 하루카스와, 누르기 전에 완료한 일정은 비 때문에 바뀌지 않는다', () => {
  assert.equal(trip.rained(find('d2-harukas'), at('2027-02-01T13:40')), true);
  assert.equal(trip.rained(find('d2-harukas'), at('2027-02-01T14:00')), false);
  const rest = trip.shown(find('d1-rest'), at('2027-01-31T18:55'), () => false, false, (id) => id === 'd1-dotonbori');
  assert.equal(rest.routes[0].label, '호젠지 → 난바 숙소');
});
test('접는 줄을 남기는 대안은 원래와 같은 곳이다', () => {
  for (const item of trip.items) {
    for (const plan of [item.rain, item.unbooked]) if (plan?.folds) assert.equal(plan.mapUrl ?? item.mapUrl, item.mapUrl, item.id);
  }
});
test('바로 열 화면은 한 시각에 하나뿐이다', () => {
  for (let now = trip.firstDay; now < trip.firstDay + 4 * trip.dayMs; now += 5 * 60000) {
    for (const rainAt of [0, EVE]) {
      for (const unbooked of [false, true]) {
        const wet = (id) => trip.rained(find(id), rainAt);
        const open = trip.cues.filter((cue) => now >= trip.clock(cue.day, cue.from) && now < trip.clock(cue.day, cue.to)
          && !(cue.dry && wet(cue.dry)) && !(cue.wet && !wet(cue.wet)) && !(unbooked ? cue.booked : cue.unbooked));
        assert.ok(open.length < 2, open.map((cue) => cue.href).join(' '));
      }
    }
  }
});
test('내일 날씨는 밤 7시부터 보여 주고, 날짜를 주면 그날 값을 찾는다', () => {
  assert.equal(trip.isNight(at('2027-01-31T18:59')), false);
  assert.equal(trip.isNight(at('2027-01-31T19:00')), true);
  assert.equal(trip.isNight(at('2027-02-01T06:00')), false);
  assert.equal(trip.isNight(at('2027-01-30T20:00')), false);
  assert.deepEqual({ ...trip.readForecast(forecast, at('2027-01-31T20:00'), 2) }, { max: 8, rain: 80 });
  assert.deepEqual({ ...trip.readForecast(forecast, at('2027-02-01T20:00'), 3) }, { max: 11, rain: 0 });
});
test('떠나기 전 아흐레 동안 여행지를 하루에 하나씩 읽는다', () => {
  const ids = [...trip.sights].map((sight) => sight.id);
  assert.equal(trip.storyAt(at('2027-01-21T21:00')), null);
  assert.deepEqual(ids.map((_, i) => trip.storyAt(at('2027-01-22T21:00') + i * trip.dayMs).id), ids);
  assert.equal(trip.storyAt(at('2027-01-31T00:00')), null);
});

const placesHtml = read('places.html');
test('여행지 화면의 아홉 곳이 데이터와 같고, 다른 화면과 서로 이어진다', () => {
  const sights = Array.from(trip.sights, (sight) => ({ ...sight }));
  const found = [...placesHtml.matchAll(/<article class="sight" id="([^"]+)" data-day="(\d)"[\s\S]*?<h1[^>]*>([^<]+)</g)].map(([, id, day, title]) => ({ id, day: Number(day), title }));
  assert.deepEqual(found, sights);
  const listed = [...placesHtml.match(/<section class="[^"]*sights[\s\S]*?<\/section>/)[0].matchAll(/href="#([a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(listed, sights.map((sight) => sight.id));
  for (const [, id] of placesHtml.matchAll(/href="\.\/itinerary\.html#([^"]+)"/g)) assert.ok(find(id), id);
  for (const page of ['index.html', 'itinerary.html']) {
    const linked = new Set([...read(page).matchAll(/href="\.\/places\.html#([^"]+)"/g)].map((m) => m[1]));
    assert.deepEqual([...linked].sort(), sights.map((sight) => sight.id).sort(), page);
  }
});
test("'지금 볼 것'은 짧고, 있는 여행지로 이어지며, 비가 와서 다른 곳에 가면 빠진다", () => {
  const ids = new Set([...trip.sights].map((sight) => sight.id));
  const seen = new Set();
  for (const item of trip.items) {
    if (!item.look) continue;
    const [text, sight, until] = item.look;
    assert.ok(text.length <= 30, text);
    if (sight) { assert.ok(ids.has(sight), sight); seen.add(sight); assert.equal([...trip.sights].find((s) => s.id === sight).day === item.day || sight === 'rapit', true, item.id); }
    if (until) assert.ok(trip.clock(item.day, until) > item.startMs, item.id);
    const wet = trip.shown(item, item.rain ? EVE : 0);
    assert.equal(Boolean(wet.look), !item.rain || Boolean(item.rain.folds && !('look' in item.rain)), item.id);
  }
  assert.deepEqual([...seen].sort(), [...ids].sort());
});
test('여행지 화면의 사진은 모두 출처가 있다', () => {
  const credits = new Set([...read('credits.html').matchAll(/<li id="([^"]+)">/g)].map((m) => m[1]));
  for (const [, id] of placesHtml.matchAll(/href="\.\/credits\.html#([^"]+)"/g)) assert.ok(credits.has(id), id);
});
