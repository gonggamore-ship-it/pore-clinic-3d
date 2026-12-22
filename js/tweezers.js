import * as THREE from 'three';
import { availableLength } from './spatula.js';
import { longBreak, ready } from './special.js';
import { buildTube } from './sebum.js';
import { tubeTip } from './microRenderer.js';

const RADIUS = 0.25;
const clamp = x => Math.max(0, Math.min(1, x));

export function canGrip(m) {
  if (m.state === 'done' || !ready(m) || (m.needle && !m.opened)) return false;
  if (m.type === 'micro') return m.state === 'paused' && m.extracted > 0;
  return !!(m.stub || m.remnant || m.continuation?.chunk || (m.needle && m.opened) || m.exposed);
}

export function gripTarget(p, ctx) {
  const z = ctx.surface.heightAt(p.x, p.y);
  const sight = new THREE.Vector3(p.x, p.y, z).sub(ctx.eye).normalize();
  const offset = new THREE.Vector3(), tip = new THREE.Vector3();
  let best = null, distance = RADIUS;
  const check = m => {
    if (!canGrip(m) || ctx.covered(m)) return;
    let d = Math.hypot(m.x - p.x, m.y - p.y, ctx.surface.heightAt(m.x, m.y) - z);
    const head = m.stub?.tip || m.continuation?.worm.points.at(-1) || tubeTip(m.type === 'micro' ? m : m.remnant, tip);
    if (head) {
      offset.set(head.x - p.x, head.y - p.y, head.z - z);
      const along = offset.dot(sight);
      if (along <= 0.025) d = Math.min(d, offset.addScaledVector(sight, -along).length());
    }
    if (d < distance) { best = m; distance = d; }
  };
  ctx.field.nearby(p.x, p.y, RADIUS + 0.82, check);
  ctx.lesions.forEach(check);
  return best;
}

export function startGrip(m, e, ctx, unitsPerPixel) {
  const total = availableLength(m);
  const raised = m.type === 'micro' ? m.extracted : m.continuation?.chunk || m.remnant?.extracted || 0;
  const initial = Math.min(total * 0.95, Math.max(raised, Math.min(0.058, total * 0.27)));
  const w = ctx.worm(m);
  const tube = m.type === 'micro' ? m : m.remnant;
  tube?.batch?.remove(tube);
  if (m.continuation) m.continuation.worm.group.visible = false;
  if (m.stub) m.stub.visible = false;
  ctx.sound.pinch();
  const normal = ctx.surface.normalAt(m.x, m.y);
  const tip = new THREE.Vector3(m.x, m.y, ctx.surface.heightAt(m.x, m.y));
  const pr = { tool: 'tweezers', x: m.x, y: m.y, m, held: w, tube, total, initial, raised: initial,
    pressure: 0, normal, dir: normal.clone(), tip,
    unitsPerPixel, x0: e.clientX, y0: e.clientY, stamp: e.timeStamp, travel: 0, speed: 0, moved: false };
  poseGrip(pr, ctx);
  return pr;
}

// 노출된 머리까지는 집은 상태다. 빨리 당겨도 일정 길이는 나온 다음에 끊긴다.
export function breakAt(m, total, initial, speed) {
  const threshold = 2.55 + 1.95 * Math.abs(Math.sin(m.angle * 37)) - 0.32 * m.resist;
  if (total - initial < 0.047 || !(longBreak(m, 'tweezers', speed) || speed > threshold)) return total;
  return initial + (total - initial) * (0.38 + 0.23 * Math.abs(Math.cos(m.angle * 15)));
}

function poseGrip(pr, ctx) {
  const { x, y, dir, held, tip, raised } = pr;
  const base = new THREE.Vector3(x, y, ctx.surface.heightAt(x, y));
  tip.copy(base).addScaledVector(dir, raised + (held.hair ? 0.17 : 0));
  if (pr.free) tip.addScaledVector(dir, Math.min(0.75, pr.travel - (raised - pr.initial)) + 0.085);
  if (held.held && held.L === raised && held.held.dir.dot(dir) > 0.999999 &&
      held.lastTip.x === tip.x && held.lastTip.y === tip.y && held.lastTip.z === tip.z) return;
  held.lastTip = tip.clone();
  held.L = raised;
  held.held = { dir: dir.clone(), tip: tip.clone().addScaledVector(dir, held.hair ? -0.17 : 0) };
  held.rebuild();
}

function separate(pr, ctx) {
  pr.free = true;
  ctx.collect(pr.m, pr.raised, 'tweezers');
  if (pr.m.state === 'done') ctx.sound.pop(1.1, 0.56);
  else if (pr.m.type !== 'cyst') {
    ctx.sound.snap();
    ctx.hint('뚝! 남은 끝을 다시 집어 보세요');
  }
}

