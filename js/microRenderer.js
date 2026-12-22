// 다섯 단면과 두 끝점. 모든 마개가 인덱스와 재질을 공유한다.
import * as THREE from 'three';

const SIDES = 6, RINGS = 5, VERTS = SIDES * RINGS + 2;
export const MICRO_TRIANGLES = 2 * RINGS * SIDES;
const PAGE = 128;
const TAU = 2 * Math.PI;
const cos = Array.from({ length: SIDES }, (_, k) => Math.cos(TAU * k / SIDES));
const sin = Array.from({ length: SIDES }, (_, k) => Math.sin(TAU * k / SIDES));
const points = Array.from({ length: RINGS }, () => new THREE.Vector3());
const normal = new THREE.Vector3(), tangent = new THREE.Vector3(), dir = new THREE.Vector3();
const u = new THREE.Vector3(), v = new THREE.Vector3(), radial = new THREE.Vector3();
const first = new THREE.Vector3();

// 모공에서 비스듬히 기운 머리도 핀셋으로 집도록 마지막 캡의 실제 위치를 돌려준다.
export function tubeTip(m, out) {
  if (!m?.batch) return null;
  return out.fromBufferAttribute(m.batch.mesh.geometry.attributes.position, (m.slot + 1) * VERTS - 1);
}

function tubeIndices(capacity) {
  const Index = capacity * VERTS > 65535 ? Uint32Array : Uint16Array;
  const idx = new Index(capacity * MICRO_TRIANGLES * 3);
  let o = 0;
  for (let i = 0; i < capacity; i++) {
    const root = i * VERTS, tip = root + VERTS - 1;
    for (let k = 0; k < SIDES; k++) {
      const next = (k + 1) % SIDES;
      let a = root + 1 + k, an = root + 1 + next;
      idx[o++] = root; idx[o++] = an; idx[o++] = a;
      for (let j = 1; j < RINGS; j++) {
        const b = a + SIDES, bn = an + SIDES;
        idx[o++] = a; idx[o++] = an; idx[o++] = b;
        idx[o++] = b; idx[o++] = an; idx[o++] = bn;
        a = b; an = bn;
      }
      idx[o++] = a; idx[o++] = an; idx[o++] = tip;
    }
  }
  return new THREE.BufferAttribute(idx, 1);
}

// 서 있을 때는 피부 법선을 따라 나오고, 끊기면 접선 쪽으로 넘어간다.
// 정착된 것과 잠시 멈춘 뿌리는 손가락 자국이 사라진 바탕 높이에 고정한다.
function path(surface, m, frozen, r, length) {
  const height = frozen ? surface.baseHeightAt : surface.heightAt;
  const { x, y } = m, e = surface.cell, z = height.call(surface, x, y);
  normal.set(height.call(surface, x - e, y) - height.call(surface, x + e, y),
    height.call(surface, x, y - e) - height.call(surface, x, y + e), 2 * e).normalize();
  const fall = m.settle * m.settle * (3 - 2 * m.settle);
  const step = (length - 0.9 * r) / (RINGS - 1);
  points[0].set(x, y, z).addScaledVector(normal, r * (1.22 * fall - 0.16) + (m.lift || 0));
  for (let j = 1; j < RINGS; j++) {
    const t = (j - 0.5) / (RINGS - 1);
    const angle = m.angle + t * m.curl * Math.min(1, 3 * length);
    dir.set(Math.cos(angle), Math.sin(angle), 0);
    dir.z = -(dir.x * normal.x + dir.y * normal.y) / normal.z;
    dir.normalize();
    // 눕는 경로의 기울기만 보간한다. 각 단면의 z를 바닥에 직접 당기면
    // 가파른 콧볼에서 두 단면이 겹치며 짧은 튜브의 안쪽 면이 뒤집힌다.
    const prev = points[j - 1];
    if (fall > 0) {
      const h0 = height.call(surface, prev.x, prev.y);
      const h1 = height.call(surface, prev.x + dir.x * step, prev.y + dir.y * step);
      dir.z += ((h1 - h0) / step - dir.z) * fall ** 3;
      dir.normalize();
    }
    const bend = fall * Math.PI / 2 + (1 - fall) * t * Math.min(1.35, length * 3.5);
    dir.multiplyScalar(Math.sin(bend)).addScaledVector(normal, Math.cos(bend)).normalize();
    points[j].copy(prev).addScaledVector(dir, step);
  }
  m.midX = points[2].x; m.midY = points[2].y;
}

