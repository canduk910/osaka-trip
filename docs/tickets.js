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
    list: document.querySelector('[data-ticket-list]'),
    empty: document.querySelector('[data-ticket-empty]'),
    count: document.querySelector('[data-ticket-count]'),
    viewer: document.querySelector('[data-viewer]'),
    viewerName: document.querySelector('[data-viewer-name]'),
    viewerBody: document.querySelector('[data-viewer-body]'),
    viewerNewtab: document.querySelector('[data-viewer-newtab]'),
    viewerDownload: document.querySelector('[data-viewer-download]'),
    viewerPrint: document.querySelector('[data-viewer-print]'),
    viewerClose: document.querySelector('[data-viewer-close]'),
  };

  let db = null;
  let currentRecord = null;
  let currentUrl = null;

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

  const getRecord = (id) => new Promise((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).get(id);
    req.onsuccess = () => resolve(req.result);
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

  // --- 목록 렌더링 ---
  const createCard = (record) => {
    const li = document.createElement('li');
    li.className = 'ticket-card';
    li.dataset.id = record.id;

    const badge = document.createElement('span');
    badge.className = 'badge ticket-kind';
    badge.textContent = record.label;

    const name = document.createElement('strong');
    name.className = 'ticket-name';
    name.textContent = record.name;

    const meta = document.createElement('small');
    meta.className = 'ticket-meta';
    meta.textContent = `${record.type} · ${formatSize(record.size)} · ${formatDate(record.addedAt)}에 저장`;

    const actions = document.createElement('p');
    actions.className = 'ticket-actions';

    const viewBtn = document.createElement('button');
    viewBtn.type = 'button';
    viewBtn.className = 'ticket-action';
    viewBtn.textContent = '전체 보기';
    viewBtn.addEventListener('click', () => openViewer(record.id));

    const downloadBtn = document.createElement('button');
    downloadBtn.type = 'button';
    downloadBtn.className = 'ticket-action';
    downloadBtn.textContent = '원본 다운로드';
    downloadBtn.addEventListener('click', () => downloadOriginal(record));

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'ticket-action danger';
    removeBtn.textContent = '삭제';
    removeBtn.addEventListener('click', () => removeTicket(record));

    actions.append(viewBtn, downloadBtn, removeBtn);
    li.append(badge, name, meta, actions);
    return li;
  };

  const render = async () => {
    if (!db) return; // DB 핸들이 없으면 목록을 그리지 않는다.
    let records;
    try {
      records = (await getAll()).sort((a, b) => a.addedAt - b.addedAt);
    } catch (error) {
      say('저장된 티켓 목록을 불러오지 못했어요. 페이지를 새로고침해 보세요.');
      return;
    }
    els.list.textContent = '';
    for (const record of records) {
      els.list.append(createCard(record));
    }
    els.empty.hidden = records.length > 0;
    els.count.textContent = records.length ? `(${records.length}개)` : '';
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
    for (const file of fileList) {
      try {
        const type = await detectType(file);
        if (!type) {
          messages.push(`${file.name}은(는) 저장할 수 있는 원본 파일(PDF·JPEG·PNG)이 아니라서 저장하지 않았어요`);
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
          data: await file.arrayBuffer(), // 원본 바이트를 그대로 저장한다.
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

  // --- 원본 보기 / 다운로드 / 삭제 ---
  const revokeUrl = () => {
    if (currentUrl) {
      URL.revokeObjectURL(currentUrl);
      currentUrl = null;
    }
  };

  const fillViewer = () => {
    // currentRecord와 currentUrl이 있는 상태에서 뷰어 내용을 채운다.
    els.viewerBody.textContent = '';
    if (currentRecord.type === 'application/pdf') {
      // object로 넣으면 브라우저 PDF 뷰어가 모든 페이지를 그대로 보여 준다.
      const object = document.createElement('object');
      object.className = 'ticket-pdf';
      object.type = 'application/pdf';
      object.data = currentUrl;
      const fallback = document.createElement('p');
      fallback.textContent = '이 브라우저는 PDF를 화면 안에 바로 표시하지 못해요. 아래 링크로 원본을 열거나 내려받으세요.';
      object.append(fallback);
      els.viewerBody.append(object);
    } else {
      const img = document.createElement('img');
      img.className = 'ticket-img';
      img.src = currentUrl;
      img.alt = currentRecord.name; // 파일 이름은 alt에도 텍스트로만 넣는다.
      els.viewerBody.append(img);
    }
    els.viewerName.textContent = currentRecord.name;
    els.viewerNewtab.href = currentUrl;
    els.viewerDownload.href = currentUrl;
    els.viewerDownload.setAttribute('download', currentRecord.name);
  };

  const openViewer = async (id) => {
    let record;
    try {
      record = await getRecord(id);
    } catch (error) {
      say('티켓 정보를 읽지 못했어요. 페이지를 새로고침해 보세요.');
      return;
    }
    if (!record) {
      say('티켓을 찾지 못했어요. 목록을 다시 불러왔어요.');
      await render();
      return;
    }
    revokeUrl();
    currentRecord = record;
    currentUrl = URL.createObjectURL(new Blob([record.data], { type: record.type }));
    fillViewer();
    els.viewer.hidden = false;
    els.viewer.scrollIntoView({ block: 'start' });
  };

  const closeViewer = () => {
    els.viewer.hidden = true;
    els.viewerBody.textContent = '';
    els.viewerNewtab.removeAttribute('href');
    els.viewerDownload.removeAttribute('href');
    revokeUrl();
    currentRecord = null;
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
    if (currentRecord && currentRecord.id === record.id) closeViewer();
    await render();
  };

  // --- 오프라인(서비스 워커) 상태: IndexedDB와 무관하게 따로 초기화한다 ---
  const initOffline = async () => {
    if (!('serviceWorker' in navigator)) {
      els.swStatus.textContent = '이 브라우저는 오프라인 모드를 지원하지 않아요';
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
        els.swStatus.textContent = '준비 완료 · 비행기 모드에서도 이 페이지가 열려요';
      } else {
        els.swStatus.textContent = '준비가 덜 됐어요 · 온라인에서 한 번 더 새로고침해 보세요';
      }
    } catch (error) {
      els.swStatus.textContent = '준비 실패 · 온라인에서 한 번 더 열어 보세요';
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
    els.viewerClose.addEventListener('click', closeViewer);
    els.viewerPrint.addEventListener('click', () => window.print());
    window.addEventListener('pagehide', revokeUrl);
    // bfcache로 돌아올 때 blob URL이 사라질 수 있으니 다시 만든다.
    window.addEventListener('pageshow', (event) => {
      if (event.persisted && currentRecord && !els.viewer.hidden) {
        revokeUrl();
        currentUrl = URL.createObjectURL(new Blob([currentRecord.data], { type: currentRecord.type }));
        fillViewer();
      }
    });

    let dbOk = false;
    try {
      db = await openDB();
      dbOk = true;
      db.onversionchange = () => {
        // 닫힌 핸들을 쓰지 않게 상태를 정리한다.
        db.close();
        db = null;
        els.dbStatus.textContent = '연결이 닫혔어요 · 페이지를 새로고침해 주세요';
        els.files.disabled = true;
        els.empty.hidden = false;
        els.empty.textContent = '저장소 연결이 닫혀서 목록을 볼 수 없어요. 페이지를 새로고침해 주세요.';
        say('다른 탭에서 저장소가 변경돼 연결이 닫혔어요. 페이지를 새로고침해 주세요.');
      };
      els.dbStatus.textContent = '사용 가능 · 이 브라우저에만 저장돼요';
      els.files.disabled = false; // DB가 열린 뒤에만 파일 선택을 허용한다.
    } catch (error) {
      db = null;
      els.dbStatus.textContent = '사용 불가 · 티켓을 저장할 수 없어요';
      els.files.disabled = true;
      els.empty.hidden = false;
      els.empty.textContent = '이 브라우저 저장소를 쓸 수 없어서 티켓 목록을 볼 수 없어요.';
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
