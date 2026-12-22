// 피부 지형: 직사각형 높이맵 + 실루엣 밖 삼각형 제거 + 빠른 레이캐스트 + 국소 변형(누르기)
import * as THREE from 'three';

export class SkinSurface {
  /**
   * @param {object} o
   * @param {number} o.x0,o.x1,o.y0,o.y1  월드 범위
   * @param {number} o.cell               격자 간격
   * @param {number[]} o.uvOrigin         UV (0,0) 에 해당하는 월드 좌표
   * @param {number} o.uvSize             UV 1 에 해당하는 월드 길이 (정사각형 텍스처 공간)
   */
  constructor({ x0, x1, y0, y1, cell, uvOrigin, uvSize }) {
    this.x0 = x0; this.x1 = x1; this.y0 = y0; this.y1 = y1;
    this.Nx = Math.round((x1 - x0) / cell);
    this.Ny = Math.round((y1 - y0) / cell);
    this.cell = (x1 - x0) / this.Nx;
    this.nx = this.Nx + 1;
    this.ny = this.Ny + 1;
    this.uvOrigin = uvOrigin; this.uvSize = uvSize;
    const W = x1 - x0, H = y1 - y0;
    const geo = new THREE.PlaneGeometry(W, H, this.Nx, this.Ny);
    geo.translate((x0 + x1) / 2, (y0 + y1) / 2, 0);
    const P = geo.attributes.position.array, UV = geo.attributes.uv.array;
    for (let i = 0, j = 0; i < P.length; i += 3, j += 2) {
      UV[j] = (P[i] - uvOrigin[0]) / uvSize;
      UV[j + 1] = (P[i + 1] - uvOrigin[1]) / uvSize;
    }
    this.geometry = geo;
    this.pos = geo.attributes.position;
    this.nrm = geo.attributes.normal;
    this.pos.setUsage(THREE.DynamicDrawUsage);
    this.nrm.setUsage(THREE.DynamicDrawUsage);
    const count = this.nx * this.ny;
    this.base = new Float32Array(count);
    this.dyn = new Float32Array(count);
    this.inside = new Uint8Array(count);
    this.dynRect = null;
    this.dirty = null;
    this.zTop = 10; this.zBot = -1;
    this.insideFn = () => true;
  }

  // world → 격자 좌표 (실수). iy 는 위(y1)에서 아래로 증가
  gx(x) { return (x - this.x0) / this.cell; }
  gy(y) { return (this.y1 - y) / this.cell; }
  wx(ix) { return this.x0 + ix * this.cell; }
  wy(iy) { return this.y1 - iy * this.cell; }

  /** heightFn(x,y) → z,  insideFn(x,y) → bool (실루엣 안) */
  setShape(heightFn, insideFn) {
    const { nx, ny, Nx, Ny, base, inside } = this;
    let zMax = -Infinity;
    for (let iy = 0; iy < ny; iy++) {
      const y = this.wy(iy);
      for (let ix = 0; ix < nx; ix++) {
        const x = this.wx(ix), i = iy * nx + ix;
        const z = heightFn(x, y);
        base[i] = z;
        inside[i] = insideFn(x, y) ? 1 : 0;
        if (z > zMax) zMax = z;
      }
    }
    this.insideFn = insideFn;
    this.zTop = zMax + 1.5;
    this.zBot = -1;
    // 실루엣 밖 사각형은 그리지 않음
    const idx = [];
    for (let iy = 0; iy < Ny; iy++) {
      for (let ix = 0; ix < Nx; ix++) {
        const a = iy * nx + ix, b = a + 1, c = a + nx, d = c + 1;
        if (!(inside[a] | inside[b] | inside[c] | inside[d])) continue;
        idx.push(a, c, b, c, d, b);
      }
    }
    if (this.base0) this.geometry.dispose(); // 이전 손님의 인덱스 GPU 버퍼까지 반환
    this.geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    if (!this.base0) this.base0 = new Float32Array(base.length);
    this.base0.set(base);
    this.dyn.fill(0);
    this.dynRect = null;
    this.markDirty(0, 0, Nx, Ny);
    this.commit();
    this.geometry.computeBoundingSphere();
    this.geometry.computeBoundingBox();
  }

