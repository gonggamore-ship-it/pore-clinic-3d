import * as THREE from 'three';
import { AttachedPieces } from './microRenderer.js';
import { bladeFrame, availableLength } from './spatula.js';
import { riseRate } from './micro.js';
import { longBreak, workSpecial, canRelease } from './special.js';

export const NOZZLES = [0.18, 0.28, 0.42];
const POWER = [0.62, 0.87, 1.17];
const clamp = x => Math.max(0, Math.min(1, x));
const CAP = 200, FLIGHTS = 64;
const TAU = 2 * Math.PI;

export function startVacuum({ x, y }, nozzle, power) {
  return { tool: 'vacuum', x, y, tx: x, ty: y, nozzle, power, r: NOZZLES[nozzle],
    pressure: 0, speed: 0, seal: 0, dwell: 0, red: 0, contacts: new Map(), cut: new Set() };
}

function release(m, tube, ctx) {
  tube.cup = null;
  if (m === tube) ctx.renderer.pause(m);
  else {
    tube.batch?.remove(tube);
    if (m.continuation) {
      const c = m.continuation, delta = Math.max(0, tube.extracted - c.chunk);
      c.chunk += delta;
      c.maxChunk = Math.max(c.maxChunk, c.chunk);
      m.remaining = Math.max(0, m.remaining - delta);
      m.extracted += delta;
      c.worm.grow(delta);
      c.worm.rebuild();
      c.worm.group.visible = true;
    }
    else if (tube.extracted > 0.008) {
      m.remnant = tube;
      tube.state = 'paused';
      ctx.renderer.put(tube, false);
    }
  }
}

export function stopVacuum(pr, ctx) {
  for (const [m, tube] of pr.contacts) release(m, tube, ctx);
  pr.contacts.clear();
  ctx.sound.motor(false);
}

function ring(pr, ctx, frame, dt) {
  const { x, y, r, pressure, seal, power, nozzle } = pr;
  const force = (0.55 + 0.41 * power) * (0.72 + 0.3 * nozzle);
  const dose = dt * force * clamp((pr.dwell * force - 0.72) / 1.24);
  pr.red += dose;
  const mark = pr.red >= 0.13 ? pr.red : 0;
  if (mark) pr.red = 0;
  const dents = [{ x, y, r: r * 0.46, h: (0.055 + 0.074 * pressure) * pressure * seal }];
  for (let j = 0; j < 18; j++) {
    const dx = Math.cos(j * TAU / 18) * r, dy = Math.sin(j * TAU / 18) * r;
    const a = x + frame.w.x * dx + frame.f.x * dy, b = y + frame.w.y * dx + frame.f.y * dy;
    const rim = Math.max(0.042, r * 0.185);
    dents.push({ x: a, y: b, r: rim, h: -0.017 * pressure });
    if (mark) ctx.mark(a, b, rim * 1.85, mark);
  }
  return dents;
}