function writeTube(geometry, slot, surface, m, frozen) {
  let length = Math.max(0.003, m.extracted);
  if (m.cup) {
    points[0].set(m.x, m.y, surface.heightAt(m.x, m.y));
    dir.subVectors(m.cup, points[0]);
    length = Math.min(length, Math.max(0.003, dir.length()));
    dir.normalize();
    const step = (length - Math.min(m.r, length * 0.43) * 0.9) / (RINGS - 1);
    for (let i = 1; i < RINGS; i++) points[i].copy(points[0]).addScaledVector(dir, step * i);
  } else path(surface, m, frozen, Math.min(m.r, length * 0.43), length);
  const r = Math.min(m.r, length * 0.43);
  writeRings(geometry, slot, m, r);
}

function writeRings(geometry, slot, m, r) {
  const { position, normal: normals, color } = geometry.attributes;
  const root = slot * VERTS;
  // 피부에서 검게 보이던 것은 뽑았을 때도 끝이 검어야 어색하지 않다
  const oxidation = Math.min(1, Math.max(0, (m.dark - 0.3) / 0.45));
  for (let j = 0; j < RINGS; j++) {
    const c = points[j];
    tangent.subVectors(points[Math.min(RINGS - 1, j + 1)], points[Math.max(0, j - 1)]).normalize();
    if (!j) {
      first.copy(tangent);
      if (Math.abs(tangent.z) > 0.85) u.set(1, 0, 0);
      else u.set(0, 0, 1);
    }
    u.addScaledVector(tangent, -u.dot(tangent)).normalize();
    v.crossVectors(tangent, u);
    const end = j === 0 ? -0.38 : j === RINGS - 1 ? 0.52 : 0;
    const radius = r * (j === 0 ? 0.69 : j === RINGS - 1 ? 0.73 : j === 2 ? 1 : 0.93);
    // 산화된 끝: 마개 지름만큼은 검게 보이도록 끝 두 고리까지 짙게
    const tint = oxidation * (j === RINGS - 1 ? 1 : j === RINGS - 2 ? 0.78 : j === RINGS - 3 ? 0.2 : 0.04);
    for (let k = 0; k < SIDES; k++) {
      const i = root + 1 + j * SIDES + k;
      radial.copy(u).multiplyScalar(cos[k]).addScaledVector(v, sin[k]);
      position.setXYZ(i, c.x + radial.x * radius, c.y + radial.y * radius, c.z + radial.z * radius);
      radial.addScaledVector(tangent, end).normalize();
      normals.setXYZ(i, radial.x, radial.y, radial.z);
      color.setXYZW(i, 0.94 - 0.92 * tint, 0.77 - 0.76 * tint, 0.49 - 0.48 * tint, 0.86 + 0.14 * tint);
    }
  }
  const a = points[0], b = points[RINGS - 1], tip = root + VERTS - 1;
  position.setXYZ(root, a.x - first.x * r * 0.45, a.y - first.y * r * 0.45, a.z - first.z * r * 0.45);
  normals.setXYZ(root, -first.x, -first.y, -first.z);
  color.setXYZW(root, 0.88, 0.68, 0.45, 0.85);
  position.setXYZ(tip, b.x + tangent.x * r * 0.45, b.y + tangent.y * r * 0.45, b.z + tangent.z * r * 0.45);
  normals.setXYZ(tip, tangent.x, tangent.y, tangent.z);
  color.setXYZW(tip, 0.93 - 0.92 * oxidation, 0.76 - 0.75 * oxidation, 0.49 - 0.48 * oxidation, 0.96);
}

