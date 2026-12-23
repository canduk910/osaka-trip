// 홈의 "지금 / 다음"과 준비 목록, 상세 일정의 완료 체크와 현재 위치 표시,
// 비 오는 날과 나베야 예약이 안 된 날, 자기 전에 챙길 것, 오늘의 발견, 다녀온 뒤의 '우리 나흘'.
(() => {
  const trip = window.OsakaTrip;
  const checks = window.OsakaChecks;
  const root = document.documentElement;
  const MINUTE = 60000;

  const el = (tag, className, ...children) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children.filter((child) => child !== null && child !== undefined));
    return node;
  };
  const link = (className, href, text) => {
    const node = el('a', className, text);
    node.href = href;
    return node;
  };
  const button = (action, className, text, label, onClick) => {
    const node = el('button', className, text);
    node.type = 'button';
    node.dataset.action = action;
    if (label) node.setAttribute('aria-label', label);
    node.addEventListener('click', onClick);
    return node;
  };
  const textButton = (action, text, label, onClick) => button(action, 'text-btn', text, label, onClick);
  const routeLinks = (routes, className = '') => el('ul', `route-links ${className}`.trim(), ...routes.map((route) => {
    const node = link('', route.url, el('span', '', route.how));
    node.append(` ${route.label} 경로`);
    return el('li', '', node);
  }));

  const isDropped = (id) => checks.pref(`drop:${id}`) !== '';
  // '비 오는 날'을 누른 시각. 누르지 않았으면 0이다. 그때 이미 끝났거나 완료한 일정은 바꾸지 않는다.
  const rainAt = (day) => Number(checks.pref(`rain:${day}`));
  // rain-past는 누를 때 이미 완료한 일정이라 완료를 껐다 켜도 남는다. 시각은 가족 휴대폰에서 늦게 온 완료를 가린다.
  const isPast = (id) => checks.isDone(id) && (checks.pref(`rain-past:${id[1]}`).split(' ').includes(id)
    || (!trip.preview && checks.changedAt(id) < rainAt(Number(id[1]))));
  const isWet = (item) => !isDropped(item.id) && trip.rained(item, rainAt(item.day), isPast);
  const isFound = (id) => checks.pref(`find:${id}`) !== '';
  const isUnbooked = () => checks.isDone(trip.unbookedId);
  const shown = (item) => trip.shown(item, rainAt(item.day), isDropped, isUnbooked(), isPast);
  const state = () => trip.stateAt(trip.now(), checks.isDone, isDropped, shown);
  const detail = (item) => `./itinerary.html#${item.id}`;

  const drop = (item) => {
    const { ids, savedMs } = trip.dropPlan(item, trip.now());
    // 뺀 순간에 번 시간을 함께 적어 두어, 시간이 흘러도 숫자가 바뀌지 않게 한다.
    for (const id of ids) checks.setPref(`drop:${id}`, String(id === item.id ? Math.round(savedMs / MINUTE) : 0));
  };
  const restore = (item) => {
    for (const id of trip.dropGroup(item.id)) if (isDropped(id)) checks.setPref(`drop:${id}`, '');
  };
  // 여행 전에 눌러 본 '비 오는 날'은 저장하지 않는다. 그대로 남아 여행 당일에 켜져 있으면 안 된다.
  // 잘못 끄고 10분 안에 다시 켜면 처음 누른 시각을 되살린다. 안 그러면 지금 있는 곳이 원래 일정으로 돌아가 버린다.
  // 홈에서 끄고 일정에서 켜도 되게 끈 시각을 rain-off에 '누른 시각 끈 시각'으로 적어 둔다.
  const toggleRain = (day) => {
    const at = rainAt(day);
    const now = trip.now();
    const keep = state().phase !== 'before';
    const [was, off] = checks.pref(`rain-off:${day}`).split(' ').map(Number);
    const again = now - off < 10 * MINUTE;
    checks.setPref(`rain-off:${day}`, at ? `${at} ${now}` : '', keep);
    if (!at && !again) {
      const done = trip.items.filter((item) => item.day === day && checks.isDone(item.id)).map(({ id }) => id);
      checks.setPref(`rain-past:${day}`, done.join(' '), keep);
    }
    checks.setPref(`rain:${day}`, at ? '' : String(again ? was : now), keep);
  };
  const rainButton = (day) => {
    const node = textButton('rain', '비 오는 날', null, () => toggleRain(day));
    node.setAttribute('aria-pressed', String(rainAt(day) > 0));
    return node;
  };
  const foundText = (day, [none, some, all]) => {
    const count = trip.finds.filter((find) => find.day === day && isFound(find.id)).length;
    return [none, some('하나'), some('둘'), all][count];
  };

  const duration = (minutes) => {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (!hours) return `${rest}분`;
    return rest ? `${hours}시간 ${rest}분` : `${hours}시간`;
  };
  const left = (ms) => duration(Math.max(1, Math.ceil((ms - trip.now()) / MINUTE)));

  /* ───── 날씨 ───── */
  // 일본 기상청 예보를 한 시간에 한 번만 읽는다. 못 읽으면 5분 뒤에 다시 읽고, 그동안은 받아 둔 것을 보여 준다.
  // 받아 둔 지 12시간이 넘으면 지운다. 화면에서는 그 부분만 사라진다.
  const FORECAST = 'https://www.jma.go.jp/bosai/forecast/data/forecast/270000.json';
  let asked = 0;
  const savedForecast = () => {
    try {
      return JSON.parse(checks.pref('weather'));
    } catch {
      return null;
    }
  };
  const loadForecast = () => {
    const at = Date.now();
    const age = at - (savedForecast()?.at ?? 0);
    if (trip.preview || age < 60 * MINUTE || at - asked < 5 * MINUTE) return;
    asked = at;
    fetch(FORECAST, { signal: AbortSignal.timeout(4000) })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(response.status))))
      .then((data) => checks.setPref('weather', JSON.stringify({ at, data })), () => {
        if (age > 12 * 60 * MINUTE) checks.setPref('weather', '');
      });
  };

  // 그날의 최고 기온과 비 올 확률. day를 안 주면 오늘. 모르는 것은 빠진다.
  const weather = (day) => {
    const { max, rain } = trip.readForecast(savedForecast()?.data, trip.now(), day);
    return [max === null ? null : `최고 ${max}도`, rain === null ? null : `비 ${rain}%`].filter(Boolean);
  };

  /* ───── 홈 ───── */
  const home = document.querySelector('[data-today]');
  let lastDone = null; // 방금 완료한 항목. 잘못 눌렀을 때 되돌린다.
  let lateOpen = false; // 다시 그려도 열어 둔 '늦었어요'를 그대로 둔다.

  const finish = (item) => {
    lastDone = item;
    checks.setDone(item.id, true);
    home.querySelector('[data-action="undo"]')?.focus({ preventScroll: true });
  };

  // 해 지기까지 남은 시간, 날씨, '비 오는 날'. 저녁 7시부터는 내일 날씨다. 모르는 것은 그 부분만 빠진다.
  const dayLine = ({ day, open }) => {
    const sunset = trip.clock(day, trip.sunsets[day - 1]);
    const tomorrow = trip.isNight(trip.now()) && day < trip.dates.length ? weather(day + 1) : [];
    const facts = tomorrow.length ? `내일 ${tomorrow.join(' · ')}`
      : [trip.now() < sunset ? `해 지기까지 ${left(sunset)}` : null, ...weather()].filter(Boolean).join(' · ');
    const canRain = rainAt(day) > 0 || open.some((item) => trip.rained(item, trip.now()));
    return facts || canRain ? el('div', 'today-line', el('p', '', facts), canRain ? rainButton(day) : null) : null;
  };

  // 못 미루는 시각 하나. 15분 남으면 글자가 그날 색이 된다.
  const leaveLine = ({ leave: item }) => {
    if (!item) return null;
    const { time, action, note, ms } = trip.leaveAt(shown(item), trip.now());
    const soon = ms - trip.now() <= 15 * MINUTE;
    return el('p', soon ? 'leave is-soon' : 'leave',
      el('b', '', action.startsWith('까지') ? `${time}${action}` : `${time}에는 ${action}`), ' ', el('span', '', `${left(ms)} 남았어요`),
      note ? el('small', '', note) : null);
  };

  // 비행기가 뜨기 전에는 공항 이야기만 한다. 오사카에서 줄일 것은 뜬 다음에 나온다.
  const flight = trip.items.find(({ id }) => id === 'd1-flight');
  const lateView = ({ day, open }) => {
    const now = trip.now();
    const boarding = day === flight.day && now < flight.startMs;
    const grounded = (item) => boarding && item.startMs > flight.startMs;
    const ahead = (item) => item.endMs > now && !grounded(item);
    // 놓친 열차는 일정이 끝난 뒤에도 한 시간 동안 다음 열차를 알려 준다. lateTo가 있으면 그 시각까지다.
    const after = ({ day: on, trains, endMs, lateTo }) => (lateTo ? now < trip.clock(on, lateTo) : trains && now < endMs + 60 * MINUTE);
    const cuts = open.filter((item) => ahead(item) || (after(item) && !grounded(item))).map(shown)
      .map((item) => ({ ...item, short: trip.lateText(item, now) })).filter((item) => item.short);
    // 이미 뺀 일정은 비 오는 날을 켠 뒤에도 원래 이름으로 남겨 되돌릴 수 있게 한다.
    const drops = trip.items
      .filter((item) => item.day === day && ahead(item) && (isDropped(item.id) ? item.drop : open.includes(item) && shown(item).drop))
      .sort((a, b) => a.drop - b.drop);
    if (!cuts.length && !drops.length) return null;
    const press = textButton('late', '늦었어요', null, () => {
      lateOpen = !lateOpen;
      renderHome();
    });
    press.setAttribute('aria-expanded', String(lateOpen));
    if (!lateOpen) return el('div', 'late', press);
    return el('div', 'late', press,
      cuts.length ? el('h3', '', '먼저 줄여요') : null,
      cuts.length ? el('ul', 'look', ...cuts.map((item) => el('li', '', el('b', '', item.title), ` ${item.short}`, ...(item.link ? ['. ', link('nb', item.link[1], item.link[0])] : [])))) : null,
      drops.length ? el('h3', '', cuts.length ? '그래도 모자라면 빼요' : '이것부터 빼요') : null,
      drops.length ? el('ul', 'late-drops', ...drops.map((item) => {
        const gone = isDropped(item.id);
        const { title } = gone ? item : shown(item);
        const minutes = gone ? Number(checks.pref(`drop:${item.id}`)) : Math.round(trip.dropPlan(item, trip.now()).savedMs / MINUTE);
        return el('li', gone ? 'is-gone' : '',
          el('p', '', el('b', '', title), el('span', '', gone ? `${duration(minutes)} 벌었어요` : `빼면 ${duration(minutes)} 벌어요`)),
          textButton(`drop:${item.id}`, gone ? '원래대로' : '빼기', `${title} ${gone ? '원래대로' : '빼기'}`, () => (gone ? restore(item) : drop(item))));
      })) : null);
  };

  // 지금 있는 곳에서 볼 것 한 문장. 여행지 화면이 있는 곳이면 그리로 이어진다. '늦었어요'를 펼친 동안에는 비켜 준다.
  const lookAt = ({ look, day }) => (look && !(look[2] && trip.now() >= trip.clock(day, look[2])) ? look : null);
  const lookLine = (item) => {
    const look = lateOpen ? null : lookAt(item);
    if (!look) return null;
    const [text, sight] = look;
    return el('p', 'today-look', sight ? link('', `./places.html#${sight}`, text) : text);
  };

  // 대신 할 일의 글. noteLink [글자, 주소]가 있으면 글 속의 그 글자가 링크가 된다.
  const noteText = ({ note, noteLink }) => {
    if (!noteLink) return [note];
    const [before, after] = note.split(noteLink[0]);
    return [before, link('', noteLink[1], noteLink[0]), after];
  };

  const mainStop = (label, item, timing, isNow, canFinish, ...below) => el('li', isNow ? 'now' : '',
    el('span', 'time', el('span', 'label', `${label} `), item.time, timing),
    el('h2', '', item.title),
    item.note ? el('p', 'today-rain', ...noteText(item)) : null,
    el('p', 'panel-links',
      canFinish ? button('done', 'panel-link', '완료', `${item.title} 완료`, () => finish(item)) : null,
      link('panel-link quiet', detail(item), '자세히'),
      item.mapUrl ? link('panel-link quiet', item.mapUrl, '지도') : null),
    isNow || trip.now() >= item.leaveMs ? lookLine(item) : null, // 나설 시각이 지나면 가는 길에 볼 것도 보여 준다.
    item.routes ? routeLinks(item.routes) : null,
    ...below);

  const smallStop = (label, time, title, href, timing) => el('li', '',
    el('span', 'time', el('span', 'label', label), time ? ` ${time}` : '', timing),
    link('what', href, title));

  // 아이가 고른 그날의 제일 좋았던 것. 이 휴대폰에만 남고, 다녀온 뒤 '우리 나흘'에 모인다.
  const bestBox = (day, label) => {
    const box = el('textarea', 'best', checks.pref(`best:${day}`));
    box.rows = 1;
    box.maxLength = 120;
    box.placeholder = '아이 말 그대로 적어요';
    box.dataset.action = `best:${day}`;
    box.setAttribute('aria-label', label);
    box.addEventListener('input', () => checks.setPref(`best:${day}`, box.value.trim()));
    return box;
  };

  // 저녁 7시부터 자정까지. 마친 준비는 빠진다. 마지막 날은 그때 비행기 안이라 공항에 닿은 뒤부터 묻는다.
  const isLastWait = () => trip.now() >= trip.clock(trip.dates.length, '16:40');
  const nightView = (day) => {
    if (!trip.isNight(trip.now()) && !isLastWait()) return null;
    const nights = trip.tonight(trip.now(), checks.isDone, isUnbooked());
    return el('div', 'late',
      nights.length ? el('h3', '', '자기 전에') : null,
      nights.length ? el('ul', 'look', ...nights.map(({ id, text }) => el('li', '', id ? link('', `./checklist.html#${id}`, text) : text))) : null,
      el('h3', '', '오늘 제일 좋았던 것'), bestBox(day, '오늘 제일 좋았던 것'),
      el('p', 'today-note', '이 휴대폰에만 남아요. 다녀오면 홈에 나흘이 모여요.'));
  };

  const section = (day, title, aside, ...rest) => {
    const node = el('div', '', el('div', 'today-head', el('p', 'panel-date', title), aside), ...rest);
    node.dataset.day = day;
    return node;
  };

  // 떠나는 날 아침. 두고 가면 못 떠나는 것 한 줄과, 뜨기 전에는 아직 할 수 있는 준비.
  const doorView = () => {
    if (trip.now() >= flight.startMs) return null;
    const packed = checks.pref('door') !== '' || trip.now() >= trip.items[0].startMs;
    const undone = trip.prep.filter((item) => item.must && !checks.isDone(item.id));
    if (packed && !undone.length) return null;
    return el('div', 'late',
      packed ? null : el('h3', '', '나서기 전에'),
      packed ? null : el('p', 'today-door', `${trip.door} `, textButton('door', '챙겼어요', null, () => checks.setPref('door', '1'))),
      undone.length ? el('p', 'today-note', '아직 체크 안 한 준비: ', ...undone.flatMap((item, i) => [i ? ', ' : '', link('', `./checklist.html#${item.id}`, item.title)])) : null);
  };

  const tripView = (now) => {
    const { nextIsTomorrow } = now;
    const current = now.current && shown(now.current);
    const next = now.next && shown(now.next);
    const nextLabel = nextIsTomorrow ? '내일' : '다음';
    // 앞 일정을 뺐으면 제시각까지 기다리지 않는다.
    const nextTiming = next && !nextIsTomorrow ? el('span', 'until', now.early ? ' · 바로 가도 돼요' : ` · ${left(next.startMs)} 뒤`) : null;
    const list = el('ol', 'panel-list today-list');
    const below = [leaveLine(now), lateView(now)];
    if (current) {
      list.append(mainStop('지금', current, null, true, true, ...below));
      if (next) list.append(smallStop(nextLabel, next.time, next.title, detail(next), nextTiming));
    } else if (next) {
      list.append(mainStop(nextLabel, next, nextTiming, false, now.early, ...below));
    } else {
      list.append(el('li', '', el('h2', '', '여행 일정을 모두 마쳤어요')));
    }
    // 바뀐 일정이 지금도 다음도 아니면 무엇이 바뀌었는지 한 줄로 알려 준다.
    const wet = now.open.filter((item) => item.endMs > trip.now() && isWet(item));
    const later = wet.length && !wet.includes(now.current) && !wet.includes(now.next) ? shown(wet[0]) : null;
    const cue = trip.cueAt(trip.now(), rainAt(now.day), isUnbooked(), isDropped);
    const night = nightView(now.day);
    const more = el('p', 'today-more',
      link('', './say.html#urgent', '급할 때 일본어'), // 언제 열어도 맨 앞, 같은 자리에 둔다.
      cue ? link('', cue.href, cue.label) : null,
      link('', `./itinerary.html#finds-${now.day}-title`, foundText(now.day, ['오늘의 발견 세 가지', (n) => `오늘의 발견 세 개 중 ${n}`, '오늘의 발견 세 개 모두'])));
    let note = null;
    if (lastDone && checks.isDone(lastDone.id)) {
      const item = lastDone;
      note = el('p', 'today-note', `완료: ${item.title} `, textButton('undo', '되돌리기', `${item.title} 완료 되돌리기`, () => {
        lastDone = null;
        checks.setDone(item.id, false);
        home.querySelector('[data-action="done"]')?.focus({ preventScroll: true });
      }));
    } else if (now.missed.length && !isLastWait() && !trip.tonight(trip.now(), checks.isDone, isUnbooked()).length) {
      note = el('p', 'today-note', link('', detail(now.missed[0]), `아직 체크 안 한 지난 일정 ${now.missed.length}개`));
    }
    return section(now.day, `${trip.dates[now.day - 1]} · ${now.day}일째`,
      el('p', '', `${now.total}개 중 ${now.done}개 완료`), dayLine(now), list, doorView(),
      later ? el('p', 'today-note', link('', detail(later), `비 때문에 바뀐 일정: ${later.time} ${later.title}`)) : null,
      more, night, note);
  };

  // 떠나기 전 아흐레 밤에 한 곳씩 읽는다.
  const storyView = () => {
    const sight = trip.storyAt(trip.now());
    return sight && section(sight.day, '오늘 밤 이야기', null, el('p', 'today-story', link('', `./places.html#${sight.id}`, sight.title)));
  };
  // 사흘 전부터 나흘 날씨. 기상청 주간 예보에 네 날이 모두 들어온다.
  const SKY = 3 * trip.dayMs;
  const skyView = () => {
    if (trip.now() < trip.firstDay - SKY) return null;
    const days = trip.dates.map((date, i) => ({ date, day: i + 1, words: weather(i + 1) })).filter(({ words }) => words.length);
    return days.length ? el('ul', 'sky', ...days.map(({ date, day, words }) => {
      const li = el('li', '', el('b', '', date), ...words.map((word) => el('span', '', word)));
      li.dataset.day = day;
      return li;
    })) : null;
  };

  const prepView = () => {
    const { items, rest } = trip.homePrep(trip.now(), checks.isDone);
    if (!items.length) return null;
    const list = el('ul', 'panel-list today-list');
    for (const item of items) list.append(smallStop(trip.prepWhen(item, trip.now()), '', item.title, `./checklist.html#${item.id}`, null));
    return section(2, '곧 챙길 준비', link('', './checklist.html', '전체 보기'), list,
      rest ? el('p', 'today-note', link('', './checklist.html', `이 밖에 ${rest}개가 더 남았어요`)) : null);
  };

  const copyPhoto = (from, sizes = '100vw') => {
    const copy = from.cloneNode(true);
    const photo = copy.querySelector('img');
    if (photo) { photo.loading = 'eager'; photo.sizes = sizes; }
    return copy;
  };
  const dayPhoto = (day) => document.querySelector(`.day-panel[data-panel="${day}"] .ph`);

  // 다녀온 뒤의 '우리 나흘'. 아이 말을 크게, 그날 찾은 것은 사진으로. 사진은 일정 화면의 것을 그대로 가져온다.
  let findPhotos = null;
  const loadFinds = () => {
    if (findPhotos) return;
    findPhotos = new Map();
    fetch('./itinerary.html').then((response) => response.text()).then((text) => {
      const page = new DOMParser().parseFromString(text, 'text/html');
      findPhotos = new Map(trip.finds.map(({ id }) => [id, document.importNode(page.querySelector(`#${id} .ph`), true)]));
      // 첫 사진은 우리가 떠나던 저녁의 간사이공항으로 바꾼다.
      document.querySelector('.hero .ph').replaceWith(copyPhoto(document.importNode(page.querySelector('#d4-flight .ph:last-child'), true)));
      renderHome();
    }).catch(() => { findPhotos = null; }); // 다음에 그릴 때 다시 읽는다.
  };
  // 다녀온 뒤에 하나 남는 일. 마쳤거나 해당이 없으면 눌러서 없앤다. 누른 화면에서는 되돌릴 수 있고, 다음에 열면 사라진다.
  let refundPressed = false;
  const refundView = () => {
    if (trip.now() >= Date.parse(`${trip.refundUntil}T24:00:00+09:00`)) return null;
    const press = (action, text, label, value) => textButton(action, text, label, () => {
      refundPressed = value !== '';
      checks.setPref('refund', value);
      home.querySelector('[data-action^="refund"]')?.focus({ preventScroll: true });
    });
    if (checks.pref('refund') !== '') {
      return refundPressed ? el('p', 'today-refund', '면세 환급 등록을 마쳤어요. ', press('refund-undo', '되돌리기', '환급 등록 되돌리기', '')) : null;
    }
    const [, month, date] = trip.refundUntil.split('-').map(Number);
    return el('div', 'today-refund',
      el('p', '', `돈키호테에서 면세로 샀으면 ${month}월 ${date}일까지 영수증의 QR코드로 돌려받을 방법을 등록해요. 다른 가게에서 산 것은 가게에서 적어 준 대로 해요. 다 마칠 때까지 영수증을 버리지 않아요. `, link('', './itinerary.html#tax-shop', '하는 법')),
      press('refund', '마쳤어요', '환급 등록을 마쳤거나 할 것이 없어요', '1'));
  };
  const memoryView = () => {
    const days = trip.dates.map((date, i) => {
      const day = i + 1;
      const found = trip.finds.filter((find) => find.day === day && isFound(find.id));
      const photos = found.filter(({ id }) => findPhotos.has(id));
      const node = el('section', 'memory',
        copyPhoto(dayPhoto(day)),
        el('p', 'panel-date', `${date} · ${day}일째`),
        bestBox(day, `${day}일째에 제일 좋았던 것`),
        photos.length ? el('ul', 'memory-finds', ...photos.map(({ id, title }) => {
          // 작은 사진이라 출처는 '오늘의 발견'처럼 사진 아래에 둔다.
          const photo = copyPhoto(findPhotos.get(id), '34vw');
          const credit = photo.querySelector('.credit');
          return el('li', '', photo, el('b', '', title), credit);
        })) : null);
      node.dataset.day = day;
      return node;
    });
    return el('div', '', refundView(), el('div', 'section-title', el('h2', '', '우리 나흘'), textButton('print', '종이로 뽑기', null, () => window.print())), ...days);
  };

  // 여행 중 첫 사진은 지금 있는 여행지 사진, 아니면 그날 사진. 첫날은 도톤보리 그대로 둔다.
  const showPhoto = ({ day, current }) => {
    const hero = document.querySelector('.hero .ph');
    const sight = current && lookAt(shown(current))?.[1];
    const from = (sight && document.querySelector(`.place[href="./places.html#${sight}"] .ph`)) || dayPhoto(day);
    const key = sight || (day === 1 ? '' : String(day));
    if (!hero || !from || (hero.dataset.shown ?? '') === key) return;
    if (!key) {
      hero.replaceWith(firstPhoto);
      return;
    }
    const copy = copyPhoto(from);
    copy.dataset.shown = key;
    hero.replaceWith(copy);
  };
  const firstPhoto = document.querySelector('.hero .ph');

  // 나베야 예약이 안 됐으면 홈의 2월 1일 시간표도 바꾼다. 종이와 PDF에도 이 글이 나온다.
  const panelTexts = [...document.querySelectorAll('.day-panel [data-unbooked]')].map((node) => [node, node.textContent]);
  const renderPanel = () => {
    for (const [node, text] of panelTexts) node.textContent = isUnbooked() ? node.dataset.unbooked : text;
    for (const node of document.querySelectorAll('.day-panel [data-booked]')) node.hidden = isUnbooked();
  };

  const renderHome = () => {
    renderPanel();
    const now = state();
    root.classList.toggle('trip-now', now.phase === 'during');
    root.classList.toggle('trip-after', now.phase === 'after');
    if (now.phase !== 'after' && trip.now() >= trip.firstDay - SKY) loadForecast();
    if (now.phase === 'during') showPhoto(now);
    if (now.phase === 'after') loadFinds();
    // 아이 말을 적는 동안에는 다시 그리지 않는다. 자판이 닫히고 쓰던 글자가 끊긴다.
    if (document.activeElement?.matches('.best') && home.contains(document.activeElement)) return;
    const cards = (now.phase === 'during' ? [tripView(now)] : now.phase === 'before' ? [storyView(), skyView(), prepView()] : [memoryView()]).filter(Boolean);
    const same = cards.length === home.childElementCount && cards.every((card, i) => home.children[i].isEqualNode(card));
    if (same) return;
    // 1분마다 다시 그려도 누르려던 버튼과 링크의 포커스를 잃지 않게 한다.
    const active = home.contains(document.activeElement) ? document.activeElement : null;
    const place = active && (active.dataset.action ? `[data-action="${active.dataset.action}"]` : `a[href="${active.getAttribute('href')}"]`);
    home.replaceChildren(...cards);
    home.hidden = !cards.length;
    if (place) home.querySelector(place)?.focus({ preventScroll: true });
  };

  /* ───── 상세 일정 ───── */
  const stops = trip.items
    .map((item) => ({ item, li: document.getElementById(item.id) }))
    .filter(({ li }) => li?.closest('.day-list'));

  for (const stop of stops) {
    const { item, li } = stop;
    const input = el('input');
    input.type = 'checkbox';
    input.addEventListener('change', () => checks.setDone(item.id, input.checked));
    stop.input = input;
    stop.restore = textButton('restore', '원래대로', `${item.title} 원래대로`, () => {
      restore(item);
      input.focus({ preventScroll: true });
    });
    li.querySelector('.slot').append(el('label', 'done-check', input, el('span', '', '완료')), stop.restore);

    // 앞 일정을 빼면 출발점이 달라지므로 길찾기를 갈아 끼울 자리를 기억해 둔다.
    if (item.without) stop.routes = li.querySelector('.route-links');

    // 비 오는 날이나 예약이 안 된 날이면 제목과 본문 자리에 대신 할 일을 넣고, 끄면 원래 글을 그대로 되돌린다.
    if (!item.rain && !item.unbooked) continue;
    const heading = li.querySelector('h4');
    const title = [...heading.childNodes];
    let added = [];
    let last = '';
    stop.swap = () => {
      const view = shown(item);
      const why = isWet(item) ? '비 오는 날' : isUnbooked() && item.unbooked ? '예약이 안 된 날' : '';
      const key = why && why + (view.routes ?? []).map(({ url }) => url);
      if (key === last) return;
      last = key;
      li.classList.toggle('is-swapped', why !== '');
      li.classList.toggle('keeps-folds', Boolean(why && view.folds));
      for (const node of added) node.remove();
      added = [];
      if (!why) {
        heading.replaceChildren(...title);
        return;
      }
      const map = view.folds ? null : link('meal-map', view.mapUrl, '지도');
      map?.setAttribute('aria-label', `${view.title} 지도`);
      heading.replaceChildren(view.title);
      added = [el('p', 'swap', el('b', '', why), ' ', ...noteText(view), ' ', map), ...(view.routes ? [routeLinks(view.routes, 'swap')] : [])];
      heading.after(...added);
    };
  }

  // 날짜 머리의 '비 오는 날'. 바뀐 일정은 화면 아래에 있어서 몇 개가 바뀌었는지 옆에 적는다.
  const rainDays = [];
  for (const head of document.querySelectorAll('.itinerary[data-day] .day-head-copy')) {
    const day = Number(head.closest('.itinerary').dataset.day);
    const wet = stops.map(({ item }) => item).filter((item) => item.day === day && item.rain);
    if (!wet.length) continue;
    const press = rainButton(day);
    const said = el('span');
    said.setAttribute('role', 'status');
    const line = el('p', 'day-rain', press, said);
    head.append(line);
    rainDays.push({ day, line, press, said, wet });
  }
  // 나베야 정류장의 '예약이 안 됐어요'. 체크처럼 저장해서 연결한 가족 휴대폰도 함께 바뀐다.
  const nabeya = stops.find(({ item }) => item.id === 'd2-nabeya');
  const unbooked = nabeya && {
    press: textButton('unbooked', '나베야 예약이 안 됐어요', null, () => checks.setDone(trip.unbookedId, !isUnbooked())),
    said: el('span'),
    count: stops.filter(({ item }) => item.unbooked).length,
  };
  if (unbooked) {
    unbooked.said.setAttribute('role', 'status');
    nabeya.li.querySelector('h4 + p').after(el('p', 'day-rain', unbooked.press, unbooked.said));
  }
  const say = (node, text) => { if (node.textContent !== text) node.textContent = text; };
  const renderSwaps = () => {
    for (const { day, line, press, said, wet } of rainDays) {
      const since = rainAt(day);
      const count = wet.filter((item) => (since ? isWet(item) : trip.rained(item, trip.now(), (id) => checks.isDone(id) || isDropped(id)))).length;
      const rest = count < wet.length ? '남은 ' : ''; // 하루가 이미 시작됐으면 남은 것만 바뀐다.
      line.hidden = !since && !count;
      press.setAttribute('aria-pressed', String(since > 0));
      say(said, since ? `${rest}일정 ${count}개를 바꿨어요` : `누르면 ${rest}일정 ${count}개가 바뀌어요`);
    }
    if (unbooked) {
      unbooked.press.setAttribute('aria-pressed', String(isUnbooked()));
      say(unbooked.said, isUnbooked() ? `15:55부터 ${unbooked.count}개를 바꿨어요` : `누르면 15:55부터 ${unbooked.count}개가 바뀌어요`);
    }
    for (const stop of stops) {
      stop.swap?.();
      if (!stop.routes) continue;
      // 앞 일정을 뺐거나 비 때문에 다른 곳에 있었으면 홈과 같은 출발점으로 길찾기를 바꾼다.
      const { routes } = shown(stop.item);
      const next = routeLinks(routes ?? []);
      next.hidden = !routes;
      if (next.isEqualNode(stop.routes)) continue;
      stop.routes.replaceWith(next);
      stop.routes = next;
    }
  };

  const renderStops = () => {
    const { phase, current } = state();
    renderSwaps();
    for (const { item, li, input, restore: undo } of stops) {
      const dropped = isDropped(item.id);
      // 출발 전에는 체크할 일이 없으므로 일정 화면을 원래 모습 그대로 둔다.
      input.parentElement.hidden = phase === 'before' || dropped;
      undo.hidden = !dropped;
      input.checked = checks.isDone(item.id);
      input.setAttribute('aria-label', `${li.querySelector('h4').textContent} 완료`);
      li.classList.toggle('is-done', input.checked);
      li.classList.toggle('is-dropped', dropped);
      // 지금 일정이 되는 순간에만 펼친다. 손으로 접으면 그대로 둔다.
      if (item === current && !li.classList.contains('is-now')) for (const more of li.querySelectorAll('details.more')) more.open = true;
      li.classList.toggle('is-now', item === current);
      if (item === current) li.setAttribute('aria-current', 'time');
      else li.removeAttribute('aria-current');
    }
  };

  /* ───── 오늘의 발견 ───── */
  // 사진을 통째로 누르게 하고, 출처 링크는 아이가 잘못 누르지 않게 사진 아래로 옮긴다.
  const findDays = [...document.querySelectorAll('.finds[data-finds]')].map((node) => {
    const day = Number(node.dataset.finds);
    const cards = trip.finds.filter((find) => find.day === day).map(({ id, title }) => {
      const li = document.getElementById(id);
      const figure = li.querySelector('.ph');
      const credit = figure.querySelector('.credit');
      const back = el('span', 'find-back', '찾았어요');
      back.setAttribute('aria-hidden', 'true');
      const press = button(id, 'find-press', '', `${title} 찾았어요`, () => {
        node.classList.add('can-turn'); // 처음 열 때는 돌지 않고, 누른 뒤에만 돈다.
        checks.setPref(`find:${id}`, isFound(id) ? '' : '1');
      });
      const photo = el('div', 'find-photo');
      figure.before(photo);
      photo.append(el('div', 'find-card', figure, back), press);
      if (credit) li.append(credit);
      return { id, li, press };
    });
    return { day, node, guide: node.querySelector('h4 + p'), cards };
  });
  const renderFinds = () => {
    for (const { day, node, guide, cards } of findDays) {
      const live = trip.now() >= trip.clock(day, '00:00');
      const text = live
        ? `${foundText(day, ['찾으면 사진을 눌러요', (n) => `세 개 중 ${n} 찾았어요`, '세 개 모두 찾았어요'])}. 이 휴대폰에만 남아요.`
        : '여행 중에 찾으면 눌러요.';
      if (guide.textContent !== text) guide.textContent = text;
      node.classList.toggle('is-live', live);
      for (const { id, li, press } of cards) {
        press.hidden = !live;
        press.setAttribute('aria-pressed', String(isFound(id)));
        li.classList.toggle('is-found', isFound(id));
      }
    }
  };

  // 여행 중에 주소의 위치 표시 없이 열면 지금(없으면 다음) 일정으로 간다.
  // 지도에 다녀오거나 새로고침한 때는 브라우저가 기억한 위치를 그대로 둔다.
  const goToNow = () => {
    const type = performance.getEntriesByType('navigation')[0]?.type ?? 'navigate';
    if (type !== 'navigate') return;
    const wanted = location.hash.slice(1);
    let id = trip.stepAt(wanted, trip.now()); // 위치가 있으면 완료 체크로 늘어난 높이만큼 다시 맞춘다.
    // 브라우저도 다 불러온 뒤에 주소의 자리로 한 번 더 간다. 주소를 바꿔 두지 않으면 안내의 처음으로 되돌아간다.
    if (id !== wanted) location.replace(`#${id}`);
    if (!id) {
      const now = state();
      if (now.phase !== 'during') return;
      const target = now.current ?? (now.nextIsTomorrow ? null : now.next);
      id = target?.id ?? `day-${now.day}`;
    }
    land(document.getElementById(id));
  };
  // 그 자리로 가서 자리를 잡는다. 글꼴과 사진이 늦게 오면 높이가 바뀌므로 다 오고 3초 뒤까지 다시 맞춘다.
  // 그사이 화면을 만지면 바로 그만둔다.
  const land = (node) => {
    if (!node) return;
    const jump = () => node.scrollIntoView({ block: 'start', behavior: 'instant' });
    const watch = new ResizeObserver(jump);
    const stop = () => watch.disconnect();
    jump();
    watch.observe(document.body);
    for (const name of ['wheel', 'touchstart', 'keydown', 'pointerdown']) window.addEventListener(name, stop, { once: true, passive: true });
    const settle = () => document.fonts.ready.then(() => setTimeout(stop, 3000));
    if (document.readyState === 'complete') settle();
    else window.addEventListener('load', settle, { once: true });
  };

  const dayLinks = [...document.querySelectorAll('.date-nav a')];
  const markDay = () => {
    const line = document.querySelector('.date-nav').getBoundingClientRect().bottom + 60;
    const days = [...document.querySelectorAll('.itinerary[data-day]')];
    const seen = days.filter((day) => day.getBoundingClientRect().top <= line).at(-1) ?? days[0];
    for (const item of dayLinks) {
      if (item.dataset.day === seen.dataset.day) item.setAttribute('aria-current', 'true');
      else item.removeAttribute('aria-current');
    }
  };

  const render = () => {
    if (home) renderHome();
    if (stops.length) renderStops();
    renderFinds();
  };
  render();
  window.addEventListener('osaka:checks', render);

  let shownDay = state().day;
  const tick = () => {
    if (document.hidden) {
      // 적던 칸에서 나와야 다시 켰을 때 화면이 지금 시각으로 바뀐다.
      if (document.activeElement?.matches('.best')) document.activeElement.blur();
      return;
    }
    const { day } = state();
    if (day !== shownDay) {
      shownDay = day;
      lastDone = null;
      lateOpen = false;
      window.dispatchEvent(new CustomEvent('osaka:day'));
    }
    render();
  };
  setInterval(tick, MINUTE / 2);
  document.addEventListener('visibilitychange', tick);

  if (dayLinks.length) {
    // 이 화면 안에서 안내를 눌러도 지금 할 단계로 간다.
    document.addEventListener('click', (event) => {
      const id = event.target.closest?.('a[href^="#"]')?.hash.slice(1);
      const step = id && trip.stepAt(id, trip.now());
      if (!step || step === id) return;
      event.preventDefault();
      history.pushState(null, '', `#${step}`);
      land(document.getElementById(step));
    });
    goToNow();
    markDay();
    let queued = false;
    window.addEventListener('scroll', () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; markDay(); });
    }, { passive: true });
  }
})();
