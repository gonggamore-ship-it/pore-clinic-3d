// 얼굴 전체: 조각된 높이맵 + 부위 지도 + 머리 타월 + 가운 + 베개
// 좌표: x 오른쪽, y 위(이마), z 카메라 쪽. 1 유닛 ≈ 9mm. 손님은 클리닉 베드에 누워 눈을 감고 있다.
import * as THREE from 'three';

const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const g = (dx, dy, sx, sy) => Math.exp(-(dx * dx) / (2 * sx * sx) - (dy * dy) / (2 * sy * sy));
const lerp = (a, b, t) => a + (b - a) * t;
// 부드러운 최대값
const smax = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + h * h * k * 0.25; };

// 비균일 캣멀-롬 보간
function curve(pts) {
  const n = pts.length;
  return t => {
    if (t <= pts[0][0]) return pts[0][1];
    if (t >= pts[n - 1][0]) return pts[n - 1][1];
    let i = 0;
    while (t > pts[i + 1][0]) i++;
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n - 1, i + 2)];
    const h = p2[0] - p1[0], s = (t - p1[0]) / h;
    const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * h;
    const m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * h;
    const s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * p1[1] + (s3 - 2 * s2 + s) * m1 + (-2 * s3 + 3 * s2) * p2[1] + (s3 - s2) * m2;
  };
}

// 피부 높이맵 범위와 UV 공간 (정사각형 S×S, 얼굴은 가운데)
export const LAYOUT = { x0: -9, x1: 9, y0: -14.5, y1: 10.5, cell: 0.04, uvOrigin: [-12.5, -14.5], uvSize: 25 };

const BASE = {
  cheekW: 7.3, jawW: 5.7, chinW: 2.5, foreheadW: 6.3, neckW: 5.2,
  noseH: 2.5, noseW: 1.0, alarW: 1.62, yTip: -3.35,
  eyeX: 3.3, eyeY: 0.85, eyeW: 1.5,
  browY: 2.45, browArch: 0.35, browThick: 1, brow: 1,
  mouthY: -6.25, mouthW: 2.6, lipFull: 1,
  chinH: 0.55, cheekbone: 0.6,
  lidFold: 0.6, eyeDepth: 1, lashLength: 1,
  noseBridge: 1, noseTip: 1, alarFlare: 1, lipBow: 1,
  chinSquare: 0.45, adamsApple: 0, cheekFill: 1, lineWeight: 0.55, asymSeed: 1,
  lipColor: 0xb8655f, browColor: 0x2a1d16, stubbleColor: 0x2b2420, stubble: 0,
};

export function faceParams(cust) { return { ...BASE, ...(cust.face || {}) }; }

