// 오프라인 티켓 지갑. 파일 원본 바이트와 메타데이터는 IndexedDB에 저장한다.
// 파일 이름, 직접 입력한 이름표 등 사용자가 넣는 값은 모두 textContent로만 표시한다.
(() => {
  'use strict';

  const DB_NAME = 'osaka-ticket-wallet';
  const DB_VERSION = 1;
  const STORE = 'tickets';
  const SW_READY_TIMEOUT_MS = 10000;
  // 오프라인 준비 확인에 쓰는 지갑 셸 파일 목록 (sw.js의 SHELL_FILES와 같은 경로여야 한다).
  const SHELL_FILES = ['tickets.html', 'tickets.js', 'guide.js', 'styles.css', 'assets/favicon.png'];

  const KIND_LABELS = {
    'usj-studio': 'USJ 스튜디오 패스',
    'usj-express': 'USJ 익스프레스 패스',
    'pokemon-cafe': '포켓몬 카페 예약',
    'lucua': '루쿠아 정리권',
    'other': '기타 티켓',
  };

  const els = {
    dbStatus: document.querySelector('[data-db-status]'),
    swStatus: document.querySelector('[data-sw-status]'),
    msg: document.querySelector('[data-wallet-msg]'),
    kind: document.querySelector('[data-ticket-kind]'),
    kindCustomWrap: document.querySelector('[data-kind-custom]'),
    kindCustom: document.querySelector('[data-ticket-kind-custom]'),
    files: document.querySelector('[data-ticket-files]'),
    section: document.querySelector('[data-wallet-list]'),
    list: document.querySelector('[data-ticket-list]'),
    fileList: document.querySelector('[data-ticket-files-list]'),
  };

  let db = null;

  const say = (text) => {
    els.msg.textContent = text;
  };

  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `t-${Date.now()}-${Math.random().toString(36).slice(2)}`);

  // --- IndexedDB 헬퍼 ---
  const openDB = () => new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains(STORE)) {
        database.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('blocked'));
  });

  const txDone = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });

  const getAll = () => new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });

  const putRecord = (record) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(record);
    return txDone(tx);
  };

  const deleteRecord = (id) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    return txDone(tx);
  };

  // --- 파일 형식 검사 ---
  // 매직 바이트로 앞부분을 확인하고, PDF는 끝의 %%EOF 표식까지 확인한다.
  // 텍스트 파일에 %PDF- 글자만 붙인 가짜 PDF는 거부한다. 저장할 때는 원본 바이트를 그대로 쓴다.
  const detectType = async (file) => {
    if (!file.size) return null;
    const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
    const startsWith = (sig) => sig.every((byte, index) => head[index] === byte);
    if (startsWith([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])) return 'image/png';
    if (startsWith([0xFF, 0xD8, 0xFF])) return 'image/jpeg';
    // PDF 헤더(%PDF-)는 앞 1024바이트 안에, 끝 표식(%%EOF)은 뒤 1024바이트 안에 있어야 한다.
    const headText = new TextDecoder('latin1').decode(head);
    if (!headText.includes('%PDF-')) return null;
    const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 1024)).arrayBuffer());
    if (!new TextDecoder('latin1').decode(tail).includes('%%EOF')) return null;
    return 'application/pdf';
  };

  const pad = (value) => String(value).padStart(2, '0');
  const formatSize = (size) => (size >= 1048576 ? `${(size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(size / 1024))} KB`);
  const formatDate = (ts) => {
    const d = new Date(ts);
    return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const make = (tag, className, ...children) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    node.append(...children);
    return node;
  };
  const button = (text, onClick, className = 'text-btn') => {
    const node = make('button', className, text);
    node.type = 'button';
    node.addEventListener('click', onClick);
    return node;
  };

  // --- 보여 주는 화면: 같은 종류의 티켓을 흰 화면에 한 장씩, 옆으로 넘긴다 ---
  // 삭제 같은 버튼은 여기에 두지 않는다. 직원 앞에서 잘못 누르면 안 된다.
  const sheet = make('dialog', 'ticket-sheet');
  sheet.setAttribute('aria-labelledby', 'ticket-sheet-title');
  const title = make('h2');
  title.id = 'ticket-sheet-title';
  const place = make('b');
  const fileName = make('span');
  const pages = make('div', 'ticket-pages');
  pages.tabIndex = 0;
  const prev = button('이전', () => turn(-1), '');
  const close = button('닫기', () => hide(), '');
  const next = button('다음', () => turn(1), '');
  sheet.append(make('div', 'ticket-head', title, make('p', '', place, ' ', fileName)), pages, make('p', 'ticket-foot', prev, close, next));
  document.body.append(sheet);

  let group = [];
  let urls = [];
  let opener = null;
  let lock = null;
  const at = () => Math.min(group.length - 1, Math.max(0, Math.round(pages.scrollLeft / (pages.clientWidth || 1))));
  const mark = () => {
    const index = at();
    if (!group[index]) return;
    place.textContent = group.length > 1 ? `${group.length}장 중 ${index + 1}번째` : '';
    fileName.textContent = group[index].name;
    prev.disabled = index === 0;
    next.disabled = index === group.length - 1;
  };
  const turn = (step) => pages.scrollTo({ left: (at() + step) * pages.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  const page = (record, url) => {
    if (record.type !== 'application/pdf') {
      const img = make('img');
      img.src = url;
      img.alt = record.name; // 파일 이름은 alt에도 텍스트로만 넣는다.
      return make('div', 'ticket-page', img);
    }
    // object로 넣으면 브라우저 PDF 뷰어가 모든 페이지를 그대로 보여 준다.
    const link = make('a', '', '새 탭에서 열기');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener';
    const object = make('object', '', make('p', '', '이 브라우저는 PDF를 화면 안에 보여 주지 못해요. ', link));
    object.type = 'application/pdf';
    object.data = url;
    return make('div', 'ticket-page', object);
  };
  // 보여 주는 동안 화면이 꺼지지 않게 한다. 지원하지 않으면 넘어간다.
  const stayAwake = async () => {
    try {
      const wanted = await navigator.wakeLock?.request('screen');
      if (sheet.open) lock = wanted; else wanted?.release();
    } catch { /* 배터리 절약 상태 등에서는 거절될 수 있다 */ }
  };
  const isShowing = () => history.state?.ticket === true;
  const show = (records, from) => {
    group = records;
    urls = records.map((record) => URL.createObjectURL(new Blob([record.data], { type: record.type })));
    opener = from;
    title.textContent = records[0].label;
    pages.replaceChildren(...records.map((record, index) => page(record, urls[index])));
    sheet.showModal();
    history.pushState({ ticket: true }, ''); // 뒤로 가기로도 닫힌다.
    pages.scrollLeft = 0;
    mark();
    stayAwake();
  };
  const hide = () => { if (isShowing()) history.back(); else sheet.close(); };
  pages.addEventListener('scroll', mark, { passive: true });
  sheet.addEventListener('cancel', (event) => { if (event.cancelable) { event.preventDefault(); hide(); } });
  sheet.addEventListener('close', () => {
    lock?.release().catch(() => {});
    lock = null;
    for (const url of urls) URL.revokeObjectURL(url);
    urls = [];
    pages.replaceChildren();
    if (isShowing()) history.back();
    opener?.focus();
  });
  window.addEventListener('popstate', () => { if (sheet.open) sheet.close(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && sheet.open) stayAwake(); });
  window.addEventListener('resize', mark);
  if (isShowing()) history.back(); // 크게 띄운 채 새로고침했으면 쌓아 둔 기록을 되돌린다.

  // --- 목록 렌더링 ---
  const createGroup = (records) => {
    const open = button('', () => show(records, open), 'ticket-open');
    open.append(make('b', '', records[0].label), make('span', '', records.length > 1 ? `${records.length}장, 옆으로 넘겨 보여 줘요` : '1장'));
    return make('li', '', open);
  };
  const createFile = (record) => make('li', '',
    make('b', '', record.name),
    make('small', '', `${record.label} · ${formatSize(record.size)} · ${formatDate(record.addedAt)}에 저장`),
    make('p', 'ticket-actions',
      button('새 탭에서 열기', () => openOriginal(record)),
      button('원본 다운로드', () => downloadOriginal(record)),
      button('삭제', () => removeTicket(record))));

  const render = async () => {
    if (!db) return; // DB 핸들이 없으면 목록을 그리지 않는다.
    let records;
    try {
      records = await getAll();
    } catch (error) {
      say('저장된 티켓 목록을 불러오지 못했어요. 페이지를 새로고침해 보세요.');
      return;
    }
    // 종류는 고르는 칸의 순서대로, 같은 종류는 파일 이름 순서대로. 한꺼번에 넣어도 1, 2, 3이 섞이지 않는다.
    const kinds = Object.keys(KIND_LABELS);
    records.sort((a, b) => kinds.indexOf(a.kind) - kinds.indexOf(b.kind) || a.label.localeCompare(b.label, 'ko')
      || a.name.localeCompare(b.name, 'ko', { numeric: true }) || a.addedAt - b.addedAt);
    const groups = Map.groupBy ? [...Map.groupBy(records, (record) => record.label).values()]
      : [...new Set(records.map((record) => record.label))].map((label) => records.filter((record) => record.label === label));
    els.list.replaceChildren(...groups.map(createGroup));
    els.fileList.replaceChildren(...records.map(createFile));
    els.section.hidden = !records.length;
  };

  // --- 추가 ---
  const currentLabel = () => {
    const kind = els.kind.value;
    if (kind === 'other') {
      return (els.kindCustom.value || '').trim() || KIND_LABELS.other;
    }
    return KIND_LABELS[kind] || KIND_LABELS.other;
  };

  const addFiles = async (fileList) => {
    if (!db || !fileList.length) return;
    const label = currentLabel();
    let saved = 0;
    const messages = [];
    const sameBytes = (a, b) => { const x = new Uint8Array(a); const y = new Uint8Array(b); return x.length === y.length && x.every((byte, i) => byte === y[i]); };
    for (const file of fileList) {
      try {
        const type = await detectType(file);
        if (!type) {
          messages.push(`${file.name}은(는) 저장할 수 있는 원본 파일(PDF·JPEG·PNG)이 아니라서 저장하지 않았어요`);
          continue;
        }
        const data = await file.arrayBuffer(); // 원본 바이트를 그대로 저장한다.
        const twin = (await getAll()).find((other) => other.label === label && other.size === file.size && sameBytes(other.data, data));
        if (twin) {
          messages.push(`${file.name}은(는) 이미 있어서 또 넣지 않았어요`);
          continue;
        }
        const record = {
          id: newId(),
          name: file.name,
          kind: els.kind.value,
          label,
          type,
          size: file.size,
          addedAt: Date.now(),
          data,
        };
        await putRecord(record);
        saved += 1;
      } catch (error) {
        const name = error && error.name;
        if (name === 'QuotaExceededError') {
          messages.push(`${file.name}: 저장 공간이 부족해서 저장하지 못했어요`);
        } else {
          messages.push(`${file.name}: 저장에 실패했어요${name ? ` (${name})` : ''}`);
        }
      }
    }
    if (saved) messages.unshift(`${saved}개 티켓을 이 기기에 저장했어요`);
    say(messages.join('. '));
    await render();
  };

  // --- 새 탭에서 열기 / 다운로드 / 삭제 ---
  const openOriginal = (record) => {
    const url = URL.createObjectURL(new Blob([record.data], { type: record.type }));
    const a = make('a');
    a.href = url;
    a.target = '_blank';
    a.rel = 'noopener';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  };

  const downloadOriginal = (record) => {
    const url = URL.createObjectURL(new Blob([record.data], { type: record.type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = record.name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    say(`원본 파일을 내려받기 시작했어요: ${record.name}`);
  };

  const removeTicket = async (record) => {
    const ok = window.confirm(`"${record.name}" 티켓만 삭제할까요? 이 기기에 저장된 원본이 함께 사라져요.`);
    if (!ok) return;
    try {
      await deleteRecord(record.id);
      say(`삭제했어요: ${record.name}`);
    } catch (error) {
      say(`삭제에 실패했어요: ${record.name}`);
    }
    await render();
  };

  // --- 오프라인(서비스 워커) 상태: IndexedDB와 무관하게 따로 초기화한다 ---
  const initOffline = async () => {
    if (!('serviceWorker' in navigator)) {
      els.swStatus.textContent = '이 브라우저에서는 쓸 수 없어요';
      return;
    }
    try {
      await navigator.serviceWorker.register('./sw.js');
      // ready가 forever pending되지 않게 제한된 시간만 기다린다.
      const reg = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((_, reject) => { setTimeout(() => reject(new Error('timeout')), SW_READY_TIMEOUT_MS); }),
      ]);
      // 제어 상태와 지갑 캐시에 셸 파일 전체가 있어야 준비 완료로 표시한다.
      const walletCacheName = (await caches.keys()).find((key) => key.startsWith('osaka-wallet-shell-'));
      const cache = walletCacheName ? await caches.open(walletCacheName) : null;
      const controlled = !!(reg.active && navigator.serviceWorker.controller);
      const hits = cache ? await Promise.all(
        SHELL_FILES.map((file) => cache.match(new URL(file, location.href).href)),
      ) : [];
      if (controlled && hits.length === SHELL_FILES.length && hits.every(Boolean)) {
        els.swStatus.textContent = '준비됐어요';
      } else {
        els.swStatus.textContent = '준비가 덜 됐어요. 온라인에서 한 번 더 새로고침해 보세요';
      }
    } catch (error) {
      els.swStatus.textContent = '준비하지 못했어요. 온라인에서 한 번 더 열어 보세요';
    }
  };

  const init = async () => {
    els.kind.addEventListener('change', () => {
      els.kindCustomWrap.hidden = els.kind.value !== 'other';
    });
    els.files.addEventListener('change', async () => {
      await addFiles(els.files.files);
      els.files.value = '';
    });
    let dbOk = false;
    try {
      db = await openDB();
      dbOk = true;
      db.onversionchange = () => {
        // 닫힌 핸들을 쓰지 않게 상태를 정리한다.
        db.close();
        db = null;
        els.dbStatus.textContent = '연결이 닫혔어요. 페이지를 새로고침해 주세요';
        els.files.disabled = true;
        say('다른 탭에서 저장소가 변경돼 연결이 닫혔어요. 페이지를 새로고침해 주세요.');
      };
      els.dbStatus.textContent = '쓸 수 있어요';
      els.files.disabled = false; // DB가 열린 뒤에만 파일 선택을 허용한다.
    } catch (error) {
      db = null;
      els.dbStatus.textContent = '쓸 수 없어요. 티켓을 저장하거나 볼 수 없어요';
      els.files.disabled = true;
      if (error && error.message === 'blocked') {
        say('다른 탭에서 이 저장소가 열려 있어서 쓸 수 없어요. 다른 탭을 닫고 새로고침해 주세요.');
      } else {
        say('이 브라우저는 IndexedDB를 지원하지 않거나 저장이 막혀 있어요. 티켓을 저장할 수 없어요.');
      }
    }
    if (dbOk) await render(); // 열린 핸들이 있을 때만 목록을 그린다.
    initOffline();
  };

  init();
})();
