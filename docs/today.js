// 홈의 "지금 / 다음"과 준비 목록, 상세 일정의 완료 체크와 현재 위치 표시.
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
  const state = () => trip.stateAt(trip.now(), checks.isDone);
  const detail = (item) => `./itinerary.html#${item.id}`;

  const until = (ms) => {
    const minutes = Math.max(1, Math.ceil((ms - trip.now()) / MINUTE));
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (!hours) return `${rest}분 뒤`;
    return rest ? `${hours}시간 ${rest}분 뒤` : `${hours}시간 뒤`;
  };

  /* ───── 홈 ───── */
  const home = document.querySelector('[data-today]');
  let lastDone = null; // 방금 완료한 항목. 잘못 눌렀을 때 되돌린다.

  const button = (action, className, text, label, onClick) => {
    const node = el('button', className, text);
    node.type = 'button';
    node.dataset.action = action;
    node.setAttribute('aria-label', label);
    node.addEventListener('click', onClick);
    return node;
  };
  const finish = (item) => {
    lastDone = item;
    checks.setDone(item.id, true);
    home.querySelector('[data-action="undo"]')?.focus({ preventScroll: true });
  };

  const mainStop = (label, item, timing, isNow) => el('li', isNow ? 'now' : '',
    el('span', 'time', el('span', 'label', `${label} `), item.time, timing),
    el('h2', '', item.title),
    el('p', 'panel-links',
      isNow ? button('done', 'panel-link', '완료', `${item.title} 완료`, () => finish(item)) : null,
      link('panel-link quiet', detail(item), '자세히'),
      item.mapUrl ? link('panel-link quiet', item.mapUrl, '지도') : null),
    item.routes ? el('ul', 'route-links', ...item.routes.map((route) => {
      const node = link('', route.url, el('span', '', route.how));
      node.append(` ${route.label} 경로`);
      return el('li', '', node);
    })) : null);

  const smallStop = (label, time, title, href, timing) => el('li', '',
    el('span', 'time', el('span', 'label', label), time ? ` ${time}` : '', timing),
    link('what', href, title));

  const section = (day, title, aside, list, ...notes) => {
    const node = el('div', '', el('div', 'today-head', el('p', 'panel-date', title), aside), list, ...notes);
    node.dataset.day = day;
    return node;
  };

  const tripView = (now) => {
    const { current, next, nextIsTomorrow } = now;
    const nextLabel = nextIsTomorrow ? '내일' : '다음';
    const nextTiming = next && !nextIsTomorrow ? el('span', 'until', ` · ${until(next.startMs)}`) : null;
    const list = el('ol', 'panel-list today-list');
    if (current) {
      list.append(mainStop('지금', current, null, true));
      if (next) list.append(smallStop(nextLabel, next.time, next.title, detail(next), nextTiming));
    } else if (next) {
      list.append(mainStop(nextLabel, next, nextTiming, false));
    } else {
      list.append(el('li', '', el('h2', '', '여행 일정을 모두 마쳤어요')));
    }
    const notes = [];
    if (lastDone && checks.isDone(lastDone.id)) {
      const item = lastDone;
      notes.push(el('p', 'today-note', `완료: ${item.title} `, button('undo', 'today-undo', '되돌리기', `${item.title} 완료 되돌리기`, () => {
        lastDone = null;
        checks.setDone(item.id, false);
        home.querySelector('[data-action="done"]')?.focus({ preventScroll: true });
      })));
    }
    if (!notes.length && now.missed.length) {
      notes.push(el('p', 'today-note', link('', detail(now.missed[0]), `아직 체크 안 한 지난 일정 ${now.missed.length}개`)));
    }
    return section(now.day, `${trip.dates[now.day - 1]} · ${now.day}일째`,
      el('p', '', `${now.total}개 중 ${now.done}개 완료`), list, ...notes);
  };

  const prepView = () => {
    const pending = trip.pendingPrep(checks.isDone).slice(0, 2);
    if (!pending.length) return null;
    const list = el('ul', 'panel-list today-list');
    for (const item of pending) {
      const left = Math.floor((Date.parse(`${item.due}T00:00:00+09:00`) - trip.now()) / trip.dayMs) + 1;
      const due = left < 0 ? '목표일 지남' : left === 0 ? '오늘까지' : `${left}일 남음`;
      list.append(smallStop(due, '', item.title, `./checklist.html#${item.id}`, null));
    }
    return section(2, '곧 챙길 준비', link('', './checklist.html', '전체 보기'), list);
  };

  const renderHome = () => {
    const now = state();
    root.classList.toggle('trip-now', now.phase === 'during');
    const card = now.phase === 'during' ? tripView(now) : now.phase === 'before' ? prepView() : null;
    // 1분마다 다시 그려도 누르려던 버튼의 포커스를 잃지 않게 한다.
    const action = home.contains(document.activeElement) ? document.activeElement.dataset.action : null;
    home.replaceChildren(...(card ? [card] : []));
    home.hidden = !card;
    if (action) home.querySelector(`[data-action="${action}"]`)?.focus({ preventScroll: true });
  };

  /* ───── 상세 일정 ───── */
  const stops = trip.items
    .map((item) => ({ item, li: document.getElementById(item.id) }))
    .filter(({ li }) => li?.closest('.day-list'));

  for (const stop of stops) {
    const input = el('input');
    input.type = 'checkbox';
    input.setAttribute('aria-label', `${stop.li.querySelector('h4').textContent} 완료`);
    input.addEventListener('change', () => checks.setDone(stop.item.id, input.checked));
    stop.input = input;
    stop.li.querySelector('.slot').append(el('label', 'done-check', input, el('span', '', '완료')));
  }
  const renderStops = () => {
    const { phase, current } = state();
    // 출발 전에는 체크할 일이 없으므로 일정 화면을 원래 모습 그대로 둔다.
    for (const { input } of stops) input.parentElement.hidden = phase === 'before';
    for (const { item, li, input } of stops) {
      input.checked = checks.isDone(item.id);
      li.classList.toggle('is-done', input.checked);
      li.classList.toggle('is-now', item === current);
      if (item === current) li.setAttribute('aria-current', 'time');
      else li.removeAttribute('aria-current');
    }
  };

  // 여행 중에 주소의 위치 표시 없이 열면 지금(없으면 다음) 일정으로 간다.
  // 지도에 다녀오거나 새로고침한 때는 브라우저가 기억한 위치를 그대로 둔다.
  const goToNow = () => {
    const type = performance.getEntriesByType('navigation')[0]?.type ?? 'navigate';
    if (type !== 'navigate') return;
    let id = location.hash.slice(1); // 위치가 있으면 완료 체크로 늘어난 높이만큼 다시 맞춘다.
    if (!id) {
      const now = state();
      if (now.phase !== 'during') return;
      const target = now.current ?? (now.nextIsTomorrow ? null : now.next);
      id = target?.id ?? `day-${now.day}`;
    }
    const node = document.getElementById(id);
    if (!node) return;
    const jump = () => node.scrollIntoView({ block: 'start', behavior: 'instant' });
    jump();
    // 글꼴이 늦게 오면 높이가 바뀌므로, 그사이 직접 움직이지 않았을 때만 한 번 더 맞춘다.
    let moved = false;
    for (const name of ['wheel', 'touchstart', 'keydown', 'pointerdown']) {
      window.addEventListener(name, () => { moved = true; }, { once: true, passive: true });
    }
    window.addEventListener('load', () => document.fonts.ready.then(() => { if (!moved) jump(); }), { once: true });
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

  /* ───── 미리보기 ───── */
  if (trip.preview) {
    const shown = new Date(trip.now() + 9 * 60 * MINUTE).toISOString();
    const note = el('p', 'preview-note', `미리보기 ${Number(shown.slice(5, 7))}/${Number(shown.slice(8, 10))} ${shown.slice(11, 16)} · 체크는 저장되지 않아요 `, link('', location.pathname, '끝내기'));
    document.querySelector('.app-bar').after(note);
    // 홈과 일정을 오가도 미리보기가 이어지게 한다.
    document.addEventListener('click', (event) => {
      const target = event.target.closest('a[href^="./"]');
      if (!target) return;
      const url = new URL(target.href);
      url.search = location.search;
      target.href = url.href;
    }, true);
  }

  const render = () => {
    if (home) renderHome();
    if (stops.length) renderStops();
  };
  render();
  window.addEventListener('osaka:checks', render);

  let shownDay = state().day;
  const tick = () => {
    if (document.hidden) return;
    const { day } = state();
    if (day !== shownDay) {
      shownDay = day;
      lastDone = null;
      window.dispatchEvent(new CustomEvent('osaka:day'));
    }
    render();
  };
  setInterval(tick, MINUTE / 2);
  document.addEventListener('visibilitychange', tick);

  if (dayLinks.length) {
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
