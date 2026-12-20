// 미세 피지는 높이맵과 큰 병변 배열에 넣지 않는다. 위치는 피부 XY 기준.
import { LESION_TYPES, microCount } from './data.js';
import { LAYOUT } from './face.js';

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

function weight(face, zone, cust, x, y) {
  const r = face.regions(x, y);
  if (!r.ok) return 0; // 눈·속눈썹, 눈썹, 입술, 콧구멍, 타월 경계 포함
  const { P } = face, a = Math.abs(x), v = y - P.yTip, wing = P.alarW * P.alarFlare;
  const { uvOrigin, uvSize } = LAYOUT;
  const i = Math.floor((x - uvOrigin[0]) * zone.width / uvSize);
  const j = Math.floor((y - uvOrigin[1]) * zone.height / uvSize);
  const offset = (i + j * zone.width) * 4;
  const oil = zone.data[offset] / 255, pore = zone.data[offset + 3] / 255;
  const alar = bell(a - wing * 0.82, v, 0.37, 0.62);
  const groove = bell(a - wing - 0.24, v + 0.09, 0.21, 0.67);
  const tip = bell(a, v - 0.16, 0.64 * P.noseW, 0.55);
  const bridge = bell(a, v - 1.32, 0.94 * P.noseW, 1.05);
  // regions.nose 는 가장자리에서 0으로 내려간다. 주름 쪽은 별도로 살린다.
  const nose = (r.nose > 0 ? 0.14 + 0.32 * r.nose + 1.05 * tip + 0.55 * bridge : 0)
    + 3.8 * alar + 3.1 * groove;
  const cheek = r.cheek * bell(a - wing - 0.85, v - 0.72, 0.84, 1.12);
  const glabella = r.forehead * bell(a, y - P.browY, 0.58, 0.98);
  const chin = r.chin * bell(a, y + 8.83, 1.28, 0.64);
  const forehead = cust.zone === 'forehead' ? r.forehead * bell(a, y - 5, 2.15, 1.3) : 0;
  const secondary = (cust.zone === 'cheek' ? 0.39 : 0.19) * cheek
    + 0.27 * r.upperlip + (cust.zone === 'chin' ? 0.25 : 0.1) * chin
    + (cust.zone === 'forehead' ? 0.35 : 0.1) * glabella + 0.11 * forehead;
  return (nose + secondary) * (0.22 + 0.38 * oil + 0.4 * pore);
}

export function populateMicro(face, zoneMap, large, cust, level, lengthScale, rand) {
  // 엇갈린 줄을 조금씩 흔든 뒤 가중치가 높은 점부터 비복원 추출한다.
  // 바로 윗줄과 왼쪽만 비교해 최소 간격 보장. 배치 순서는 길이 설정과 무관하다.
  const candidates = [];
  const pitch = 0.098, dy = pitch * Math.sqrt(0.75);
  const phase = rand() * 6.28, x0 = -4.6 + rand() * pitch, y0 = -9.98 + rand() * dy;
  let prev = [];
  for (let row = 0; y0 + row * dy < 7.55; row++) {
    const current = [];
    const oy = y0 + row * dy;
    const ox = x0 + (row % 2) * pitch / 2 + 0.024 * Math.sin(oy * 2.6 + phase);
    for (let col = 0; ox + col * pitch < 4.6; col++) {
      const x = ox + col * pitch + 0.012 * (rand() - 0.5);
      const y = oy + 0.021 * Math.sin(x * 3.4 + phase) + 0.012 * (rand() - 0.5);
      const w = weight(face, zoneMap.image, cust, x, y);
      if (w < 0.002) continue;
      const overlaps = o => o && sq(x - o.x) + sq(y - o.y) < 0.09 ** 2;
      if (overlaps(current[col - 1]) || overlaps(prev[col - 1]) || overlaps(prev[col]) || overlaps(prev[col + 1])) continue;
      if (large.some(l => Math.abs(l.x - x) < 0.4 && sq(l.x - x) + sq(l.y - y) < sq(l.bumpR ? l.bumpR * 1.32 : 0.145))) continue;
      const candidate = { x, y, rank: -Math.log(1 - rand()) / w };
      current[col] = candidate;
      candidates.push(candidate);
    }
    prev = current;
  }
  candidates.sort((a, b) => a.rank - b.rank);
  const profile = cust.micro;
  const items = candidates.slice(0, microCount(cust, level)).map(({ x, y }) => {
    const r = Math.min(0.04, 0.014 + 0.003 * (profile.girth - 0.85) + 0.024 * rand() ** 2.8 * profile.girth);
    const len = (0.08 + 0.52 * rand() ** 3.6) * lengthScale;
    // 검은 것도 대부분은 짙은 갈색~회흑색, 일부만 새까맣게
    const dark = rand() < profile.black ? 0.5 + 0.46 * rand() ** 1.7 : 0.19 + 0.16 * rand();
    return {
      type: 'micro', x, y, r, len, remaining: len, dark, extracted: 0, state: 'closed', disinfected: false,
      resist: LESION_TYPES.micro.resist * (0.43 + rand() + dark * 0.36),
      angle: rand() * 2 * Math.PI, curl: rand() - 0.5, settle: 0,
      // 작은 마개도 2048 마스크에서 중앙의 2~3 텍셀을 덮는다.
      stampR: Math.max(0.018, r * 1.08),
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