export function dragGrip(pr, e, camera, hit, ctx) {
  const dx = e.clientX - pr.x0, dy = pr.y0 - e.clientY;
  const px = Math.hypot(dx, dy);
  if (px < 3 && !pr.moved) return;
  pr.moved = true;
  if (hit) pr.landing = hit;
  // 화면 접평면에서 속도를 재면 공전 중에도 코 옆면의 깊이 차가 속도에 섞이지 않는다.
  const travel = Math.max(0, px - 2) * pr.unitsPerPixel;
  const dt = Math.max(1 / 240, (e.timeStamp - pr.stamp) * 0.001);
  const delta = travel - pr.travel;
  if (delta > 0) {
    const raw = Math.min(24, delta / dt);
    pr.speed += (raw - pr.speed) * (pr.travel ? 1 - Math.exp(-dt * 24) : 1);
  } else pr.speed = 0;
  pr.stamp = e.timeStamp;
  pr.travel = travel;
  if (px) {
    const side = new THREE.Vector3(dx / px, dy / px, 0).applyQuaternion(camera.quaternion);
    side.addScaledVector(pr.normal, -side.dot(pr.normal)).normalize();
    pr.dir.copy(pr.normal).addScaledVector(side, 1.26 * clamp(travel * 9)).normalize();
  }
  if (!pr.free) {
    const limit = breakAt(pr.m, pr.total, pr.initial, pr.speed);
    pr.raised = Math.min(pr.total, Math.max(pr.raised, Math.min(limit, pr.initial + travel)));
    if (pr.raised >= limit - 1e-6) separate(pr, ctx);
  }
  poseGrip(pr, ctx);
}

export function gripFrame(pr, dt, ctx) {
  pr.pressure = Math.min(1, pr.pressure + dt * 10);
  poseGrip(pr, ctx);
  return pr.free ? [] : [{ x: pr.x, y: pr.y, r: 0.118, h: 0.062 * clamp(pr.travel / 0.16) }];
}

export function releaseGrip(pr, ctx) {
  const { m, held } = pr;
  if (!pr.free && pr.raised - pr.initial > 0.035) separate(pr, ctx);
  if (!pr.free) {
    if (m.stub) m.stub.visible = true;
    if (m.continuation) m.continuation.worm.group.visible = true;
    if (pr.tube) ctx.renderer.put(pr.tube, false);
    ctx.discard(held);
    return;
  }
  const p = pr.landing || m;
  held.x = p.x; held.y = p.y;
  held.angle = Math.atan2(-pr.dir.y, -pr.dir.x);
  if (m.type === 'micro') {
    ctx.renderer.drop(p.x, p.y, m, pr.raised, held.angle);
    ctx.discard(held);
    return;
  }
  held.held = null;
  held.detach();
  held.rebuild();
}

export class Tweezers {
  constructor(parent, steel) {
    this.group = new THREE.Group();
    parent.add(this.group);
    this.legs = [-1, 1].map(side => {
      const pts = [], radii = [], us = [];
      for (let j = 0; j <= 36; j++) {
        const t = j / 36, y = 3.62 * t;
        const flare = 0.019 + 0.077 * Math.sin(Math.PI * t) + 0.034 * Math.sin(Math.PI * Math.sqrt(t));
        pts.push(new THREE.Vector3(side * flare, y, -0.087 * (1 - Math.exp(-y * 6))));
        radii.push(0.012 + 0.079 * clamp(y / 0.86) * (1 - 0.17 * t));
        us.push(t);
      }
      const leg = new THREE.Mesh(buildTube(pts, radii, us, { capRoot: true, radial: 8 }), steel);
      leg.scale.x = 0.43;
      leg.castShadow = true;
      this.group.add(leg);
      return leg;
    });
    this.closed = 0;
  }

  pose(dt, surface, x, y, pr) {
    const n = surface.normalAt(x, y);
    const target = pr ? pr.pressure : 0;
    this.closed += (target - this.closed) * (1 - Math.exp(-dt * 40));
    if (pr) this.group.position.copy(pr.tip);
    else this.group.position.set(x, y, surface.heightAt(x, y) + 0.095);
    const dir = n.add(new THREE.Vector3(0.85, 0.58, 0.28)).normalize();
    this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    const gap = 0.105 * (1 - this.closed) + this.closed * Math.max(0.002, (pr?.m.r || 0.016) * 0.45 - 0.009);
    for (const [i, leg] of this.legs.entries()) {
      const offset = (i ? 1 : -1) * gap;
      leg.position.x = offset;
      leg.rotation.z = offset / 3.62;
    }
  }
}