function tubeGeometry(capacity, dynamic) {
  const geometry = new THREE.BufferGeometry();
  for (const [name, size] of [['position', 3], ['normal', 3], ['color', 4]]) {
    const attr = new THREE.BufferAttribute(new Float32Array(capacity * VERTS * size), size);
    if (dynamic) attr.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute(name, attr);
  }
  geometry.setIndex(tubeIndices(capacity));
  geometry.setDrawRange(0, 0);
  return geometry;
}

// 도구 좌표계의 피지. 인덱스·색·법선·끝마개를 피부 위 튜브와 공유한다.
export class AttachedPieces {
  constructor(parent, capacity) {
    this.geometry = tubeGeometry(capacity, true);
    this.mesh = new THREE.Mesh(this.geometry, new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.42,
    }));
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    parent.add(this.mesh);
  }

  write(slot, piece, origin, axis, length) {
    const r = Math.min(piece.r, length * 0.42);
    for (let j = 0; j < RINGS; j++) {
      points[j].copy(origin).addScaledVector(axis, r * 0.45 + (length - r * 0.9) * j / (RINGS - 1));
    }
    writeRings(this.geometry, slot, piece, r);
  }

  flush(count) {
    this.mesh.visible = count > 0;
    this.geometry.setDrawRange(0, count * MICRO_TRIANGLES * 3);
    if (!count) return;
    for (const attr of Object.values(this.geometry.attributes)) {
      attr.addUpdateRange(0, count * VERTS * attr.itemSize);
      attr.needsUpdate = true;
    }
  }

  dispose() {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.mesh.material.dispose();
  }
}

class Batch {
  constructor(owner, dynamic) {
    this.owner = owner;
    this.dynamic = dynamic;
    this.items = [];
    const geometry = tubeGeometry(PAGE, dynamic);
    this.mesh = new THREE.Mesh(geometry, owner.material);
    this.mesh.name = dynamic ? 'Micro · rising' : 'Micro · resting';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = false;
    owner.group.add(this.mesh);
    this.lo = PAGE; this.hi = 0;
  }

  mark(slot) {
    this.lo = Math.min(this.lo, slot);
    this.hi = Math.max(this.hi, slot + 1);
    this.owner.dirty.add(this);
  }

  append(m) {
    m.batch = this;
    m.slot = this.items.length;
    this.items.push(m);
    this.mark(m.slot);
    if (!this.dynamic) writeTube(this.mesh.geometry, m.slot, this.owner.surface, m, true);
  }

  // 마지막 슬롯으로 빈자리를 채우면 지울 때도 나머지 튜브를 다시 만들지 않는다.
  remove(m) {
    const slot = m.slot, last = this.items.pop();
    if (last !== m) {
      last.slot = slot;
      this.items[slot] = last;
      for (const attr of Object.values(this.mesh.geometry.attributes)) {
        const stride = VERTS * attr.itemSize, start = this.items.length * stride;
        attr.array.copyWithin(slot * stride, start, start + stride);
      }
    }
    m.batch = null;
    this.mark(slot);
  }

  flush() {
    const n = this.items.length, geometry = this.mesh.geometry;
    this.mesh.visible = !!n;
    geometry.setDrawRange(0, n * MICRO_TRIANGLES * 3);
    const end = Math.min(n, this.hi);
    if (end > this.lo) {
      for (const attr of Object.values(geometry.attributes)) {
        const stride = VERTS * attr.itemSize;
        attr.addUpdateRange(this.lo * stride, (end - this.lo) * stride);
        attr.needsUpdate = true;
      }
    }
    this.lo = PAGE; this.hi = 0;
  }
}