const sq = x => x * x;
const bell = (x, sigma) => Math.exp(-0.5 * sq(x / sigma));
function randomSource(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** 손님 얼굴 하나를 만든다. 높이 함수·부위 판정·지도 그리기 등을 묶어서 반환 */
export function buildFace(P) {
  const yN = P.eyeY + 0.56, yT = P.yTip;
  const random = randomSource(P.asymSeed);
  const variation = () => (random() < 0.5 ? -1 : 1) * (0.01 + 0.016 * random());
  const skew = { face: variation(), eye: variation(), lid: variation(), brow: variation(),
    nose: variation(), ala: variation(), cheek: variation(), lip: variation(), chin: variation() };

  // Cross sections stay wide below the jaw. A separate curved plane rolls the chin
  // into the neck, without ever dividing by a vanishing chin width.
  const Wc = curve([
    [-12, P.jawW * 0.91], [-9.2, P.jawW * 0.98], [-7.3, P.jawW + 0.43],
    [-5.5, lerp(P.jawW, P.cheekW, 0.7)], [-2, P.cheekW], [0.4, P.cheekW],
    [3.5, P.cheekW * 0.97], [6.5, P.foreheadW * 1.03], [9, P.foreheadW * 0.94], [12, 4.6],
  ]);
  const Dc = curve([
    [-12, 4.86], [-10, 5.43], [-8.5, 5.78], [-6.0, 6], [-3.0, 6.05], [0, 6.15],
    [3, 6.3], [6, 5.93], [9, 5.05], [12, 3.6],
  ]);
  const faceWidth = (y, side) => Wc(y) * (1 + side * skew.face * 0.62);
  const faceT = (x, y) => Math.abs(x) / faceWidth(y, Math.sign(x));
  const neckW = y => P.neckW * (0.939 + 0.15 * sstep(-10.35, -14.5, y));
  function jawY(x) {
    const t = sq((x - skew.chin * 3) / P.jawW);
    const k = 0.78 - P.chinSquare * 0.38;
    return -10.26 + 3.39 * t * (k + (1 - k) * t);
  }

  // Landmarks are shared by the mesh, the masks, hair roots and exclusion zones.
  // dx increases from the nasal to the temporal corner for BOTH eyes.
  const eyeX = side => P.eyeX * (1 + side * skew.eye * 0.68);
  const eyeY = side => P.eyeY + side * skew.lid * 2.25;
  function seamY(dx, side = 1) {
    const q = dx / P.eyeW;
    return eyeY(side) - 0.31 + 0.196 * q * q + 0.06 * q
      + 0.082 * bell(q + 0.76, 0.2) - 0.064 * bell(q + 1.01, 0.078)
      - 0.026 * bell(q - 0.98, 0.11);
  }
  function creaseY(dx, side = 1) {
    const q = dx / P.eyeW;
    return eyeY(side) + 0.2 + 0.24 * P.lidFold - 0.38 * q * q + 0.045 * q;
  }
  const browStart = P.eyeX - 2.14, browEnd = P.eyeX + 2.37;
  function browCenterY(ax, side = 1) {
    const t = clamp((ax - browStart) / (browEnd - browStart));
    return P.browY + side * skew.brow * 2.4 - 0.13 + P.browArch * Math.sin(2.93 * t)
      + 0.17 * t - 0.44 * t ** 5 + 0.055 * Math.sin(t * 7.2 + side * 0.35);
  }
  function browHalf(ax) {
    const t = clamp((ax - browStart) / (browEnd - browStart));
    return P.browThick * (0.34 + 0.074 * Math.sin(t * 5.4) - 0.21 * t * t);
  }

  const noseShift = y => skew.nose * 2.9 * bell(y - yT, 2.15);
  const wing = P.alarW * P.alarFlare;
  const nostrilX = wing * 0.536, nostrilW = wing * 0.202;
  function nostrilY(ax, side) {
    const d = (ax - nostrilX) / nostrilW;
    return yT - 0.793 + skew.ala * side - 0.042 * sq(d - 0.168) + 0.012 * d;
  }
  const noseProfile = curve([
    [yT - 1.55, 0], [yT - 1.29, 0.045], [yT - 1, 0.205], [yT - 0.63, 0.51],
    [yT - 0.3, 0.747], [yT + 0.04, 0.823], [yT + 0.46, 0.783],
    [yT + 0.94, 0.676 * P.noseBridge], [yT + 1.68, 0.624 * P.noseBridge],
    [yT + 2.76, 0.467 * P.noseBridge], [yN - 0.62, 0.255 * P.noseBridge],
    [yN, 0.148 * P.noseBridge], [yN + 0.72, 0.09], [yN + 1.95, 0],
  ]);
  const foldX = t => wing + 0.3 + (P.mouthW + 0.88 - wing - 0.3) * t * (1.58 - 0.58 * t);
  const foldT = y => (yT - 0.21 - y) / (yT - P.mouthY + 0.63);
  function mouthLineY(x) {
    const q = x / P.mouthW;
    return P.mouthY - 0.117 * q * q + 0.061 * bell(Math.abs(q) - 0.34, 0.19)
      - 0.023 * bell(q, 0.113) + skew.lip * 2.8 * q;
  }
  const lipU = ax => P.lipFull * (0.787 * Math.max(0, 1 - sq(ax / P.mouthW)) ** 1.28
    + P.lipBow * (0.102 * bell(ax - 0.49, 0.217) - 0.082 * bell(ax, 0.24)));
  const lipL = ax => 0.975 * P.lipFull * Math.max(0, 1 - sq(ax / P.mouthW)) ** 1.028;

  function orbit(ax, y, side) {
    const dx = ax - eyeX(side), dy = y - eyeY(side), q = dx / P.eyeW;
    let z = -1.16 * P.eyeDepth * g(dx + 0.08, dy - 0.12, 1.62, 1.1);
    z += 0.52 * P.brow * g(dx + 0.29, y - browCenterY(ax, side) + 0.12, 1.86, 0.61);
    z += 0.165 * g(dx - 1.82, dy - 0.02, 0.57, 1.06); // lateral orbital rim

    // 24 mm globe. Blend its exposed spherical cap into the orbital fat with
    // an exponential continuation matching both value and slope at r² = 0.84.
    const r2 = sq(dx * 0.88) + sq(dy - 0.04);
    const cap = r2 < 0.84 ? Math.sqrt(1.33 ** 2 - r2) - 0.28 : 0.684 * Math.exp((0.84 - r2) / 1.32);
    z += 0.77 * cap;
    z += 0.153 * g(dx, dy - 0.29, 1.23, 0.46);              // upper lid
    z -= 0.159 * g(dx + P.eyeW, dy + 0.14, 0.285, 0.208);   // medial canthus
    z -= 0.093 * g(dx - P.eyeW, dy + 0.08, 0.37, 0.22);
    if (Math.abs(q) < 1.21) {
      const d = y - seamY(dx, side);
      const fade = 1 - sstep(0.74, 1.09, Math.abs(q));
      const crease = y - creaseY(dx, side);
      z += fade * (0.05 * bell(d - 0.096, 0.095) - 0.061 * bell(d, 0.047)
        + 0.068 * bell(d + 0.205, 0.13) - 0.029 * bell(d + 0.399, 0.115));
      z += (1 - sstep(0.59, 1.01, Math.abs(q))) * ((0.014 + 0.029 * P.lidFold) * bell(crease - 0.16, 0.167)
        - (0.004 + 0.057 * P.lidFold) * bell(crease, 0.078));
    }
    // Tear trough curves down and out from the inner corner.
    const trough = dy + 1.03 - 0.39 * q * q + 0.145 * q;
    z -= 0.142 * g(dx + 0.49, trough, 1.29, 0.236);
    z += 0.087 * g(dx + 0.29, trough - 0.27, 1.12, 0.232);
    return z;
  }

  function nose(x, y) {
    const u = x - noseShift(y), a = Math.abs(u), side = Math.sign(u);
    const v = y - yT;
    // Narrow paired nasal bones broaden into the lateral cartilages. The
    // central profile carries the projection so the alae can remain low.
    const width = P.noseW * (0.628 + 0.219 * bell(v - 0.58, 1.22) + 0.135 * bell(y - yN, 0.9)
      - 0.135 * bell(v + 0.975, 0.39));
    const section = 0.72 * bell(u, width) + 0.28 * bell(u, width * 1.52);
    let z = P.noseH * noseProfile(y) * section * sstep(-1.55, -1.23, v) * sstep(yN + 1.95, yN + 1.39, y);
    z -= 0.112 * g(u, y - yN, 0.63, 0.35);                  // nasion
    z -= 0.056 * g(u, v - 0.886, 0.432, 0.209);             // supratip break
    z += P.noseTip * (0.196 * g(u, v - 0.012, 0.603, 0.412)
      + 0.122 * (g(u - 0.272, v, 0.24, 0.29) + g(u + 0.272, v, 0.24, 0.29)));
    z += 0.211 * g(u, v + 0.902, 0.273, 0.332);                // columella
    const av = v - side * skew.ala * sstep(0, 0.55, a);
    const alarX = 0.846 * wing - 0.166 * sq(av + 0.32);
    z += 0.747 * g(a - alarX, av + 0.374, 0.424 * P.alarFlare, 0.541) * sstep(0.05, 0.83, a);
    const groove = a - (wing + 0.342) + 0.355 * sq(av + 0.365);
    z -= 0.142 * g(groove, av + 0.31, 0.138, 0.517) * sstep(0.62, 1.28, a);
    z -= 0.083 * g(a - wing * 0.883, av + 1.087, 0.362, 0.113);
    if (a > 0.07 && a < 2.45 && v < 0.41) {
      const d = (a - nostrilX) / nostrilW, h = y - nostrilY(a, side);
      // A scooped, slightly arched opening with a raised cartilage rim.
      const cut = bell(d, 1.03) * sstep(0.07, 0.47, a) * sstep(2.45, 2.07, a);
      const depth = 0.142 + 0.067 * sstep(-0.051, 0.131, h);
      z += cut * (0.051 * bell(h - 0.273, 0.125) + 0.127 * bell(h + 0.224, 0.117)
        - 0.386 * bell(h, depth));
    }
    return z;
  }

  function mouth(x, y) {
    const ax = Math.abs(x), dy = y - P.mouthY;
    const q = ax / P.mouthW, d = y - mouthLineY(x);
    let z = 0.469 * g(x, dy - 0.41, 2.44, 1.37);
    const columns = 0.435 - 0.106 * (dy - 0.78);
    z += 0.053 * g(ax - columns, dy - 1.236, 0.169, 0.471) - 0.064 * g(x, dy - 1.36, 0.219, 0.467);
    if (q < 1.06) {
      const upper = lipU(ax), lower = lipL(ax), width = 1 - sstep(0.59, 1.045, q);
      // Overlapping lobes extend through the vermilion border. The seam is an
      // indentation in this continuous volume, including the central tubercle.
      const upperLobe = bell(d - 0.45 * upper, 0.17 + 0.32 * upper);
      const lowerLobe = bell(d + 0.41 * lower, 0.135 + 0.253 * lower);
      z += width * (1 - 0.38 * q * q) * P.lipFull * (0.323 * upperLobe + 0.403 * lowerLobe);
      z += 0.104 * g(x, d - 0.211, 0.422, 0.249) - 0.041 * g(x, d + 0.41, 0.192, 0.289);
      z += width * (0.037 * bell(d - upper - 0.025, 0.078) + 0.023 * bell(d + lower, 0.096));
      z -= (1 - sstep(0.94, 1.06, q)) * (0.112 * bell(d, 0.048) + 0.041 * bell(d + 0.015, 0.123));
    }
    z -= 0.149 * g(ax - P.mouthW, d, 0.198, 0.149);
    z += 0.089 * g(ax - P.mouthW - 0.365, d + 0.13, 0.321, 0.369);
    z -= 0.229 * g(x, dy + 1.39 * P.lipFull - 0.151 * q * q, 1.406, 0.33);
    return z;
  }

  function features(x, y, side) {
    const ax = Math.abs(x), half = Math.sqrt(x * x + 0.08);
    let z = 0.225 * g(half - 2.36, y - 5.52, 1.79, 1.64);
    z += 0.287 * g(x, y - P.browY + 0.25, 0.948, 0.754);    // glabella
    z -= 0.29 * g(half - 6.055, y - 2.57, 0.952, 1.97);
    if (y > -3.6 && y < 6.25) {
      z += orbit(ax, y, side) * (1 - bell(ax, 0.847))
        * sstep(-3.6, -2.9, y) * (1 - sstep(5.6, 6.25, y));
    }
    // Malar pad, zygoma and the hollow above the masseter.
    const cheek = g(half - 3.42, y + 2.32 - 0.268 * (half - 3.42), 1.63, 1.47);
    z += 0.47 * P.cheekFill * cheek * (1 + skew.cheek * side * sstep(0, 2.2, ax));
    z += P.cheekbone * g(half - 4.77, y + 0.928 - 0.186 * (half - 4.77), 1.647, 1.162);
    z += 0.12 * g(half - 5.72, y + 0.71, 0.822, 0.53);
    z -= 0.201 * g(half - 5.13, y + 4.46, 1.048, 1.314);
    z += 0.16 * g(half - 5.08, y + 6.54, 1.009, 1.57);
    if (y > yT - 2.9 && y < yN + 1.96 && ax < 5.7) z += nose(x, y);
    const t = foldT(y);
    if (t > -0.07 && t < 1.08) {
      const d = ax - foldX(t);
      const w = sstep(-0.07, 0.19, t) * (1 - sstep(0.47, 1.08, t));
      z += w * (0.082 * bell(d - 0.43, 0.454) - (0.033 + P.lineWeight * 0.048) * bell(d, 0.191));
    }
    if (y < -1) z += mouth(x, y) * sstep(-1, -2.65, y);
    const chin = (x - skew.chin * 2.5) / (0.738 * P.chinW);
    z += P.chinH * bell(y + 9.13, 1.062)
      * Math.exp(-0.5 * sq(chin) * (1 - 0.55 * P.chinSquare + 0.51 * P.chinSquare * sq(chin)));
    return z;
  }

  const OUT = -0.35;
  // The last part of each section turns under the pillow at a finite slope.
  function section(t) {
    const t2 = t * t, t4 = t2 * t2;
    return 1 - 0.485 * t2 - 0.182 * t4 - 0.333 * t4 * t4;
  }
  function neckZ(x, y) {
    const t = Math.abs(x) / neckW(y);
    if (t >= 1 || y > -5.5) return OUT;
    const scm = Math.abs(x) - (3.22 + 0.405 * (y + 10.47));
    const crease = y - jawY(x) + 0.892;
    const detail = 0.296 * g(scm, y + 11.48, 0.41, 2.22)
      - 0.114 * g(x, crease, 2.81, 0.21)
      + P.adamsApple * (g(x, y + 11.96, 0.685, 0.584) - 0.234 * g(x, y + 11.23, 0.422, 0.27));
    // A zero derivative at the outer edge keeps the neck from printing
    // a vertical line through the overlying jaw when the two are blended.
    const r = 1 - t * t;
    const profile = r * r * (1 + 1.54 * t * t + 1.82 * t ** 4);
    return OUT + (3.53 + 0.04 * (y + 12) + detail) * profile;
  }
  function sculpt(x, y) {
    const side = x < 0 ? -1 : 1, t = faceT(x, y);
    const neck = y < -5.5 ? neckZ(x, y) : OUT;
    if (t >= 1) return neck;
    const jaw = y - jawY(x);
    if (jaw <= -1.19) return neck;
    const front = OUT + (Dc(y) - OUT) * section(t)
      + features(x, y, side) * (1 - sstep(0.692, 0.969, t));
    const support = neck > OUT ? smax(front, neck, 0.72) : front;
    return lerp(neck, support, sstep(-1.19, 1.085 + 0.67 * t * t, jaw));
  }
  function inside(x, y) {
    return (y < -5.5 && Math.abs(x) < neckW(y)) || (faceT(x, y) < 1 && y > jawY(x) - 1.19);
  }

  // Exact samples shared by SkinSurface and the AO bake. Keep the analytic
  // function for arbitrary query points, even between vertices.
  const { x0, x1, y0, y1, cell, uvOrigin: [U0, V0], uvSize: S } = LAYOUT;
  const nx = 1 + Math.round((x1 - x0) / cell), ny = 1 + Math.round((y1 - y0) / cell);
  const grid = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) {
    const y = y0 + j * cell;
    for (let i = 0; i < nx; i++) grid[j * nx + i] = sculpt(x0 + i * cell, y);
  }
  function height(x, y) {
    const fx = (x - x0) / cell, fy = (y - y0) / cell;
    const i = Math.round(fx), j = Math.round(fy);
    if (i >= 0 && i < nx && j >= 0 && j < ny && Math.abs(fx - i) + Math.abs(fy - j) < 1e-6)
      return grid[j * nx + i];
    return sculpt(x, y);
  }

  // Rounded towel opening, widening toward the ears instead of ending in
  // a horizontal cut across the cheek.
  const OX = P.cheekW - 0.58, OC = -0.72, OY = 8.92;
  function openD(x, y) {
    const v = Math.max(0, (y - OC) / OY);
    const w = OX + 0.138 * sstep(OC, -5.38, y);
    return (Math.sqrt(sq(x / w) + v ** 2.38) - 1) * 6.4
      + 0.043 * Math.sin(1.5 * x + 0.717 * y) + 0.033 * Math.sin(2.39 * y - x * 0.43);
  }

  function regions(x, y) {
    const r = { ok: 0, nose: 0, forehead: 0, cheek: 0, chin: 0, jaw: 0, upperlip: 0 };
    const ax = Math.abs(x), side = x < 0 ? -1 : 1;
    if (faceT(x, y) > 0.831 || y < jawY(x) + 0.34 || y > 7.68 || openD(x, y) > -0.58) return r;
    const dx = ax - eyeX(side), ey = y - eyeY(side);
    // Reserve the swept lash fan, including the lateral tips and a bump margin.
    if (dx > -P.eyeW - 0.36 && dx < P.eyeW + 0.87 && ey > -1.79 && ey < 1.12) return r;
    if (ax > browStart - 0.37 && ax < browEnd + 0.59 &&
        Math.abs(y - browCenterY(ax, side)) < browHalf(ax) + 0.593) return r;
    const d = y - mouthLineY(x);
    if (ax < P.mouthW + 0.41 && d < lipU(ax) + 0.335 && d > -lipL(ax) - 0.34) return r;
    const a = Math.abs(x - noseShift(y));
    if (a < wing + 0.43 && y > yT - 1.475 && y < yT - 0.214) return r;
    r.ok = 1;
    r.nose = (1 - sstep(P.noseW * 0.82, wing + 0.385, a)) * sstep(yT - 0.3, yT + 0.13, y)
      * (1 - sstep(yN - 0.23, yN + 0.48, y));
    r.forehead = Math.max(sstep(P.browY + 0.19, P.browY + 1, y), 0.81 * (1 - sstep(0.56, 1.14, ax)) * sstep(yN - 0.13, yN + 0.38, y));
    r.cheek = sstep(P.noseW * 1.42, wing + 0.93, ax) * sstep(P.mouthY - 1.59, P.mouthY - 0.39, y)
      * (1 - sstep(-1.56, -0.57, ey));
    r.chin = (1 - sstep(P.mouthW * 0.85, P.mouthW + 1.12, ax)) * (1 - sstep(-1.41, -0.78, d));
    r.jaw = sstep(P.mouthW + 0.31, P.mouthW + 1.28, ax) * (1 - sstep(-0.91, 0.27, d));
    r.upperlip = (1 - sstep(P.mouthW * 0.69, P.mouthW + 0.39, ax)) * sstep(0.66, 1.02, d)
      * (1 - sstep(yT - 1.62, yT - 1.32, y));
    return r;
  }

  // Eight tangent-relative horizons. A sloping plane contributes no occlusion.
  // Compare heights over 0.36 mm ... 35 mm, independent of the texture resolution.
  function bakeRelief() {
    const ao = new Float32Array(grid.length).fill(1), curvature = new Float32Array(grid.length);
    const radii = [1, 2, 4, 8, 16, 30, 55, 96];
    const directions = [-nx, nx, -1, 1, -nx - 1, -nx + 1, nx - 1, nx + 1];
    for (let j = 2; j < ny - 2; j++) for (let i = 2; i < nx - 2; i++) {
      const k = j * nx + i, z = grid[k];
      if (z <= OUT + 0.001) continue;
      const dx = (grid[k + 1] - grid[k - 1]) / (2 * cell);
      const dy = (grid[k + nx] - grid[k - nx]) / (2 * cell);
      const nz = 1 / Math.sqrt(1 + dx * dx + dy * dy);
      let sum = 0, bend = 0;
      for (let dir = 0; dir < 8; dir++) {
        const step = directions[dir], dist = dir < 4 ? cell : cell * Math.SQRT2;
        const sx = step === nx || step === -nx ? 0 : (step === 1 || step === nx + 1 || step === 1 - nx ? 1 : -1);
        const sy = step > 1 ? 1 : step < -1 ? -1 : 0;
        const limit = Math.min(sx < 0 ? i : sx > 0 ? nx - 1 - i : nx, sy < 0 ? j : sy > 0 ? ny - 1 - j : ny);
        const slope = (dx * sx + dy * sy) * cell / dist;
        let horizon = 0;
        for (let n = 0; n < radii.length; n++) {
          const r = Math.min(radii[n], limit);
          const adjacent = grid[k + step * r];
          const rise = (adjacent - z) / (dist * r);
          // Only the largest positive slope is needed. Convert to the sine
          // above the tangent once per direction, not once per sample.
          // The flat OUT sentinel is empty space. Fade out at the edge instead
          // of counting the end of a ray as a wall above the local tangent.
          horizon = Math.max(horizon, (rise - slope) * clamp((adjacent - OUT) * 1.5));
          if (n === 1 || n === 3) bend += (slope - rise) * (n === 1 ? 0.69 : 0.31);
          if (r === limit) break;
        }
        const sine = horizon * nz / Math.sqrt(1 + sq(slope + horizon));
        sum += sine * (0.59 + 0.41 * sine);
      }
      ao[k] = clamp(1 - 1.65 * sum / 8);
      curvature[k] = clamp(1.23 * bend * nz * nz / 8, -0.43, 0.43);
    }
    return { ao, curvature };
  }

  // Write packed linear bytes directly, avoiding four full-size canvas readbacks
  // and an extra vertical flip. Row zero is v=0, at the base of the neck.
  function texture(bytes, size) {
    const tex = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
    tex.colorSpace = THREE.NoColorSpace;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
    tex.generateMipmaps = true; tex.needsUpdate = true;
    return tex;
  }
  function featureTexture(size) {
    const pixels = new Uint8Array(size * size * 4), step = S / size;
    const yIndex = y => clamp(Math.ceil((y - V0) / step - 0.5), 0, size);
    const aa = 0.45 * step;
    for (let i = 0; i < size; i++) {
      const x = U0 + (i + 0.5) * step, ax = Math.abs(x), side = x < 0 ? -1 : 1;
      if (ax > P.cheekW + 0.25) continue;
      const dx = ax - eyeX(side), q = dx / P.eyeW;
      if (Math.abs(q) < 1.1) {
        const ys = seamY(dx, side), fade = 1 - sstep(0.71, 1.075, Math.abs(q));
        for (let j = yIndex(ys - 0.39); j < yIndex(ys + 0.36); j++) {
          const d = V0 + (j + 0.5) * step - ys;
          pixels[4 * (j * size + i) + 2] = 255 * fade *
            (0.515 * bell(d, 0.025 + aa) + 0.197 * bell(d + 0.014, 0.078 + aa));
        }
      }
      if (ax > browStart - 0.27 && ax < browEnd + 0.22) {
        const center = browCenterY(ax, side), w = browHalf(ax);
        const fade = sstep(browStart - 0.26, browStart + 0.41, ax) * (1 - sstep(browEnd - 0.91, browEnd + 0.2, ax));
        for (let j = yIndex(center - 1.25); j < yIndex(center + 1.25); j++) {
          const d = V0 + (j + 0.5) * step - center;
          pixels[4 * (j * size + i) + 1] = 255 * 0.203 * fade * bell(d, w * 0.8);
        }
      }
      if (ax < wing + 0.43) {
        for (let j = yIndex(yT - 1.53); j < yIndex(yT - 0.13); j++) {
          const y = V0 + (j + 0.5) * step;
          const a = Math.abs(x - noseShift(y)), d = (a - nostrilX) / nostrilW;
          const h = y - nostrilY(a, side);
          const hole = sq(d / 1.09) + sq(h / (0.179 + aa));
          // 위에서 보면 콧구멍은 새까만 구멍이 아니라 안쪽으로 갈수록 어두워지는 그늘
          pixels[4 * (j * size + i) + 2] = 255 * (0.5 * (1 - sstep(0.12, 1.85, hole)) + 0.16 * Math.exp(-0.5 * hole));
        }
      }
      const line = mouthLineY(x), up = lipU(ax), low = lipL(ax);
      const corner = bell(ax - P.mouthW, 0.149), fade = 1 - sstep(P.mouthW - 0.39, P.mouthW + 0.09, ax);
      if (ax < P.mouthW + 0.54) {
        for (let j = yIndex(line - low - 0.44); j < yIndex(line + up + 0.44); j++) {
          const k = 4 * (j * size + i), d = V0 + (j + 0.5) * step - line;
          const dist = Math.min(up - d, low + d);
          const edge = 0.176 + aa + 0.046 * Math.abs(x / P.mouthW);
          pixels[k] = 255 * fade * sstep(-edge, edge, dist) * (0.879 + 0.121 * bell(d, 0.358));
          pixels[k + 2] = 255 * clamp((0.441 * bell(d, 0.029 + aa) + 0.087 * bell(d, 0.085)) * fade
            + 0.43 * corner * bell(d, 0.058 + aa) + 0.09 * corner * bell(d, 0.16));
        }
      }
      if (P.stubble <= 0) continue;
      const jaw = jawY(x), beardTop = -5.52 + 3.84 * sstep(2.145, P.cheekW, ax);
      for (let j = yIndex(jaw - 1.1); j < yIndex(-1.3); j++) {
        const k = 4 * (j * size + i), y = V0 + (j + 0.5) * step;
        const d = y - line, dist = Math.max(d - up, -d - low, ax - P.mouthW);
        const beard = sstep(jaw - 1.04, jaw + 0.07, y) * (1 - sstep(beardTop - 0.92, beardTop + 0.32, y));
        const moustache = sstep(0.02, 0.49, d) * (1 - sstep(yT - 1.63, yT - 1.05, y)) * (1 - sstep(1.65, 3.26, ax));
        pixels[k + 3] = 255 * Math.max(beard, moustache) * sstep(0.08, 0.35, dist);
      }
    }
    return texture(pixels, size);
  }

  // Fine furrows: a narrow valley flanked by a weaker raised shoulder.
  // Rasterize just the strip crossed by a stroke, in either orientation.
  function addCreases(bytes, size) {
    const rnd = randomSource(P.asymSeed + 3408), step = S / size;
    function stroke(vertical, a, b, offset, depth, sigma) {
      const o1 = vertical ? V0 : U0, o2 = vertical ? U0 : V0;
      const w = Math.max(0.48 * step, sigma);
      const start = Math.max(0, Math.floor((a - o1) / step));
      const end = Math.min(size, Math.ceil((b - o1) / step));
      for (let i = start; i < end; i++) {
        const p = o1 + (i + 0.5) * step, t = clamp((p - a) / (b - a));
        const strength = 255 * depth * Math.sin(t * Math.PI) * Math.min(1, sigma / w);
        const center = (offset(p, t) - o2) / step - 0.5;
        const reach = 3.65 * w / step;
        for (let j = Math.max(0, Math.ceil(center - reach)); j <= Math.min(size - 1, center + reach); j++) {
          const k = 4 * (vertical ? i * size + j : j * size + i);
          if (!bytes[k + 3]) continue;
          const d = (j - center) * step / w;
          bytes[k + 1] = clamp(Math.round(bytes[k + 1] + strength * (d * d - 1) * bell(d, 1)), 0, 255);
        }
      }
    }
    const age = P.lineWeight;
    for (let i = 0; i < 3; i++) {
      const y = 3.94 + i * 0.697 + rnd() * 0.178;
      stroke(false, -4.39 + rnd(), 3.34 + rnd(), x => y + 0.048 * Math.sin(x * 2.22 + i)
        + 0.152 * Math.sin(0.91 * x + i * 0.28) - 0.016 * x * x, age * 0.071, 0.024);
    }
    for (const side of [-1, 1]) {
      const center = eyeX(side), outer = center + P.eyeW, ey = eyeY(side);
      for (let i = 0; i < 3; i++) {
        const end = outer + 0.72 + rnd() * 0.74;
        stroke(false, Math.min(outer * side, end * side), Math.max(outer * side, end * side),
          x => ey - 0.094 + (Math.abs(x) - outer) * (0.242 - 0.369 * i) + 0.024 * Math.sin(6.7 * x + i),
          0.089 * age, 0.019);
        const from = center - 1.52 + rnd() * 0.6, to = center + 0.51 + rnd();
        stroke(false, Math.min(side * from, side * to), Math.max(side * from, side * to),
          x => ey - 0.766 - 0.137 * i + 0.151 * sq(Math.abs(x) - center) + 0.029 * Math.sin(5 * x + i),
          0.061 * age, 0.017);
      }
      stroke(true, P.mouthY - 0.62, yT - 0.334, y => side * (foldX(foldT(y)) + 0.016 * Math.sin(y * 6.33)), 0.075 * age, 0.032);
    }
    for (let i = 0; i < 2; i++) {
      stroke(false, -4.19, 4.09, x => -11.92 - i * 0.818 + 0.055 * x * x + 0.041 * Math.sin(2.6 * x), 0.076 * age, 0.029);
    }
    // Broken, wandering vermilion creases diverge slightly from the midline.
    for (const side of [-1, 1]) {
      for (let x = -P.mouthW + 0.19; x < P.mouthW - 0.18; x += 0.064 + 0.101 * rnd()) {
        const line = mouthLineY(x), h = side > 0 ? lipU(Math.abs(x)) : lipL(Math.abs(x));
        const far = line + side * h * (0.51 + 0.457 * rnd());
        const near = line + side * h * 0.22 * rnd(), tilt = 0.09 * x + (rnd() - 0.5) * 0.173;
        const phase = rnd() * 6.28;
        stroke(true, Math.min(far, near), Math.max(far, near),
          (y, t) => x + tilt * (y - line) + 0.021 * Math.sin(t * 5.84 + phase) + 0.007 * Math.sin(13 * t + phase),
          (0.064 + rnd() * 0.104) * (0.74 + 0.39 * age), 0.012 + 0.009 * rnd());
      }
    }
  }

  function drawMaps(featureSize = 2048, zoneSize = 1024) {
    const featureMap = featureTexture(featureSize);
    const { ao, curvature } = bakeRelief();
    const zones = new Uint8Array(zoneSize * zoneSize * 4), shape = new Uint8Array(zones.length);
    const step = S / zoneSize;
    const sample = (data, k, u, v) => lerp(lerp(data[k], data[k + 1], u), lerp(data[k + nx], data[k + nx + 1], u), v);
    for (let j = 0; j < zoneSize; j++) {
      const y = V0 + (j + 0.5) * step, gy = clamp((y - y0) / cell, 0, ny - 1.0001);
      const iy = Math.floor(gy), fy = gy - iy;
      const shift = noseShift(y);
      for (let i = 0; i < zoneSize; i++) {
        const x = U0 + (i + 0.5) * step, k = 4 * (j * zoneSize + i);
        if (x < x0 || x > x1 || !inside(x, y)) {
          shape[k] = 255; shape[k + 1] = 128;
          continue;
        }
        const gx = clamp((x - x0) / cell, 0, nx - 1.0001), ix = Math.floor(gx);
        const idx = iy * nx + ix, fx = gx - ix;
        const ax = Math.abs(x), side = x < 0 ? -1 : 1, a = Math.abs(x - shift);
        const dx = ax - eyeX(side), dy = y - eyeY(side), h = y - yT;
        const eye = g(dx, dy + 0.04, 1.303, 0.732);
        const underEye = g(dx + 0.335, dy + 0.882, 1.22, 0.426);
        const tip = g(a, h, 0.851, 0.661);
        const alar = g(a - nostrilX, h + 0.664, 0.554, 0.31);
        const tZone = g(a, y - (yT + yN) * 0.5 + 0.17, 1.014, 1.97);
        const chin = g(x, y + 9, 1.392, 0.841), forehead = g(x, y - 4.74, 2.59, 1.52);
        let lip = 0, border = 0;
        if (ax < P.mouthW + 0.18 && Math.abs(y - P.mouthY) < 1.98) {
          const d = y - mouthLineY(x), dist = Math.min(lipU(ax) - d, lipL(ax) + d);
          lip = sstep(-0.225, 0.046, dist) * (1 - sstep(P.mouthW - 0.15, P.mouthW + 0.18, ax));
          border = bell(dist, 0.225) * (1 - sstep(P.mouthW - 0.31, P.mouthW + 0.18, ax));
        }
        zones[k] = 255 * clamp(0.79 * forehead + 0.84 * tZone + 0.49 * tip + 0.63 * chin + 0.38 * g(x, y - P.browY, 0.858, 0.886));
        zones[k + 1] = 255 * clamp(0.591 * g(ax - 3.8, y + 2.24, 1.5, 1.164) + 0.64 * tip + 0.27 * chin);
        zones[k + 2] = 255 * clamp(0.856 * eye + 0.316 * underEye);
        zones[k + 3] = 255 * clamp(0.425 + 0.469 * tZone + 0.281 * tip + 0.199 * forehead
          + 0.23 * chin + 0.254 * g(ax - 2.6, y + 2.2, 1.281, 1.185))
          * (1 - lip) * (1 - sstep(0.103, 0.77, eye) * 0.963);

        shape[k] = Math.round(255 * sample(ao, idx, fx, fy));
        shape[k + 1] = Math.round(255 * (0.5 + sample(curvature, idx, fx, fy)));
        shape[k + 2] = 255 * clamp(Math.max(0.928 * g(dx, dy + 0.097, 1.119, 0.534),
          0.771 * tip + 0.801 * alar, 0.693 * border + 0.299 * lip));
        shape[k + 3] = 255;
      }
    }
    addCreases(shape, zoneSize);
    // Until this point alpha distinguishes the silhouette for crease clipping.
    for (let i = 3; i < shape.length; i += 4) shape[i] = 255;
    return { featureMap, zoneMap: texture(zones, zoneSize), shapeMap: texture(shape, zoneSize) };
  }

  return { P, height, inside, regions, drawMaps, openD, faceT, Wc, seamY, browCenterY,
    mouthLineY, yT, yN, OX, OC, OY, eyeX, eyeY, browHalf, browStart, browEnd };
}

