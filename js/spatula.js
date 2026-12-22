// 날의 로컬 +Y가 미는 방향, +X가 날을 따라가는 방향이다.
import * as THREE from 'three';
import { riseRate } from './micro.js';
import { AttachedPieces } from './microRenderer.js';
import { longBreak, workSpecial, canRelease, stageLength } from './special.js';

const HALF = 0.35, DEPTH = 0.14;
export const PILE_CAP = 150;
const clamp = v => Math.max(0, Math.min(1, v));

export class BladePile {
  constructor() {
    this.pieces = [];
    this.count = this.volume = this.overflow = 0;
  }

  add(pore, length, side) {
    const r = pore.r * 1.08, volume = r * r * length;
    const i = this.count++;
    if (i >= PILE_CAP) { this.overflow += volume; return; }
    this.volume += volume;
    this.pieces.push({
      r, len: length, dark: pore.dark || 0.18, side,
      radial: (i * 0.618 + 0.31) % 1, angle: i * 2.4, lay: i * 4.91 + side,
      layer: 0.0014 * i + 0.013 * Math.sin(i * 3.7) ** 2,
    });
  }

  // 슬롯을 더 만들지 않고 쌓인 부피 비율의 세제곱근을 크기로 환산한다.
  get scale() { return this.volume ? Math.cbrt(1 + this.overflow / this.volume) : 1; }
}

export function bladeFrame(surface, x, y, dir) {
  // 자기 자신이 누른 자국 때문에 손잡이가 흔들리지 않도록 원래 접평면 사용.
  const e = 0.09, n = new THREE.Vector3(
    surface.baseHeightAt(x - e, y) - surface.baseHeightAt(x + e, y),
    surface.baseHeightAt(x, y - e) - surface.baseHeightAt(x, y + e), 2 * e).normalize();
  const f = new THREE.Vector3(Math.cos(dir), Math.sin(dir), 0);
  f.z = -f.dot(n) / n.z;
  f.normalize();
  const w = new THREE.Vector3().crossVectors(f, n);
  return { x, y, f, w, n };
}

export function bladeDents({ x, y, f, w }, pressure) {
  const dents = [];
  for (let i = -3; i <= 3; i++) {
    const dx = x + w.x * i * 0.102, dy = y + w.y * i * 0.102;
    dents.push({ x: dx, y: dy, r: 0.072, h: -0.044 * pressure },
      { x: dx + f.x * 0.142, y: dy + f.y * 0.142, r: 0.064, h: 0.023 * pressure });
  }
  return dents;
}

export function startPush({ x, y }, dir) {
  return { tool: 'spatula', x, y, tx: x, ty: y, dir, t: 0, pressure: 0, speed: 0,
    contacts: new Map(), cut: new Set(), pile: new BladePile(), move: 0, step: 0 };
}

export function availableLength(m) {
  return stageLength(m, m.remaining + (m.continuation?.chunk || 0));
}

function leave(pr, m, c, ctx) {
  pr.contacts.delete(m);
  const total = availableLength(m);
  const raised = c.tube.extracted;
  const enough = raised >= Math.min(total * 0.74, 0.065 + m.r * 0.6);
  const fast = clamp((c.speed - 1.6) / 2.5);
  // 날에 닿기 전에 빨리 지나가면 다시 들어간다. 이미 솟은 긴 것은 짧게 끊긴다.
  if (enough && c.travel > 0.008) {
    let length = Math.min(total, raised * (1.25 - fast * 0.66));
    if (m.type === 'long') length = longBreak(m, pr.tool, c.speed)
      ? Math.max(c.initial, Math.min(length, total * 0.52)) : total;
    if (m.type === 'cyst') length = Math.max(length, m.continuation?.chunk || 0);
    if (total - length < 0.025) length = total;
    if (c.tube !== m) c.tube.batch?.remove(c.tube);
    ctx.collect(m, length);
    pr.pile.add(m, length, c.side);
    pr.cut.add(m);
    pr.pops++;
  } else if (c.tube === m) {
    m.extracted = Math.max(c.initial, raised * (1 - fast));
    if (m.extracted < 0.009) {
      m.batch?.remove(m);
      m.extracted = 0;
      m.state = 'closed';
    } else ctx.renderer.pause(m);
  } else {
    c.tube.batch?.remove(c.tube);
    if (m.continuation) m.continuation.worm.group.visible = true;
    if (m.remnant) ctx.renderer.put(m.remnant, false);
  }
}

