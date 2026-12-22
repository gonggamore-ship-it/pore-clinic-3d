import { regionAt, zoneNames } from './regions.js';

// 동적 마스크의 UV 좌표와 같은 방향. 피부를 새로 그릴 때만 판 기록을 비운다.
const clamp = v => Math.max(0, Math.min(1, v));
export const TONER_RADIUS = 0.88, COLD_RADIUS = 0.82;
const COLD_SECONDS = 8, REFILL = 3;

export class Care {
  constructor(size, lesion, mark) {
    this.size = size;
    this.bytes = lesion;
    this.mark = mark;
    this.glow = new Uint8Array(size * size);
    this.reset();
  }

  reset() {
    this.sites = new Map();
    this.trace = null;
    this.jobs = new Map();
    this.wounds = [];
    this.toned = this.redAdded = this.redRemoved = 0;
    this.fractions = new Map();
    this.charge = 1;
    this.refill = 0;
    this.glow.fill(0);
    this.revision = 0;
  }

  get coverage() { return this.sites.size ? this.toned / this.sites.size : 0; }
  get calm() { return this.redAdded ? clamp(this.redRemoved / this.redAdded) : 0; }

  // 물기가 마른 뒤에도 남는 도포 범위. 첫 사용 때만 텍셀당 한 비트를 잡는다.
  coat(p) {
    this.trace ??= new Uint8Array(Math.ceil(this.size * this.size / 8));
    this.trace[p >> 3] |= 1 << (p & 7);
  }

  coated(p) { return !!(this.trace?.[p >> 3] & (1 << (p & 7))); }

  // 바늘로 연 자리를 다시 짜면 이전 토너의 남은 시간이 새 구멍을 닫지 않는다.
  opened(m, u, v, radius) {
    if (this.sites.get(m)?.treated) this.toned--;
    this.jobs.delete(m);
    if (this.trace) this.disk(u, v, radius, p => { this.trace[p >> 3] &= ~(1 << (p & 7)); });
    this.sites.set(m, { u, v, radius, treated: false });
  }

  wound(x, y) { this.wounds.push({ x, y }); }

  disinfect(x, y) {
    this.wounds = this.wounds.filter(w => Math.hypot(w.x - x, w.y - y) > 0.55);
  }

  stings(x, y) {
    return this.wounds.some(w => Math.hypot(w.x - x, w.y - y) <= TONER_RADIUS);
  }

  disk(u, v, radius, visit) {
    const n = this.size, cx = u * n - 0.5, cy = v * n - 0.5, r = radius * n;
    const right = Math.min(n - 1, Math.floor(cx + r)), top = Math.min(n - 1, Math.floor(cy + r));
    const left = Math.max(0, Math.ceil(cx - r));
    for (let y = Math.max(0, Math.ceil(cy - r)); y <= top; y++) {
      const yy = (y - cy) ** 2;
      for (let x = left; x <= right; x++) {
        const d2 = (x - cx) ** 2 + yy;
        if (d2 < r * r) visit(y * n + x, d2 / (r * r), x, y);
      }
    }
  }

  // 단 한 번, 바르기 직전의 바이트를 기준으로 보간한다. 겹친 붓질은 물기만 갱신.
  toner(m, stainRadius, protectedDisks) {
    const site = this.sites.get(m);
    if (!site || site.treated) return;
    site.treated = true;
    this.toned++;
    const { u, v, radius } = site, samples = [], b = this.bytes;
    // 빈 모공의 깊이와 폭은 PoreEffects가 함께 보간한다. 두 보간기가 같은 바이트를 쓰지 않는다.
    if (!site.hole) this.disk(u, v, radius, p => {
      if (b[4 * p + 3]) samples.push(p, b[4 * p + 3]);
    });
    if (samples.length) this.jobs.set(m, { samples, elapsed: 0 });
    if (m.state !== 'done') return;
    // 이웃의 아직 남은 마개에 속하는 텍셀은 경계의 옅은 번짐까지 보호.
    this.disk(u, v, stainRadius, (p, d, x, y) => {
      const i = 4 * p + 2;
      if (!b[i] || !this.coated(p) || protectedDisks.some(a => (x - a.x) ** 2 + (y - a.y) ** 2 < a.r ** 2)) return;
      b[i] = Math.round(b[i] * 0.68);
      this.mark(0, x, y);
    });
  }

  advance(dt) {
    if (this.refill > 0) {
      this.refill = Math.max(0, this.refill - dt);
      if (this.refill < 1e-8) { this.refill = 0; this.charge = 1; }
    }
    for (const [m, job] of this.jobs) {
      job.elapsed += dt;
      const t = job.elapsed >= 5 - 1e-8 ? 1 : job.elapsed / 5;
      const scale = 1 - 0.7 * (t * t * (3 - 2 * t));
      const a = job.samples;
      for (let j = 0; j < a.length; j += 2) {
        const p = a[j], i = p * 4 + 3, byte = Math.round(a[j + 1] * scale);
        if (this.bytes[i] === byte) continue;
        this.bytes[i] = byte;
        this.mark(0, p % this.size, Math.floor(p / this.size));
      }
      if (t >= 1) this.jobs.delete(m);
    }
  }