  /** 여드름 융기 등을 지우고 처음 얼굴 모양으로 */
  restore() {
    if (!this.base0) return;
    this.base.set(this.base0);
    this.dyn.fill(0);
    this.dynRect = null;
    this.markDirty(0, 0, this.Nx, this.Ny);
    this.commit();
  }

  markDirty(x0, y0, x1, y1) {
    const { Nx, Ny } = this;
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(Nx, Math.ceil(x1)); y1 = Math.min(Ny, Math.ceil(y1));
    if (x1 < x0 || y1 < y0) return;
    if (!this.dirty) this.dirty = [x0, y0, x1, y1];
    else {
      const d = this.dirty;
      d[0] = Math.min(d[0], x0); d[1] = Math.min(d[1], y0);
      d[2] = Math.max(d[2], x1); d[3] = Math.max(d[3], y1);
    }
  }

  // 가우시안 융기(+) / 함몰(-)을 기본 높이에 영구적으로 더함
  addBump(x, y, r, h, target = this.base) {
    if (!h) return;
    const { nx, Nx, Ny } = this;
    const cx = this.gx(x), cy = this.gy(y), rr = (r * 3) / this.cell;
    const x0 = Math.max(0, Math.floor(cx - rr)), x1 = Math.min(Nx, Math.ceil(cx + rr));
    const y0 = Math.max(0, Math.floor(cy - rr)), y1 = Math.min(Ny, Math.ceil(cy + rr));
    const inv = 1 / (2 * r * r);
    for (let iy = y0; iy <= y1; iy++) {
      const wy = this.wy(iy) - y;
      for (let ix = x0; ix <= x1; ix++) {
        const wx = this.wx(ix) - x;
        target[iy * nx + ix] += h * Math.exp(-(wx * wx + wy * wy) * inv);
      }
    }
    this.markDirty(x0 - 1, y0 - 1, x1 + 1, y1 + 1);
  }

  // 누르는 동안의 일시적 변형. items: [{x, y, r, h}]
  setDynamic(items) {
    const { nx } = this;
    if (this.dynRect) {
      const [x0, y0, x1, y1] = this.dynRect;
      for (let iy = y0; iy <= y1; iy++) this.dyn.fill(0, iy * nx + x0, iy * nx + x1 + 1);
      this.markDirty(x0 - 1, y0 - 1, x1 + 1, y1 + 1);
      this.dynRect = null;
    }
    if (!items || !items.length) return;
    let rect = null;
    for (const it of items) {
      if (!it.h) continue;
      const cx = this.gx(it.x), cy = this.gy(it.y), rr = (it.r * 3) / this.cell;
      const r = [Math.max(0, Math.floor(cx - rr)), Math.max(0, Math.floor(cy - rr)),
        Math.min(this.Nx, Math.ceil(cx + rr)), Math.min(this.Ny, Math.ceil(cy + rr))];
      rect = rect ? [Math.min(rect[0], r[0]), Math.min(rect[1], r[1]), Math.max(rect[2], r[2]), Math.max(rect[3], r[3])] : r;
      this.addBump(it.x, it.y, it.r, it.h, this.dyn);
    }
    this.dynRect = rect;
  }

  // 변경된 영역만 정점/법선 갱신
  commit() {
    if (!this.dirty) return;
    const { nx, Nx, Ny, base, dyn, cell } = this;
    const P = this.pos.array, Nm = this.nrm.array;
    const [x0, y0, x1, y1] = this.dirty;
    this.dirty = null;
    for (let iy = y0; iy <= y1; iy++) {
      for (let ix = x0; ix <= x1; ix++) {
        const i = iy * nx + ix;
        P[i * 3 + 2] = base[i] + dyn[i];
      }
    }
    const h = (ix, iy) => {
      ix = ix < 0 ? 0 : ix > Nx ? Nx : ix; iy = iy < 0 ? 0 : iy > Ny ? Ny : iy;
      const i = iy * nx + ix; return base[i] + dyn[i];
    };
    const ny0 = Math.max(0, y0 - 1), ny1 = Math.min(Ny, y1 + 1);
    const nx0 = Math.max(0, x0 - 1), nx1 = Math.min(Nx, x1 + 1);
    const inv = 1 / (2 * cell);
    for (let iy = ny0; iy <= ny1; iy++) {
      for (let ix = nx0; ix <= nx1; ix++) {
        const dzdx = (h(ix + 1, iy) - h(ix - 1, iy)) * inv;
        const dzdy = (h(ix, iy - 1) - h(ix, iy + 1)) * inv;
        const l = 1 / Math.sqrt(dzdx * dzdx + dzdy * dzdy + 1);
        const i = (iy * nx + ix) * 3;
        Nm[i] = -dzdx * l; Nm[i + 1] = -dzdy * l; Nm[i + 2] = l;
      }
    }
    const start = ny0 * nx * 3, count = (ny1 - ny0 + 1) * nx * 3;
    // 렌더러가 업로드 후 범위를 비운다 (같은 프레임의 여러 commit 누적 허용)
    this.pos.addUpdateRange(start, count); this.nrm.addUpdateRange(start, count);
    this.pos.needsUpdate = true; this.nrm.needsUpdate = true;
  }

