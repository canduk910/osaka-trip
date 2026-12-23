// 모든 페이지 공통. characters.js와 같은 전역 공간을 쓰므로 이름이 새지 않게 함수 안에 둔다.
(() => {
  const root = document.documentElement;

  // 예전 한 페이지 주소(#day-3, #checklist 등)로 들어오면 새 페이지로 보낸다.
  // 스크립트가 없으면 홈의 같은 위치에 새 페이지로 가는 링크가 보인다.
  const isHome = root.classList.contains('home-page');
  const legacy = {
    'day-1': './itinerary.html#day-1',
    'day-2': './itinerary.html#day-2',
    'day-3': './itinerary.html#day-3',
    'day-4': './itinerary.html#day-4',
    routes: './itinerary.html',
    checklist: './checklist.html',
    practical: './transport.html',
    delay: './transport.html#delay',
  };
  const redirectLegacy = () => {
    const fragment = location.hash.slice(1);
    if (!Object.hasOwn(legacy, fragment)) return false;
    location.replace(legacy[fragment]);
    return true;
  };
  if (isHome && redirectLegacy()) {
    return;
  }
  if (isHome) {
    window.addEventListener('hashchange', redirectLegacy);
  }

  // 체크리스트: 저장된 상태를 복원하고 몇 개 확인했는지 글자로 보여 준다.
  const trip = window.OsakaTrip;
  const checks = window.OsakaChecks;
  const checkItems = [...document.querySelectorAll('.checklist input[type="checkbox"]')];
  const checkCount = document.querySelector('[data-check-count]');
  if (checks && checkItems.length) {
    const showChecks = () => {
      for (const item of checkItems) item.checked = checks.isDone(item.id);
      const done = checkItems.filter((item) => item.checked).length;
      checkCount.textContent = `${checkItems.length}개 중 ${done}개 확인했어요`;
      checkCount.hidden = false;
      const meter = document.querySelector('[data-check-meter]');
      meter.hidden = false;
      meter.querySelector('i').style.setProperty('--p', `${Math.round((done / checkItems.length) * 100)}%`);
    };
    for (const item of checkItems) {
      item.addEventListener('change', () => checks.setDone(item.id, item.checked));
    }
    window.addEventListener('osaka:checks', showChecks);
    showChecks();

    // 열 때 이미 마친 것은 이름만 남기고, 묶음을 다 마쳤으면 맨 뒤로 보낸다. 그래야 남은 일이 먼저 보인다.
    // 체크하는 순간에는 자리를 바꾸지 않는다. '설명 보기'를 누르거나 주소가 그 항목을 가리키면 다시 펼친다.
    const target = location.hash.slice(1);
    for (const item of checkItems.filter((input) => input.checked && input.id !== target)) {
      const li = item.closest('.checklist > li');
      const more = document.createElement('button');
      more.type = 'button';
      more.className = 'text-btn';
      more.textContent = '설명 보기';
      more.setAttribute('aria-label', `${li.querySelector('strong').textContent} 설명 보기`);
      more.addEventListener('click', () => {
        li.classList.remove('is-folded');
        more.remove();
        item.focus({ preventScroll: true });
      });
      li.classList.add('is-folded');
      li.append(more);
    }
    const lists = [...document.querySelectorAll('.checklist')];
    const finished = lists.filter((list) => [...list.querySelectorAll('input')].every((input) => input.checked));
    if (finished.length < lists.length) for (const list of finished) list.parentElement.append(list.previousElementSibling, list);
    if (finished.length && target) document.getElementById(target)?.scrollIntoView();
  }

  // 홈 바로 가기: 체크리스트 진행 수
  const summaryCard = document.querySelector('[data-check-ids]');
  const summary = summaryCard?.querySelector('[data-check-summary]');
  if (checks && summary) {
    const updateSummary = () => {
      const ids = summaryCard.dataset.checkIds.split(' ');
      const done = ids.filter(checks.isDone).length;
      const note = document.createElement('small');
      note.textContent = done === ids.length ? '모두 확인' : '확인함';
      summary.replaceChildren(`${done}/${ids.length} `, note);
      summaryCard.querySelector('[data-check-bar]')?.style.setProperty('--p', `${Math.round((done / ids.length) * 100)}%`);
    };
    window.addEventListener('osaka:checks', updateSummary);
    updateSummary();
  }

  // 높이를 재서 고정 메뉴가 내용과 포커스를 가리지 않게 한다.
  const observeHeight = (element, property, onlyWhenFixed) => {
    if (!element) return;
    const update = () => {
      const fixed = getComputedStyle(element).position === 'fixed';
      const height = onlyWhenFixed && !fixed ? 0 : element.offsetHeight;
      if (onlyWhenFixed || height) {
        root.style.setProperty(property, `${height}px`);
      }
    };
    update();
    if ('ResizeObserver' in window) {
      new ResizeObserver(update).observe(element);
    }
    window.addEventListener('resize', update);
  };
  observeHeight(document.querySelector('.date-nav'), '--nav-h', false);
  observeHeight(document.querySelector('.app-bar'), '--bar-h', false);

  // 홈 첫 화면: 출발까지 남은 날, 여행 중에는 몇째 날인지 보여 준다. 날짜는 일본·한국 시각 기준이다.
  const countdown = document.querySelector('[data-countdown]');
  const tripDay = () => Math.floor((trip.now() - trip.firstDay) / trip.dayMs) + 1;
  if (trip && countdown) {
    const badge = countdown.querySelector('b');
    const text = countdown.querySelector('span');
    const updateCountdown = () => {
      const day = tripDay();
      if (day < 1) {
        badge.textContent = `D-${1 - day}`;
        text.textContent = '1월 31일 출발까지';
      } else if (day <= trip.dates.length) {
        badge.textContent = `${day}일째`;
        text.textContent = '여행 중이에요';
      } else {
        badge.textContent = '끝';
        text.textContent = '잘 다녀왔어요';
      }
    };
    updateCountdown();
    window.addEventListener('osaka:day', updateCountdown);
  }
  observeHeight(document.querySelector('.tabbar'), '--tabbar-h', true);

  // 홈 달력: 날짜를 고르면 그날 핵심 일정만 아래에 보여 준다.
  const dayLinks = [...document.querySelectorAll('.cal-day[data-day]')];
  const panels = [...document.querySelectorAll('.day-panel[data-panel]')];
  if (dayLinks.length && panels.length) {
    const status = document.querySelector('[data-selected-status]');
    for (const hint of document.querySelectorAll('.hint-js')) hint.hidden = false;
    for (const hint of document.querySelectorAll('.hint-nojs')) hint.hidden = true;

    const select = (day, announce) => {
      for (const link of dayLinks) {
        if (link.dataset.day === day) {
          link.setAttribute('aria-current', 'true');
        } else {
          link.removeAttribute('aria-current');
        }
      }
      for (const panel of panels) {
        panel.hidden = panel.dataset.panel !== day;
      }
      if (announce && status) {
        const title = panels.find((panel) => panel.dataset.panel === day)?.querySelector('.panel-date')?.textContent;
        status.textContent = `${title} 일정을 달력 아래에 보여 줘요.`;
      }
    };

    const selectToday = () => {
      const day = trip ? String(tripDay()) : '';
      select(dayLinks.some((link) => link.dataset.day === day) ? day : dayLinks[0].dataset.day, false);
    };
    selectToday();
    window.addEventListener('osaka:day', selectToday);

    for (const link of dayLinks) {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        select(link.dataset.day, true);
        window.dispatchEvent(new CustomEvent('osaka:pick-day', { detail: link.dataset.day }));
        const panel = panels.find((item) => item.dataset.panel === link.dataset.day);
        const rect = panel.getBoundingClientRect();
        const bottomLimit = window.innerHeight - (parseFloat(getComputedStyle(root).getPropertyValue('--tabbar-h')) || 0);
        if (rect.top > bottomLimit - 120) {
          panel.scrollIntoView({ block: 'start' });
        }
      });
    }

    // 인쇄에는 네 날짜를 모두 싣는다.
    const hiddenPanels = new Set();
    window.addEventListener('beforeprint', () => {
      for (const panel of panels) {
        if (panel.hidden) {
          hiddenPanels.add(panel);
          panel.hidden = false;
        }
      }
    });
    window.addEventListener('afterprint', () => {
      for (const panel of hiddenPanels) panel.hidden = true;
      hiddenPanels.clear();
    });
  }

  // '본문으로'와 '맨 위로'는 주소를 바꾸지 않고 옮긴다. 주소가 바뀌면 펼쳐 둔 여행지가 닫힌다.
  const main = document.getElementById('main');
  for (const jump of document.querySelectorAll('.skip-link, a[href="#top"]')) {
    jump.addEventListener('click', (event) => {
      event.preventDefault();
      main.tabIndex = -1;
      main.focus({ preventScroll: true });
      window.scrollTo({ top: 0 });
    });
  }

  // 주소가 접힌 곳이나 일정 하나를 가리키면 펼쳐 둔다(홈의 '자세히', 주문 바로 열기).
  const openTarget = () => {
    const target = document.getElementById(location.hash.slice(1));
    if (!target) return;
    const outer = target.closest('details');
    const wasClosed = outer && outer !== target && !outer.open;
    const folded = target.matches('.day-list > li') ? target.querySelectorAll('details.more') : [];
    for (const box of [outer, ...folded]) if (box) box.open = true;
    if (wasClosed) target.scrollIntoView(); // 접힌 줄 안의 한 줄이면 펼친 다음에 그 자리로 간다.
  };
  openTarget();
  window.addEventListener('hashchange', openTarget);

  // 미리보기(?now=)라는 것을 모든 화면 맨 위에 알리고, 어느 화면으로 가도 이어지게 한다.
  const preview = /^\d{4}-(\d\d)-(\d\d)T(\d\d:\d\d)$/.exec(new URLSearchParams(location.search).get('now') ?? '');
  if (preview) {
    const note = document.createElement('p');
    note.className = 'preview-note';
    const leave = document.createElement('a');
    leave.href = location.pathname;
    leave.textContent = '끝내기';
    note.append(`미리보기 ${Number(preview[1])}/${Number(preview[2])} ${preview[3]} · 체크는 저장되지 않아요 `, leave);
    document.querySelector('.app-bar').after(note);
    document.addEventListener('click', (event) => {
      const target = event.target.closest?.('a[href^="./"]');
      if (!target) return;
      const url = new URL(target.href);
      url.search = location.search;
      target.href = url.href;
    }, true);
  }

  // 보낼 메시지 복사
  for (const button of document.querySelectorAll('[data-copy]')) {
    if (!navigator.clipboard) break;
    button.hidden = false;
    button.addEventListener('click', () => navigator.clipboard.writeText(document.getElementById(button.dataset.copy).textContent)
      .then(() => { button.textContent = '복사했어요'; }, () => { button.textContent = '글을 길게 눌러 복사해 주세요'; }));
  }

  // 인쇄할 때 접혀 있는 질문과 답도 함께 나오도록 펼쳤다가 되돌린다.
  const closedDetails = new Set();
  window.addEventListener('beforeprint', () => {
    for (const item of document.querySelectorAll('details:not([open])')) {
      closedDetails.add(item);
      item.open = true;
    }
  });
  window.addEventListener('afterprint', () => {
    for (const item of closedDetails) {
      item.open = false;
    }
    closedDetails.clear();
  });

  // 안내 페이지를 오프라인용으로 저장한다. 실패해도 화면에는 영향이 없다.
  if ('serviceWorker' in navigator) {
    const save = () => navigator.serviceWorker.ready
      .then((registration) => registration.active?.postMessage('save-guide'))
      .catch(() => {});
    // 새 버전이 넘겨받으면 그 버전에도 저장하라고 알린다. 안 그러면 한 번 더 열 때까지 예전 화면이 섞인다.
    navigator.serviceWorker.addEventListener('controllerchange', save);
    navigator.serviceWorker.register('./sw.js').then(save, () => {});
  }
})();