  // 붉은 텍셀이 있는 32×32칸만 나머지(1/256 바이트)를 저장한다.
  // 60Hz에서 작은 자국의 감소량이 매번 반올림되어 멈추는 것을 막는다.
  cold(u, v, radius, dt) {
    const power = this.refill ? 0.12 : 0.7 + 0.3 * this.charge;
    let warm = false;
    if (!this.refill) {
      this.charge = Math.max(0, this.charge - dt / COLD_SECONDS);
      if (this.charge < 1e-8) {
        this.charge = 0;
        this.refill = REFILL;
        warm = true;
      }
    }
    const rate = 0.9 * power * dt;
    this.disk(u, v, radius, (p, d, x, y) => {
      const i = 4 * p, red = this.bytes[i];
      if (!red) return;
      const key = (y >> 5) * Math.ceil(this.size / 32) + (x >> 5);
      let tile = this.fractions.get(key);
      if (!tile) this.fractions.set(key, tile = new Uint8Array(1024));
      const j = (y & 31) * 32 + (x & 31);
      const fade = rate * Math.min(1, (1 - d) * 2);
      const loss = tile[j] + Math.round(Math.max(2, red) * (1 - Math.exp(-fade)) * 256);
      const delta = Math.min(red, loss >> 8);
      tile[j] = delta === red ? 0 : loss & 255;
      if (!delta) return;
      this.bytes[i] -= delta;
      this.redRemoved += delta;
      this.mark(0, x, y);
    });
    return warm;
  }

  // 갈색·고름·점과 독립된 R8이다. 위치 목록은 확인등을 켤 때와 대상 변경 때만 재작성.
  illuminate(spots) {
    this.glow.fill(0);
    for (const { u, v, radius, strength } of spots) {
      this.disk(u, v, radius, (p, d) => {
        this.glow[p] = Math.max(this.glow[p], Math.round(255 * strength * (1 - d) ** 2));
      });
    }
    // 밀집한 자리에서는 이웃 마개의 빛이나 닦을 조각의 후광이 빈 모공까지 번질 수 있다.
    for (const { hole, u, v, radius } of this.sites.values()) if (hole) {
      this.disk(u, v, radius, p => { this.glow[p] = 0; });
      this.glow[Math.floor(v * this.size) * this.size + Math.floor(u * this.size)] = 0;
    }
    this.revision++;
  }
}

export function zoneOf(face, m) {
  return zoneNames(face)[regionAt(face, m.x, m.y)];
}

export function looseCount(s) {
  return Math.max(0, s.worms - s.wiped - s.stripPieces - s.vacuumPieces);
}

export function careScore(s, openCount, coverage, calm) {
  const extracted = s.total ? clamp(s.done / (s.total * 0.7)) : 0;
  const toWipe = s.worms - s.stripPieces - s.vacuumPieces;
  const wipeRatio = toWipe ? clamp(s.wiped / toWipe) : s.stripPieces + s.vacuumPieces ? 1 : 0;
  const disRatio = openCount ? clamp(s.disinfected / openCount) : 0;
  const penalty = Math.min(20, s.irritation * 0.8);
  const refund = penalty * 0.4 * calm;
  const points = 55 * extracted + 15 * wipeRatio + 8 * disRatio + 6 * (coverage + calm)
    + Math.min(10, s.longest / 2.5) - penalty + refund;
  const total = Math.round(100 * clamp(points / 100));
  let grade = 'C', msg = '다음엔 스팀을 충분히! 조금 더 꼼꼼하게 해 볼까요?';
  if (total >= 86) { grade = 'S'; msg = '전설의 손길. 손님이 단골이 되었습니다.'; }
  else if (total >= 75) { grade = 'A'; msg = '모공이 숨을 쉬네요! 아주 깔끔합니다.'; }
  else if (total >= 55) { grade = 'B'; msg = '좋아요. 닦기와 소독까지 챙기면 완벽!'; }
  const careMsg = !coverage && !calm ? '마무리 관리까지 하면 더 완벽!' :
    coverage < 0.7 ? '뺀 자리엔 토너를 톡톡 발라 주세요.' :
    calm < 0.7 ? '붉은 곳은 차가운 솜으로 조금 더 꾹!' : '토너에 진정까지, 촉촉하고 편안해요!';
  return { total, grade, msg, careMsg, wipeRatio, disRatio, penalty, refund,
    coverage, calm, left: s.total - s.done, loose: looseCount(s) };
}
