// 다 빠진 모공은 기존 병변 마스크의 A, 핏방울은 효과 마스크의 B에만 기록한다.
// 휴대폰 화면에서도 '뻥 뚫린' 구멍이 보이도록 키운다. 빽빽한 곳에서는 이웃 간격 비율(PORE_GAP)이 크기를 정한다.
export const PORE_SCALES = [0.8, 1.35, 2.1];
export const PORE_GAP = [0.36, 0.44, 0.48];
export const DROP_LIMIT = 40;
const clamp = x => Math.max(0, Math.min(1, x));
const smooth = t => t * t * (3 - 2 * t);

export function poreSize(m, field, large, setting) {
  let nearest = 0.32;
  function check(o) {
    if (o === m) return;
    const dx = m.x - o.x, dy = m.y - o.y;
    if (dx * dx + dy * dy < nearest * nearest) nearest = Math.hypot(dx, dy);
  }
  field.nearby(m.x, m.y, nearest, check);
  large.forEach(check);
  // 남은 마개까지 포함한 거리다. 두 이웃이 어떤 순서로 빠져도 반지름 합은 간격의 72~96% 이하
  // (크게에서도 테두리끼리 맞닿는 정도까지만).
  const width = m.r * (m.type === 'micro' ? 1.17 : 1.36);
  return { radius: Math.min(0.17, nearest * PORE_GAP[setting], width * PORE_SCALES[setting]), nearest };
}

export function contraction(seconds, tonerSeconds = 0) {
  const toner = smooth(clamp(tonerSeconds / 5));
  return { radius: (1 - 0.2 * smooth(clamp(seconds / 40))) * (1 - 0.45 * toner), depth: 1 - 0.7 * toner };
}

// 가우시안 두 개의 차로 중앙은 파고 입구 둘레만 낮게 솟게 한다. XY와 인덱스는 그대로 둔다.
function dent(surface, h, scale, sign) {
  const r = h.radius * scale;
  const depth = sign * r * (h.micro ? 0.47 : 1);
  const sigma = Math.max(surface.cell * 0.56, r * 0.49);
  surface.addBump(h.x, h.y, sigma * 1.95, depth * 0.34);
  surface.addBump(h.x, h.y, sigma, -depth * 1.18);
}

export class PoreEffects {
  constructor(surface, skin, field, large, options, realism) {
    this.surface = surface;
    this.skin = skin;
    this.care = skin.care;
    this.field = field;
    this.large = large;
    this.options = options;
    this.realism = realism;
    this.aging = new Set();
    this.drops = [];
    this.dropCount = 0;
    this.time = this.nextAge = this.nextDrop = 0;
  }

  open(m, press) {
    if (m.state !== 'done') return;
    const { x, y } = m, { uvSize } = this.surface;
    const [u, v] = this.surface.toUV(x, y);
    const { radius, nearest } = poreSize(m, this.field, this.large, this.options.poreIdx);
    const micro = m.type === 'micro';
    const texel = uvSize / this.care.size;
    const support = Math.min(nearest * 0.495, Math.max(radius * 1.16, texel * 1.25));
    this.care.opened(m, u, v, support / uvSize);
    const site = this.care.sites.get(m);
    const h = site.hole = { x, y, u, v, micro, radius, support, born: this.time, scale: 1,
      relief: !micro || (m.r >= 0.033 && radius >= 0.03), lastDent: 0 };
    this.paint(h, 1, 1);
    this.aging.add(h);
    this.stress(m, press);
  }

  paint(h, scale, depth) {
    const { size, bytes, mark } = this.care, unit = size / this.surface.uvSize;
    const cx = h.u * size - 0.5, cy = h.v * size - 0.5;
    const r = h.radius * scale * unit;
    // 한 텍셀보다 작은 미세 모공은 위치에 따라 네 텍셀 사이에 걸친다.
    // 이웃까지의 한계는 그대로 두고 최소 필터 폭 안에서 농도로 크기를 표현한다.
    const rx = h.micro ? Math.max(1, r) : r, ry = rx * 0.91;
    const center = Math.round(cy) * size + Math.round(cx);
    const coverage = Math.min(1, h.micro ? 0.5 + 0.7 * r : 1.46 * r);
    const set = (p, value) => {
      const i = 4 * p + 3, byte = Math.round(255 * value * depth * coverage);
      if (bytes[i] === byte) return;
      bytes[i] = byte;
      mark(0, p % size, Math.floor(p / size));
    };
    let hit = false;
    this.care.disk(h.u, h.v, h.support / this.surface.uvSize, (p, d, x, y) => {
      const q = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2;
      let value = clamp(1 - q * 0.79);
      if (p === center) { hit = true; value = Math.max(value, 0.88); }
      set(p, value);
    });
    if (!hit) set(center, 0.88);
    h.scale = scale;
    // 높이·법선 버퍼 갱신은 반지름이 약 5%씩 바뀔 때와 각 효과가 끝날 때로 한정한다.
    const aged = this.time - h.born >= 40;
    const finished = (aged && (h.toner === undefined || h.toned)) || (depth <= 0.30 + 1e-6 && !h.toned);
    if (h.relief && h.lastDent !== scale && (Math.abs(scale - h.lastDent) >= 0.047 || finished)) {
      if (h.lastDent) dent(this.surface, h, h.lastDent, -1);
      dent(this.surface, h, scale, 1);
      h.lastDent = scale;
    }
  }