export class MicroRenderer {
  constructor(scene, surface) {
    this.surface = surface;
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, roughness: 0.34 });
    this.group = new THREE.Group();
    scene.add(this.group);
    this.live = [];
    this.rest = [];
    this.dirty = new Set();
    this.heaps = new Set();
    this.limit = Infinity;
  }

  put(m, dynamic) {
    if (m.batch) m.batch.remove(m);
    const pages = dynamic ? this.live : this.rest;
    let page = pages.find(b => b.items.length < PAGE);
    if (!page) { page = new Batch(this, dynamic); pages.push(page); }
    page.append(m);
  }

  pause(m) {
    if (m.state !== 'rising') return;
    m.state = 'paused';
    this.put(m, false);
  }

  // 모공 좌표는 소독과 재압출에 계속 쓰인다. 내려놓은 조각만 별도로 묶어 닦는다.
  drop(x, y, pore, length, angle) {
    const m = { x, y, r: pore.r, dark: pore.dark, extracted: length,
      angle, curl: pore.curl, state: 'done', settle: 0 };
    this.put(m, true);
    this.heaps.add({ x, y, pieces: [m], count: 1 });
  }

  deposit(x, y, pile) {
    if (!pile.count) return;
    const pieces = [], scale = pile.scale;
    for (const p of pile.pieces) {
      const a = p.angle, radius = 0.165 * Math.sqrt(p.radial) * scale;
      const length = Math.min(0.3, p.len * 0.82) * scale;
      const m = {
        x: x + Math.cos(a) * radius - 0.45 * length * Math.cos(p.lay),
        y: y + Math.sin(a) * radius - 0.45 * length * Math.sin(p.lay),
        angle: p.lay, curl: p.radial - 0.5, dark: p.dark, r: p.r * scale, extracted: length,
        state: 'done', settle: 1, lift: p.layer * (1 - 0.65 * p.radial) * scale,
      };
      this.put(m, false);
      pieces.push(m);
    }
    this.heaps.add({ x, y, pieces, count: pile.count });
  }

  wipe(field, x, y) {
    let wiped = 0;
    for (const heap of this.heaps) {
      if (Math.hypot(heap.x - x, heap.y - y) > 0.75) continue;
      for (const p of heap.pieces) p.batch.remove(p);
      wiped += heap.count;
      this.heaps.delete(heap);
    }
    field.nearby(x, y, 1.2, m => {
      if (m.state !== 'done' || !m.batch) return;
      if (Math.hypot(m.x - x, m.y - y) > 0.75 && Math.hypot(m.midX - x, m.midY - y) > 0.75) return;
      m.batch.remove(m);
      wiped++;
    });
    return wiped;
  }

  // 표시 한도로 가려진 슬롯도 닦을 조각이다. 팩·수집 칸은 이 두 묶음에 없다.
  visitLoose(visit) {
    for (const pages of [this.live, this.rest]) {
      for (const page of pages) for (const m of page.items) {
        if (m.state === 'done') visit(m.midX ?? m.x, m.midY ?? m.y);
      }
    }
  }

  update(dt, onStrip = 0) {
    for (const b of this.live) {
      for (let i = b.items.length - 1; i >= 0; i--) {
        const m = b.items[i];
        if (m.state === 'done') {
          m.settle = Math.min(1, m.settle + dt * (3.5 + m.curl));
          // 손가락 밑에서 일찍 굳히면 아직 볼록한 피부가 피지를 덮는다.
          if (m.settle >= 1 && (!this.surface.dynRect ||
              Math.abs(this.surface.heightAt(m.x, m.y) - this.surface.baseHeightAt(m.x, m.y)) < 0.002)) {
            this.put(m, false);
            continue;
          }
        }
        writeTube(b.mesh.geometry, i, this.surface, m, false);
        b.mark(i);
      }
    }
    for (const b of this.dirty) b.flush();
    this.dirty.clear();
    // 움직이는 튜브 우선. 가린 슬롯도 원래 좌표와 상태가 남아 닦기·재압출이 가능하다.
    let left = this.limit;
    for (const pages of [this.live, this.rest]) {
      if (pages === this.rest) left = Math.max(0, left - onStrip);
      for (let i = pages.length - 1; i >= 0; i--) {
        const b = pages[i], n = Math.min(left, b.items.length);
        b.mesh.visible = n > 0;
        b.mesh.geometry.setDrawRange(0, n * MICRO_TRIANGLES * 3);
        left -= n;
      }
    }
  }

  clear() {
    this.heaps.clear();
    for (const mesh of this.group.children) mesh.geometry.dispose();
    this.group.clear();
    this.live.length = this.rest.length = 0;
    this.dirty.clear();
  }
}
