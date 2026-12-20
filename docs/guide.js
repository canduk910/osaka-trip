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

  const readPreference = (key) => {
    try {
      return localStorage.getItem(`osaka-winter-2027:${key}`);
    } catch {
      return null;
    }
  };
  const savePreference = (key, value) => {
    try {
      localStorage.setItem(`osaka-winter-2027:${key}`, value);
    } catch {
      // 저장이 막혀도 이번 방문 동안은 그대로 동작한다.
    }
  };

  // 체크리스트: 저장된 상태를 복원하고 몇 개 확인했는지 글자로 보여 준다.
  const checkItems = [...document.querySelectorAll('.checklist input[type="checkbox"]')];
  const checkCount = document.querySelector('[data-check-count]');
  const updateCount = () => {
    if (!checkCount) return;
    const done = checkItems.filter((item) => item.checked).length;
    checkCount.textContent = `${checkItems.length}개 중 ${done}개 확인했어요`;
    checkCount.hidden = false;
    const meter = document.querySelector('[data-check-meter]');
    if (meter) {
      meter.hidden = false;
      meter.querySelector('i')?.style.setProperty('--p', `${Math.round((done / checkItems.length) * 100)}%`);
    }
  };
  for (const item of checkItems) {
    const storageKey = `check:${item.id}`;
    const saved = readPreference(storageKey);
    if (saved !== null) {
      item.checked = saved === 'true';
    }
    item.addEventListener('change', () => {
      savePreference(storageKey, String(item.checked));
      updateCount();
    });
  }
  updateCount();

  // 홈 바로 가기: 체크리스트 진행 수
  const summaryCard = document.querySelector('[data-check-ids]');
  const summary = summaryCard?.querySelector('[data-check-summary]');
  const updateSummary = () => {
    const ids = summaryCard.dataset.checkIds.split(' ');
    const done = ids.filter((id) => readPreference(`check:${id}`) === 'true').length;
    summary.innerHTML = '';
    summary.append(`${done}/${ids.length} `);
    const note = document.createElement('small');
    note.textContent = done === ids.length ? '모두 확인' : '확인함';
    summary.append(note);
    const bar = summaryCard.querySelector('[data-check-bar]');
    if (bar) bar.style.setProperty('--p', `${Math.round((done / ids.length) * 100)}%`);
  };
  if (summary) {
    updateSummary();
    window.addEventListener('pageshow', (event) => {
      if (event.persisted) updateSummary();
    });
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

  // 홈 첫 화면: 출발까지 남은 날, 여행 중에는 몇째 날인지 보여 준다.
  const countdown = document.querySelector('[data-countdown]');
  if (countdown) {
    const now = new Date();
    const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const start = Date.UTC(2027, 0, 31);
    const end = Date.UTC(2027, 1, 3);
    const day = 86400000;
    const badge = countdown.querySelector('b');
    const text = countdown.querySelector('span');
    if (today < start) {
      badge.textContent = `D-${Math.round((start - today) / day)}`;
      text.textContent = '1월 31일 출발까지';
    } else if (today <= end) {
      badge.textContent = `${Math.round((today - start) / day) + 1}일째`;
      text.textContent = '여행 중이에요';
    } else {
      badge.textContent = '끝';
      text.textContent = '잘 다녀왔어요';
    }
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

    const today = new Date();
    const pad = (value) => String(value).padStart(2, '0');
    const iso = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const todayLink = dayLinks.find((link) => link.querySelector('time')?.getAttribute('datetime') === iso);
    select(todayLink ? todayLink.dataset.day : dayLinks[0].dataset.day, false);

    for (const link of dayLinks) {
      link.addEventListener('click', (event) => {
        event.preventDefault();
        select(link.dataset.day, true);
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
})();