  tone(m) {
    const h = this.care.sites.get(m)?.hole;
    if (!h || h.toner !== undefined) return;
    h.toner = this.time;
    this.aging.add(h);
    this.nextAge = this.time;
  }

  // 조금은 기존 바늘·화농 스탬프. 없음은 닦는 스탬프도 쓰지 않는다.
  blood(x, y, radius, amount, mode = 'add') {
    if (!this.options.bloodIdx) return;
    const [u, v] = this.surface.toUV(x, y);
    this.skin.stamp(u, v, radius / this.surface.uvSize, { blood: amount * (mode === 'sub' ? 1 : this.realism) }, mode);
  }

  stress(m, press) {
    if (this.options.bloodIdx !== 2 || !press || this.drops.length >= DROP_LIMIT) return;
    const fast = press.surge || press.peakRise > 1.85 || press.speed > (press.tool === 'tweezers' ? 1.75 : 1.55);
    const strong = press.tool === 'vacuum' ? press.power === 2 :
      (press.tool === 'finger' || press.tool === 'extractor') && press.pressure >= 0.77;
    const repeated = press.repeat > 0 || m.cracks > 1 || m.strained;
    if (!fast && !strong && !repeated) return;
    if (m.type === 'micro' && !repeated && m.r < 0.024 && Math.sin(m.angle * 17) < 0.72) return;
    if (this.drops.some(d => (d.x - m.x) ** 2 + (d.y - m.y) ** 2 < 0.26 ** 2)) return;
    const { x, y } = m, s = this.surface;
    const radius = Math.min(0.105, 0.029 + m.r * 0.92 + (fast ? 0.017 : 0) + (repeated ? 0.026 : 0));
    // 아래쪽으로 당기는 중력과 피부 경사를 합쳐 짧은 흔적의 방향을 정한다.
    const slopeX = (s.baseHeightAt(x - 0.13, y) - s.baseHeightAt(x + 0.13, y)) / 0.26;
    const slopeDown = (s.baseHeightAt(x, y + 0.13) - s.baseHeightAt(x, y - 0.13)) / 0.26;
    const dx = Math.max(-0.75, Math.min(0.75, 0.55 * slopeX / Math.max(0.5, 1 + 0.55 * slopeDown)));
    this.drops.push({ x, y, radius, dx, born: this.time, trail: 0 });
    this.dropCount++;
  }

  // 다시 누른 위치에 가장 가까운 빈 모공 한 곳. 한 번의 접촉에서 프레임마다 반복하지 않는다.
  repeat(press, radius) {
    if (this.options.bloodIdx !== 2) return;
    let best = null, distance = radius;
    const check = m => {
      if (m.state !== 'done') return;
      const d = Math.hypot(press.x - m.x, press.y - m.y);
      if (d < distance) { best = m; distance = d; }
    };
    this.field.nearby(press.x, press.y, radius, check);
    this.large.forEach(check);
    if (best) this.stress(best, { ...press, repeat: 1 });
  }

  wipe(x, y, cotton) {
    if (!this.options.bloodIdx) return;
    this.blood(x, y, cotton ? 0.4 : 0.65, cotton ? 0.08 : 0.3, 'sub');
    if (!this.drops.length) return;
    this.drops = this.drops.filter(d => {
      if (Math.hypot(x - d.x, y - d.y) > (cotton ? 0.55 : 0.75)) return true;
      this.blood(d.x, d.y, d.radius, 1, 'erase');
      for (let i = 1; i <= d.trail; i++) this.trail(d, i, 'erase');
      return false;
    });
  }

  trail(d, i, mode = 'max') {
    const dy = 0.023 * i;
    this.blood(d.x + dy * d.dx, d.y - dy, d.radius * (0.41 - 0.013 * i), 0.65, mode);
  }

  advance(dt) {
    this.time += dt;
    const now = this.time;
    if (this.aging.size && now >= this.nextAge) {
      let quick = false;
      for (const h of this.aging) {
        const age = now - h.born, toner = h.toner === undefined ? 0 : now - h.toner;
        const changing = h.toner !== undefined && toner < 5;
        quick ||= changing;
        // 천천히 변하는 자국은 토너를 바른 다른 자리의 빠른 갱신에서 제외한다.
        if (!changing && h.next > now && (h.toner === undefined || h.toned)) continue;
        const c = contraction(age, toner);
        this.paint(h, c.radius, c.depth);
        h.next = now + 0.95;
        h.toned = toner >= 5;
        if (age >= 40 && !changing) this.aging.delete(h);
      }
      this.nextAge = now + (quick ? 0.09 : 0.48);
    }
    if (this.drops.length && now >= this.nextDrop) {
      this.nextDrop = now + 0.065;
      for (const d of this.drops) {
        if (d.full) continue;
        const t = now - d.born, grow = smooth(clamp(t / 2.6));
        this.blood(d.x, d.y, d.radius * (0.28 + 0.72 * grow), 0.48 + 0.52 * grow, 'bead');
        const length = d.radius >= 0.08 ? Math.floor(9 * clamp((t - 2.4) / 1.6)) : 0;
        while (d.trail < length) this.trail(d, ++d.trail);
        d.full = t >= 4;
      }
    }
  }
}