export function advanceVacuum(pr, dt, ctx) {
  const { tx: x, ty: y, r, power, nozzle } = pr;
  const frame = bladeFrame(ctx.surface, x, y, Math.PI / 2);
  const { w, f, n } = frame;
  const dx = x - pr.x, dy = y - pr.y;
  const distance = Math.hypot(dx, dy, (dx * n.x + dy * n.y) / n.z);
  const speed = Math.min(12, distance / Math.max(dt, 0.001));
  pr.speed += (speed - pr.speed) * (1 - Math.exp(-dt * 23));
  pr.x = x; pr.y = y;
  const blocked = pr.offSkin || ctx.covered(pr);
  const flow = blocked ? 0 : 1 / (1 + (pr.speed / 1.38) ** 3.5);
  pr.seal = blocked ? 0 : clamp(pr.seal + dt * 4.4 * flow - distance * 0.47 / r);
  pr.dwell = blocked ? 0 : Math.max(0, pr.dwell * Math.exp(-distance * 3 / r) + dt);
  pr.pressure = POWER[power] * (0.42 + 0.58 * pr.seal) * flow;
  ctx.sound.motor(true, power, pr.seal);

  let pops = 0;
  const cap = new THREE.Vector3(x, y, ctx.surface.baseHeightAt(x, y)).addScaledVector(n, 0.4);
  // 같은 자리에서 모터가 돌기만 해서는 두 번째 접촉이 되지 않는다.
  if (pr.touched) for (const m of pr.touched) {
    if (Math.hypot(m.x - x, m.y - y) > r + 0.035) pr.touched.delete(m);
  }
  const touch = m => {
    if (m.state === 'done' || pr.cut.has(m) || m.type === 'hairy' || !canRelease(m, ctx.heat) || ctx.covered(m)) return;
    const dx = m.x - x, dy = m.y - y;
    const a = (dx * f.y - dy * f.x) / n.z, b = (dy * w.x - dx * w.y) / n.z;
    const d = Math.hypot(a, b) / r;
    if (d > 1 || pr.pressure < 0.1) return;
    if (m.special && !workSpecial(m, pr, dt, ctx)) return;
    if (m.exposeWait > 0) { m.exposeWait -= dt; return; }
    const micro = m.type === 'micro', total = availableLength(m);
    const rate = riseRate(m, pr.pressure, ctx.heat, d) * (0.86 + 0.16 * nozzle)
      * (micro ? 1.6 : 2.15) / (0.78 + 6 * m.r);
    let tube = pr.contacts.get(m);
    if (!tube && !rate && m.type !== 'hard') return;
    if (!tube) {
      if (m.needle && !m.opened) ctx.open(m);
      if (m.continuation) m.continuation.worm.group.visible = false;
      if (m.remnant?.batch) m.remnant.batch.remove(m.remnant);
      tube = micro ? m : { x: m.x, y: m.y, r: m.r, angle: m.angle, curl: 0, settle: 0,
        dark: m.dark || 0.18, extracted: m.continuation?.chunk || m.remnant?.extracted || 0 };
      tube.state = 'rising';
      ctx.renderer.put(tube, true);
      pr.contacts.set(m, tube);
    }
    tube.inCup = true;
    tube.cup = cap;
    const len = longBreak(m, pr.tool, power) ? Math.max(m.continuation?.chunk || 0, total * 0.48) : total;
    tube.extracted = Math.min(len, tube.extracted + dt * (m.type === 'hard' ? 3.6 : rate));
    if (tube.extracted < len) return;
    pr.contacts.delete(m);
    tube.cup = null;
    pr.cut.add(m);
    tube.batch?.remove(tube);
    ctx.collect(m, len, 'vacuum');
    ctx.vacuum.take(m, len, a, b);
    pops++;
  };
  if (!blocked && flow > 0.02) {
    ctx.field.nearby(x, y, r, touch);
    for (const m of ctx.lesions) if (Math.abs(m.x - x) <= r && Math.abs(m.y - y) <= r) touch(m);
  }
  for (const [m, tube] of pr.contacts) {
    if (!tube.inCup) { release(m, tube, ctx); pr.contacts.delete(m); }
    tube.inCup = false;
  }
  ctx.sound.micro(0, pops);
  return blocked ? [] : ring(pr, ctx, frame, dt);
}

// 로컬 +Z는 노즐 법선. 투명 캡을 지난 뒤 꺾인 손잡이의 수집 칸으로 이어진다.
const tilt = 0.81, elbow = 0.41;
const axis = new THREE.Vector3(Math.sin(tilt), 0, Math.cos(tilt));
const origin = new THREE.Vector3(), direction = new THREE.Vector3();
const zAxis = new THREE.Vector3(0, 0, 1);
export class Vacuum {
  constructor(parent, steel) {
    this.parent = parent;
    this.group = new THREE.Group();
    parent.add(this.group);
    this.basis = new THREE.Matrix4();
    // 피부 위에서도 노즐이 보이도록 너무 투명하지 않게(0.22면 정면에서 사라져 기기가 떠 보임)
    const glass = new THREE.MeshPhysicalMaterial({ color: 0xbfe6f5, roughness: 0.16,
      transparent: true, opacity: 0.38, depthWrite: false, clearcoat: 0.8 });
    const plastic = new THREE.MeshStandardMaterial({ color: 0xe6ebed, roughness: 0.46 });
    const trim = new THREE.MeshStandardMaterial({ color: 0x77a5ae, roughness: 0.34, metalness: 0.42 });
    this.light = new THREE.MeshStandardMaterial({ color: 0x71c6b9, emissive: 0x124942 });
    function add(parent, geo, mat, z) {
      const m = new THREE.Mesh(geo, mat);
      m.position.z = z;
      m.castShadow = !mat.transparent;
      if (mat.transparent) m.renderOrder = 3;
      parent.add(m);
      return m;
    }
    function barrel(parent, mat, base, top, from, to, open = false) {
      const geo = new THREE.CylinderGeometry(top, base, to - from, 28, 1, open);
      const m = add(parent, geo, mat, (from + to) / 2);
      m.rotation.x = Math.PI / 2;
    }
    this.cup = new THREE.Group();
    this.group.add(this.cup);
    barrel(this.cup, glass, 0.28, 0.156, 0, 0.39, true);
    add(this.cup, new THREE.TorusGeometry(0.28, 0.017, 8, 36), glass, 0.012);
    add(this.cup, new THREE.TorusGeometry(0.28, 0.016, 8, 40), trim, 0.022);
    this.handle = new THREE.Group();
    this.handle.position.z = elbow;
    this.handle.rotation.y = tilt;
    this.group.add(this.handle);
    const h = this.handle;
    add(h, new THREE.SphereGeometry(0.17, 20, 12), glass, 0);
    barrel(h, plastic, 0.168, 0.277, 0.075, 0.345, true);
    barrel(h, steel, 0.276, 0.276, 0.34, 0.374, true);
    barrel(h, glass, 0.275, 0.285, 0.374, 1.39, true);
    barrel(h, trim, 0.293, 0.293, 1.39, 1.45);
    barrel(h, plastic, 0.295, 0.245, 1.45, 3.56);
    add(h, new THREE.SphereGeometry(0.245, 24, 12), plastic, 3.56);
    add(h, new THREE.TorusGeometry(0.245, 0.009, 6, 28), trim, 3.54);
    const button = add(h, new THREE.SphereGeometry(0.091, 16, 10), this.light, 1.93);
    button.position.x = -0.275;
    button.scale.set(0.34, 1, 1.55);
    this.flight = new AttachedPieces(this.group, FLIGHTS);
    this.bin = new AttachedPieces(h, CAP);
    this.clear();
  }

