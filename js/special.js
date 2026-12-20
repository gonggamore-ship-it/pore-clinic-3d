// 첫 세 개는 각 종류 한 개씩, 나머지는 손님별 비중대로 코끝과 양 콧볼에 둔다.
const mixes = {
  minsu: ['long', 'long', 'hard', 'buried'],
  jiwon: ['buried', 'buried', 'long', 'buried', 'hard'],
  taeo: ['long', 'buried', 'long', 'hard'],
  daniel: ['hard', 'hard', 'buried', 'hard', 'long'],
};

export function addSpecials(face, cust, level, density, list, rand, make) {
  const count = [0, [3, 4, 4, 5][density], [8, 9, 10, 12][density]][level];
  const { yTip, alarW, alarFlare } = face.P, wing = alarW * alarFlare;
  const mix = mixes[cust.id];
  for (let i = 0; i < count; i++) {
    const type = ['long', 'hard', 'buried'][i] || mix[(i - 3) % mix.length];
    for (let j = 0; j < 400; j++) {
      const center = rand() < 0.39;
      const x = center ? (rand() - 0.5) * 1.48
        : (rand() < 0.5 ? -1 : 1) * (wing + rand() * 0.95 - 0.65);
      const y = yTip - 0.28 + rand() * (center ? 1.86 : 1.44);
      if (!face.regions(x, y).ok || list.some(l => Math.hypot(x - l.x, y - l.y) <
          Math.max(0.34, (l.bumpR || 0) + 0.21))) continue;
      const m = make(type, x, y, rand);
      m.special = true;
      m.r = 0.032 + 0.012 * rand();
      m.dark = 0.66 + rand() * 0.27;
      if (type === 'long') {
        m.len = 2.23 + 1.07 * rand();
      } else if (type === 'hard') {
        m.r += 0.014;
        m.len = 0.19 + 0.12 * rand();
        m.cracks = 0;
        m.required = 3 + Math.floor(3 * rand());
      } else {
        m.len = 0.46 + 0.57 * rand();
        m.depth = 2 + 0.95 * rand();
        m.pressed = 0;
        m.exposed = false;
      }
      m.remaining = m.len;
      list.push(m);
      break;
    }
  }
  return count;
}

// 형상 지도에서 주름을 굽고 남은 알파(기본 255)에만 그린다. 노출되는 동안 6단계로 갱신.
export function depthStamp(map, surface, m, level) {
  if (m.shade === level) return;
  m.shade = level;
  const { width, data } = map.image;
  const [u, v] = surface.toUV(m.x, m.y);
  const x = u * width - 0.5, y = v * width - 0.5, r = width * 0.138 / surface.uvSize;
  const opacity = level < 0 ? 0 : 0.44 + 0.075 * level;
  for (let j = Math.ceil(y - r); j <= y + r; j++) for (let i = Math.ceil(x - r); i <= x + r; i++) {
    const f = 1 - ((i - x) ** 2 + (j - y) ** 2) / (r * r);
    if (f > 0) data[4 * (i + j * width) + 3] = Math.round(255 * (1 - opacity * f * f));
  }
  map.needsUpdate = true;
}

export function ready(m) {
  if (m.type === 'hard') return m.cracks >= m.required;
  return m.type !== 'buried' || m.exposed;
}

// 단단한 것은 같은 접촉에서 한 번만. 묻힌 것은 누적 시간을 유지하되 노출 직후 잠깐 기다린다.
export function workSpecial(m, press, dt, ctx) {
  if (ready(m)) return true;
  if (press.tool === 'vacuum' && press.power !== 2) return false;
  if (m.type === 'hard') {
    if (press.pressure < 0.14 || press.touched?.has(m)) return false;
    (press.touched ??= new Set()).add(m);
    m.cracks++;
    ctx.crack(m);
    return ready(m);
  }
  if (press.tool === 'spatula') return false;
  if (!m.pressed) ctx.hint('피부 속에 뭔가 있어요…');
  m.pressed += dt * (press.tool === 'vacuum' ? 1.35 : 1);
  m.exposed = m.pressed >= m.depth;
  ctx.shade(m, m.exposed ? -1 : Math.floor(6 * m.pressed / m.depth));
  if (m.exposed) ctx.expose(m);
  return false;
}

export function longBreak(m, tool, intensity) {
  if (m.type !== 'long' || m.remaining < 0.16) return false;
  if (tool === 'vacuum') return intensity === 2;
  if (tool === 'spatula') return intensity > 1.6;
  if (tool === 'tweezers') return intensity > 2.45;
  return intensity > 1.85; // 초당 압력 변화
}
