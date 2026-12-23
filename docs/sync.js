// 가족 체크 공유. 체크는 언제나 이 휴대폰에 먼저 저장되고(checks.js), 여기서는 가족 시트와 맞추기만 한다.
// 연결 정보(주소와 암호)는 이 브라우저에만 저장한다. 저장소나 문서에 적지 않는다.
(() => {
  const PREFIX = 'osaka-winter-2027:';
  const trip = window.OsakaTrip;
  const checks = window.OsakaChecks;
  const IDS = [...[...trip.items, ...trip.prep].map((item) => item.id), trip.unbookedId];
  const POLL_MS = 30000;
  const MAX_WAIT_MS = 300000;
  const TIMEOUT_MS = 20000;

  const get = (key) => {
    try {
      return localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  };
  const set = (key, value) => localStorage.setItem(PREFIX + key, value);
  const remove = (key) => localStorage.removeItem(PREFIX + key);

  // 가족용 링크의 # 뒤: join=<배포 ID>.<암호>
  const CODE = /^([\w-]{20,200})\.([a-f0-9]{64})$/;
  const parse = (code) => {
    const match = CODE.exec(code ?? '');
    return match && { url: `https://script.google.com/macros/s/${match[1]}/exec`, key: match[2] };
  };
  const connection = () => (trip.preview ? null : parse(get('family')));

  let problem = null; // null | 'offline' | 'bad-key'
  let failures = 0;
  let timer = 0;
  let running = null;
  let again = false;
  const announce = () => window.dispatchEvent(new CustomEvent('osaka:sync'));

  // synced는 시트와 마지막으로 맞춘 시각이다. 지금 시각과 다르면 아직 보내지 않은 변경이다.
  const unsent = () => IDS.filter((id) => {
    const synced = get(`synced:${id}`);
    const at = checks.changedAt(id);
    return synced === null ? at > 0 || checks.isDone(id) : Number(synced) !== at;
  });

  const exchange = async (target) => {
    const sent = new Map(unsent().map((id) => [id, checks.changedAt(id)]));
    const abort = new AbortController();
    const limit = setTimeout(() => abort.abort(), TIMEOUT_MS);
    let answer;
    try {
      const response = await fetch(target.url, {
        method: 'POST',
        // text/plain이라 브라우저가 사전 요청을 따로 보내지 않는다.
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          key: target.key,
          changes: [...sent].map(([id, at]) => ({ id, done: checks.isDone(id), at })),
        }),
        signal: abort.signal,
      });
      answer = await response.json();
    } finally {
      clearTimeout(limit);
    }
    if (!answer.ok) throw new Error(answer.error);
    // 기다리는 사이 연결을 끊었거나 바꿨으면 이 응답은 버린다.
    if (connection()?.key !== target.key) return;

    const updates = [];
    for (const id of IDS) {
      const remote = answer.items[id];
      if (!remote) {
        remove(`synced:${id}`);
        continue;
      }
      const [done, at] = remote;
      const local = checks.changedAt(id);
      // 보낸 뒤 다시 누른 항목은 그대로 두고 다음 차례에 보낸다.
      const untouched = sent.has(id) ? sent.get(id) === local : at >= local;
      if (!untouched && at <= local) continue;
      updates.push({ id, done, at });
      set(`synced:${id}`, String(at));
    }
    checks.adopt(updates);
    set('synced-at', String(Date.now()));
  };

  const plan = () => {
    clearTimeout(timer);
    if (!connection() || document.hidden || problem === 'bad-key') return;
    timer = setTimeout(sync, Math.min(POLL_MS * 2 ** failures, MAX_WAIT_MS));
  };

  const sync = () => {
    if (running) {
      again = true;
      return running;
    }
    const target = connection();
    if (!target) return Promise.resolve();
    clearTimeout(timer);
    running = exchange(target)
      .then(() => {
        problem = null;
        failures = 0;
      }, (error) => {
        problem = error.message === 'bad-key' ? 'bad-key' : 'offline';
        failures += 1;
        again = false;
      })
      .then(() => {
        running = null;
        announce();
        if (again) {
          again = false;
          return sync();
        }
        return plan();
      });
    return running;
  };

  const forget = () => {
    for (const id of IDS) remove(`synced:${id}`);
    remove('synced-at');
    problem = null;
    failures = 0;
  };

  window.OsakaSync = {
    sync,
    // 성공하면 true. 링크가 올바르지 않으면 false, 저장이 막힌 브라우저면 오류를 낸다.
    connect(code) {
      if (!parse(code)) return false;
      if (get('family') !== code) {
        forget();
        set('family', code);
      }
      problem = null;
      return true;
    },
    disconnect() {
      clearTimeout(timer);
      remove('family');
      forget();
      announce();
    },
    code: () => (connection() ? get('family') : null),
    status: () => ({
      connected: Boolean(connection()),
      problem,
      waiting: connection() ? unsent().length : 0,
      syncedAt: Number(get('synced-at')) || 0,
    }),
    describe() {
      const { connected, problem: trouble, waiting, syncedAt } = this.status();
      if (!connected) return '이 휴대폰에만 저장돼요';
      if (trouble === 'bad-key') return '가족용 링크가 바뀌었어요. 새 링크로 다시 연결해 주세요';
      if (trouble) return waiting ? '연결되면 가족에게 보낼게요' : '지금은 가족 체크를 불러오지 못했어요';
      if (!syncedAt) return '가족 체크를 불러오는 중이에요';
      const minutes = Math.floor((Date.now() - syncedAt) / 60000);
      return `가족과 공유 중 · ${minutes < 1 ? '방금' : `${minutes}분 전`} 갱신`;
    },
  };

  // 준비 페이지의 한 줄 상태
  const line = document.querySelector('[data-sync-status]');
  if (line && !trip.preview) {
    const show = () => {
      const link = document.createElement('a');
      link.href = './family.html';
      link.textContent = connection() ? '공유 설정' : '가족과 공유하기';
      // 연결하지 않았으면 아이폰에서 지워질 수 있다는 것과, 그럴 때 할 일을 함께 알린다.
      const care = connection() ? '' : '. 아이폰 Safari는 7일 넘게 누르지 않으면 지울 수 있으니 가끔 열어서 눌러요. 지워졌으면 다시 체크하고, 라피트 표는 구매 메일로 확인해요.';
      line.replaceChildren(`${window.OsakaSync.describe()}${care} `, link);
      line.hidden = false;
    };
    show();
    window.addEventListener('osaka:sync', show);
    window.addEventListener('osaka:checks', show);
  }

  let soon = 0;
  window.addEventListener('osaka:checks', () => {
    if (!connection() || problem === 'bad-key' || !unsent().length) return;
    clearTimeout(soon);
    soon = setTimeout(sync, 300); // 잇달아 누른 체크는 모아서 보낸다.
  });
  document.addEventListener('visibilitychange', () => (document.hidden ? clearTimeout(timer) : sync()));
  window.addEventListener('online', sync);
  window.addEventListener('pageshow', (event) => { if (event.persisted) sync(); });
  sync();
})();