// ---------------------------------------------------------------- 주변 소품
function gridMesh(x0, x1, y0, y1, cell, fnZ, keep, uvScale, snap = null) {
  const nx = Math.round((x1 - x0) / cell), ny = Math.round((y1 - y0) / cell);
  const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0, nx, ny);
  geo.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
  const P = geo.attributes.position.array, UV = geo.attributes.uv.array;
  const n1 = nx + 1, flags = new Uint8Array((nx + 1) * (ny + 1));
  for (let i = 0, v = 0; i < P.length; i += 3, v++) {
    let x = P[i], y = P[i + 1];
    flags[v] = keep(x, y) ? 1 : 0;
    // 잘린 가장자리 정점은 경계선 위로 옮겨 계단 모양을 없앰
    if (!flags[v] && snap) { const q = snap(x, y); if (q) { x = q[0]; y = q[1]; P[i] = x; P[i + 1] = y; } }
    P[i + 2] = fnZ(x, y);
    UV[v * 2] = x / uvScale[0]; UV[v * 2 + 1] = y / uvScale[1];
  }
  const idx = [];
  for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
    const a = iy * n1 + ix, b = a + 1, c = a + n1, d = c + 1;
    if (!(flags[a] | flags[b] | flags[c] | flags[d])) continue;
    idx.push(a, c, b, c, d, b);
  }
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  geo.computeVertexNormals();
  return geo;
}

