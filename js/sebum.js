// 피지 압출: 모공에서 밀려 나오는 가변 두께 튜브(“피지 웜”) + 털
import * as THREE from 'three';

const RADIAL = 12;
const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const _t = new THREE.Vector3(), _n = new THREE.Vector3(), _b = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();

// 중심선 + 반지름 배열 → 양끝 캡이 있는 튜브 (uv.x: 0=뿌리, 1=끝)
export function buildTube(points, radii, us, { capRoot = false, capTip = true, radial = RADIAL } = {}, geometry) {
  const n = points.length;
  const rings = [];
  // 접선 + 평행 이동 프레임
  const T = [], Nn = [];
  for (let i = 0; i < n; i++) {
    const a = points[Math.max(0, i - 1)], b = points[Math.min(n - 1, i + 1)];
    const t = new THREE.Vector3().subVectors(b, a);
    if (t.lengthSq() < 1e-12) t.copy(i > 0 ? T[i - 1] : new THREE.Vector3(0, 0, 1));
    T.push(t.normalize());
  }
  {
    const t0 = T[0];
    const ref = Math.abs(t0.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    Nn.push(new THREE.Vector3().crossVectors(t0, ref).normalize());
    for (let i = 1; i < n; i++) {
      const prev = Nn[i - 1];
      const nn = prev.clone().addScaledVector(T[i], -prev.dot(T[i]));
      if (nn.lengthSq() < 1e-10) nn.copy(prev);
      Nn.push(nn.normalize());
    }
  }
  const CAP = 4;
  if (capRoot) {
    for (let k = CAP; k >= 1; k--) {
      const th = (k / CAP) * Math.PI * 0.5;
      rings.push({ c: _v.copy(points[0]).addScaledVector(T[0], -radii[0] * Math.sin(th)).clone(), r: radii[0] * Math.cos(th) + 1e-4, t: T[0], nn: Nn[0], u: us[0], bend: -Math.sin(th) });
    }
  }
  for (let i = 0; i < n; i++) rings.push({ c: points[i], r: radii[i], t: T[i], nn: Nn[i], u: us[i], bend: 0 });
  if (capTip) {
    const L = n - 1;
    for (let k = 1; k <= CAP; k++) {
      const th = (k / CAP) * Math.PI * 0.5;
      rings.push({ c: _v.copy(points[L]).addScaledVector(T[L], radii[L] * Math.sin(th)).clone(), r: radii[L] * Math.cos(th) + 1e-4, t: T[L], nn: Nn[L], u: us[L], bend: Math.sin(th) });
    }
  }
  const R = rings.length, V = radial + 1;
  const pos = new Float32Array(R * V * 3), nor = new Float32Array(R * V * 3), uv = new Float32Array(R * V * 2);
  for (let j = 0; j < R; j++) {
    const g = rings[j];
    _b.crossVectors(g.t, g.nn);
    const cb = Math.sqrt(Math.max(0, 1 - g.bend * g.bend));
    for (let k = 0; k <= radial; k++) {
      const a = (k / radial) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      _d.copy(g.nn).multiplyScalar(ca).addScaledVector(_b, sa);
      const o = (j * V + k);
      pos[o * 3] = g.c.x + _d.x * g.r; pos[o * 3 + 1] = g.c.y + _d.y * g.r; pos[o * 3 + 2] = g.c.z + _d.z * g.r;
      _n.copy(_d).multiplyScalar(cb).addScaledVector(g.t, g.bend).normalize();
      nor[o * 3] = _n.x; nor[o * 3 + 1] = _n.y; nor[o * 3 + 2] = _n.z;
      uv[o * 2] = g.u; uv[o * 2 + 1] = k / radial;
    }
  }
  const idx = [];
  for (let j = 0; j < R - 1; j++) {
    for (let k = 0; k < radial; k++) {
      const a = j * V + k, b = (j + 1) * V + k;
      // 바깥을 향하는 감기 순서(반시계). 반대로 두면 앞면이 컬링돼 안쪽 벽만 보임
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = geometry || new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeBoundingSphere();
  return geo;
}

function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return (s >>> 0) / 4294967296; };
}

export class Worm {
  /**
   * @param {object} o
   * o.surface, o.x, o.y (모공 위치), o.radius, o.angle (눕는 방향), o.material, o.hairMaterial
   */
  constructor(o) {
    this.surface = o.surface;
    this.x = o.x; this.y = o.y;
    this.r0 = o.radius;
    this.angle = o.angle;
    this.kind = o.kind;
    this.long = o.long;
    this.detail = o.detail || 1;
    const rand = rng(o.seed || 7);
    this.curl = (rand() - 0.5) * 1.4;
    if (this.long) this.curl = Math.sign(this.curl || 1) * (0.85 + Math.abs(this.curl));
    this.wig = 0.15 + rand() * 0.35;
    this.wf = 3 + rand() * 4;
    this.ph = rand() * 6.28;
    this.lumpSeed = rand() * 100;
    this.stiff = o.kind === 'pus' ? 0.06 : o.kind === 'white' ? 0.16 : 0.22; // 서 있는 길이
    this.L = 0;
    this.attached = true;
    this.settle = 0;      // 0→1 떨어진 뒤 눕기
    this.removing = 0;    // 닦여서 사라지는 중
    this.dead = false;
    this.lift = new THREE.Vector3();
    this.points = [];
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), o.material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.hair = null;
    if (o.hairMaterial) {
      this.hair = new THREE.Mesh(new THREE.BufferGeometry(), o.hairMaterial);
      this.hair.castShadow = true;
      this.hair.frustumCulled = false;
      this.hairLen = 0.45 + rand() * 0.3;
    }
    this.group = new THREE.Group();
    this.group.add(this.mesh);
    if (this.hair) this.group.add(this.hair);
  }

  radiusAt(s, L) {
    if (this.kind === 'hard') return this.r0 * (0.88 + 0.12 * Math.sin(Math.PI * s / L));
    let r = this.r0;
    r *= 0.78 + 0.22 * sstep(0, 0.05, s);                        // 모공에 조여진 뿌리
    r *= 0.42 + 0.58 * sstep(0, Math.min(0.14, L * 0.45 + 1e-3), L - s); // 둥근 끝
    r *= 1 + 0.05 * Math.sin(s * 23 + this.lumpSeed) + 0.03 * Math.sin(s * 47 + this.lumpSeed * 1.7);
    if (this.kind === 'pus') r *= 1 + 0.35 * sstep(0.0, 0.12, s) * (1 - sstep(0.12, 0.35, s));
    return r;
  }

  computePath() {
    const S = this.surface;
    const L = Math.max(this.L, 0.012);
    const ds = 0.02 * this.detail;
    const count = Math.max(3, Math.ceil(L / ds) + 1);
    const step = L / (count - 1);
    const pts = [], radii = [], us = [];
    if (this.held) {
      const { tip, dir } = this.held;
      for (let i = 0; i < count; i++) {
        pts.push(tip.clone().addScaledVector(dir, i * step - L));
        radii.push(this.radiusAt(i * step, L));
        us.push(i / (count - 1));
      }
      this.points = pts;
      return { pts, radii, us };
    }
    const n = S.normalAt(this.x, this.y);
    const pos = new THREE.Vector3(this.x, this.y, S.heightAt(this.x, this.y));
    const dir = new THREE.Vector3(), lay = new THREE.Vector3(), prev = new THREE.Vector3();
    const hard = this.kind === 'hard', r0 = this.r0;
    const lb = Math.max(0.12, this.stiff, r0 * 3.8);
    const rest = sstep(0, 1, this.settle);
    pos.addScaledVector(n, this.attached ? -Math.min(0.03, 0.4 * r0) : r0 * (0.78 + 0.15 * rest));
    if (hard) pos.z += 0.18 * Math.sin(Math.PI * this.settle);
    // 한 단면의 안쪽 반지름보다 작은 곡률로 꺾이면 링끼리 교차한다.
    // 현재 단면을 강제로 위로 옮기지 않고 다음 진행 방향을 제한한다.
    const maxTurn = Math.min(0.39, 0.44 * step / r0);
    const slopeSpan = Math.max(S.cell, r0 * 1.5);
    for (let i = 0; i < count; i++) {
      const s = i * step;
      const r = this.radiusAt(s, L);
      pts.push(pos.clone()); radii.push(r); us.push(s / L);
      const tLay = hard ? rest : rest + (1 - rest) * sstep(0, lb, s);
      const phi = this.angle + this.curl * s + this.wig * Math.sin(s * this.wf + this.ph) * sstep(0.2, 0.8, s);
      lay.set(Math.cos(hard ? this.angle : phi), Math.sin(hard ? this.angle : phi), 0);
      const x = pos.x + slopeSpan * lay.x, y = pos.y + slopeSpan * lay.y;
      const slope = (S.heightAt(x, y) - S.heightAt(pos.x - slopeSpan * lay.x, pos.y - slopeSpan * lay.y)) / (2 * slopeSpan);
      const drop = (S.heightAt(x, y) + r * 0.89 - pos.z) / slopeSpan;
      lay.z = hard ? -lay.dot(n) / n.z : slope + Math.max(-0.68, Math.min(0.72, drop - slope)) * tLay;
      lay.normalize();
      const angle = tLay * Math.PI / 2;
      dir.copy(n).multiplyScalar(Math.cos(angle)).addScaledVector(lay, Math.sin(angle)).normalize();
      if (i) {
        const change = Math.sqrt(Math.max(0, 2 - 2 * dir.dot(prev)));
        if (change > maxTurn) dir.lerp(prev, 1 - maxTurn / change).normalize();
      }
      prev.copy(dir);
      pos.addScaledVector(dir, step);
    }
    this.points = pts;
    return { pts, radii, us };
  }

  rebuild() {
    const { pts, radii, us } = this.computePath();
    const old = this.mesh.geometry;
    this.mesh.geometry = buildTube(pts, radii, us, { capRoot: !this.attached || !!this.held, capTip: true,
      radial: this.kind === 'hard' ? 6 : this.detail > 1 ? 8 : RADIAL });
    old.dispose();
    if (this.hair) this.rebuildHair(pts);
  }

  rebuildHair(pts) {
    // 피지 중심을 따라 박혀 있다가 끝에서 삐져나온 털
    const hp = [];
    const root = pts[0].clone();
    root.addScaledVector(_v.subVectors(pts[1], pts[0]).normalize(), -0.012);
    hp.push(root);
    for (let i = 0; i < pts.length; i += 2) hp.push(pts[i].clone());
    const last = pts[pts.length - 1], prev = pts[Math.max(0, pts.length - 3)];
    const dir = new THREE.Vector3().subVectors(last, prev);
    if (dir.lengthSq() < 1e-8) dir.set(Math.cos(this.angle), Math.sin(this.angle), 0.4);
    dir.normalize();
    const side = new THREE.Vector3(-dir.y, dir.x, 0);
    const p = last.clone();
    const ext = this.hairLen;
    for (let k = 1; k <= 10; k++) {
      p.addScaledVector(dir, ext / 10).addScaledVector(side, 0.012 * k * 0.3);
      const zmin = this.surface.heightAt(p.x, p.y) + 0.008;
      if (p.z < zmin) p.z = zmin;
      hp.push(p.clone());
    }
    const radii = hp.map((_, i) => 0.0075 * (1 - 0.6 * (i / hp.length)));
    const us = hp.map((_, i) => i / (hp.length - 1));
    const old = this.hair.geometry;
    this.hair.geometry = buildTube(hp, radii, us, { capRoot: false, capTip: true, radial: 5 });
    old.dispose();
  }

  grow(dL) { this.L += dL; }

  detach() {
    this.attached = false;
    this.settle = 0;
  }

  // 닦을 때 근처인지
  near(x, y, r) {
    const r2 = r * r;
    for (let i = 0; i < this.points.length; i += 3) {
      const p = this.points[i];
      const dx = p.x - x, dy = p.y - y;
      if (dx * dx + dy * dy < r2) return true;
    }
    return false;
  }

  wipe(dirX, dirY) {
    if (this.removing) return false;
    this.removing = 0.0001;
    this.lift.set(dirX * 1.2, dirY * 1.2, 0.6);
    return true;
  }

  update(dt) {
    if (!this.attached && this.settle < 1 && !this.removing) {
      this.settle = Math.min(1, this.settle + dt * 3.2);
      this.rebuild();
    }
    if (this.removing) {
      this.removing += dt * 3.5;
      const k = Math.min(1, this.removing);
      const s = Math.max(0.001, 1 - k);
      this.group.position.copy(this.lift).multiplyScalar(k);
      this.group.scale.setScalar(1);
      this.mesh.scale.setScalar(1);
      // 중심 기준 축소
      const c = this.points[Math.floor(this.points.length / 2)] || new THREE.Vector3(this.x, this.y, 0);
      this.group.position.add(_v.copy(c).multiplyScalar(1 - s));
      this.group.scale.setScalar(s);
      if (k >= 1) this.dead = true;
    }
  }

  lengthMM() { return this.L * 9; }

  dispose() {
    this.mesh.geometry.dispose();
    if (this.hair) this.hair.geometry.dispose();
  }
}

// 짜기 전, 모공에서 살짝 삐져나온 털
export function makeHairStub(surface, x, y, angle, material) {
  const n = surface.normalAt(x, y);
  const pts = [];
  const p = new THREE.Vector3(x, y, surface.heightAt(x, y) - 0.05);
  const dir = new THREE.Vector3(Math.cos(angle), Math.sin(angle), 0).multiplyScalar(0.75).add(n.clone().multiplyScalar(0.65)).normalize();
  for (let k = 0; k <= 9; k++) {
    pts.push(p.clone());
    p.addScaledVector(dir, 0.035);
    dir.z -= 0.035; dir.normalize();
    const zmin = surface.heightAt(p.x, p.y) + 0.008;
    if (p.z < zmin) p.z = zmin;
  }
  const radii = pts.map((_, i) => 0.0075 * (1 - 0.5 * i / pts.length));
  const us = pts.map((_, i) => i / (pts.length - 1));
  const m = new THREE.Mesh(buildTube(pts, radii, us, { radial: 5 }), material);
  m.tip = pts[pts.length - 1];
  m.castShadow = true;
  return m;
}
