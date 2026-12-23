// 일정·준비 체크를 이 브라우저에 저장한다. schedule.js 다음에 불러온다.
// 바뀐 시각(at)은 가족 휴대폰끼리 상태를 합칠 때 쓴다(sync.js).
(() => {
  const PREFIX = 'osaka-winter-2027:';
  const memory = new Map(); // 저장이 막혔거나 미리보기일 때 이번 방문 동안만 기억한다.
  const preview = window.OsakaTrip.preview;

  const read = (key) => {
    if (memory.has(key)) return memory.get(key);
    try {
      return localStorage.getItem(PREFIX + key);
    } catch {
      return null;
    }
  };
  const write = (key, value, keep = true) => {
    if (keep && !preview) {
      try {
        localStorage.setItem(PREFIX + key, value);
        memory.delete(key);
        return;
      } catch {
        // 아래에서 메모리에만 남긴다.
      }
    }
    memory.set(key, value);
  };
  const announce = () => window.dispatchEvent(new CustomEvent('osaka:checks'));

  const isDone = (id) => read(`check:${id}`) === 'true';
  const changedAt = (id) => Number(read(`at:${id}`)) || 0;
  const put = (id, done, at) => {
    write(`check:${id}`, String(done));
    write(`at:${id}`, String(at));
  };

  window.OsakaChecks = {
    isDone,
    changedAt,
    // 화면 설정: 뺀 일정 drop:<id>, 비 오는 날 rain:<날>(끈 시각은 rain-off, 그때 완료해 둔 일정은 rain-past), 찾은 것 find:<id>. 끈 것은 빈 글자다.
    // 이 휴대폰에만 남고 가족과 맞추지 않는다. keep이 false면 이번 방문만 기억한다.
    pref: (key) => read(key) ?? '',
    setPref(key, value, keep = true) {
      write(key, value ? String(value) : '', keep);
      announce();
    },
    setDone(id, done) {
      // 시계가 느린 휴대폰에서도, 지금 보이는 상태를 보고 누른 것이 더 나중이 되게 한다.
      put(id, done, Math.max(Date.now(), changedAt(id) + 1));
      announce();
    },
    // 가족 시트에서 받은 상태를 바뀐 시각까지 그대로 받아들인다.
    adopt(updates) {
      const changed = updates.filter(({ id, done, at }) => isDone(id) !== done || changedAt(id) !== at);
      for (const { id, done, at } of changed) put(id, done, at);
      if (changed.length) announce();
    },
  };

  // 다른 탭에서 바꾼 체크와, 뒤로 가기로 되살아난 화면을 맞춘다.
  window.addEventListener('storage', (event) => {
    if (event.key === null || event.key.startsWith(PREFIX)) announce();
  });
  window.addEventListener('pageshow', (event) => {
    if (event.persisted) announce();
  });
})();
