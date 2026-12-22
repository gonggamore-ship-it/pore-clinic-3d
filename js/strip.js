// 팩의 재단선·접착 영역·피지의 부착점은 모두 같은 격자를 사용한다.
import * as THREE from 'three';
import { AttachedPieces } from './microRenderer.js';
import { availableLength } from './spatula.js';

const NX = 128, NY = 60, STRIDE = NX + 1;
const clamp = v => Math.max(0, Math.min(1, v));
const ease = v => { const k = clamp(v); return k * k * (3 - 2 * k); };
const TURN = 2.06, RAD = 0.21;
const offset = 0.026;

function fabricTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 384;
  const g = c.getContext('2d');
  g.fillStyle = '#f2f1ec';
  g.fillRect(0, 0, 384, 384);
  let seed = 51;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 14500; i++) {
    const x = rand() * 384, y = rand() * 384;
    g.strokeStyle = i % 3 ? 'rgba(255,255,255,.5)' : 'rgba(112,110,101,.24)';
    g.lineWidth = 0.4 + rand();
    g.beginPath(); g.moveTo(x, y);
    g.lineTo(x + rand() * 13 - 6.5, y + rand() * 9 - 4.5);
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

// 등에서는 눌러 둔 점을 포함하도록 중심만 옮겨 두 수건과 팔 사이에 붙인다.
export function backStripShape(back, point) {
  const half = 2.65, h = 1.64;
  const y = Math.min(2.32, Math.max(-7.54, point.y));
  const edge = Math.min(back.width(y - h), back.width(y + h)) * 0.79 - half;
  const x = Math.max(-edge, Math.min(edge, point.x));
  const top = Array(NX + 1).fill(y + h), bottom = Array(NX + 1).fill(y - h);
  if (Math.abs(point.x - x) > half || Math.abs(point.y - y) > h) return null;
  return { x, y, half, h, top, bottom };
}

export function stripShape(P, x, y) {
  const half = P.alarW * P.alarFlare + 0.41 * P.noseW;
  const h = 0.64 + 0.216 * P.noseH;
  const bottom = [], top = [];
  for (let i = 0; i <= NX; i++) {
    const a = Math.abs(2 * i / NX - 1);
    const arch = 1 - ease((a - 0.13) / 0.62);
    const round = 1 - Math.sqrt(1 - clamp((a - 0.845) / 0.155) ** 2);
    // 얼굴의 콧구멍 보호 띠(yTip - 0.214)보다 항상 위에 둔다.
    const lo = Math.max(y - h, P.yTip - 0.205) + 0.126 * arch;
    const hi = y + h * (0.63 + 0.37 * arch + 0.064 * Math.sin(a * Math.PI));
    bottom.push(lo + (hi - lo) * 0.37 * round);
    top.push(hi - (hi - lo) * 0.37 * round);
  }
  return { x, y, half, h, top, bottom };
}

// 격자 삼각형 안에서의 무게중심 좌표. 팩이 말려도 같은 섬유에 붙어 있게 한다.
export function attachment(shape, x, y) {
  const u = ((x - shape.x) / shape.half + 1) * NX / 2;
  if (u < 0 || u > NX) return null;
  const i = Math.min(NX - 1, Math.floor(u)), s = u - i;
  const lo = shape.bottom[i] * (1 - s) + shape.bottom[i + 1] * s;
  const hi = shape.top[i] * (1 - s) + shape.top[i + 1] * s;
  if (y < lo || y > hi) return null;
  const v = (y - lo) / (hi - lo) * NY, j = Math.min(NY - 1, Math.floor(v));
  const a = i + j * STRIDE, left = shape.top[i] - shape.bottom[i];
  const right = shape.top[i + 1] - shape.bottom[i + 1];
  const dy = (v - j) * (hi - lo);
  if (dy <= left * (1 - s)) return { a, b: a + 1, c: a + STRIDE, s, t: dy / left };
  return { a: a + STRIDE + 1, b: a + STRIDE, c: a + 1, s: 1 - s, t: (hi - lo - dy) / right };
}

export function pullLength(m, dry, heat, speed, random = Math.random) {
  const len = availableLength(m);
  const fast = clamp((speed - 1.55) / 3.3);
  const adhesion = dry >= 1 ? 1 : 0.009 + 0.06 * dry ** 4;
  const grip = 0.66 + heat * 0.24 + 0.15 * clamp(len / 0.35) - 0.58 * m.resist;
  if (random() >= adhesion * grip * (1 - 0.39 * fast)) return 0;
  const brittle = 0.012 + 0.085 * m.resist + 0.095 * (1 - heat) + 0.84 * fast;
  if (len < 0.065 || random() >= brittle) return len;
  return Math.max(m.continuation?.chunk || 0, len * (0.52 + 0.23 * random()));
}

const va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
const normal = new THREE.Vector3(), anchor = new THREE.Vector3();

export class PoreStrip {
  constructor(scene, surface, P, point, shape = null) {
    this.surface = surface;
    this.shape = shape || stripShape(P, point.x, point.y);
    const { x: cx, y: cy } = this.shape;
    this.group = new THREE.Group();
    this.group.position.set(cx, cy, surface.heightAt(cx, cy));
    scene.add(this.group);
    this.geo = new THREE.BufferGeometry();
    const count = STRIDE * (NY + 1);
    const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3);
    this.geo.setAttribute('position', pos.setUsage(THREE.DynamicDrawUsage));
    const uv = new THREE.BufferAttribute(new Float32Array(count * 2), 2);
    this.geo.setAttribute('uv', uv);
    this.rest = new Float32Array(count * 3);
    const idx = [];
    for (let j = 0; j <= NY; j++) for (let i = 0; i <= NX; i++) {
      const a = i + j * STRIDE, t = j / NY;
      const x = (2 * i / NX - 1) * this.shape.half;
      const y = this.shape.bottom[i] * (1 - t) + this.shape.top[i] * t - cy;
      const edge = 1 - ease(Math.min(i, NX - i, j, NY - j) / 6);
      this.rest[3 * a] = x;
      this.rest[3 * a + 1] = y;
      this.rest[3 * a + 2] = edge * (0.012 + 0.009 * Math.sin(35 * x + 33 * y) + 0.003 * Math.cos(y * 61));
      uv.setXY(a, x * 0.93, y * 0.93);
      if (i < NX && j < NY) idx.push(a, a + 1, a + STRIDE, a + STRIDE + 1, a + STRIDE, a + 1);
    }
    this.geo.setIndex(idx);
    this.texture = fabricTexture();
    this.mat = new THREE.MeshStandardMaterial({ map: this.texture, bumpMap: this.texture, bumpScale: 0.03,
      side: THREE.DoubleSide, transparent: true, forceSinglePass: true, opacity: 0.81, roughness: 0.64, color: 0xc6c1b8 });
    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.group.add(this.mesh);
    this.state = 'drop';
    this.dry = this.time = this.progress = this.longest = 0;
    this.pieces = [];
    this.drape();
  }

  contains(p) {
    return !!attachment(this.shape, p.x, p.y);
  }

  covers(p) {
    return this.contains(p) && (!this.progress || this.project(p) >= this.line);
  }

  project(p) {
    return (p.x - this.shape.x) * this.dx + (p.y - this.shape.y) * this.dy;
  }

  // 붙어 있는 면은 높이맵을 따라가고 자유단은 원호에 이어진 접선으로 들어 올린다.
  drape() {
    const { x: cx, y: cy, h } = this.shape, cz = this.group.position.z;
    const pos = this.geo.attributes.position;
    for (let k = 0, i = 0; i < pos.count; i++, k += 3) {
      let x = this.rest[k], y = this.rest[k + 1];
      const wrinkle = this.rest[k + 2] * this.dry;
      let z = this.surface.heightAt(cx + x, cy + y);
      if (this.state === 'drop') {
        const delay = clamp((1 - y / h) * 0.5) * 0.46;
        z += 1.18 * (1 - ease((this.time / 0.72 - delay) / 0.54));
      } else if (this.progress > 0) {
        const d = this.line - (x * this.dx + y * this.dy);
        if (d > 0) {
          const angle = Math.min(TURN, d / RAD), free = d - angle * RAD;
          const shift = d - RAD * Math.sin(angle) - free * Math.cos(angle);
          const lift = RAD * (1 - Math.cos(angle)) + free * Math.sin(angle);
          const fold = this.surface.heightAt(cx + x + d * this.dx, cy + y + d * this.dy);
          x += shift * this.dx; y += shift * this.dy;
          const under = this.surface.heightAt(cx + x, cy + y);
          // 콧등을 넘어갈 때 반대쪽 피부가 천을 뚫지 않게 한다.
          z = Math.max(under, under + (fold - under) * ease(d / 0.47) + lift);
        }
      }
      pos.setXYZ(i, x, y, z - cz + offset + wrinkle);
    }
    this.refresh();
  }

  refresh() {
    const pos = this.geo.attributes.position;
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
    this.geo.boundingSphere = null;
    if (!this.spikes) return;
    const shown = Math.min(this.samples.length, this.limit);
    for (let i = 0; i < shown; i++) {
      const p = this.samples[i];
      va.fromBufferAttribute(pos, p.a);
      vb.fromBufferAttribute(pos, p.b).sub(va);
      vc.fromBufferAttribute(pos, p.c).sub(va);
      anchor.copy(va).addScaledVector(vb, p.s).addScaledVector(vc, p.t);
      normal.crossVectors(vc, vb).normalize();
      const length = this.state === 'peel' ? Math.min(p.len, 0.015 + (this.line - p.at) * 0.88) : p.len;
      this.spikes.write(i, p, anchor, normal, length);
    }
    this.spikes.flush(shown);
  }

  update(dt, heat, deformed) {
    if (this.state === 'drop') {
      this.time += dt;
      if (this.time >= 0.72) this.state = 'dry';
    } else if (this.state === 'dry') {
      this.dry = Math.min(1, this.dry + dt * (1 + 0.27 * heat) / 12);
      this.mat.opacity = 0.81 + this.dry * 0.19;
      this.mat.roughness = 0.64 + 0.34 * this.dry;
      // 마른 부직포도 순백(1.0)이면 조명에 하얗게 날아가 종이를 오려 붙인 것처럼 보인다
      this.mat.color.setRGB(0.56 + 0.24 * this.dry, 0.54 + 0.25 * this.dry, 0.5 + 0.26 * this.dry);
      if (this.dry === 1) {
        this.mat.transparent = false;
        this.mat.needsUpdate = true;
        this.state = 'ready';
      }
    } else if (!this.changed && !deformed && !this.wasDeformed) return;
    this.drape();
    this.changed = false;
    this.wasDeformed = deformed;
  }

  startPeel(dx, dy, ctx) {
    this.state = 'peel';
    this.dx = dx; this.dy = dy;
    this.min = Infinity; this.max = -Infinity;
    for (let i = 0; i < this.rest.length; i += 3) {
      const d = this.rest[i] * dx + this.rest[i + 1] * dy;
      this.min = Math.min(this.min, d);
      this.max = Math.max(this.max, d);
    }
    this.line = this.min;
    this.targets = [];
    const add = m => {
      if (m.state === 'done' || !['micro', 'filament', 'blackhead'].includes(m.type)) return;
      const site = attachment(this.shape, m.x, m.y);
      if (site) this.targets.push({ ...site, m, at: this.project(m) });
    };
    const { x, y, h, half } = this.shape;
    ctx.field.nearby(x, y, Math.hypot(half, h * 1.1), add);
    ctx.lesions.forEach(add);
    this.targets.sort((a, b) => b.at - a.at);
    this.limit = ctx.renderer.limit;
    this.samples = [];
    this.spikes = new AttachedPieces(this.group, Math.max(1, Math.min(this.limit, this.targets.length)));
  }

  peel(distance, speed, ctx) {
    if (distance <= 0 || this.progress === 1) return;
    this.progress = clamp(this.progress + distance / ((this.max - this.min) * 0.43));
    this.line = this.min + this.progress * (this.max - this.min);
    const fast = clamp((speed - 1.55) / 3.3);
    let count = 0;
    while (this.targets.length && this.targets[this.targets.length - 1].at <= this.line + 1e-6) {
      const target = this.targets.pop(), { m } = target;
      if (m.state === 'done') continue;
      if (fast > 0) ctx.irritate(m, fast);
      const len = pullLength(m, this.dry, ctx.heat, speed, ctx.random);
      if (!len) continue;
      const piece = { ...target, len, dark: Math.max(0.62, m.dark), r: m.r };
      const total = this.pieces.push(piece);
      // 상한을 넘겨도 박리 시작 쪽에만 몰리지 않게 대표 조각을 바꾼다.
      const slot = total <= this.limit ? total - 1 : Math.floor((total * 0.61803398875 % 1) * total);
      if (slot < this.limit) this.samples[slot] = piece;
      this.longest = Math.max(this.longest, len);
      ctx.collect(m, len, 'strip');
      count++;
    }
    ctx.sound.micro(count, count);
    this.changed = true;
  }

  // 완전히 떼었을 때의 말린 형태에서 시작해 카메라 앞에서 펴고 뒤집는다.
  turnOver() {
    this.drape();
    this.state = 'turn';
    this.time = 0;
    this.entry = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-this.dy, this.dx, 0), TURN);
    const inv = this.entry.clone().invert(), pos = this.geo.attributes.position;
    this.curled = new Float32Array(pos.array.length);
    for (let i = 0; i < pos.count; i++) va.fromBufferAttribute(pos, i).applyQuaternion(inv).toArray(this.curled, 3 * i);
    this.from = this.group.position.clone();
    this.center = new THREE.Vector3(this.shape.x, this.shape.y, this.surface.zTop + 1.6);
    this.midY = (Math.max(...this.shape.top) + Math.min(...this.shape.bottom)) / 2 - this.shape.y;
    this.yaw = Math.PI - 0.19;
    this.pitch = 0.43;
    this.zoom = 1;
  }

  inspect(dt) {
    this.time += dt;
    const k = ease(this.time / 0.86);
    if (this.state === 'turn') {
      this.group.position.copy(this.from).lerp(this.center, k);
      const pos = this.geo.attributes.position.array;
      for (let i = 0; i < pos.length; i++) {
        const flat = this.rest[i] - (i % 3 === 1 ? this.midY : 0);
        pos[i] = this.curled[i] + (flat - this.curled[i]) * k;
      }
      this.refresh();
      if (k === 1) this.state = 'back';
    }
    this.group.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
    if (k < 1) this.group.quaternion.slerpQuaternions(this.entry, this.group.quaternion.clone(), k);
    return k;
  }

  dispose() {
    this.group.removeFromParent();
    this.spikes?.dispose();
    this.geo.dispose();
    this.mat.dispose();
    this.texture.dispose();
  }
}
