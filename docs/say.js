// 일본어로 보여 주기. 문장과 메뉴는 say.html에 있고, 여기서는 누르면 크게 보여 주는 일만 한다.
// 고른 개수는 저장하지 않는다.
(() => {
  const page = document.querySelector('.say');
  if (!page || typeof HTMLDialogElement === 'undefined') return;

  const make = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  };
  const copy = (source) => [...source.childNodes].map((node) => node.cloneNode(true));

  // 화면 전체를 채우는 흰 종이 한 장
  const sheet = make('dialog', 'say-sheet');
  sheet.setAttribute('aria-label', '점원에게 보여 줄 일본어');
  const area = make('div', 'say-area');
  const big = make('div', 'say-big');
  big.lang = 'ja';
  area.append(big);
  const meaning = make('p', 'say-meaning');
  const close = make('button', 'say-close', '닫기');
  close.type = 'button';
  sheet.append(area, meaning, close);
  document.body.append(sheet);

  // 낱말이 중간에서 잘리지 않고 화면에 다 들어가는 가장 큰 글자를 찾는다.
  const fit = () => {
    if (!sheet.open) return;
    for (let size = 120; size >= 18; size -= 2) {
      big.style.fontSize = `${size}px`;
      if (big.scrollWidth <= area.clientWidth && big.offsetHeight <= area.clientHeight) break;
    }
  };

  // 보여 주는 동안 화면이 꺼지지 않게 한다. 지원하지 않으면 넘어간다.
  let lock = null;
  const release = () => { lock?.release().catch(() => {}); lock = null; };
  const stayAwake = async () => {
    try {
      const wanted = await navigator.wakeLock?.request('screen');
      if (!wanted) return;
      release();
      lock = wanted;
      if (!sheet.open) release();
    } catch { /* 배터리 절약 상태 등에서는 거절될 수 있다 */ }
  };

  // 뒤로 가기로도 닫히게 기록을 하나 쌓는다. 닫을 때는 언제나 그 기록을 되돌린다.
  const isShowing = () => history.state?.say === true;
  // 빠르게 두 번 누르면 두 번째는 넘긴다. 안 그러면 뜨자마자 닫히거나, 닫힌 뒤 그 아래 있던 '홈'이 눌린다.
  let quietUntil = 0;
  const quiet = () => { quietUntil = performance.now() + 400; };
  document.addEventListener('click', (event) => {
    if (event.timeStamp >= quietUntil) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  let opener = null;
  const show = (japanese, korean, from) => {
    opener = from;
    big.replaceChildren(...japanese);
    meaning.textContent = korean;
    sheet.showModal();
    history.pushState({ say: true }, '');
    fit();
    stayAwake();
    quiet();
  };
  const hide = () => { quiet(); if (isShowing()) history.back(); else sheet.close(); };
  // 크게 띄운 채 새로고침했으면 쌓아 둔 기록을 되돌린다. 위치가 되살아난 다음에 해야 화면이 맨 위로 튀지 않는다.
  // 그사이 직접 닫았거나 다른 문장을 열었으면 건드리지 않는다.
  if (isShowing()) window.addEventListener('load', () => setTimeout(() => { if (isShowing() && !sheet.open) history.back(); }), { once: true });
  sheet.addEventListener('click', hide);
  // 막을 수 없는 닫기(누른 적 없는 화면의 Esc)는 그대로 닫히게 두고, 기록은 close에서 한 번만 되돌린다.
  sheet.addEventListener('cancel', (event) => { if (event.cancelable) { event.preventDefault(); hide(); } });
  sheet.addEventListener('close', () => {
    release();
    if (isShowing()) history.back();
    opener?.focus({ preventScroll: true });
  });
  window.addEventListener('popstate', () => { if (sheet.open) sheet.close(); });
  window.addEventListener('resize', fit);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && sheet.open) stayAwake();
  });

  let wanted = null; // 홈에서 문장 하나를 바로 열었을 때(#say-nabeya)
  // 급할 때·부탁: 한국어와 일본어를 버튼 하나로 묶는다.
  for (const item of page.querySelectorAll('.say-list > li')) {
    const korean = item.querySelector('b');
    const japanese = item.querySelector('[lang="ja"]');
    const button = make('button');
    button.type = 'button';
    item.prepend(button);
    button.append(korean, japanese);
    const open = (from) => show(copy(japanese), item.dataset.meaning ?? korean.textContent, from);
    button.addEventListener('click', () => open(button));
    if (location.hash === `#${item.id}`) wanted = () => open(button);
    // 메뉴 설명 속 '잘 익혀 주세요' 같은 링크도 찾아가지 않고 바로 크게 보여 준다.
    for (const link of page.querySelectorAll(`a[href="#${item.id}"]`)) {
      link.addEventListener('click', (event) => { event.preventDefault(); open(link); });
    }
  }

  // 주문: 메뉴마다 1~5를 고르고 가게별로 모아서 보여 준다.
  for (const shop of page.querySelectorAll('.say-days details')) {
    const list = shop.querySelector('.menu');
    const order = [...list.children].map((item) => {
      const name = item.querySelector('b');
      const japanese = name.querySelector('[lang="ja"]');
      const korean = name.firstChild.textContent.trim();
      const count = make('div', 'say-count');
      count.setAttribute('role', 'group');
      count.setAttribute('aria-label', `${korean} 개수`);
      const line = { korean, japanese, unit: item.dataset.unit || 'つ', n: 0, buttons: [] };
      for (let n = 1; n <= 5; n += 1) {
        const button = make('button', '', String(n));
        button.type = 'button';
        button.setAttribute('aria-pressed', 'false');
        button.addEventListener('click', () => { line.n = line.n === n ? 0 : n; update(); });
        line.buttons.push(button);
      }
      count.append(...line.buttons);
      item.append(count);
      return line;
    });

    const go = make('button', 'say-go');
    go.type = 'button';
    const clear = make('button', 'say-clear', '지우기');
    clear.type = 'button';
    const foot = make('p', 'say-foot');
    foot.append(go, clear);
    list.after(foot);

    const update = () => {
      for (const line of order) {
        line.buttons.forEach((button, index) => button.setAttribute('aria-pressed', String(line.n === index + 1)));
      }
      const total = order.reduce((sum, line) => sum + line.n, 0);
      go.textContent = `${total}개 주문 보여 주기`;
      foot.hidden = total === 0;
    };
    clear.addEventListener('click', () => {
      for (const line of order) line.n = 0;
      update();
      order[0].buttons[0].focus({ preventScroll: true });
    });
    go.addEventListener('click', () => {
      const picked = order.filter((line) => line.n > 0);
      const please = make('span');
      please.append('これを', make('wbr'), 'ください。');
      const rows = make('ul');
      for (const line of picked) {
        const row = make('li');
        const name = make('span');
        name.append(...copy(line.japanese));
        row.append(name, make('b', '', `${line.n}${line.unit}`));
        rows.append(row);
      }
      show([please, rows], `이것을 주세요. ${picked.map((line) => `${line.korean} ${line.n}개`).join(', ')}`, go);
    });
    update();
  }

  // 아이가 말해요: 일본어 목소리가 있는 휴대폰에서는 누르면 천천히 읽어 준다. 없으면 한글 소리만 보고 말한다.
  const kid = page.querySelector('#kid');
  const giveVoice = () => {
    const voice = speechSynthesis.getVoices().find(({ lang }) => /^ja\b/i.test(lang.replace('_', '-')));
    if (!voice || kid.querySelector('button')) return;
    for (const item of kid.querySelectorAll('li')) {
      const button = make('button');
      button.type = 'button';
      button.append(...item.childNodes);
      item.append(button);
      button.addEventListener('click', () => {
        const words = item.querySelector('[lang="ja"]').cloneNode(true);
        for (const reading of words.querySelectorAll('rt')) reading.remove(); // 한자 위에 적은 읽는 법까지 두 번 읽지 않게 한다
        const line = new SpeechSynthesisUtterance(words.textContent);
        Object.assign(line, { voice, lang: 'ja-JP', rate: .8 });
        line.onstart = () => button.classList.add('is-on');
        line.onend = line.onerror = () => button.classList.remove('is-on');
        speechSynthesis.cancel();
        speechSynthesis.speak(line);
      });
    }
    for (const hint of page.querySelectorAll('[data-kid-hint]')) hint.hidden = false;
  };
  if ('speechSynthesis' in window) {
    giveVoice();
    speechSynthesis.addEventListener?.('voiceschanged', giveVoice); // 목소리 목록이 늦게 오는 휴대폰이 있다.
  }

  for (const hint of page.querySelectorAll('[data-say-hint]')) hint.hidden = false;
  // 새로고침이나 뒤로 가기로 돌아왔을 때는 다시 띄우지 않는다. 주소의 위치로 옮겨진 다음에 띄워야 포커스가 '닫기'에 남는다.
  if (wanted && performance.getEntriesByType('navigation')[0]?.type === 'navigate') setTimeout(wanted);
})();