  clear() {
    this.count = this.longest = this.drawn = this.shown = 0;
    this.flying = [];
    this.flight.flush(0);
    this.bin.flush(0);
  }

  take(m, length, a, b) {
    const i = this.count++;
    this.longest = Math.max(length, this.longest);
    const p = { i, a, b, t: 0, r: Math.min(0.038, m.r), dark: m.dark || 0.18, length };
    if (this.flying.length < FLIGHTS) this.flying.push(p);
    else this.store(p);
  }

  store(p) {
    if (this.drawn >= CAP) return;
    const i = this.drawn++, angle = i * 2.4;
    const radius = 0.174 * Math.sqrt((i * 0.37 + 0.5) % 1);
    const length = Math.min(p.length, 0.29);
    direction.set(-Math.sin(angle), Math.cos(angle), Math.cos(angle * 3) * 0.21).normalize();
    origin.set(radius * Math.cos(angle), radius * Math.sin(angle), 0.427 + 0.00445 * i)
      .addScaledVector(direction, -length * 0.5);
    this.bin.write(i, p, origin, direction, length);
  }

  animate(dt) {
    if (!this.flying.length && this.drawn === this.shown) return;
    let n = 0;
    for (const p of this.flying) {
      p.t += dt / 0.265;
      if (p.t >= 1) { this.store(p); continue; }
      const k = p.t, center = Math.max(0, 1 - k * 2.25) ** 2;
      origin.set(p.a * center, p.b * center, Math.min(elbow, 0.05 + k * 0.92))
        .addScaledVector(axis, Math.max(0, k - 0.4) * 0.88);
      direction.copy(zAxis).lerp(axis, clamp((k - 0.28) * 4.2)).normalize();
      this.flight.write(n, p, origin, direction, Math.min(0.24, p.length));
      this.flying[n++] = p;
    }
    this.flying.length = n;
    this.flight.flush(n);
    if (this.shown !== this.drawn) this.bin.flush(this.shown = this.drawn);
  }

  pose(surface, x, y, radius, active) {
    const { f, w, n } = bladeFrame(surface, x, y, Math.PI / 2);
    this.group.quaternion.setFromRotationMatrix(this.basis.makeBasis(w, f, n));
    this.group.position.set(x, y, surface.baseHeightAt(x, y) + (active ? 0.005 : 0.15));
    this.cup.scale.set(radius / 0.28, radius / 0.28, 1);
    this.light.emissive.set(active ? 0x36d9ac : 0x124942);
  }

  view(scene, surface, aim) {
    const pivot = new THREE.Group(), device = this.group;
    const center = new THREE.Vector3(aim.x, aim.y, surface.zTop + 3.2);
    const from = new THREE.Vector3(aim.x, aim.y, aim.z + 0.65);
    scene.add(pivot);
    pivot.add(device);
    device.rotation.set(0, -tilt, 0);
    device.position.set(Math.sin(tilt) * elbow, 0, -Math.cos(tilt) * elbow - 1.54);
    device.visible = true;
    this.light.emissive.set(0x124942);
    return {
      center, shape: { half: 0.91, h: 2.24 }, longest: 0, time: 0, yaw: -0.33, pitch: 0.1, zoom: 1,
      inspect(dt) {
        this.time += dt;
        const t = clamp(this.time / 0.75), k = t * t * (3 - 2 * t);
        pivot.position.copy(from).lerp(center, k);
        pivot.rotation.set(this.pitch - Math.PI / 2, this.yaw + 1.48 * (1 - k), -0.22, 'YXZ');
        return k;
      },
      dispose: () => { this.parent.add(device); pivot.removeFromParent(); },
    };
  }
}
