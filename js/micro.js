// 미세 피지는 압출 전에는 큰 병변과 별도 마스크로만 그린다. 위치는 피부 XY 기준.
import { LESION_TYPES, microCount } from './data.js';
import { LAYOUT } from './face.js';
import { defaultZones, regionAt, regionPlan } from './regions.js';

const CELL = 0.42;
const cellKey = (i, j) => i + 128 * j;
const sq = x => x * x;
const bell = (x, y, w, h) => Math.exp(-0.5 * (sq(x / w) + sq(y / h)));

export class MicroField {
  constructor(items) {
    this.items = items;
    this.cells = new Map();
    for (const m of items) {
      const key = cellKey(Math.floor(m.x / CELL), Math.floor(m.y / CELL));
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(m);
    }
  }

  nearby(x, y, r, visit) {
    const i1 = Math.floor((x + r) / CELL), j1 = Math.floor((y + r) / CELL);
    for (let j = Math.floor((y - r) / CELL); j <= j1; j++) {
      for (let i = Math.floor((x - r) / CELL); i <= i1; i++) {
        const bucket = this.cells.get(cellKey(i, j));
        if (!bucket) continue;
        for (const m of bucket) {
          const dx = m.x - x, dy = m.y - y;
          if (dx * dx + dy * dy <= r * r) visit(m, dx, dy);
        }
      }
    }
  }
}

function weight(face, map, key, x, y) {
  const { uvOrigin, uvSize } = LAYOUT;
  const i = Math.floor((x - uvOrigin[0]) * map.width / uvSize);
  const j = Math.floor((y - uvOrigin[1]) * map.height / uvSize);
  const offset = (i + j * map.width) * 4;
  const oil = map.data[offset] / 255, pore = map.data[offset + 3] / 255;
  if (face.isBack) return 0.28 + 0.4 * oil + 0.32 * pore;
  const { P } = face, a = Math.abs(x), v = y - P.yTip, wing = P.alarW * P.alarFlare;
  let focus;
  if (key === 'nose') {
    focus = 3.8 * bell(a - wing * 0.82, v, 0.37, 0.62)
      + 1.3 * bell(a, v - 0.16, 0.64 * P.noseW, 0.55)
      + 0.55 * bell(a, v - 1.32, 0.94 * P.noseW, 1.05);
  } else if (key === 'cheek') focus = bell(a - wing - 1.36, v + 0.08, 1.14, 1.45);
  else if (key === 'glabella') focus = bell(a, y - P.browY, 0.58, 0.98);
  else if (key === 'chin') focus = bell(a, y + 8.83, 1.58, 0.75);
  else focus = bell(a, y - 5, 2.15, 1.3);
  return (0.14 + focus) * (0.22 + 0.38 * oil + 0.4 * pore);
}

