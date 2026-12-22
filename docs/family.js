// 가족 공유 연결 화면. 가족용 링크(#join=…)로 들어오면 바로 연결한다.
(() => {
  const sync = window.OsakaSync;
  const status = document.querySelector('[data-family-status]');
  const sections = [...document.querySelectorAll('[data-family]')];
  const show = (name) => { for (const section of sections) section.hidden = section.dataset.family !== name; };

  if (window.OsakaTrip.preview) {
    status.textContent = '미리보기에서는 공유를 쓰지 않아요.';
    return;
  }

  const codeIn = (text) => /#join=([\w.-]+)/.exec(text)?.[1] ?? null;
  const linkFor = (code) => `${location.origin}${location.pathname}#join=${code}`;
  const joining = codeIn(location.hash);
  // 메신저 안 브라우저는 저장소가 따로라서, 연결 정보를 지우지 않고 평소 브라우저로 보낸다.
  const inApp = /KAKAOTALK|NAVER\(inapp|Line\/|Instagram|FBAN|FBAV/i.test(navigator.userAgent);

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      status.textContent = '링크를 복사했어요.';
    } catch {
      window.getSelection().removeAllRanges();
      status.textContent = '복사하지 못했어요. 메뉴의 공유나 복사를 써 주세요.';
    }
  };
  for (const button of document.querySelectorAll('[data-family-copy]')) {
    button.addEventListener('click', () => copy(linkFor(sync.code() ?? joining)));
  }

  if (inApp && joining) {
    status.textContent = '아직 연결하지 않았어요';
    if (/KAKAOTALK/i.test(navigator.userAgent)) {
      const open = document.querySelector('[data-family-open]');
      open.href = `kakaotalk://web/openExternal?url=${encodeURIComponent(location.href)}`;
      open.hidden = false;
    }
    show('in-app');
    return;
  }

  const render = () => {
    status.textContent = sync.describe();
    show(sync.status().connected ? 'on' : 'off');
  };
  const connect = async (code) => {
    let accepted = false;
    try {
      accepted = sync.connect(code);
    } catch {
      status.textContent = '이 브라우저에 저장할 수 없어 연결하지 못했어요. 개인정보 보호 브라우징을 끄고 다시 열어 주세요.';
      return;
    }
    if (!accepted) {
      status.textContent = '연결하지 못했어요. 링크나 암호가 빠짐없이 들어갔는지 확인해 주세요.';
      return;
    }
    render();
    await sync.sync();
  };

  window.addEventListener('osaka:sync', render);
  render();
  document.querySelector('[data-family-off]').addEventListener('click', () => {
    sync.disconnect();
    status.textContent = '연결을 해제했어요. 체크는 이 휴대폰에 남아 있어요.';
  });
  document.querySelector('[data-family-join]').addEventListener('submit', (event) => {
    event.preventDefault();
    connect(codeIn(document.getElementById('family-link').value));
  });
  document.querySelector('[data-family-create]').addEventListener('submit', (event) => {
    event.preventDefault();
    const id = /^https:\/\/script\.google\.com\/macros\/s\/([\w-]+)\/exec$/.exec(document.getElementById('family-url').value.trim())?.[1];
    connect(`${id ?? ''}.${document.getElementById('family-key').value.trim()}`);
  });
  // 이미 열린 화면에 새 가족용 링크를 붙여 넣은 경우
  window.addEventListener('hashchange', () => { if (codeIn(location.hash)) location.reload(); });
  if (location.hash.startsWith('#join=')) {
    history.replaceState(null, '', location.pathname);
    connect(joining);
  }
})();
