// 일정·준비 체크를 이 브라우저에 저장한다. schedule.js 다음에 불러온다.
// 바뀐 시각(at)은 나중에 가족 휴대폰끼리 상태를 합칠 때 쓴다.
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
  const write = (key, value) => {
    if (!preview) {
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

  window.OsakaChecks = {
    isDone: (id) => read(`check:${id}`) === 'true',
    changedAt: (id) => Number(read(`at:${id}`)) || 0,
    setDone(id, done) {
      write(`check:${id}`, String(done));
      write(`at:${id}`, String(Date.now()));
      announce();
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