export function populateMicro(face, zoneMap, large, cust, level, lengthScale, rand,
    plan = regionPlan(face, defaultZones(cust, face.isBack))) {
  const count = microCount(cust, level, face.isBack), { used } = plan.distribute(count);
  const candidates = [];
  // 각 구역에서만 촘촘함을 조절한다. 넓은 볼·이마의 격자를 미간 간격으로 훑지 않는다.
  for (const g of plan.zones) {
    const need = used[g.key];
    const exclude = face.isBack ? large.map(l => ({ x: l.x, y: l.y, r2: (l.footprint + 0.062) ** 2 })) : large.filter(l => l.x > g.x0 - 0.4 && l.x < g.x1 + 0.4 && l.y > g.y0 - 0.4 && l.y < g.y1 + 0.4)
      .map(l => ({ x: l.x, y: l.y, r2: (l.bumpR ? l.bumpR * 1.19 : Math.max(0.09, 0.14 * l.scale)) ** 2 }));
    let pitch = Math.min(face.isBack ? 0.19 : 0.1, Math.sqrt(0.78 * g.points.length / (100 * need)));
    let pool;
    for (let attempt = 0; attempt < 5; attempt++) {
      pool = [];
      // 미간만 빽빽하게 채울 때는 낮음 화질에서도 두 마개가 같은 텍셀을 쓰지 않게 한다.
      // 화질을 바꿔도 배치가 달라지지 않도록 세 단계 공통의 최소 격자를 쓴다.
      const pixelGrid = pitch < 0.04;
      if (pixelGrid) pitch = LAYOUT.uvSize / 1024;
      const dy = pixelGrid ? pitch : pitch * Math.sqrt(0.75), phase = rand() * 6.28;
      const origin = (a, u) => pixelGrid ? u + (Math.floor((a - u) / pitch) + 0.5) * pitch : a + pitch * rand();
      const x0 = origin(g.x0, LAYOUT.uvOrigin[0]), y0 = origin(g.y0, LAYOUT.uvOrigin[1]);
      for (let row = 0; y0 + row * dy < g.y1; row++) {
        const oy = y0 + row * dy;
        const ox = pixelGrid ? x0 : x0 + (row % 2) * pitch / 2 + 0.22 * pitch * Math.sin(oy * 2.6 + phase);
        for (let col = 0; ox + col * pitch < g.x1; col++) {
          const x = ox + col * pitch + (pixelGrid ? 0 : 0.073 * pitch * (rand() - 0.5));
          const y = pixelGrid ? oy : oy + pitch * (0.21 * Math.sin(x * 3.4 + phase) + 0.073 * (rand() - 0.5));
          if (regionAt(face, x, y) !== g.key) continue;
          if (exclude.some(o => Math.abs(o.x - x) < (face.isBack ? 0.56 : 0.32) && sq(o.x - x) + sq(o.y - y) < o.r2)) continue;
          // 서로 다른 격자가 만나는 경계에서만 이미 고른 이웃을 검사한다.
          const border = plan.weight(x, y, g.key);
          if ((face.isBack || border < 0.1) && candidates.some(o => Math.abs(o.x - x) < pitch &&
              sq(o.x - x) + sq(o.y - y) < sq(Math.min(pitch, o.pitch) * 0.86))) continue;
          const w = border * weight(face, zoneMap.image, g.key, x, y);
          pool.push({ x, y, zone: g.key, pitch, rank: -Math.log(1 - rand()) / w });
        }
      }
      if (pool.length >= need) break;
      if (pixelGrid) {
        for (const o of exclude) o.r2 *= 0.8;
      } else pitch *= Math.min(0.86, Math.sqrt(0.76 * pool.length / need));
    }
    pool.sort((a, b) => a.rank - b.rank);
    candidates.push(...pool.slice(0, need));
  }
  const profile = cust.micro;
  const items = candidates.map(({ x, y, zone, pitch }) => {
    const girth = 0.014 + 0.003 * (profile.girth - 0.85) + 0.024 * rand() ** 2.8 * profile.girth;
    const r = face.isBack ? Math.min(0.048, girth * 1.27, pitch * 0.38) :
      Math.min(0.04, girth) * Math.min(1, pitch / 0.093);
    const len = (0.08 + 0.52 * rand() ** 3.6) * lengthScale;
    // 검은 것도 대부분은 짙은 갈색~회흑색, 일부만 새까맣게
    const dark = rand() < profile.black ? 0.5 + 0.46 * rand() ** 1.7 : 0.19 + 0.16 * rand();
    return {
      type: 'micro', zone, x, y, r, len, remaining: len, dark, extracted: 0, state: 'closed', disinfected: false,
      resist: LESION_TYPES.micro.resist * (0.43 + rand() + dark * 0.36),
      angle: rand() * 2 * Math.PI, curl: rand() - 0.5, settle: 0,
      // 작은 마개도 2048 마스크에서 중앙의 2~3 텍셀을 덮는다.
      stampR: Math.max(0.018, r * 1.08), pitch,
    };
  });
  return new MicroField(items);
}

// 조준 표시와 집히는 영역이 같은 타원을 쓴다. 기울어진 고리는 XY로 정사영한다.
export function squeezeArea(tool, axis, normal) {
  if (tool === 'extractor') {
    const a = Math.atan2(normal.x, -normal.y);
    return { rx: 0.144, ry: 0.144 * normal.z, cos: Math.cos(a), sin: Math.sin(a) };
  }
  return { rx: 0.58, ry: 0.325, cos: Math.cos(axis), sin: Math.sin(axis) };
}

export function startSqueeze(field, x, y, area, covered) {
  const { rx, ry, cos, sin } = area;
  const targets = [];
  field.nearby(x, y, rx, (m, dx, dy) => {
    if (m.state === 'done' || covered?.(m)) return;
    const distance = Math.hypot((dx * cos + dy * sin) / rx, (dy * cos - dx * sin) / ry);
    if (distance <= 1) targets.push({ m, distance });
  });
  return { targets, pending: targets.length };
}

// 손가락과 주걱 모두 같은 저항 문턱을 넘긴 뒤에만 올라온다.
export function riseRate(m, pressure, heat, distance) {
  const threshold = m.resist * (1.16 - 0.56 * heat) + 0.09 * distance;
  if (pressure <= threshold) return 0;
  return (0.27 + 0.54 * heat) * (1.22 - m.resist) * (1 - 0.46 * distance)
    * (0.28 + pressure - threshold);
}

export function advanceSqueeze(pr, dt, heat, onStart, onDone) {
  const { targets } = pr.micro;
  const loop = pr.tool === 'extractor', p = pr.pressure;
  const reach = loop ? 1 : Math.min(1, 0.68 + p * 0.84);
  let starts = 0, pops = 0;
  for (const { m, distance } of targets) {
    if (m.state === 'done' || distance > reach) continue;
    const speed = riseRate(m, p, heat, distance) * (loop ? 1.7 : 1);
    if (!speed || dt <= 0) continue;
    if (m.state !== 'rising') {
      m.state = 'rising';
      onStart(m);
      starts++;
    }
    m.extracted = Math.min(m.remaining, m.extracted + dt * speed);
    if (m.extracted >= m.remaining) {
      m.state = 'done';
      pr.micro.pending--;
      onDone(m);
      pops++;
    }
  }
  return { starts, pops };
}
