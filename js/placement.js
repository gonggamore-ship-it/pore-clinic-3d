import { AMOUNT, LESION_TYPES, PREFER, largeCounts, backCounts } from './data.js';
import { initSpecial, specialTypes } from './special.js';

export function makeLesion(type, x, y, rand, amount) {
  const T = LESION_TYPES[type];
  const l = { type, x, y, kind: T.kind, needle: T.needle, resist: T.resist, opened: !T.needle,
    state: 'closed', extracted: 0, disinfected: false, irritation: 0, angle: rand() * Math.PI * 2, seed: Math.floor(rand() * 1e9) };
  switch (type) {
    case 'blackhead': l.r = 0.028 + 0.016 * rand(); l.len = (0.3 + 0.65 * rand()) * amount.len; l.dark = 0.5 + 0.38 * rand(); break;
    case 'filament': l.r = 0.026 + 0.01 * rand(); l.len = (0.9 + 1.5 * rand()) * amount.len; l.dark = 0.22 + 0.14 * rand(); break;
    case 'whitehead': l.r = 0.045 + 0.016 * rand(); l.len = (0.3 + 0.35 * rand()) * amount.len; l.bumpR = 0.13; l.bumpH = 0.08 + 0.025 * rand(); break;
    case 'pustule': l.r = 0.068 + 0.02 * rand(); l.len = (0.22 + 0.25 * rand()) * amount.len; l.bumpR = 0.2 + 0.04 * rand(); l.bumpH = 0.15 + 0.05 * rand(); break;
    case 'papule':
      l.r = 0.038 + 0.009 * rand(); l.len = (0.13 + 0.09 * rand()) * amount.len;
      l.bumpR = 0.175 + 0.035 * rand(); l.bumpH = 0.12 + 0.038 * rand();
      break;
    case 'cyst':
      l.r = 0.091 + 0.014 * rand(); l.len = (1.75 + 0.48 * rand()) * amount.len;
      l.bumpR = 0.37 + 0.065 * rand(); l.bumpH = 0.26 + 0.05 * rand();
      l.stages = 3 + Math.floor(2 * rand()); l.stage = 0;
      break;
    case 'hairy': l.r = 0.034 + 0.01 * rand(); l.len = (0.4 + 0.5 * rand()) * amount.len; l.dark = 0.75; break;
  }
  l.remaining = l.len;
  l.bump = 0;
  return l;
}

const spacing = { cyst: 0.98, papule: 0.48, pustule: 0.5, whitehead: 0.36, hairy: 0.3, filament: 0.25, blackhead: 0.21 };

// 넓이로 총수를 먼저 나눈 후 종류별 선호도를 해당 구역 안에서만 적용한다.
export function placeLarge(plan, cust, settings, rand) {
  const { densityIdx, whiteIdx, specialIdx, amountIdx } = settings;
  const counts = plan.isBack ? backCounts(cust, densityIdx, whiteIdx, rand) : largeCounts(cust, densityIdx, whiteIdx);
  const types = [...specialTypes(cust, specialIdx, densityIdx)];
  for (const type in spacing) for (let i = 0; i < counts[type]; i++) types.push(type);
  // 넓은 융기를 먼저 놓아 좁은 목덜미에서도 자리를 확보한다.
  if (plan.isBack) types.sort((a, b) => (spacing[b] || 0.34) - (spacing[a] || 0.34));
  const { order, used } = plan.distribute(types.length);
  const list = [];
  for (const [i, type] of types.entries()) {
    const zone = order[i], points = zone.points;
    const pref = PREFER[type] || PREFER.blackhead;
    const scale = Math.min(1, Math.sqrt(points.length / ((plan.isBack ? 43 : 22) * used[zone.key])));
    const gap = (spacing[type] || 0.34) * scale;
    // 미간만 고른 판에서도 다른 구역으로 넘기지 않는다. 빽빽할 때만 간격을 줄인다.
    let best = null, rank = -1;
    for (const relax of [1, 0.84, 0.7, 0.56]) {
      const start = Math.floor(rand() * points.length);
      for (let k = 0; k < points.length + 24; k++) {
        const p = points[k < 24 ? Math.floor(rand() * points.length) : (start + k) % points.length];
        const sep = o => plan.isBack
          ? Math.max(0.16, gap * 0.5 + o.footprint + 0.26 * relax ** 3)
          : Math.max(0.16, Math.max(gap, (spacing[o.type] || 0.34) * o.scale) * relax);
        if (list.some(o => Math.abs(o.x - p.x) < (plan.isBack ? 1.3 : 0.55) &&
            (o.x - p.x) ** 2 + (o.y - p.y) ** 2 < sep(o) ** 2)) continue;
        const w = p.weight * (0.45 + (pref[zone.key] || 0) * p.value);
        const score = rand() ** (1 / w);
        if (score > rank) { best = p; rank = score; }
        if (k >= 23 && best) break;
      }
      if (best) break;
    }
    if (!best) continue;
    const m = makeLesion(type, best.x, best.y, rand, AMOUNT[amountIdx]);
    if (!spacing[type]) initSpecial(m, rand);
    m.zone = zone.key;
    m.scale = plan.isBack ? scale : Math.max(0.56, scale);
    if (plan.isBack) m.footprint = gap * 0.5;
    m.r *= m.scale;
    if (m.bumpR) { m.bumpR *= m.scale; m.bumpH *= m.scale; }
    list.push(m);
  }
  return list;
}
