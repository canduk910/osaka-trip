// 홈의 "모형으로 보는 나흘". 종이로 접은 듯한 오사카 모형 위에 그날 동선을 그린다.
// 라이브러리 없이 WebGL만 쓴다. WebGL이 없으면 이 구역은 보이지 않고 나머지 화면에는 영향이 없다.
// 위치는 방향과 순서가 읽히도록 줄이고 벌린 그림 지도다. 실제 길은 구글맵 링크로 안내한다.
(() => {
  const section = document.querySelector('[data-model]');
  const trip = window.OsakaTrip;
  if (!section || !trip || !('WebGLRenderingContext' in window) || !('IntersectionObserver' in window)) return;

  const canvas = section.querySelector('canvas');
  const stage = canvas.parentElement;
  const labels = section.querySelector('[data-model-labels]');
  const note = section.querySelector('.model-note');
  const baseNote = note.textContent;
  const tabs = [...section.querySelectorAll('[data-model-day]')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = matchMedia('(prefers-color-scheme: dark)');

  /* ───── 장소와 동선 ───── */
  // x는 동쪽, z는 남쪽. top은 이름표가 붙는 높이, side는 이름표가 놓이는 쪽이다.
  const SPOTS = {
    home: { x: 0.2, z: 0.7, top: 1.5, name: '숙소' },
    kix: { x: -6.6, z: 7.6, top: 1.1, name: '간사이공항' },
    lucua: { x: -0.9, z: -8.6, top: 2.3, wide: 34, name: '루쿠아 사우스' },
    shinsaibashi: { x: 0.7, z: -4.9, top: 1.3, name: '신사이바시' },
    dotonbori: { x: -1.3, z: -2.5, top: 1.9, name: '도톤보리' },
    castle: { x: 6.6, z: -5.2, top: 2.9, name: '오사카성' },
    harukas: { x: 5.4, z: 6.3, top: 4.1, name: '하루카스 300' },
    tsutenkaku: { x: 2.2, z: 5.2, top: 3.1, name: '쓰텐카쿠' },
    nabeya: { x: -1.1, z: 8.2, top: 1.2, name: '나베야' },
    usj: { x: -8.6, z: -2.2, top: 2.4, name: 'USJ' },
    denden: { x: 2.6, z: 1.3, top: 1.3, name: '덴덴타운' },
    yasaka: { x: -2.6, z: 1.2, top: 1.9, grow: 1.28, name: '사자 신사' },
  };
  const SIZE = 1.32;
  // 이동은 [도착지, 방법, 휘는 정도]. 전철은 띄운 선, 걷기는 바닥의 점이다.
  const DAYS = {
    1: { from: 'kix', legs: [['home', 'rail', 0.1], ['lucua', 'rail', -0.34], ['shinsaibashi', 'rail', -0.3], ['dotonbori', 'walk', 0.12], ['home', 'walk', 0.1]],
      stops: { kix: ['d1-rapit', 'right'], lucua: ['d1-lucua', 'right'], shinsaibashi: ['d1-pokemon-dx', 'right'], dotonbori: ['d1-dotonbori', 'left'], home: ['d1-lunch', 'right'] }, view: [-2.6, 0.2, 8.6] },
    2: { from: 'home', legs: [['castle', 'rail', -0.2], ['harukas', 'rail', -0.16], ['tsutenkaku', 'rail', 0.2], ['nabeya', 'road', 0.1], ['home', 'rail', -0.16]],
      stops: { home: ['d2-tanimachi', 'left'], castle: ['d2-castle', 'left'], harukas: ['d2-harukas', 'right'], tsutenkaku: ['d2-shinsekai', 'under'], nabeya: ['d2-nabeya', 'left'] }, view: [3.2, 1.6, 8.6] },
    3: { from: 'home', legs: [['usj', 'rail', 0.16], ['home', 'rail', 0.16]],
      stops: { home: ['d3-depart', 'right'], usj: ['d3-nintendo-gate', 'right'] }, view: [-4.3, -1, 6.6] },
    4: { from: 'home', legs: [['yasaka', 'walk', 0.3], ['denden', 'walk', 0.42], ['home', 'walk', 0.3], ['kix', 'rail', -0.16]],
      stops: { home: ['d4-checkout', 'right'], yasaka: ['d4-yasaka', 'left'], denden: ['d4-denden', 'right'], kix: ['d4-rapit', 'right'] }, view: [-2.4, 3.9, 7.4] },
  };

  /* ───── 도형 ───── */
  // 꼭짓점: 위치 3, 법선 3, 그날 색을 받는 정도 1, 동선 진행도 1
  const STRIDE = 8;
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((n) => n / l); };

  const createMesh = () => {
    const data = [];
    const tri = (a, b, c, tint, progress = 0) => {
      const n = unit(cross(sub(b, a), sub(c, a)));
      for (const p of [a, b, c]) data.push(...p, ...n, tint, progress);
    };
    const quad = (a, b, c, d, tint, progress) => { tri(a, b, c, tint, progress); tri(a, c, d, tint, progress); };
    // 밑변과 윗변의 크기가 다를 수 있는 각기둥. 상자, 지붕, 탑이 모두 이것이다.
    const prism = (x, y, z, ring, height, topScale = 1, tint = 0, topShift = [0, 0]) => {
      const low = ring.map(([px, pz]) => [x + px, y, z + pz]);
      const sx = Array.isArray(topScale) ? topScale[0] : topScale;
      const sz = Array.isArray(topScale) ? topScale[1] : topScale;
      const high = ring.map(([px, pz]) => [x + px * sx + topShift[0], y + height, z + pz * sz + topShift[1]]);
      ring.forEach((_, i) => { const j = (i + 1) % ring.length; quad(low[j], low[i], high[i], high[j], tint); });
      for (let i = 1; i < ring.length - 1; i += 1) tri(high[0], high[i + 1], high[i], tint);
    };
    const rect = (w, d) => [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
    const round = (r, sides, turn = 0) => Array.from({ length: sides }, (_, i) => {
      const a = (i / sides) * Math.PI * 2 + turn;
      return [Math.cos(a) * r, Math.sin(a) * r];
    });
    const box = (x, y, z, w, h, d, tint = 0, topScale = 1) => prism(x, y, z, rect(w, d), h, topScale, tint);
    const tube = (x, y, z, r, h, tint = 0, topScale = 1, sides = 14) => prism(x, y, z, round(r, sides), h, topScale, tint);
    const ball = (x, y, z, r, tint = 0, rows = 8, sides = 14, progress = 0) => {
      const at = (i, j) => {
        const a = (i / rows) * Math.PI;
        const b = (j / sides) * Math.PI * 2;
        return [x + Math.sin(a) * Math.cos(b) * r, y + Math.cos(a) * r, z + Math.sin(a) * Math.sin(b) * r];
      };
      for (let i = 0; i < rows; i += 1) for (let j = 0; j < sides; j += 1) quad(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), tint, progress);
    };
    return { data, tri, quad, prism, rect, round, box, tube, ball };
  };

  const LANDMARKS = {
    home: (m, x, z) => { // 난바: 계단식 건물 앞의 작은 집
      m.box(x - 0.55, 0, z + 0.35, 0.9, 0.55, 1.1);
      m.box(x - 0.65, 0.55, z + 0.4, 0.62, 0.4, 0.85);
      m.box(x + 0.3, 0, z + 0.1, 0.72, 0.62, 0.72);
      m.prism(x + 0.3, 0.62, z + 0.1, m.rect(0.98, 0.94), 0.56, [0.02, 1], 1);
    },
    kix: (m, x, z) => { // 바다 위 공항섬, 터미널과 비행기
      m.box(x - 0.7, 0, z - 0.45, 2.1, 0.3, 0.5);
      m.prism(x - 0.7, 0.3, z - 0.45, m.rect(2.2, 0.62), 0.24, [0.96, 0.35], 1);
      const px = x + 0.55;
      const pz = z + 0.55;
      m.box(px, 0.16, pz, 1.25, 0.2, 0.2, 1, [0.86, 0.7]);
      m.prism(px + 0.02, 0.24, pz, [[0.18, -0.72], [-0.12, -0.72], [-0.3, 0], [-0.12, 0.72], [0.18, 0.72], [0.28, 0]].reverse(), 0.06, 1, 1);
      m.prism(px - 0.5, 0.34, pz, m.rect(0.26, 0.05), 0.32, [0.5, 1], 1, [-0.1, 0]);
    },
    lucua: (m, x, z) => { // 역 위로 비스듬히 걸친 큰 지붕
      m.box(x - 0.95, 0, z, 0.72, 1.35, 1.05);
      m.box(x + 0.85, 0, z, 0.95, 1.95, 1.05);
      m.box(x + 0.85, 1.95, z, 0.95, 0.12, 1.05, 1);
      m.prism(x - 0.1, 0.72, z, m.rect(1.2, 1.35), 0.12, 1, 1, [0, 0]);
      m.box(x - 0.1, 0, z, 0.9, 0.5, 0.8);
    },
    shinsaibashi: (m, x, z) => { // 지붕 덮인 상점가
      for (const side of [-1, 1]) for (let i = 0; i < 4; i += 1) m.box(x + side * 0.48, 0, z - 0.9 + i * 0.56, 0.5, 0.42 + ((i * 7 + side * 3 + 10) % 4) * 0.13, 0.5);
      for (let i = 0; i < 6; i += 1) {
        const a = Math.PI * (i / 6);
        const b = Math.PI * ((i + 1) / 6);
        const p = (t, dz) => [x + Math.cos(t) * 0.3, 0.52 + Math.sin(t) * 0.3, z + dz];
        m.quad(p(a, 1.05), p(b, 1.05), p(b, -1.2), p(a, -1.2), 1);
      }
    },
    dotonbori: (m, x, z) => { // 다리와 세로 간판
      m.box(x, 0.02, z, 0.62, 0.12, 1.1);
      m.box(x - 0.29, 0.14, z, 0.05, 0.14, 1.1, 1);
      m.box(x + 0.29, 0.14, z, 0.05, 0.14, 1.1, 1);
      m.box(x + 0.75, 0, z + 0.72, 0.62, 1.15, 0.5);
      m.box(x + 0.75, 0.3, z + 0.44, 0.46, 1.2, 0.08, 1);
      m.box(x - 0.85, 0, z + 0.7, 0.7, 0.8, 0.5);
      m.box(x - 0.85, 0.2, z + 0.42, 0.56, 0.42, 0.07, 1);
    },
    castle: (m, x, z) => { // 돌담 위 다섯 층 지붕
      m.box(x, 0, z, 1.75, 0.55, 1.55, 0, 0.8);
      let y = 0.55;
      for (let i = 0; i < 3; i += 1) {
        const w = 1.18 - i * 0.27;
        m.box(x, y, z, w, 0.3, w * 0.86);
        m.prism(x, y + 0.3, z, m.rect(w * 1.42, w * 1.24), 0.2, 0.62, 1);
        y += 0.46;
      }
      m.box(x, y, z, 0.42, 0.24, 0.38);
      m.prism(x, y + 0.24, z, m.rect(0.72, 0.62), 0.34, [0.7, 0.03], 1);
    },
    harukas: (m, x, z) => { // 세 단으로 물러나는 고층
      m.box(x, 0, z, 1.15, 1.35, 0.95);
      m.box(x - 0.08, 1.35, z, 0.95, 1.25, 0.82);
      m.box(x - 0.16, 2.6, z, 0.74, 1.05, 0.7);
      m.box(x - 0.16, 3.65, z, 0.78, 0.16, 0.74, 1);
      m.box(x - 0.08, 2.52, z, 0.99, 0.08, 0.86, 1);
      m.box(x, 1.27, z, 1.19, 0.08, 0.99, 1);
    },
    tsutenkaku: (m, x, z) => { // 다리 네 개, 전망대, 뾰족한 끝
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        m.prism(x + sx * 0.44, 0, z + sz * 0.44, m.rect(0.26, 0.26), 0.92, 0.8, 0, [-sx * 0.22, -sz * 0.22]);
      }
      m.box(x, 0.86, z, 0.74, 0.12, 0.74, 1);
      m.box(x, 0.98, z, 0.46, 0.92, 0.46, 0, 0.74);
      m.tube(x, 1.86, z, 0.5, 0.36, 1, 0.92, 8);
      m.tube(x, 2.22, z, 0.3, 0.2, 0, 0.8, 8);
      m.tube(x, 2.42, z, 0.1, 0.55, 1, 0.1, 6);
    },
    nabeya: (m, x, z) => { // 뚜껑 덮은 냄비
      m.tube(x, 0.05, z, 0.5, 0.4, 0, 1.18, 16);
      m.tube(x, 0.45, z, 0.64, 0.22, 1, 0.45, 16);
      m.tube(x, 0.67, z, 0.1, 0.13, 1, 1.2, 10);
      m.box(x - 0.68, 0.3, z, 0.26, 0.09, 0.3);
      m.box(x + 0.68, 0.3, z, 0.26, 0.09, 0.3);
    },
    usj: (m, x, z) => { // 광장의 지구본
      m.tube(x, 0, z, 0.85, 0.12, 0, 0.92, 20);
      m.tube(x, 0.12, z, 0.26, 0.24, 0, 0.7, 12);
      m.ball(x, 1.06, z, 0.76, 0, 12, 20);
      const ring = m.round(1, 28);
      ring.forEach(([ax, az], i) => {
        const [bx, bz] = ring[(i + 1) % ring.length];
        const p = (c, s, r, up) => [x + c * r, 1.06 + s * 0.36 * r + up, z + s * r];
        m.quad(p(ax, az, 0.98, 0.09), p(bx, bz, 0.98, 0.09), p(bx, bz, 0.98, -0.09), p(ax, az, 0.98, -0.09), 1);
        m.quad(p(bx, bz, 0.9, 0.09), p(ax, az, 0.9, 0.09), p(ax, az, 0.9, -0.09), p(bx, bz, 0.9, -0.09), 1);
        m.quad(p(ax, az, 0.9, 0.09), p(bx, bz, 0.9, 0.09), p(bx, bz, 0.98, 0.09), p(ax, az, 0.98, 0.09), 1);
      });
      m.box(x + 1.45, 0, z + 0.62, 0.2, 0.72, 0.2);
      m.box(x + 1.45, 0, z - 0.62, 0.2, 0.72, 0.2);
      m.box(x + 1.45, 0.72, z, 0.26, 0.16, 1.6, 1);
    },
    denden: (m, x, z) => { // 간판 단 가게들
      [[-0.62, 0.8], [-0.02, 1.05], [0.58, 0.68]].forEach(([dx, h], i) => {
        m.box(x + dx, 0, z, 0.52, h, 0.62);
        m.box(x + dx, h - 0.34, z + 0.34, 0.4, 0.26, 0.08, 1);
        m.box(x + dx, 0.26, z + 0.4, 0.5, 0.06, 0.22, i === 1 ? 1 : 0);
      });
    },
    yasaka: (m, x, z) => { // 입을 크게 벌린 사자 얼굴
      m.box(x, 0, z - 0.05, 1.34, 0.12, 1.05); // 무대
      m.box(x, 0.12, z - 0.5, 1.2, 0.7, 0.16); // 목구멍 쪽 벽
      for (const side of [-1, 1]) {
        m.box(x + side * 0.56, 0.12, z - 0.12, 0.2, 0.62, 0.82, 1); // 볼
        m.prism(x + side * 0.56, 0.1, z + 0.32, m.rect(0.1, 0.1), 0.2, 0.2); // 아래 송곳니
        m.prism(x + side * 0.4, 0.5, z + 0.36, m.rect(0.12, 0.1).map(([a, b]) => [a * 0.2, b * 0.2]), 0.24, 5); // 위 송곳니
        m.ball(x + side * 0.33, 0.98, z + 0.34, 0.19, 0, 10, 16); // 눈
        m.ball(x + side * 0.3, 0.97, z + 0.5, 0.07, 1, 6, 10); // 눈동자
        m.prism(x + side * 0.66, 1.0, z - 0.1, m.rect(0.16, 0.5), 0.34, [0.6, 0.4], 1, [side * 0.16, -0.1]); // 갈기
      }
      m.box(x, 0.74, z - 0.1, 1.32, 0.26, 0.86, 1); // 윗입술
      m.box(x, 0.66, z + 0.28, 0.62, 0.09, 0.08); // 윗니
      m.prism(x, 1.0, z - 0.12, m.rect(1.26, 0.82), 0.3, [0.86, 0.8], 1); // 이마
      m.prism(x, 1.3, z - 0.12, m.rect(1.08, 0.66), 0.16, [0.6, 0.5], 1); // 정수리
      m.ball(x, 0.86, z + 0.36, 0.17, 1, 8, 12); // 코
    },
  };

  // 높이는 아이 키(129cm)로 바꿔 말해 준다.
  const NOTES = { 2: '바닥의 선은 택시예요. 아이 키로 재면 천수각은 42명, 쓰텐카쿠는 84명, 하루카스 300은 233명을 쌓은 높이예요.' };

  // 땅은 강과 운하를 사이에 둔 볼록한 조각들이다.
  const LAND = [
    [[-6.4, -14], [16, -14], [16, -7], [-7.4, -6.7]],
    [[-3.4, -6.2], [3.6, -6.4], [3.6, -2.9], [-3.2, -2.9]],
    [[-7, -6.1], [-3.9, -6.2], [-3.8, -1], [-6.6, -0.4]],
    [[4.1, -6.5], [16, -6.5], [16, 3], [4.1, 3]],
    [[-3.6, -2.1], [4.1, -2.1], [4.1, 3], [-4.2, 3]],
    [[-4.2, 3], [16, 3], [16, 15], [-2.4, 15]],
    [[-13, -4.6], [-7.7, -4.4], [-7, -0.2], [-12.6, 0.6]],
    [[-9.4, 6.2], [-4.9, 6.2], [-4.9, 9.1], [-9.4, 9.1]],
  ];
  const inside = (ring, x, z) => ring.every(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length];
    return (bx - ax) * (z - az) - (bz - az) * (x - ax) >= 0.28 * Math.hypot(bx - ax, bz - az);
  });

  const curve = (a, b, kind, bend) => {
    const span = Math.hypot(b.x - a.x, b.z - a.z);
    const lift = kind === 'rail' ? Math.min(2.6, 0.5 + span * 0.2) : 0;
    const mx = (a.x + b.x) / 2 - (b.z - a.z) * bend;
    const mz = (a.z + b.z) / 2 + (b.x - a.x) * bend;
    return { span, at: (t) => {
      const u = 1 - t;
      return [u * u * a.x + 2 * u * t * mx + t * t * b.x, 0.12 + 4 * u * t * lift, u * u * a.z + 2 * u * t * mz + t * t * b.z];
    } };
  };
  const routes = {};
  for (const [day, { from, legs }] of Object.entries(DAYS)) {
    const parts = [];
    let here = SPOTS[from];
    for (const [to, kind, bend] of legs) {
      parts.push({ kind, ...curve(here, SPOTS[to], kind, bend) });
      here = SPOTS[to];
    }
    const total = parts.reduce((sum, part) => sum + part.span, 0);
    let start = 0;
    for (const part of parts) { part.start = start / total; start += part.span; part.end = start / total; }
    routes[day] = { parts, total, at: (t) => {
      const part = parts.find((p) => t <= p.end) ?? parts.at(-1);
      return part.at(Math.min(1, Math.max(0, (t - part.start) / (part.end - part.start))));
    } };
  }

  const buildScene = () => {
    const land = createMesh();
    for (const ring of LAND) land.prism(0, -0.34, 0, ring, 0.34);

    const water = createMesh();
    water.quad([-40, -0.3, 40], [40, -0.3, 40], [40, -0.3, -40], [-40, -0.3, -40], 0);
    const c = SPOTS.castle; // 성 둘레 해자
    water.quad([c.x - 2.1, 0.012, c.z + 1.9], [c.x + 2.1, 0.012, c.z + 1.9], [c.x + 2.1, 0.012, c.z - 1.9], [c.x - 2.1, 0.012, c.z - 1.9], 0);

    // 빈 땅에는 이름 없는 건물을 세운다. 늘 같은 도시가 나오게 난수 씨앗을 고정한다.
    const city = createMesh();
    let seed = 20270131;
    const random = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
    const path = Object.values(routes).flatMap((route) => Array.from({ length: 120 }, (_, i) => route.at(i / 119)).filter((p) => p[1] < 0.7));
    for (let gx = -12.6; gx < 13; gx += 0.72) {
      for (let gz = -12; gz < 12; gz += 0.72) {
        const x = gx + (random() - 0.5) * 0.12;
        const z = gz + (random() - 0.5) * 0.12;
        const w = 0.34 + random() * 0.2;
        const d = 0.34 + random() * 0.2;
        const tall = random();
        const skip = random();
        if (skip < 0.16 || !LAND.slice(0, 7).some((ring) => inside(ring, x, z))) continue;
        if (Object.values(SPOTS).some((s) => Math.hypot(s.x - x, s.z - z) < (s === c ? 2.7 : 1.9))) continue;
        if (path.some((p) => Math.hypot(p[0] - x, p[2] - z) < 0.5)) continue;
        const centre = Math.max(0, 1 - Math.hypot(x + 0.5, z + 7.6) / 4.5) + Math.max(0, 1 - Math.hypot(x, z) / 3.6) * 0.6;
        city.box(x, 0, z, w, 0.14 + tall * tall * 0.55 + centre * tall * 1.1, d);
      }
    }

    const spots = {};
    for (const [key, build] of Object.entries(LANDMARKS)) {
      const mesh = createMesh();
      const { x, z, grow = 1 } = SPOTS[key];
      const size = SIZE * grow;
      build(mesh, x, z);
      for (let i = 0; i < mesh.data.length; i += STRIDE) { // 이름 있는 곳은 둘레 건물보다 크게 만든다.
        mesh.data[i] = x + (mesh.data[i] - x) * size;
        mesh.data[i + 1] *= size;
        mesh.data[i + 2] = z + (mesh.data[i + 2] - z) * size;
      }
      spots[key] = mesh;
    }

    const lines = {};
    for (const [day, route] of Object.entries(routes)) {
      const mesh = createMesh();
      for (const part of route.parts) {
        const progress = (t) => part.start + (part.end - part.start) * t;
        if (part.kind === 'walk') {
          const count = Math.max(3, Math.round(part.span / 0.26));
          for (let i = 1; i < count; i += 1) { const p = part.at(i / count); mesh.ball(p[0], 0.1, p[2], 0.078, 1, 4, 8, progress(i / count)); }
          continue;
        }
        const steps = 40;
        const ringAt = (t) => {
          const p = part.at(t);
          const q = part.at(Math.min(1, t + 0.01));
          const o = part.at(Math.max(0, t - 0.01));
          const dir = unit(sub(q, o));
          const right = unit(cross(dir, [0, 1, 0]));
          const up = cross(right, dir);
          return Array.from({ length: 8 }, (_, i) => {
            const a = (i / 8) * Math.PI * 2;
            return p.map((n, k) => n + (right[k] * Math.cos(a) + up[k] * Math.sin(a)) * 0.075);
          });
        };
        let previous = ringAt(0);
        for (let i = 1; i <= steps; i += 1) {
          const ring = ringAt(i / steps);
          for (let j = 0; j < 8; j += 1) { const k = (j + 1) % 8; mesh.quad(previous[j], previous[k], ring[k], ring[j], 1, progress(i / steps)); }
          previous = ring;
        }
      }
      lines[day] = mesh;
    }
    const dot = createMesh();
    dot.ball(0, 0, 0, 0.19, 1, 10, 16);
    return { land, water, city, spots, lines, dot };
  };

  /* ───── 행렬 ───── */
  const multiply = (a, b) => {
    const out = new Float32Array(16);
    for (let i = 0; i < 4; i += 1) for (let j = 0; j < 4; j += 1) out[i * 4 + j] = b[i * 4] * a[j] + b[i * 4 + 1] * a[4 + j] + b[i * 4 + 2] * a[8 + j] + b[i * 4 + 3] * a[12 + j];
    return out;
  };
  const perspective = (fov, aspect, near, far) => {
    const f = 1 / Math.tan(fov / 2);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0]);
  };
  const lookAt = (eye, target) => {
    const z = unit(sub(eye, target));
    const x = unit(cross([0, 1, 0], z));
    const y = cross(z, x);
    const dot = (v) => -(v[0] * eye[0] + v[1] * eye[1] + v[2] * eye[2]);
    return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, dot(x), dot(y), dot(z), 1]);
  };
  const IDENTITY = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const SUN = unit([-0.55, 1, 0.42]);
  const SHADOW = new Float32Array([1, 0, 0, 0, -SUN[0] / SUN[1], 0, -SUN[2] / SUN[1], 0, 0, 0, 1, 0, 0, 0.02, 0, 1]);

  /* ───── 그리기 ───── */
  const VERTEX = `
    attribute vec3 position; attribute vec3 normal; attribute float tint; attribute float progress;
    uniform mat4 camera; uniform mat4 model;
    varying vec3 vNormal; varying vec3 vPlace; varying float vTint; varying float vProgress;
    void main() {
      vec4 place = model * vec4(position, 1.0);
      vNormal = normal; vPlace = place.xyz; vTint = tint; vProgress = progress;
      gl_Position = camera * place;
    }`;
  const FRAGMENT = `
    precision mediump float;
    varying vec3 vNormal; varying vec3 vPlace; varying float vTint; varying float vProgress;
    uniform vec3 paper; uniform vec3 accent; uniform vec3 background; uniform vec3 sun; uniform vec4 fade;
    uniform float active; uniform float reveal; uniform float flat_; uniform float opacity; uniform float shade;
    void main() {
      if (vProgress > reveal) discard;
      vec3 base = mix(paper, accent, vTint * active);
      vec3 n = normalize(vNormal);
      float light = max(dot(n, sun), 0.0);
      float sky = 0.5 + 0.5 * n.y;
      float lit = mix(1.0 - shade, 1.0, clamp(light * 0.78 + sky * 0.3, 0.0, 1.0));
      vec3 color = mix(base * lit, base, flat_);
      float away = smoothstep(fade.z, fade.w, distance(vPlace.xz, fade.xy));
      gl_FragColor = vec4(mix(color, background, away), opacity * (1.0 - away * step(opacity, 0.99)));
    }`;

  let gl = null;
  let program = null;
  let place = {};
  let buffers = null;
  let colors = null;

  const compile = () => {
    const make = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };
    program = gl.createProgram();
    gl.attachShader(program, make(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, make(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    place = {};
    for (const name of ['camera', 'model', 'paper', 'accent', 'background', 'sun', 'fade', 'active', 'reveal', 'flat_', 'opacity', 'shade']) place[name] = gl.getUniformLocation(program, name);
    for (const name of ['position', 'normal', 'tint', 'progress']) place[name] = gl.getAttribLocation(program, name);
    const upload = (mesh) => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(mesh.data), gl.STATIC_DRAW);
      return { buffer, count: mesh.data.length / STRIDE };
    };
    const all = (meshes) => Object.fromEntries(Object.entries(meshes).map(([key, mesh]) => [key, upload(mesh)]));
    const scene = buildScene();
    buffers = { land: upload(scene.land), water: upload(scene.water), city: upload(scene.city), dot: upload(scene.dot), spots: all(scene.spots), lines: all(scene.lines) };
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  };

  // 색은 CSS에서 읽어 밝은 화면과 어두운 화면에 함께 맞춘다.
  const readColors = () => {
    const probe = document.createElement('i');
    probe.hidden = true;
    section.append(probe);
    const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const read = (value) => {
      probe.style.color = value;
      paint.fillStyle = getComputedStyle(probe).color;
      paint.fillRect(0, 0, 1, 1);
      return [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3).map((n) => n / 255);
    };
    colors = {
      background: read('var(--bg)'),
      land: read('light-dark(#f3f1ec, #1b1e25)'),
      paper: read('light-dark(#ffffff, #3a3f4a)'),
      water: read('light-dark(#dbe7ef, #131c27)'),
      days: Object.fromEntries([1, 2, 3, 4].map((day) => [day, read(`var(--d${day})`)])),
      shadow: read('light-dark(#3a4152, #000000)'),
    };
    probe.remove();
  };
  const isDark = () => colors.background[0] < 0.4;

  const view = { day: 0, x: 0, z: 0, reach: 8, yaw: 0, reveal: 1 };
  let goal = null; // 날짜를 바꾸면 여기로 부드럽게 옮겨 간다.
  let camera = IDENTITY;

  const draw = () => {
    const width = canvas.width;
    const height = canvas.height;
    const aspect = width / height;
    const fov = 0.5;
    const half = Math.tan(fov / 2) * Math.min(1, aspect);
    const distance = view.reach / half;
    const tilt = 0.7;
    const eye = [view.x + Math.sin(view.yaw) * Math.cos(tilt) * distance, Math.sin(tilt) * distance, view.z + Math.cos(view.yaw) * Math.cos(tilt) * distance];
    camera = multiply(perspective(fov, aspect, distance * 0.3, distance * 2.4), lookAt(eye, [view.x, 0.4, view.z]));

    gl.viewport(0, 0, width, height);
    gl.clearColor(...colors.background, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.uniformMatrix4fv(place.camera, false, camera);
    gl.uniform3fv(place.background, colors.background);
    gl.uniform3fv(place.accent, colors.days[view.day]);
    gl.uniform3fv(place.sun, SUN);
    gl.uniform4f(place.fade, view.x, view.z, view.reach * 0.92, view.reach * 1.36);
    gl.uniform1f(place.shade, isDark() ? 0.62 : 0.24);

    const part = (item, { paper = colors.paper, active = 0, reveal = 2, flat = 0, opacity = 1, model = IDENTITY } = {}) => {
      gl.bindBuffer(gl.ARRAY_BUFFER, item.buffer);
      for (const [name, size, offset] of [['position', 3, 0], ['normal', 3, 12], ['tint', 1, 24], ['progress', 1, 28]]) {
        gl.enableVertexAttribArray(place[name]);
        gl.vertexAttribPointer(place[name], size, gl.FLOAT, false, STRIDE * 4, offset);
      }
      gl.uniform3fv(place.paper, paper);
      gl.uniform1f(place.active, active);
      gl.uniform1f(place.reveal, reveal);
      gl.uniform1f(place.flat_, flat);
      gl.uniform1f(place.opacity, opacity);
      gl.uniformMatrix4fv(place.model, false, model);
      gl.drawArrays(gl.TRIANGLES, 0, item.count);
    };
    const line = buffers.lines[view.day];
    const tip = routes[view.day].at(view.reveal);
    const dotAt = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, tip[0], tip[1] + 0.08, tip[2], 1]);

    part(buffers.water, { paper: colors.water, flat: 1 });
    part(buffers.land, { paper: colors.land });
    gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.polygonOffset(-1, -1);
    part(buffers.water, { paper: colors.water, flat: 1 });
    gl.disable(gl.POLYGON_OFFSET_FILL);

    // 그림자는 바닥에 눌러 그린다. 겹친 곳이 두 번 어두워지지 않게 스텐실로 한 번만 칠한다.
    gl.enable(gl.BLEND);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.EQUAL, 0, 255);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR);
    gl.depthMask(false);
    const shadow = { paper: colors.shadow, flat: 1, opacity: isDark() ? 0.42 : 0.13, model: SHADOW };
    part(buffers.city, shadow);
    for (const spot of Object.values(buffers.spots)) part(spot, shadow);
    part(line, { ...shadow, reveal: view.reveal });
    part(buffers.dot, { ...shadow, model: multiply(SHADOW, dotAt) });
    gl.depthMask(true);
    gl.disable(gl.STENCIL_TEST);
    gl.disable(gl.BLEND);

    part(buffers.city);
    const today = DAYS[view.day].stops;
    for (const [key, spot] of Object.entries(buffers.spots)) part(spot, { active: key in today ? 1 : 0 });
    part(line, { active: 1, reveal: view.reveal });
    if (view.gone < 1) part(line, { active: 0.24 }); // 아직 안 간 길은 옅게
    part(buffers.dot, { active: 1, model: dotAt });
    placeLabels();
  };

  /* ───── 이름표 ───── */
  const project = (x, y, z) => {
    const at = (row) => camera[row] * x + camera[4 + row] * y + camera[8 + row] * z + camera[12 + row];
    const w = at(3);
    return [(at(0) / w * 0.5 + 0.5) * stage.clientWidth, (0.5 - at(1) / w * 0.5) * stage.clientHeight];
  };
  const placeLabels = () => {
    const put = [];
    for (const label of labels.children) {
      const spot = SPOTS[label.dataset.spot];
      const { side } = label.dataset;
      const [x, y] = side === 'under' ? project(spot.x, 0, spot.z + 1.2) : project(spot.x, spot.top * SIZE, spot.z);
      const width = label.offsetWidth;
      const left = side === 'under' ? x - width / 2 : side === 'left' ? x - width - 18 : x + (spot.wide ?? 18);
      put.push({ label, width, height: label.offsetHeight, left: Math.min(stage.clientWidth - width - 4, Math.max(4, left)), top: side === 'under' ? y : y - 16 });
    }
    // 돌리다가 이름이 겹치면 아래쪽 이름을 한 줄 내린다.
    put.sort((a, b) => a.top - b.top);
    put.forEach((item, index) => {
      for (const other of put.slice(0, index)) {
        const apart = item.left > other.left + other.width || other.left > item.left + item.width;
        if (!apart && item.top < other.top + other.height - 6) item.top = other.top + other.height - 6;
      }
      item.label.style.transform = `translate(${item.left.toFixed(1)}px, ${item.top.toFixed(1)}px)`;
    });
  };
  const writeLabels = (day) => {
    labels.replaceChildren(...Object.entries(DAYS[day].stops).map(([key, [id, side]]) => {
      const item = trip.items.find((entry) => entry.id === id);
      const label = document.createElement('a');
      label.href = `./itinerary.html#${id}`;
      label.draggable = false;
      label.dataset.spot = key;
      label.dataset.side = side;
      const time = document.createElement('small');
      time.textContent = item.start ?? item.time;
      label.append(SPOTS[key].name, ' ', time);
      return label;
    }));
  };

  /* ───── 움직임 ───── */
  let frame = 0;
  let last = 0;
  const ease = (t) => 1 - (1 - t) ** 3;
  const tick = (now) => {
    frame = 0;
    if (!gl || gl.isContextLost()) return;
    let busy = false;
    if (goal) {
      const t = Math.min(1, (now - goal.start) / goal.travel);
      for (const key of ['x', 'z', 'reach', 'yaw']) view[key] = goal.from[key] + (goal.to[key] - goal.from[key]) * ease(t);
      const r = Math.min(1, Math.max(0, (now - goal.start - goal.wait) / goal.drawing));
      view.reveal = (r < 0.5 ? 2 * r * r : 1 - ((-2 * r + 2) ** 2) / 2) * view.gone;
      if (t < 1 || r < 1) busy = true; else goal = null;
    }
    if (!drag && Math.abs(spin) > 0.0002) {
      view.yaw += spin * Math.min(40, now - last);
      spin *= 0.94;
      busy = true;
    }
    last = now;
    draw();
    if (busy) request();
  };
  const request = () => { if (!frame && gl) frame = requestAnimationFrame(tick); };

  // 여행 중 오늘 모형은 지금 있는 곳까지만 진하게 그린다. 다른 날과 여행 전에는 끝까지 그린다.
  const progress = (day) => {
    const now = trip.now();
    if (now < trip.clock(day, '00:00') || now >= trip.clock(day, '23:59')) return 1;
    const { from, legs, stops } = DAYS[day];
    let t = 0;
    legs.forEach(([to], n) => {
      const start = to === from || legs.slice(0, n).some(([key]) => key === to) ? null : trip.items.find(({ id }) => id === stops[to]?.[0])?.start;
      if (start && now >= trip.clock(day, start)) t = routes[day].parts[n].end;
    });
    return t;
  };

  const show = (day, animate) => {
    if (!DAYS[day]) return;
    const [x, z, reach] = DAYS[day].view;
    const same = view.day === day;
    view.day = day;
    view.gone = progress(day);
    section.dataset.day = day;
    note.textContent = NOTES[day] ? `${baseNote} ${NOTES[day]}` : baseNote;
    for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.modelDay === String(day)));
    canvas.setAttribute('aria-label', `${trip.dates[day - 1]} 동선 모형: ${[SPOTS[DAYS[day].from].name, ...DAYS[day].legs.map(([to]) => SPOTS[to].name)].join(', ')} 순서`);
    if (!gl) return;
    if (!same || !labels.children.length) writeLabels(day);
    spin = 0;
    if (animate && !calm.matches) {
      goal = { from: { ...view }, to: { x, z, reach, yaw: 0 }, start: performance.now(), travel: 900, wait: 250, drawing: 700 + routes[day].total * 55 };
      view.reveal = 0;
    } else {
      goal = null;
      Object.assign(view, { x, z, reach, yaw: 0, reveal: view.gone });
    }
    request();
  };

  // 이름표 위에서 끌어도 돈다. 6px 넘게 움직였을 때만 돌리고, 그때는 이름표 링크를 열지 않는다.
  let drag = null;
  let spin = 0;
  stage.addEventListener('pointerdown', (event) => {
    drag = { id: event.pointerId, x: event.clientX, time: event.timeStamp, moved: false };
    spin = 0;
  });
  stage.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (!event.buttons) { drag = null; return; } // 모형 밖에서 마우스를 뗐다
    if (!drag.moved) {
      if (Math.abs(event.clientX - drag.x) < 6) return;
      drag.moved = true;
      stage.setPointerCapture(event.pointerId);
    }
    const dx = event.clientX - drag.x;
    const turn = -dx * 0.006;
    view.yaw += turn;
    if (goal) goal.to.yaw = goal.from.yaw = view.yaw;
    spin = turn / Math.max(8, event.timeStamp - drag.time);
    drag.x = event.clientX;
    drag.time = event.timeStamp;
    request();
  });
  const release = (event) => {
    if (drag?.id !== event.pointerId) return;
    if (calm.matches || event.timeStamp - drag.time > 60) spin = 0;
    dragged = drag.moved ? event.timeStamp : -Infinity;
    drag = null;
    request();
  };
  let dragged = -Infinity;
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);
  labels.addEventListener('click', (event) => { if (event.timeStamp - dragged < 300) event.preventDefault(); });

  const resize = () => {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(stage.clientWidth * scale);
    const height = Math.round(stage.clientHeight * scale);
    if (!width || !height) return;
    request(); // 지도에서 돌아왔을 때는 크기가 같아도 이름표 자리를 다시 잡는다
    if (canvas.width === width && canvas.height === height) return;
    canvas.width = width;
    canvas.height = height;
  };

  /* ───── 시작 ───── */
  const today = () => {
    const day = Math.floor((trip.now() - trip.firstDay) / trip.dayMs) + 1;
    return DAYS[day] ? day : 1;
  };
  let wanted = today();
  const start = () => {
    gl = canvas.getContext('webgl', { antialias: true, stencil: true, alpha: false, powerPreference: 'low-power' });
    readColors();
    if (!gl || !compile()) { gl = null; section.hidden = true; return; }
    resize();
    new ResizeObserver(resize).observe(stage);
    show(wanted, true);
  };
  canvas.addEventListener('webglcontextlost', (event) => { event.preventDefault(); labels.hidden = true; });
  canvas.addEventListener('webglcontextrestored', () => { if (compile()) { labels.hidden = false; request(); } });
  const recolor = () => { if (gl) { readColors(); request(); } };
  dark.addEventListener('change', recolor);

  for (const tab of tabs) tab.addEventListener('click', () => { wanted = Number(tab.dataset.modelDay); show(wanted, true); });
  // 안 보이는 곳에서 동선을 다 그려 버리지 않게, 화면에 들어올 때까지 미룬다.
  let inView = false;
  let waiting = false;
  const turnTo = () => {
    if (!gl) show(wanted, false);
    else if (inView) show(wanted, true);
    else waiting = true;
  };
  // 위 달력에서 날짜를 고르면 모형도 그날로 바뀐다.
  window.addEventListener('osaka:pick-day', (event) => {
    wanted = Number(event.detail);
    if (view.day !== wanted) turnTo();
  });
  // 자정이 지나면 오늘 동선으로, 다시 열면 지금 온 곳까지 다시 그린다.
  window.addEventListener('osaka:day', () => { wanted = today(); turnTo(); });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && gl && view.gone !== progress(view.day)) turnTo();
  });

  // 보여 주기 전에 WebGL이 실제로 되는지 본다. 스크롤해서 닿는 순간 구역이 사라지면 안 된다.
  const trial = document.createElement('canvas').getContext('webgl');
  if (!trial) return;
  trial.getExtension('WEBGL_lose_context')?.loseContext();
  section.hidden = false;
  show(wanted, false);
  const watcher = new IntersectionObserver((entries) => {
    inView = entries.at(-1).isIntersecting;
    if (!inView) return;
    if (!gl) start();
    else if (waiting) show(wanted, true);
    waiting = false;
    if (!gl) watcher.disconnect();
  }, { threshold: 0.3 });
  watcher.observe(stage);
})();
