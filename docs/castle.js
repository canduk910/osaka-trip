// 여행지 화면의 '반으로 연 천수각'. 종이로 접은 듯한 성을 앞뒤로 갈라 안쪽 층을 보여 준다.
// 라이브러리 없이 WebGL만 쓴다. WebGL이 없으면 이 구역은 보이지 않고, 층마다 볼 것은 아래 글로 그대로 읽는다.
// 층수와 순서만 실제와 같고, 크기와 물건은 알아보기 쉽게 단순하게 그렸다.
(() => {
  const section = document.querySelector('[data-castle]');
  if (!section || !('WebGLRenderingContext' in window) || !('IntersectionObserver' in window)) return;

  const canvas = section.querySelector('canvas');
  const stage = canvas.parentElement;
  const tabs = [...section.querySelectorAll('[data-floor]')];
  const press = section.querySelector('[data-castle-open]');
  const said = section.querySelector('[data-castle-said]');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const dark = matchMedia('(prefers-color-scheme: dark)');

  /* ───── 도형 ───── */
  // 꼭짓점: 위치 3, 법선 3, 물감 번호 1, 층 1(0은 땅속, 9는 어느 층도 아님), 앞쪽 반쪽 여부 1
  const STRIDE = 9;
  const INKS = ['wall', 'roof', 'cut', 'stone', 'stone2', 'gold', 'earth', 'old', 'window', 'wood', 'red', 'ground', 'old2', 'stone3', 'old3'];
  const INK = Object.fromEntries(INKS.map((name, i) => [name, i]));
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((n) => n / l); };

  const HIGH = 0.47; // 한 층의 높이
  const BASE = 0.95; // 돌담의 높이
  const THICK = 0.055;
  const DEEP = 0.86; // 너비에 견준 깊이
  const WIDTH = [0, 1.42, 1.42, 1.16, 1.16, 0.92, 0.92, 0.7, 0.52]; // 층마다 가운데에서 벽까지
  const TIERS = [2, 4, 6, 7]; // 이 층 위에 지붕이 하나씩 걸린다. 맨 위 지붕까지 다섯 겹이다.
  const floorAt = (n) => BASE + (n - 1) * HIGH;

  const build = () => {
    const data = [];
    let layer = 9;
    let front = 0;
    const tri = (a, b, c, ink) => {
      const n = unit(cross(sub(b, a), sub(c, a)));
      for (const p of [a, b, c]) data.push(...p, ...n, INK[ink], layer, front);
    };
    const quad = (a, b, c, d, ink) => { tri(a, b, c, ink); tri(a, c, d, ink); };
    // 반쪽 상자. 잘린 면(z가 0인 앞면)만 다른 색으로 칠한다.
    const block = (x0, x1, y0, y1, z0, z1, ink = 'wall', cut = ink) => {
      const p = (x, y, z) => [x, y, z];
      quad(p(x0, y1, z0), p(x0, y1, z1), p(x1, y1, z1), p(x1, y1, z0), ink);
      quad(p(x0, y0, z1), p(x0, y0, z0), p(x1, y0, z0), p(x1, y0, z1), ink);
      quad(p(x0, y0, z0), p(x0, y0, z1), p(x0, y1, z1), p(x0, y1, z0), ink);
      quad(p(x1, y0, z1), p(x1, y0, z0), p(x1, y1, z0), p(x1, y1, z1), ink);
      quad(p(x1, y0, z0), p(x0, y0, z0), p(x0, y1, z0), p(x1, y1, z0), ink);
      quad(p(x0, y0, z1), p(x1, y0, z1), p(x1, y1, z1), p(x0, y1, z1), cut);
    };
    const tube = (x, y, z, r, h, ink, top = 1, sides = 10) => {
      const at = (i, k, up) => { const a = (i / sides) * Math.PI * 2; return [x + Math.cos(a) * r * k, y + up, z + Math.sin(a) * r * k]; };
      for (let i = 0; i < sides; i += 1) {
        quad(at(i + 1, 1, 0), at(i, 1, 0), at(i, top, h), at(i + 1, top, h), ink);
        tri([x, y + h, z], at(i + 1, top, h), at(i, top, h), ink);
      }
    };
    const ball = (x, y, z, r, ink, rows = 6, sides = 10) => {
      const at = (i, j) => {
        const a = (i / rows) * Math.PI;
        const b = (j / sides) * Math.PI * 2;
        return [x + Math.sin(a) * Math.cos(b) * r, y + Math.cos(a) * r, z + Math.sin(a) * Math.sin(b) * r];
      };
      for (let i = 0; i < rows; i += 1) for (let j = 0; j < sides; j += 1) quad(at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j), ink);
    };
    // 옆모습을 오려 두께를 준 종이. shape는 시계 반대 방향 점들이고 첫 점에서 부채꼴로 채운다.
    const cutout = (x, y, z, scale, shape, ink, thick = 0.05, flip = 1) => {
      const at = ([px, py], dz) => [x + px * scale * flip, y + py * scale, z + dz];
      for (let i = 1; i < shape.length - 1; i += 1) {
        tri(at(shape[0], thick / 2), at(shape[i], thick / 2), at(shape[i + 1], thick / 2), ink);
        tri(at(shape[0], -thick / 2), at(shape[i + 1], -thick / 2), at(shape[i], -thick / 2), ink);
      }
      shape.forEach((p, i) => { const q = shape[(i + 1) % shape.length]; quad(at(p, thick / 2), at(p, -thick / 2), at(q, -thick / 2), at(q, thick / 2), ink); });
    };
    const person = (x, y, z, h, ink) => { tube(x, y, z, h * 0.26, h * 0.66, ink, 0.55, 9); ball(x, y + h * 0.82, z, h * 0.2, ink, 6, 9); };
    // 꼬리를 치켜든 샤치
    const SHACHI = [[0, 0], [0.3, 0.02], [0.42, 0.2], [0.34, 0.42], [0.36, 0.66], [0.6, 0.96], [0.3, 0.9], [0.1, 1.06], [0.12, 0.74], [0.04, 0.46], [-0.06, 0.2]];

    // 오목하게 휜 지붕의 옆선: 처마(0)에서 위(1)까지
    const STEPS = 5;
    const curve = (u) => u ** 1.45;

    /* 반쪽 하나를 그린다. side가 -1이면 안이 보이는 뒤쪽, 1이면 갈라져 나가는 앞쪽 */
    const half = (side) => {
      front = side > 0 ? 1 : 0;
      const z = (depth) => depth * side;
      // 지붕의 세 면: 왼쪽, 바깥쪽, 오른쪽
      const slopes = (w0, w1, y0, y1, d0 = w0 * DEEP, d1 = w1 * DEEP) => {
        for (let i = 0; i < STEPS; i += 1) {
          const [a, b] = [i / STEPS, (i + 1) / STEPS];
          const w = (u) => w0 + (w1 - w0) * u;
          const d = (u) => d0 + (d1 - d0) * u;
          const y = (u) => y0 + (y1 - y0) * curve(u);
          for (const s of [-1, 1]) quad([s * w(a), y(a), 0], [s * w(a), y(a), z(d(a))], [s * w(b), y(b), z(d(b))], [s * w(b), y(b), 0], 'roof');
          quad([-w(a), y(a), z(d(a))], [w(a), y(a), z(d(a))], [w(b), y(b), z(d(b))], [-w(b), y(b), z(d(b))], 'roof');
          if (side < 0) for (const s of [-1, 1]) quad([s * w(a), y(a), 0], [s * w1, y(a), 0], [s * w1, y(b), 0], [s * w(b), y(b), 0], 'cut');
        }
        quad([-w0, y0, 0], [w0, y0, 0], [w0, y0, z(d0)], [-w0, y0, z(d0)], 'wall');
      };
      // 지붕 위에 얹힌 세모 박공. 앞쪽 반쪽의 얼굴이 된다.
      const gable = (cx, y, depth, w, h) => {
        const tip = [cx, y + h, z(depth)];
        tri([cx - w, y, z(depth)], [cx + w, y, z(depth)], tip, 'wall');
        for (const s of [-1, 1]) quad([cx + s * (w + 0.07), y - 0.05, z(depth + 0.05)], [cx, y + h + 0.05, z(depth + 0.05)], [cx, y + h + 0.05, 0], [cx + s * (w + 0.07), y - 0.05, 0], 'roof');
      };

      for (let n = 1; n <= 8; n += 1) {
        const [w, d, y] = [WIDTH[n], WIDTH[n] * DEEP, floorAt(n)];
        layer = side < 0 ? n : 9;
        const [near, far] = [z(d - THICK), z(d)];
        const [z0, z1] = side < 0 ? [far, near] : [near, far];
        block(-w, w, y, y + HIGH, z0, z1);
        for (const s of [-1, 1]) block(Math.min(s * w, s * (w - THICK)), Math.max(s * w, s * (w - THICK)), y, y + HIGH, side < 0 ? z(d) : 0, side < 0 ? 0 : z(d), 'wall', side < 0 ? 'cut' : 'wall');
        if (side < 0) {
          block(-w + 0.01, w - 0.01, y - THICK / 2, y + THICK / 2, z(d - 0.01), 0, 'wood', 'cut');
          const gaps = Math.round(w / 0.32);
          for (let i = -gaps; i <= gaps; i += 1) {
            const x = (i / (gaps + 0.6)) * w;
            quad([x - 0.07, y + 0.2, near + 0.006], [x + 0.07, y + 0.2, near + 0.006], [x + 0.07, y + 0.34, near + 0.006], [x - 0.07, y + 0.34, near + 0.006], 'window');
          }
        } else {
          for (let i = -3; i <= 3; i += 1) {
            const x = (i / 3.6) * w;
            quad([x - 0.05, y + 0.18, far + 0.006], [x + 0.05, y + 0.18, far + 0.006], [x + 0.05, y + 0.34, far + 0.006], [x - 0.05, y + 0.34, far + 0.006], 'window');
          }
        }
      }
      layer = 9;
      for (const n of TIERS) slopes(WIDTH[n] + 0.3, WIDTH[n + 1], floorAt(n + 1) - 0.06, floorAt(n + 1) + 0.24);
      // 8층 바깥을 한 바퀴 도는 난간
      layer = side < 0 ? 8 : 9;
      const rail = WIDTH[8] + 0.17;
      const span = (a, b) => (side < 0 ? [z(b), z(a)] : [z(a), z(b)]);
      const [low, foot] = [floorAt(8) + THICK / 2, rail * DEEP];
      block(-rail, rail, floorAt(8) - 0.02, floorAt(8) + 0.015, ...span(0, foot), 'wood', side < 0 ? 'cut' : 'wood');
      block(-rail, rail, low + 0.15, low + 0.175, ...span(foot - 0.02, foot), 'red');
      for (const s of [-1, 1]) {
        block(s * rail - 0.01, s * rail + 0.01, low + 0.15, low + 0.175, ...span(0, foot), 'red');
        for (const depth of [0.02, 0.2, 0.38, 0.56]) block(s * rail - 0.01, s * rail + 0.01, low, low + 0.15, ...span(depth - 0.01, depth + 0.01), 'red');
      }
      for (let i = -2; i <= 2; i += 1) block(i * 0.28 - 0.01, i * 0.28 + 0.01, low, low + 0.15, ...span(foot - 0.02, foot), 'red');
      layer = 9;
      // 맨 위: 가운데를 가로지르는 용마루
      const eave = floorAt(9) - 0.03;
      const [w8, mid, ridge] = [WIDTH[8] + 0.34, 0.5, eave + 0.68];
      slopes(w8, mid, eave, eave + 0.24, w8 * DEEP, 0.4);
      quad([-mid - 0.06, eave + 0.2, z(0.44)], [mid + 0.06, eave + 0.2, z(0.44)], [mid + 0.06, ridge, 0], [-mid - 0.06, ridge, 0], 'roof');
      for (const s of [-1, 1]) tri([s * mid, eave + 0.22, z(0.4)], [s * mid, eave + 0.22, 0], [s * mid, ridge - 0.02, 0], 'wall');
      if (side < 0) quad([-mid, eave + 0.02, 0], [mid, eave + 0.02, 0], [mid, ridge, 0], [-mid, ridge, 0], 'cut');
      else {
        gable(0, floorAt(3) - 0.02, 1.36, 0.42, 0.36);
        for (const s of [-1, 1]) gable(s * 0.5, floorAt(5) - 0.02, 1.12, 0.26, 0.24);
        gable(0, floorAt(7) - 0.02, 0.92, 0.3, 0.27);
        for (const s of [-1, 1]) cutout(s * 0.16, floorAt(8) + 0.12, WIDTH[8] * DEEP + 0.02, 0.2, [[0, 0], [1, 0], [1.1, 0.5], [0.8, 0.8], [0.2, 0.62], [-0.2, 0.7]], 'gold', 0.02, s);
      }

      // 돌담: 아래로 갈수록 넓게 휜다
      const wide = (u) => 1.5 + 0.72 * (1 - u) ** 1.7;
      for (let i = 0; i < 6; i += 1) {
        const [a, b] = [i / 6, (i + 1) / 6];
        const [wa, wb, ya, yb] = [wide(a), wide(b), a * BASE, b * BASE];
        const ink = i % 2 ? 'stone' : 'stone2';
        for (const s of [-1, 1]) quad([s * wa, ya, 0], [s * wa, ya, z(wa * DEEP)], [s * wb, yb, z(wb * DEEP)], [s * wb, yb, 0], ink);
        quad([-wa, ya, z(wa * DEEP)], [wa, ya, z(wa * DEEP)], [wb, yb, z(wb * DEEP)], [-wb, yb, z(wb * DEEP)], ink);
      }
      quad([-1.5, BASE, 0], [1.5, BASE, 0], [1.5, BASE, z(1.5 * DEEP)], [-1.5, BASE, z(1.5 * DEEP)], 'stone');
      if (side < 0) courses(0, BASE, 6, (u) => [-wide(u), wide(u)], ['stone3', 'stone', 'stone2'], 0.36);
      quad([-4.6, 0, 0], [4.6, 0, 0], [4.6, 0, z(4)], [-4.6, 0, z(4)], 'ground');
    };

    // 잘린 면에 쌓인 돌. 늘 같은 모양이 나오게 정해진 수로 흩뜨린다.
    let seed = 7;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const courses = (y0, height, rows, edge, inks, size, lift = 0) => {
      for (let r = 0; r < rows; r += 1) {
        const [u, v] = [r / rows, (r + 1) / rows];
        const [low, high] = [edge(u), edge(v)];
        const [ya, yb] = [y0 + u * height, y0 + v * height];
        const g = 0.014;
        quad([low[0], ya, lift], [low[1], ya, lift], [high[1], yb, lift], [high[0], yb, lift], inks[0]);
        // 양끝 돌은 비탈을 따라 기울고, 가운데 돌은 곧게 선다.
        const cuts = [];
        for (let x = high[0] + size * (0.4 + random() * 0.5); x < high[1] - size * 0.4; x += size * (0.7 + random() * 0.8)) cuts.push([x, x]);
        const sides = [[low[0], high[0]], ...cuts, [low[1], high[1]]];
        for (let i = 1; i < sides.length; i += 1) {
          const [a, b] = [sides[i - 1], sides[i]];
          quad([a[0] + g, ya + g, lift + 0.004], [b[0] - g, ya + g, lift + 0.004], [b[1] - g, yb - g, lift + 0.004], [a[1] + g, yb - g, lift + 0.004], inks[random() > 0.45 ? 1 : 2]);
        }
      }
    };

    half(-1);
    half(1);
    front = 0;

    /* 땅속: 흙에 묻힌 옛 돌담 */
    layer = 0;
    quad([-4.6, -1.5, 0], [4.6, -1.5, 0], [4.6, 0, 0], [-4.6, 0, 0], 'earth');
    courses(-1.12, 0.86, 5, (u) => [-2.7 + u * 0.3, -0.5 - u * 0.32], ['old3', 'old', 'old2'], 0.34, 0.01);

    /* 층마다 볼 것 */
    const at = (n) => floorAt(n) + THICK / 2;
    layer = 1;
    block(0.5, 0.98, at(1), at(1) + 0.16, -0.62, -0.46, 'wood');
    person(0.74, at(1), -0.78, 0.27, 'wall');
    layer = 2;
    cutout(-0.55, at(2), -0.3, 0.37, SHACHI, 'gold', 0.1, -1);
    // 엎드린 호랑이: 벽에 붙은 금빛 판
    const [tx, ty, tz] = [0.08, at(2), -0.3];
    block(tx, tx + 0.56, ty + 0.1, ty + 0.24, tz - 0.07, tz + 0.05, 'gold');
    ball(tx - 0.04, ty + 0.25, tz, 0.1, 'gold');
    for (const dx of [0.03, 0.17, 0.42, 0.52]) block(tx + dx - 0.025, tx + dx + 0.025, ty, ty + 0.12, tz - 0.04, tz + 0.04, 'gold');
    for (const dx of [0.14, 0.27, 0.4]) block(tx + dx, tx + dx + 0.035, ty + 0.12, ty + 0.244, tz - 0.074, tz + 0.054, 'cut');
    for (const dz of [-0.05, 0.05]) ball(tx - 0.05, ty + 0.34, tz + dz, 0.028, 'gold', 4, 6);
    cutout(tx + 0.54, ty + 0.18, tz, 0.3, [[0, 0], [0.3, 0.1], [0.46, 0.42], [0.36, 0.5], [0.22, 0.24], [0, 0.16]], 'gold', 0.05);
    tube(1.05, at(2), -0.34, 0.05, 0.12, 'wood');
    ball(1.05, at(2) + 0.17, -0.34, 0.095, 'cut');
    layer = 3;
    block(-0.2, 0.72, at(3), at(3) + 0.035, -0.72, -0.14, 'gold');
    block(-0.2, 0.72, at(3), at(3) + 0.33, -0.74, -0.71, 'gold');
    block(-0.2, -0.17, at(3), at(3) + 0.33, -0.72, -0.14, 'gold');
    block(0.69, 0.72, at(3), at(3) + 0.33, -0.72, -0.14, 'gold');
    tube(0.34, at(3) + 0.03, -0.4, 0.055, 0.08, 'cut', 0.8);
    layer = 4;
    for (const x of [-0.7, -0.2, 0.3, 0.8]) block(x - 0.17, x + 0.17, at(4), at(4) + 0.12, -0.6, -0.42, 'wood');
    layer = 5;
    for (let i = 0; i < 9; i += 1) for (let j = 0; j < 3; j += 1) {
      const [x, zz] = [-0.62 + i * 0.155 + (j % 2) * 0.05, -0.6 + j * 0.17];
      tube(x, at(5), zz, 0.032, 0.11, (i + j) % 2 ? 'red' : 'cut', 0.45, 7);
      if ((i + j) % 3 === 0) { block(x + 0.03, x + 0.04, at(5), at(5) + 0.27, zz, zz + 0.01, 'wood'); block(x + 0.04, x + 0.12, at(5) + 0.18, at(5) + 0.27, zz, zz + 0.01, (i + j) % 2 ? 'red' : 'gold'); }
    }
    layer = 7;
    for (const x of [-0.4, 0, 0.4]) {
      block(x - 0.15, x + 0.15, at(7), at(7) + 0.08, -0.5, -0.3, 'wood');
      block(x - 0.15, x + 0.15, at(7) + 0.08, at(7) + 0.32, -0.5, -0.48, 'window');
      block(x - 0.15, x - 0.13, at(7) + 0.08, at(7) + 0.32, -0.5, -0.3, 'wood');
      block(x + 0.13, x + 0.15, at(7) + 0.08, at(7) + 0.32, -0.5, -0.3, 'wood');
      block(x - 0.15, x + 0.15, at(7) + 0.3, at(7) + 0.33, -0.5, -0.3, 'wood');
      person(x + 0.02, at(7) + 0.08, -0.4, 0.13, 'gold');
    }
    layer = 8;
    tube(0.24, at(8), -0.24, 0.022, 0.2, 'cut');
    block(0.17, 0.31, at(8) + 0.2, at(8) + 0.27, -0.29, -0.19, 'cut');

    /* 엘리베이터는 5층까지, 그 위는 계단 */
    layer = 9;
    for (const [x, zz] of [[-0.86, -0.62], [-0.66, -0.62], [-0.86, -0.42], [-0.66, -0.42]]) block(x - 0.011, x + 0.011, floorAt(1), at(5) + 0.36, zz - 0.011, zz + 0.011, 'cut');
    block(-0.86, -0.66, at(5), at(5) + 0.3, -0.62, -0.42, 'window');
    for (let n = 5; n < 8; n += 1) {
      const s = n % 2 ? 1 : -1;
      const [a, b, y0, y1] = [s * 0.5, s * 0.16, at(n), at(n + 1)];
      for (let i = 0; i < 7; i += 1) {
        const x = a + ((b - a) * (i + 0.5)) / 7;
        block(x - 0.03, x + 0.03, y0 + ((y1 - y0) * i) / 7, y0 + ((y1 - y0) * (i + 1)) / 7, -0.24, -0.1, 'wood');
      }
    }
    // 용마루 양끝의 금빛 샤치
    for (const s of [-1, 1]) cutout(s * 0.36, floorAt(9) + 0.62, 0, 0.32, SHACHI, 'gold', 0.1, s);
    const body = data.length;

    /* 층을 오르내리는 빨간 아이 */
    person(0, 0, 0, 0.3, 'red');
    return { data: new Float32Array(data), body: body / STRIDE, count: data.length / STRIDE };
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

  /* ───── 그리기 ───── */
  const VERTEX = `
    attribute vec3 position; attribute vec3 normal; attribute float ink; attribute float layer; attribute float front;
    uniform mat4 camera; uniform vec3 inks[${INKS.length}]; uniform vec3 move; uniform float split; uniform float pick;
    varying vec3 vNormal; varying vec3 vPlace; varying vec3 vInk; varying float vQuiet; varying float vEdge;
    void main() {
      vec3 place = position + move + vec3(0.0, 0.0, front * split * 3.2);
      vNormal = normal; vPlace = place; vInk = inks[int(ink + 0.5)];
      vQuiet = pick < 0.0 || abs(layer - pick) < 0.5 ? 0.0 : 1.0;
      vEdge = ink > ${INK.ground - 0.5} && ink < ${INK.ground + 0.5} || ink > ${INK.earth - 0.5} && ink < ${INK.earth + 0.5} ? 1.0 : 0.0;
      gl_Position = camera * vec4(place, 1.0);
    }`;
  const FRAGMENT = `
    precision mediump float;
    varying vec3 vNormal; varying vec3 vPlace; varying vec3 vInk; varying float vQuiet; varying float vEdge;
    uniform vec3 background; uniform vec3 eye; uniform float opacity; uniform float shade; uniform float quiet;
    void main() {
      vec3 n = normalize(vNormal);
      if (dot(n, eye) < 0.0) n = -n;
      float light = max(dot(n, normalize(vec3(-0.5, 0.95, 0.75))), 0.0);
      float lit = mix(1.0 - shade, 1.0, clamp(light * 0.72 + 0.3 * (0.5 + 0.5 * n.y), 0.0, 1.0));
      vec3 color = vInk * lit;
      color = mix(color, background, vQuiet * quiet);
      float away = vEdge * max(smoothstep(2.0, 3.7, length(vec2(vPlace.x, vPlace.z * 1.3))), smoothstep(-0.6, -1.4, vPlace.y));
      gl_FragColor = vec4(mix(color, background, away), opacity);
    }`;

  let gl = null;
  let place = {};
  let mesh = null;
  let colors = null;
  const compile = () => {
    const make = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, make(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, make(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return false;
    gl.useProgram(program);
    place = {};
    for (const name of ['camera', 'inks', 'move', 'split', 'pick', 'background', 'eye', 'opacity', 'shade', 'quiet']) place[name] = gl.getUniformLocation(program, name);
    mesh ??= build();
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, mesh.data, gl.STATIC_DRAW);
    for (const [name, size, offset] of [['position', 3, 0], ['normal', 3, 12], ['ink', 1, 24], ['layer', 1, 28], ['front', 1, 32]]) {
      const slot = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(slot);
      gl.vertexAttribPointer(slot, size, gl.FLOAT, false, STRIDE * 4, offset);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  };

  // 색은 CSS에서 읽어 밝은 화면과 어두운 화면에 함께 맞춘다. 지붕은 그날 색(성 지붕의 녹청)이다.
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
    const inks = {
      wall: 'light-dark(#ffffff, #59606d)',
      roof: 'light-dark(#3f9583, #3f9c86)',
      cut: 'light-dark(#1f5e50, #7fe0c6)',
      stone: 'light-dark(#d9d7d1, #474d58)',
      stone2: 'light-dark(#c6c3bb, #3a404a)',
      gold: 'light-dark(#f0b429, #ffc94d)',
      earth: 'light-dark(#e9dfd0, #241f1b)',
      stone3: 'light-dark(#aaa69c, #2b3038)',
      old: 'light-dark(#c39a70, #a37a54)',
      old2: 'light-dark(#b38759, #8d6845)',
      old3: 'light-dark(#8d6540, #5d432b)',
      window: 'light-dark(#c4dbe2, #2b3a48)',
      wood: 'light-dark(#ecdcc2, #6b6052)',
      red: 'var(--accent)',
      ground: 'light-dark(#eef0ea, #1a1e22)',
    };
    colors = { background: read('var(--bg)'), inks: new Float32Array(INKS.flatMap((name) => read(inks[name]))) };
    probe.remove();
  };

  const LIMIT = 0.95; // 잘린 면이 보이는 만큼만 돌린다
  const view = { yaw: 0.42, split: 0, pick: -1, quiet: 0, y: 0, x: 0, z: 0 };
  let camera = null;
  // 아이가 서는 자리: 층마다 볼 것의 앞. 0은 땅속 돌담 옆이다.
  const SPOTS = { 0: [-0.35, -1.02, 0.12], 2: [-0.3, floorAt(2) + 0.03, -0.12], 3: [-0.42, floorAt(3) + 0.03, -0.14], 5: [0.78, floorAt(5) + 0.03, -0.14], 7: [-0.22, floorAt(7) + 0.03, -0.14], 8: [-0.08, floorAt(8) + 0.03, -0.12] };

  const draw = () => {
    const { width, height } = canvas;
    const aspect = width / height;
    const fov = 0.42;
    const reach = Math.max(3.72, 2.62 / aspect);
    const distance = reach / Math.tan(fov / 2);
    const tilt = 0.3;
    const target = [0, 2.22, -0.3];
    const eye = [target[0] + Math.sin(view.yaw) * Math.cos(tilt) * distance, target[1] + Math.sin(tilt) * distance, target[2] + Math.cos(view.yaw) * Math.cos(tilt) * distance];
    camera = multiply(perspective(fov, aspect, distance * 0.5, distance * 1.6), lookAt(eye, target));
    gl.viewport(0, 0, width, height);
    gl.clearColor(...colors.background, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix4fv(place.camera, false, camera);
    gl.uniform3fv(place.inks, colors.inks);
    gl.uniform3fv(place.background, colors.background);
    gl.uniform3fv(place.eye, unit(sub(eye, target)));
    gl.uniform1f(place.shade, colors.background[0] < 0.4 ? 0.5 : 0.3);
    gl.uniform1f(place.quiet, view.quiet);
    gl.uniform1f(place.pick, view.pick);
    gl.uniform3f(place.move, 0, 0, 0);
    gl.uniform1f(place.opacity, 1);
    // 앞쪽 반쪽은 갈라지는 동안에만 옅어지며 그린다. 다 열리면 그리지 않는다.
    const { from, to } = halves;
    gl.uniform1f(place.split, view.split);
    gl.drawArrays(gl.TRIANGLES, 0, from);
    gl.drawArrays(gl.TRIANGLES, to, mesh.body - to);
    if (view.pick >= 0) {
      gl.uniform3f(place.move, view.x, view.y, view.z);
      gl.uniform1f(place.pick, -1);
      gl.drawArrays(gl.TRIANGLES, mesh.body, mesh.count - mesh.body);
      gl.uniform1f(place.pick, view.pick);
      gl.uniform3f(place.move, 0, 0, 0);
    }
    if (view.split < 1) {
      gl.enable(gl.BLEND);
      gl.uniform1f(place.opacity, 1 - view.split ** 1.5);
      gl.drawArrays(gl.TRIANGLES, from, to - from);
      gl.disable(gl.BLEND);
    }
  };

  // 앞쪽 반쪽이 놓인 자리(꼭짓점 번호)
  const halves = { from: 0, to: 0 };
  const measure = () => {
    const { data } = mesh;
    let i = 0;
    while (data[i + 8] === 0) i += STRIDE;
    halves.from = i / STRIDE;
    while (data[i + 8] === 1) i += STRIDE;
    halves.to = i / STRIDE;
  };

  /* ───── 움직임 ───── */
  let frame = 0;
  let last = 0;
  let spin = 0;
  let drag = null;
  let goals = [];
  const ease = (t) => (t < 0.5 ? 4 * t ** 3 : 1 - ((-2 * t + 2) ** 3) / 2);
  const tick = (now) => {
    frame = 0;
    if (!gl || gl.isContextLost()) return;
    for (const goal of goals) {
      const t = Math.min(1, Math.max(0, (now - goal.start) / goal.time));
      for (const [key, to] of Object.entries(goal.to)) view[key] = goal.from[key] + (to - goal.from[key]) * ease(t);
      if (goal.hop) view.y += Math.sin(Math.PI * t) * 0.16;
      goal.over = t === 1;
    }
    goals = goals.filter((goal) => !goal.over);
    if (!drag && Math.abs(spin) > 0.0002) {
      view.yaw = Math.max(-LIMIT, Math.min(LIMIT, view.yaw + spin * Math.min(40, now - last)));
      spin *= 0.94;
    } else if (!drag) spin = 0;
    last = now;
    draw();
    if (goals.length || (!drag && spin)) request();
  };
  const request = () => { if (!frame && gl) frame = requestAnimationFrame(tick); };
  const glide = (to, time, rest = {}) => {
    if (calm.matches || !gl) { Object.assign(view, to); request(); return; }
    goals = goals.filter((goal) => !Object.keys(to).some((key) => key in goal.to));
    goals.push({ from: { ...view }, to, time, start: performance.now(), ...rest });
    request();
  };

  let isOpen = false;
  const setOpen = (open, time = 1500) => {
    isOpen = open;
    press.textContent = open ? '성 닫기' : '성 열기';
    if (!open) choose(null);
    glide({ split: open ? 1 : 0, yaw: open ? 0.34 : 0.62 }, time);
  };
  const choose = (tab) => {
    const same = !tab || tab.getAttribute('aria-pressed') === 'true';
    for (const other of tabs) other.setAttribute('aria-pressed', String(!same && other === tab));
    said.textContent = same ? said.dataset.idle : tab.dataset.said;
    if (same) {
      goals = goals.filter((goal) => !('x' in goal.to || 'quiet' in goal.to));
      Object.assign(view, { pick: -1, quiet: 0 });
      request();
      return;
    }
    if (!isOpen) setOpen(true, 900);
    const first = view.pick < 0;
    const floor = Number(tab.dataset.floor);
    const [x, y, z] = SPOTS[floor];
    view.pick = floor;
    if (first) Object.assign(view, { x, y, z });
    else glide({ x, y, z }, 520, { hop: true });
    glide({ quiet: 0.6 }, 300);
  };
  for (const tab of tabs) tab.addEventListener('click', () => choose(tab));
  press.addEventListener('click', () => setOpen(!isOpen));

  stage.addEventListener('pointerdown', (event) => {
    drag = { id: event.pointerId, x: event.clientX, time: event.timeStamp, moved: false };
    spin = 0;
  });
  stage.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (!event.buttons) { drag = null; return; }
    if (!drag.moved) {
      if (Math.abs(event.clientX - drag.x) < 6) return;
      drag.moved = true;
      stage.setPointerCapture(event.pointerId);
      goals = goals.filter((goal) => !('yaw' in goal.to));
    }
    const turn = -(event.clientX - drag.x) * 0.006;
    view.yaw = Math.max(-LIMIT, Math.min(LIMIT, view.yaw + turn));
    spin = turn / Math.max(8, event.timeStamp - drag.time);
    drag.x = event.clientX;
    drag.time = event.timeStamp;
    request();
  });
  const release = (event) => {
    if (drag?.id !== event.pointerId) return;
    if (calm.matches || event.timeStamp - drag.time > 60) spin = 0;
    // 끌지 않고 누른 것이면 그 높이에 가장 가까운 층을 고른다.
    if (!drag.moved && event.type === 'pointerup' && isOpen) {
      const box = canvas.getBoundingClientRect();
      const heightOf = (tab) => {
        const floor = Number(tab.dataset.floor);
        const y = floor ? floorAt(floor) + HIGH / 2 : -0.7;
        return box.top + (0.5 - ((camera[5] * y + camera[13]) / (camera[7] * y + camera[15])) * 0.5) * box.height;
      };
      const near = tabs.map((tab) => ({ tab, gap: Math.abs(heightOf(tab) - event.clientY) })).sort((a, b) => a.gap - b.gap)[0];
      if (near.gap < 30) choose(near.tab);
    }
    drag = null;
    request();
  };
  stage.addEventListener('pointerup', release);
  stage.addEventListener('pointercancel', release);

  const resize = () => {
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.round(stage.clientWidth * scale);
    const height = Math.round(stage.clientHeight * scale);
    if (!width || !height || (canvas.width === width && canvas.height === height)) return;
    canvas.width = width;
    canvas.height = height;
    request();
  };

  /* ───── 시작 ───── */
  const start = () => {
    gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'low-power' });
    readColors();
    if (!gl || !compile()) { gl = null; section.hidden = true; return; }
    measure();
    resize();
    new ResizeObserver(resize).observe(stage);
    setOpen(true, 1900);
  };
  canvas.addEventListener('webglcontextlost', (event) => event.preventDefault());
  canvas.addEventListener('webglcontextrestored', () => { if (compile()) request(); });
  dark.addEventListener('change', () => { if (gl) { readColors(); request(); } });

  // 보여 주기 전에 WebGL이 실제로 되는지 본다.
  const trial = document.createElement('canvas').getContext('webgl');
  if (!trial) return;
  trial.getExtension('WEBGL_lose_context')?.loseContext();
  section.hidden = false;
  said.textContent = said.dataset.idle;
  // 화면 가운데쯤 들어오면 한 번 저절로 갈라진다.
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.at(-1).isIntersecting) return;
    watcher.disconnect();
    start();
  }, { rootMargin: '-30% 0px' });
  watcher.observe(stage);
})();
