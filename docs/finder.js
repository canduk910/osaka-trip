// 맛집과 쇼핑 화면의 찾기. 낱말과 종류로 거르고, 고른 것은 주소에 남겨 뒤로 왔을 때 그대로 보여 준다.
(() => {
  const box = document.querySelector('.finder');
  const main = document.querySelector('main');
  if (!box) return;
  const input = box.querySelector('input');
  const count = box.querySelector('.finder-count');
  const reset = box.querySelector('.finder-reset');
  const kinds = [...box.querySelectorAll('[data-kind]')];
  const only = box.querySelector('[data-only]');
  const jump = main.querySelector('.say-jump');
  const groups = [...main.querySelectorAll('.food-meal, .food-day')];
  // 흔히 다르게 쓰는 말. 찾는 말만 화면에 적힌 말로 바꾼다.
  const SAME = [['까스', '가스'], ['야끼', '야키'], ['꼬노', '코노'], ['라면', '라멘'], ['스벅', '스타벅스'], ['덴뿌라', '튀김'], ['키즈', '어린이']];
  const plain = (text) => text.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  const wordsOf = (text) => text.trim().split(/\s+/).map(plain).map((word) => SAME.reduce((w, [from, to]) => w.replaceAll(from, to), word)).filter(Boolean);

  const shops = [...main.querySelectorAll('[data-kinds]')].map((node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('figure, .food-links, .food-src').forEach((part) => part.remove());
    // 종류 이름은 넣지 않는다. 오코노미야키만 파는 집이 '타코야키'로 나오면 안 된다.
    return { node, own: node.dataset.kinds.split(' '), text: plain(copy.textContent).replaceAll('키즈', '어린이'), only: node.hasAttribute('data-only') };
  });
  const folds = shops.filter(({ node }) => node.tagName === 'DETAILS').map(({ node }) => node);
  let kind = '';
  let opened = [];

  const show = () => {
    const words = wordsOf(input.value);
    const strict = only.getAttribute('aria-pressed') === 'true';
    const busy = Boolean(words.length || kind || strict);
    let found = 0;
    for (const shop of shops) {
      const fits = (!kind || shop.own.includes(kind)) && (!strict || shop.only) && words.every((word) => shop.text.includes(word));
      shop.node.hidden = !fits;
      found += fits;
    }
    for (const group of groups) group.hidden = !group.querySelector('[data-kinds]:not([hidden])');
    // 접어 둔 가게도 찾는 동안에는 펼치고, 끝나면 우리가 펼친 것만 다시 접는다.
    for (const node of opened) node.open = false;
    opened = busy ? folds.filter((node) => !node.hidden && !node.open) : [];
    for (const node of opened) node.open = true;
    if (jump) for (const link of jump.children) link.hidden = document.getElementById(link.hash.slice(1)).hidden;
    main.classList.toggle('is-finding', busy);
    for (const button of kinds) button.setAttribute('aria-pressed', String(button.dataset.kind === kind));
    reset.hidden = !busy;
    count.textContent = !busy ? '' : found ? `${found}곳을 찾았어요` : '맞는 곳이 없어요. 다른 말로 찾거나 종류를 바꿔 보세요';
  };
  const keep = () => {
    const url = new URL(location.href);
    const put = (name, value) => (value ? url.searchParams.set(name, value) : url.searchParams.delete(name));
    put('q', input.value.trim());
    put('kind', kind);
    put('only', only.getAttribute('aria-pressed') === 'true' ? '1' : '');
    history.replaceState(history.state, '', url);
  };
  const change = () => { show(); keep(); };
  const clear = () => {
    input.value = '';
    kind = '';
    only.setAttribute('aria-pressed', 'false');
    change();
  };

  input.addEventListener('input', change);
  box.addEventListener('submit', (event) => { event.preventDefault(); input.blur(); });
  for (const button of kinds) button.addEventListener('click', () => { kind = button.dataset.kind; change(); });
  only.addEventListener('click', () => { only.setAttribute('aria-pressed', String(only.getAttribute('aria-pressed') !== 'true')); change(); });
  reset.addEventListener('click', () => { clear(); input.focus({ preventScroll: true }); });
  // 다른 화면에서 가게를 콕 집어 왔는데 걸러져 있으면 모두 보여 준다.
  const reveal = () => {
    const target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    if (target?.closest('[hidden]')) { clear(); target.scrollIntoView(); }
  };
  window.addEventListener('hashchange', reveal);

  const start = new URLSearchParams(location.search);
  input.value = start.get('q') ?? '';
  kind = kinds.find((button) => button.dataset.kind === start.get('kind'))?.dataset.kind ?? '';
  only.setAttribute('aria-pressed', String(start.get('only') === '1'));
  box.hidden = false;
  if (jump?.hasAttribute('data-finder-instead')) jump.hidden = true;
  show();
  reveal();
})();