/** 머리를 감싼 타월. 반환: { mesh, heightAt(x,y) | null } */
export function buildHeadWrap(face, surface, material) {
  const { P, openD, OC } = face;
  const RX = P.cheekW + 2.24, CY = 2.4, RY = 11.84;
  const domeF = (x, y) => sq(x / RX) + sq((y - CY) / RY);
  function z(x, y) {
    const f = domeF(x, y), d = openD(x, y);
    // Let the turned fabric bridge the receding side of the skull.
    const supportX = x - Math.sign(x) * 0.82 * clamp(d, 0, 1.41) * sstep(2.64, -0.97, y);
    const skin = surface.baseHeightAt(supportX, Math.min(LAYOUT.y1, y)) - Math.max(0, y - LAYOUT.y1) * 1.44;
    const dome = 6.77 * Math.sqrt(Math.max(0, 1 - f));
    const core = lerp(skin, smax(skin, dome, 0.81), sstep(-0.02, 1.65, d));
    const ang = Math.atan2(y - OC, x);
    const hem = 0.36 * sstep(-0.036, 0.31, d) + 0.374 * bell(d - 0.473, 0.255);
    const folds = 0.136 * Math.sin(ang * 9 + d * 1.35) + 0.081 * Math.sin(ang * 17 - d * 1.72)
      + 0.044 * Math.sin(ang * 39 + d * 2.52) + 0.115 * Math.sin(d * 4.79 + ang * 2);
    const body = core - 0.036 + hem + folds * sstep(0.39, 1.75, d);
    const end = sstep(-1.78, -4.87, y - 0.637 * sq(d + 0.17)) * sstep(0.55, -1.51, y);
    return lerp(body, -0.34, Math.max(end, sstep(0.881, 1, f)));
  }
  const keep = (x, y) => openD(x, y) >= -0.062 && domeF(x, y) < 1;
  // Project the grid edge onto the actual irregular hem, including its flared ends.
  const snap = (x, y) => {
    const d = openD(x, y);
    if (d > -0.062 || d < -0.32) return null;
    const dx = (openD(x + 0.01, y) - d) * 100, dy = (openD(x, y + 0.01) - d) * 100;
    const offset = (d + 0.062) / Math.max(0.01, dx * dx + dy * dy);
    return [x - dx * offset, y - dy * offset];
  };
  const geo = gridMesh(-RX - 0.13, RX + 0.13, -6.18, CY + RY + 0.13, 0.078, z, keep, [9.6, 7.6], snap);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  const heightAt = (x, y) => (keep(x, y) ? z(x, y) : null);
  return { mesh, heightAt };
}