export function liftPush(pr, ctx) {
  for (const [m, c] of pr.contacts) leave(pr, m, c, ctx);
  ctx.renderer.deposit(pr.x, pr.y, pr.pile);
}

function sample(pr, frame, ctx, distance, dt) {
  const { x, y, w, f, n } = frame;
  const speed = pr.speed;
  const motion = clamp(speed / 0.19) * clamp(1 - (speed - 0.85) / 3.4);
  pr.step++;
  if (pr.touched) for (const m of pr.touched) {
    if (Math.hypot(m.x - x, m.y - y) > 0.41) pr.touched.delete(m);
  }
  function contact(m) {
    if (m.state === 'done' || pr.cut.has(m) || !canRelease(m, ctx.heat) || m.type === 'hairy') return;
    const dx = m.x - x, dy = m.y - y;
    const side = (dx * f.y - dy * f.x) / n.z;
    const ahead = (dy * w.x - dx * w.y) / n.z;
    if (Math.abs(side) > HALF || ahead < 0 || ahead > DEPTH || ctx.covered(m)) return;
    if (m.special && !workSpecial(m, pr, dt, ctx)) return;
    if (m.type === 'hard') {
      const length = availableLength(m);
      ctx.collect(m, length);
      pr.pile.add(m, length, side);
      pr.cut.add(m);
      pr.pops++;
      return;
    }
    let c = pr.contacts.get(m);
    const rate = riseRate(m, pr.pressure, ctx.heat, 0.65 * Math.abs(side) / HALF);
    if (!c && (!rate || !motion)) return;
    if (!c) {
      if (m.needle && !m.opened) ctx.open(m);
      const micro = m.type === 'micro';
      const initial = micro ? m.extracted : (m.continuation?.chunk || m.remnant?.extracted || 0);
      const tube = micro ? m : { ...m, dark: m.dark || 0.2, extracted: initial, settle: 0, curl: 0 };
      if (m.continuation) m.continuation.worm.group.visible = false;
      if (m.remnant?.batch) m.remnant.batch.remove(m.remnant);
      tube.state = 'rising';
      ctx.renderer.put(tube, true);
      c = { tube, side, initial, travel: 0 };
      pr.contacts.set(m, c);
      pr.starts++;
    }
    c.step = pr.step;
    c.ahead = ahead;
    c.travel += distance;
    if (distance) c.speed = speed;
    const boost = m.type === 'long' ? 3 : m.type === 'blackhead' || m.type === 'filament' ? 1.5 : 1;
    c.tube.extracted = Math.min(availableLength(m), c.tube.extracted + dt * motion * rate * 4.6 * boost);
  }
  ctx.field.nearby(x, y, 0.38, contact);
  for (const l of ctx.lesions) contact(l);
  for (const [m, c] of pr.contacts) {
    // 다 올라와도 날이 따라잡기 전까지는 피부 위에 서 있게 한다.
    if (c.step !== pr.step || (c.ahead < 0.024 && c.tube.extracted >= availableLength(m))) leave(pr, m, c, ctx);
  }
}

// 프레임 사이에 0.14 폭의 판정 띠를 건너뛰지 않게 경로를 잘라서 처리한다.
export function advancePush(pr, dt, ctx) {
  pr.starts = pr.pops = 0;
  const dx = pr.tx - pr.x, dy = pr.ty - pr.y, distance = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(distance / 0.034));
  if (distance > 0.0001) {
    const turn = Math.atan2(dy, dx) - pr.dir;
    pr.dir += Math.atan2(Math.sin(turn), Math.cos(turn)) * (pr.move ? 1 - Math.exp(-distance * 16 - dt * 6) : 1);
    pr.move += distance;
  }
  const raw = distance / Math.max(dt, 0.001);
  pr.speed += (Math.min(14, raw) - pr.speed) * (pr.move === distance ? 1 : 1 - Math.exp(-dt * 20));
  for (let i = 0; i < steps; i++) {
    const x = pr.x + dx / steps, y = pr.y + dy / steps;
    const frame = bladeFrame(ctx.surface, x, y, pr.dir);
    if (ctx.blocked(frame)) return false;
    pr.x = x; pr.y = y;
    pr.t += dt / steps;
    pr.pressure = 1 - Math.exp(-2.7 * pr.t);
    if (distance > 0.0001) sample(pr, frame, ctx, distance / steps, dt / steps);
    pr.frame = frame;
  }
  return true;
}