  _sample(arrA, arrB, x, y) {
    const { nx, Nx, Ny } = this;
    let fx = this.gx(x), fy = this.gy(y);
    fx = Math.min(Nx - 1e-4, Math.max(0, fx)); fy = Math.min(Ny - 1e-4, Math.max(0, fy));
    const ix = Math.floor(fx), iy = Math.floor(fy), tx = fx - ix, ty = fy - iy;
    const i = iy * nx + ix;
    let a = arrA[i], b = arrA[i + 1], c = arrA[i + nx], d = arrA[i + nx + 1];
    if (arrB) { a += arrB[i]; b += arrB[i + 1]; c += arrB[i + nx]; d += arrB[i + nx + 1]; }
    return (a * (1 - tx) + b * tx) * (1 - ty) + (c * (1 - tx) + d * tx) * ty;
  }
  heightAt(x, y) { return this._sample(this.base, this.dyn, x, y); }
  faceHeightAt(x, y) { return this._sample(this.base0 || this.base, null, x, y); }
  baseHeightAt(x, y) { return this._sample(this.base, null, x, y); }
  inBounds(x, y) { return x >= this.x0 && x <= this.x1 && y >= this.y0 && y <= this.y1; }

  normalAt(x, y, out = new THREE.Vector3()) {
    const e = this.cell * 1.5;
    const dzdx = (this.heightAt(x + e, y) - this.heightAt(x - e, y)) / (2 * e);
    const dzdy = (this.heightAt(x, y + e) - this.heightAt(x, y - e)) / (2 * e);
    return out.set(-dzdx, -dzdy, 1).normalize();
  }

  // 높이맵 레이 마칭 (삼각형 수십만 개 대신)
  raycast(ray) {
    const o = ray.origin, d = ray.direction;
    if (d.z >= -1e-4) return null;
    const zTop = this.zTop, zBot = this.zBot;
    let t0 = (zTop - o.z) / d.z;
    const t1 = (zBot - o.z) / d.z;
    if (t0 < 0) t0 = 0;
    // 스텝 길이는 격자 2칸 정도
    const len = (t1 - t0) * Math.hypot(d.x, d.y, d.z);
    const steps = Math.min(900, Math.max(120, Math.ceil(len / (this.cell * 2))));
    let prevT = t0;
    if (o.z + d.z * t0 - this.heightAt(o.x + d.x * t0, o.y + d.y * t0) < 0) return null;
    for (let i = 1; i <= steps; i++) {
      const t = t0 + ((t1 - t0) * i) / steps;
      const px = o.x + d.x * t, py = o.y + d.y * t, pz = o.z + d.z * t;
      if (pz - this.heightAt(px, py) <= 0) {
        let a = prevT, b = t;
        for (let k = 0; k < 12; k++) {
          const m = (a + b) / 2;
          const md = o.z + d.z * m - this.heightAt(o.x + d.x * m, o.y + d.y * m);
          if (md > 0) a = m; else b = m;
        }
        const tt = (a + b) / 2;
        const x = o.x + d.x * tt, y = o.y + d.y * tt;
        if (!this.inBounds(x, y) || !this.insideFn(x, y)) return null;
        return new THREE.Vector3(x, y, this.heightAt(x, y));
      }
      prevT = t;
    }
    return null;
  }

  toUV(x, y) { return [(x - this.uvOrigin[0]) / this.uvSize, (y - this.uvOrigin[1]) / this.uvSize]; }
}