/** 가운(어깨·가슴) — 목둘레 아래 */
export function buildGown(face, surface, material) {
  const { P } = face;
  const collarY = x => -12.59 + 1.55 * sstep(1.28, P.neckW + 0.68, Math.abs(x))
    - 0.22 * Math.max(0, Math.abs(x) - P.neckW - 0.64);
  const skinAt = (x, y) => (surface.inBounds(x, y) ? surface.baseHeightAt(x, y) : -0.3);
  function z(x, y) {
    const ax = Math.abs(x);
    const torso = ax < 13.5 ? 3.3 * Math.pow(1 - Math.pow(ax / 13.5, 2.5), 0.4) : 0;
    const shoulder = torso * (0.49 + 0.51 * sstep(-11.27, -15.95, y));
    const neck = skinAt(x, Math.max(y, LAYOUT.y0)) - Math.max(0, LAYOUT.y0 - y) * 0.52;
    const below = collarY(x) - y;
    const roll = 0.32 * Math.exp(-(((below - 0.35) / 0.28) ** 2));
    const folds = 0.12 * Math.sin(x * 0.9 + y * 0.35) * sstep(0.5, 3, below) + 0.07 * Math.sin(x * 2.1 - y * 1.3) * sstep(1, 4, below);
    const zz = smax(neck + 0.096, shoulder, 0.74) + roll + folds
      + 0.069 * Math.sin(4.35 * ax - 1.21 * below) * sstep(3.49, 6.8, ax);
    return lerp(zz, -0.4, sstep(12.4, 13.6, ax));
  }
  const keep = (x, y) => y < collarY(x) + 0.02 && Math.abs(x) < 13.6;
  const snap = (x, y) => (y - collarY(x) < 0.4 ? [x, collarY(x) + 0.01] : null);
  const geo = gridMesh(-17, 17, -34, -10.72, 0.122, z, keep, [10, 10], snap);
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true; mesh.receiveShadow = true;
  return { mesh };
}

/** 베개·시트 */
export function buildPillow(material) {
  const z = (x, y) => 0.12 + 0.16 * Math.sin(x * 0.31 + y * 0.17) * Math.sin(y * 0.23 - x * 0.11)
    + 0.06 * Math.sin(x * 0.9 - y * 0.6) + 0.78 * g(Math.abs(x) - 9.19, y + 3.4, 2.18, 6.34);
  const geo = gridMesh(-60, 60, -60, 50, 0.8, z, () => true, [10, 10]);
  const mesh = new THREE.Mesh(geo, material);
  mesh.receiveShadow = true;
  return { mesh };
}
