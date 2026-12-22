// 일정·준비 데이터와 "지금 / 다음" 계산. 화면은 건드리지 않는다.
// itinerary.html의 시간표와 같은 내용이다. 한쪽을 고치면 `node --test tests/*.test.mjs`로 맞는지 확인한다.
// id는 체크 상태를 저장하는 열쇠라서 배포한 뒤에는 바꾸지 않는다.
(() => {
  const MINUTE = 60000;
  const DAY = 24 * 60 * MINUTE;
  const FIRST_DAY = Date.parse('2027-01-31T00:00:00+09:00');
  const DATES = ['1월 31일 일요일', '2월 1일 월요일', '2월 2일 화요일', '2월 3일 수요일'];
  const map = (query) => `https://www.google.com/maps/search/?api=1&query=${query}`;

  // time은 화면에 보이는 표현, start·end는 계산에 쓰는 시각(일본·한국 공통, UTC+9)이다.
  const items = [
    { id: 'd1-airport', day: 1, time: '06:50', start: '06:50', title: '인천공항 제2터미널 도착' },
    { id: 'd1-lucua-ticket', day: 1, time: '08:00', start: '08:00', title: '루쿠아 사우스 정리권 받기' },
    { id: 'd1-flight', day: 1, time: '08:50~10:45', start: '08:50', end: '10:45', title: 'KE723 인천 → 간사이' },
    { id: 'd1-rapit', day: 1, time: '11:30~12:45', start: '11:30', end: '12:45', title: '12:05 라피트로 난바' },
    { id: 'd1-lunch', day: 1, time: '12:45~14:00', start: '12:45', end: '14:00', title: '짐 맡기고 늦은 점심' },
    { id: 'd1-umeda', day: 1, time: '14:00~14:30', start: '14:00', end: '14:30', title: '미도스지선으로 우메다' },
    { id: 'd1-lucua', day: 1, time: '14:30~15:50', start: '14:30', end: '15:50', title: '루쿠아 사우스 포켓몬센터·닌텐도', mapUrl: map('LUCUA+SOUTH+Osaka') },
    { id: 'd1-shinsaibashi', day: 1, time: '15:50~16:20', start: '15:50', end: '16:20', title: '미도스지선으로 신사이바시' },
    { id: 'd1-pokemon-dx', day: 1, time: '16:20~17:10', start: '16:20', end: '17:10', title: '포켓몬센터 오사카 DX', mapUrl: map('Pokemon+Center+Osaka+DX') },
    { id: 'd1-dotonbori', day: 1, time: '17:30~19:15', start: '17:30', end: '19:15', title: '도톤보리 저녁과 글리코 간판', mapUrl: map('Dotonbori+Glico+sign+Osaka') },
    { id: 'd1-rest', day: 1, time: '19:15 이후', start: '19:15', title: '숙소에서 쉬기' },

    { id: 'd2-tanimachi', day: 2, time: '09:00~09:30', start: '09:00', end: '09:30', title: '난바 출발, 오사카성으로' },
    { id: 'd2-castle', day: 2, time: '09:30~12:00', start: '09:30', end: '12:00', title: '오사카성 천수각', mapUrl: map('Osaka+Castle+Main+Tower') },
    { id: 'd2-lunch', day: 2, time: '12:00~13:30', start: '12:00', end: '13:30', title: '점심과 덴노지 이동' },
    { id: 'd2-harukas', day: 2, time: '13:30~15:00', start: '13:30', end: '15:00', title: '하루카스 300 전망대', mapUrl: map('Harukas+300+Observatory') },
    { id: 'd2-shinsekai', day: 2, time: '15:00~17:00', start: '15:00', end: '17:00', title: '쓰텐카쿠와 신세카이', mapUrl: map('Tsutenkaku+Tower+Osaka') },
    { id: 'd2-spaworld', day: 2, time: '선택', title: '스파월드', optional: true, mapUrl: map('Spa+World+Osaka+Shinsekai') },
    { id: 'd2-nabeya', day: 2, time: '18:00', start: '18:00', title: '나베야 저녁' },
    { id: 'd2-return', day: 2, time: '저녁 후', start: '19:00', title: '하기노차야역에서 난바 복귀', mapUrl: map('Haginochaya+Station+Osaka') },

    { id: 'd3-depart', day: 3, time: '08:45~09:45', start: '08:45', end: '09:45', title: 'USJ 게이트로 이동', mapUrl: map('Universal+Studios+Japan') },
    { id: 'd3-wonderland', day: 3, time: '입장~11:00', start: '09:45', end: '11:00', title: '원더랜드' },
    { id: 'd3-lunch', day: 3, time: '11:00~12:30', start: '11:00', end: '12:30', title: '이른 점심과 휴식' },
    { id: 'd3-potter', day: 3, time: '12:30~15:00', start: '12:30', end: '15:00', title: '미니언 또는 코난, 포비든 저니' },
    { id: 'd3-nintendo-gate', day: 3, time: '15:40', start: '15:40', title: '닌텐도 월드 입구 도착' },
    { id: 'd3-mariokart', day: 3, time: '16:00~16:30', start: '16:00', end: '16:30', title: '닌텐도 월드 입장, 마리오카트' },
    { id: 'd3-yoshi', day: 3, time: '16:30~17:00', start: '16:30', end: '17:00', title: '요시 어드벤처' },
    { id: 'd3-citywalk', day: 3, time: '17:00 이후', start: '17:00', title: '닌텐도 월드 사진, 시티워크 저녁' },

    { id: 'd4-checkout', day: 4, time: '09:30~10:30', start: '09:30', end: '10:30', title: '체크아웃, 짐 맡기기' },
    { id: 'd4-denden', day: 4, time: '10:30~12:00', start: '10:30', end: '12:00', title: '덴덴타운 산책', mapUrl: map('Nipponbashi+Den+Den+Town+Osaka') },
    { id: 'd4-sumiyoshi', day: 4, time: '선택', title: '스미요시 타이샤', optional: true, insteadOf: 'd4-denden' },
    { id: 'd4-lunch', day: 4, time: '12:00~14:30', start: '12:00', end: '14:30', title: '점심, 14:30 짐 찾기' },
    { id: 'd4-rapit', day: 4, time: '15:05~15:50', start: '15:05', end: '15:50', title: '15:05 라피트로 간사이공항' },
    { id: 'd4-flight', day: 4, time: '16:00~18:10', start: '16:00', end: '18:10', title: '탑승 수속, KE726 18:10 출발' },
  ];

  // due는 화면 정렬을 위한 우리 가족의 목표일이며 공식 마감이 아니다. 순서는 checklist.html과 같다.
  const prep = [
    { id: 'cafe', due: '2026-12-31', title: '포켓몬 카페 좌석 확인' },
    { id: 'usj', due: '2026-12-31', title: 'USJ 티켓 시각 확인' },
    { id: 'day2-hours', due: '2026-12-31', title: '나베야 예약과 영업 확인' },
    { id: 'lucua', due: '2027-01-29', title: '루쿠아 정리권 필요 여부 확인' },
    { id: 'usj-entry', due: '2027-01-29', title: 'USJ 티켓 화면 저장, 운영 시간 확인' },
    { id: 'airport', due: '2027-01-30', title: '항공편과 라피트 시각 다시 보기' },
    { id: 'castle-age', due: '2027-01-30', title: '아이 나이 증빙 챙기기' },
    { id: 'denden', due: '2027-02-02', title: '덴덴타운 가게 고르기' },
  ];

  const dayStart = (day) => FIRST_DAY + (day - 1) * DAY;
  const clock = (day, text) => {
    const [hour, minute] = text.split(':').map(Number);
    return dayStart(day) + (hour * 60 + minute) * MINUTE;
  };
  const required = items.filter((item) => !item.optional);
  for (const item of required) item.startMs = clock(item.day, item.start);
  required.forEach((item, index) => {
    const following = required[index + 1];
    if (item.end) item.endMs = clock(item.day, item.end);
    else item.endMs = following?.day === item.day ? following.startMs : dayStart(item.day + 1);
  });

  const stateAt = (now, isDone) => {
    if (now < FIRST_DAY) return { phase: 'before' };
    if (now >= dayStart(DATES.length + 1)) return { phase: 'after' };
    const day = Math.floor((now - FIRST_DAY) / DAY) + 1;
    const resolved = (item) => isDone(item.id)
      || items.some((other) => other.insteadOf === item.id && isDone(other.id));
    const today = required.filter((item) => item.day === day);
    const open = today.filter((item) => !resolved(item));
    const current = open.filter((item) => item.startMs <= now && now < item.endMs).at(-1) ?? null;
    const nextToday = open.find((item) => item.startMs > now);
    const next = nextToday ?? required.find((item) => item.day === day + 1 && !resolved(item)) ?? null;
    return {
      phase: 'during',
      day,
      current,
      next,
      nextIsTomorrow: !nextToday && next !== null,
      missed: open.filter((item) => item.endMs <= now),
      done: today.length - open.length,
      total: today.length,
    };
  };

  const pendingPrep = (isDone) => prep
    .filter((item) => !isDone(item.id))
    .sort((a, b) => a.due.localeCompare(b.due));

  // ?now=2027-02-01T13:40 으로 여행 중 화면을 미리 본다. 이때 체크는 저장하지 않는다(checks.js).
  const wanted = new URLSearchParams(location.search).get('now') ?? '';
  const previewStart = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(wanted) ? Date.parse(`${wanted}:00+09:00`) : NaN;
  const preview = !Number.isNaN(previewStart);
  const opened = Date.now();
  const now = () => (preview ? previewStart + (Date.now() - opened) : Date.now());

  window.OsakaTrip = { items, prep, dates: DATES, firstDay: FIRST_DAY, dayMs: DAY, stateAt, pendingPrep, preview, now };
})();