export class Spatula {
  constructor(parent, steel) {
    const group = this.group = new THREE.Group();
    parent.add(group);
    const blade = new THREE.Shape();
    blade.moveTo(-0.344, -0.086);
    blade.quadraticCurveTo(-0.344, -0.035, -0.291, -0.025);
    blade.quadraticCurveTo(0, 0.022, 0.291, -0.025);
    blade.quadraticCurveTo(0.344, -0.035, 0.344, -0.086);
    blade.lineTo(0.344, -0.35);
    blade.bezierCurveTo(0.344, -0.56, 0.07, -0.61, 0.063, -0.85);
    blade.lineTo(-0.063, -0.85);
    blade.bezierCurveTo(-0.07, -0.61, -0.344, -0.56, -0.344, -0.35);
    blade.closePath();
    function metal(geometry, y, z) {
      const mesh = new THREE.Mesh(geometry, steel);
      mesh.position.set(0, y, z);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    metal(new THREE.ExtrudeGeometry(blade, { depth: 0.016, bevelThickness: 0.006,
      bevelSize: 0.006, bevelSegments: 3, curveSegments: 12 }), 0, 0);
    metal(new THREE.CylinderGeometry(0.062, 0.107, 0.42, 24), -0.965, 0.008);
    metal(new THREE.CapsuleGeometry(0.108, 3.85, 8, 28), -3.09, 0.008);
    this.pieces = new AttachedPieces(group, PILE_CAP);
    this.pieces.mesh.scale.z = 0.78;
    this.basis = new THREE.Matrix4();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.aim = new THREE.LineLoop(geo, new THREE.LineBasicMaterial({
      color: 0xffffff, transparent: true, opacity: 0.54, depthWrite: false,
    }));
    this.aim.frustumCulled = false;
    parent.add(this.aim);
  }

  update(S, x, y, dir, pile) {
    const { f, w, n } = bladeFrame(S, x, y, dir);
    this.group.position.set(x, y, S.heightAt(x, y) + (pile ? 0.011 : 0.18));
    this.group.quaternion.setFromRotationMatrix(this.basis.makeBasis(w, f, n));
    this.group.rotateX(-35 * Math.PI / 180);
    this.aim.visible = !pile;
    if (!pile) {
      const pos = this.aim.geometry.attributes.position;
      for (let i = 0; i < 64; i++) {
        const t = i % 16 / 16;
        const a = HALF * (i < 16 ? 2 * t - 1 : i < 32 ? 1 : i < 48 ? 1 - 2 * t : -1);
        const b = DEPTH * (i < 16 ? 0 : i < 32 ? t : i < 48 ? 1 : 1 - t);
        const px = x + w.x * a + f.x * b, py = y + w.y * a + f.y * b;
        pos.setXYZ(i, px, py, S.heightAt(px, py) + 0.015);
      }
      pos.needsUpdate = true;
    }
    if (pile === this.last && pile?.count === this.count) return;
    this.last = pile;
    this.count = pile?.count;
    const origin = new THREE.Vector3(), axis = new THREE.Vector3();
    if (pile) for (const [i, p] of pile.pieces.entries()) {
      const len = Math.min(0.34, p.len * 0.8), sign = p.side > 0 ? -1 : 1;
      origin.set(p.side * 0.87, -0.024 - p.radial * (0.05 + p.layer * 0.55), 0.06 + p.layer);
      axis.set(sign, 0.24 * Math.sin(p.angle), 0.07 * Math.cos(p.angle)).normalize();
      this.pieces.write(i, p, origin, axis, len);
    }
    this.pieces.mesh.scale.set(1, pile?.scale || 1, 0.78 * (pile?.scale || 1) ** 2);
    this.pieces.flush(pile?.pieces.length || 0);
  }
}
