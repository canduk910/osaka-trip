import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = (name) => readFileSync(new URL(`../docs/${name}`, import.meta.url), 'utf8');
const window = {};
vm.runInNewContext(read('schedule.js'), { window, location: { search: '' }, URLSearchParams, Date });
const { items } = window.OsakaTrip;
const source = read('model.js');
const pick = (name) => vm.runInNewContext(`(${source.match(new RegExp(`const ${name} = (\\{[\\s\\S]*?\\n  \\});`))[1]})`);
const spots = pick('SPOTS');
const days = pick('DAYS');

test('모형의 이름표는 그날 일정에 있는 항목으로 이어진다', () => {
  for (const [day, { from, legs, stops }] of Object.entries(days)) {
    for (const key of [from, ...legs.map(([to]) => to), ...Object.keys(stops)]) assert.ok(spots[key], `${day}일째에 없는 장소: ${key}`);
    for (const [id] of Object.values(stops)) assert.equal(items.find((item) => item.id === id)?.day, Number(day), id);
  }
});
test('모형의 이름표 시각은 지나가는 순서와 같다', () => {
  for (const [day, { legs, stops }] of Object.entries(days)) {
    const visited = legs.map(([to]) => to).filter((key) => stops[key] && key !== 'home');
    const times = Array.from(visited, (key) => items.find((item) => item.id === stops[key][0]).start);
    assert.equal(times.join(' '), times.toSorted().join(' '), `${day}일째`);
  }
});
