// 배치와 확인등이 같은 경계와 우선순위를 사용한다.
export const ZONES = { nose: '코', forehead: '이마', glabella: '미간', cheek: '볼', chin: '턱' };
export const BACK_ZONES = { nape: '목덜미', shoulder: '어깨', scapula: '견갑골', spine: '등 가운데', lumbar: '허리 위' };
export const defaultZones = (cust, back = false) => new Set(back ? ['scapula', 'spine'] : ['nose', cust.zone]);
export const zoneNames = face => face.isBack ? BACK_ZONES : ZONES;

export function regionAt(face, x, y, r = face.regions(x, y)) {
  if (!r.ok) return null;
  if (face.isBack) return r.key;
  if (r.forehead > 0 && Math.abs(x) < 1.12 && y < face.P.browY + 1.12) return 'glabella';
  if (r.nose > 0) return 'nose';
  if (r.forehead > 0) return 'forehead';
  if (r.chin > 0 || r.jaw > 0) return 'chin';
  if (r.cheek > 0) return 'cheek';
  return null;
}

// 손님당 한 번, 0.1유닛 격자에서 눈·입·타월 등을 뺀 실제 사용 가능 면적을 구한다.
// 가장자리에서 안으로 세 칸에 걸쳐 밀도를 올려 보호 띠와 부위 경계를 부드럽게 한다.
const cache = new WeakMap();
const W = 132, H = 180;
const index = (x, y) => Math.floor(x * 10 + W / 2) + W * Math.floor(y * 10 + 101);
function survey(face) {
  if (cache.has(face)) return cache.get(face);
  const cells = new Array(W * H), groups = {};
  for (const key in zoneNames(face)) groups[key] = { key, points: [], x0: 9, x1: -9, y0: 10, y1: -11 };
  for (let j = 1; j < H - 1; j++) for (let i = 1; i < W - 1; i++) {
    const x = (i + 0.5 - W / 2) / 10, y = (j + 0.5 - 101) / 10;
    const r = face.regions(x, y), key = regionAt(face, x, y, r);
    if (!key) continue;
    const g = groups[key];
    g.x0 = Math.min(g.x0, x - 0.1); g.x1 = Math.max(g.x1, x + 0.1);
    g.y0 = Math.min(g.y0, y - 0.1); g.y1 = Math.max(g.y1, y + 0.1);
    const p = { x, y, key, value: key === 'chin' ? Math.max(r.chin, r.jaw) : key === 'glabella' ? r.forehead : r[key] };
    cells[j * W + i] = p;
    g.points.push(p);
  }
  for (let i = 0; i < cells.length; i++) {
    const p = cells[i];
    if (!p) continue;
    let d = 1;
    while (d < 4 && cells[i-d]?.key === p.key && cells[i+d]?.key === p.key &&
      cells[i-W*d]?.key === p.key && cells[i+W*d]?.key === p.key) d++;
    p.weight = [0, 0.09, 0.39, 0.78, 1][d] * (0.3 + 0.7 * p.value);
  }
  const atlas = { groups, cells };
  cache.set(face, atlas);
  return atlas;
}

export function regionPlan(face, selected) {
  const { groups, cells } = survey(face);
  const zones = Object.values(groups).filter(g => selected.has(g.key) && g.points.length);
  const area = zones.reduce((sum, g) => sum + g.points.length, 0) / 100;
  const weight = (x, y, key) => {
    const p = cells[index(x, y)];
    return p?.key === key ? p.weight : 0.025;
  };
  // 누적 할당량에서 가장 부족한 곳을 차례로 채워 소수점 반올림으로 개수가 바뀌지 않는다.
  function distribute(count) {
    const used = Object.fromEntries(zones.map(g => [g.key, 0]));
    const order = [];
    for (let i = 1; i <= count; i++) {
      let best, deficit = -Infinity;
      for (const g of zones) {
        const delta = i * g.points.length / (100 * area) - used[g.key];
        if (delta > deficit) { deficit = delta; best = g; }
      }
      used[best.key]++;
      order.push(best);
    }
    return { order, used };
  }
  return { zones, area, distribute, weight, isBack: !!face.isBack };
}

// 양 볼의 평균은 코에 놓인다. 더 많은 쪽의 중심에 가장 가까운 실제 모공을 고른다.
export function focusRegion(large, micro, back = false) {
  const counts = Object.fromEntries(Object.keys(back ? BACK_ZONES : ZONES).map(k => [k, 0]));
  for (const list of [large, micro]) for (const m of list) counts[m.zone]++;
  const key = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
  let points = (back ? [...large, ...micro] : micro).filter(m => m.zone === key);
  if (!points.length) points = large.filter(m => m.zone === key);
  if (key === 'cheek' || key === 'scapula' || key === 'shoulder') {
    const right = points.filter(m => m.x > 0);
    points = right.length * 2 >= points.length ? right : points.filter(m => m.x < 0);
  }
  let x = 0, y = 0;
  for (const p of points) { x += p.x; y += p.y; }
  x /= points.length; y /= points.length;
  if (back && points.some(p => p.bumpR)) points = points.filter(p => p.bumpR);
  const dist = p => (p.x - x) ** 2 + (p.y - y) ** 2;
  const center = points.reduce((a, b) => dist(a) < dist(b) ? a : b);
  return { key, x: center.x, y: center.y, counts };
}
