// 스팀 타월(얼굴 전체에 드레이핑) + 김 파티클
import * as THREE from 'three';

const ease = t => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
const sstep = (a, b, x) => ease((x - a) / (b - a));

function steamSprite() {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grd.addColorStop(0, 'rgba(255,255,255,0.55)');
  grd.addColorStop(0.45, 'rgba(255,255,255,0.18)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Towel {
  constructor(scene, surface, material) {
    this.surface = surface;
    // 얼굴을 덮는 크기 (이마 위 머리 타월 가장자리 ~ 턱 아래)
    this.W = 16.6; this.H = 19.4; this.cx = 0; this.cy = -1.95;
    this.geo = new THREE.PlaneGeometry(this.W, this.H, 138, 162);
    this.geo.translate(this.cx, this.cy, 0);
    const uv = this.geo.attributes.uv.array, P = this.geo.attributes.position.array;
    for (let i = 0, j = 0; i < P.length; i += 3, j += 2) { uv[j] = P[i] / 9.6; uv[j + 1] = P[i + 1] / 7.6; }
    this.original = P.slice();
    this.rest = P.slice();
    this.restZ = new Float32Array(P.length / 3);
    this.mesh = new THREE.Mesh(this.geo, material);
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
    this.state = 'off';   // off | dropping | on | lifting
    this.t = 0;
    this.support = (x, y) => surface.baseHeightAt(x, y);

    // 김
    this.steamTex = steamSprite();
    this.puffs = [];
    for (let i = 0; i < 60; i++) {
      const m = new THREE.SpriteMaterial({ map: this.steamTex, transparent: true, depthWrite: false, opacity: 0 });
      const s = new THREE.Sprite(m);
      s.visible = false;
      scene.add(s);
      this.puffs.push({ s, life: 0, max: 1, v: new THREE.Vector3() });
    }
    this.steamRate = 0;
    this.acc = 0;
  }

  // 한 격자와 한 벌의 김 입자를 두 장면이 함께 쓴다. 전환을 반복해도 배율이 누적되지 않는다.
  fit(back) {
    this.back = back;
    this.W = back ? 17.4 : 16.6;
    this.H = back ? 19.9 : 19.4;
    this.cy = back ? -1.12 : -1.95;
    this.state = 'off';
    this.mesh.visible = false;
    this.acc = this.steamRate = 0;
    for (const p of this.puffs) { p.s.visible = false; p.life = 0; }
    const uv = this.geo.attributes.uv;
    for (let i = 0, v = 0; i < this.rest.length; i += 3, v++) {
      const x = this.original[i], y = this.original[i + 1];
      this.rest[i] = back ? x * (this.W / 16.6) : x;
      this.rest[i + 1] = back ? (y + 1.95) * (this.H / 19.4) + this.cy : y;
      uv.setXY(v, this.rest[i] / 9.6, this.rest[i + 1] / 7.6);
    }
    uv.needsUpdate = true;
  }

  /** support(x,y): 타월 아래 표면 높이. 코 위로는 천처럼 텐트가 쳐지도록 미리 계산 */
  setSupport(support) {
    this.support = support;
    const { W, H, cx, cy } = this;
    const c = 0.24, gx = Math.round(W / c) + 1, gy = Math.round(H / c) + 1;
    const x0 = cx - W / 2, y0 = cy - H / 2;
    const h = new Float32Array(gx * gy);
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) h[j * gx + i] = support(x0 + i * c, y0 + j * c);
    // 천이 처지는 정도: 거리당 0.7 만큼 내려감
    const R = 6, slope = 0.7 * c, tent = new Float32Array(gx * gy);
    for (let j = 0; j < gy; j++) for (let i = 0; i < gx; i++) {
      let m = -1e9;
      for (let dj = -R; dj <= R; dj++) {
        const jj = j + dj; if (jj < 0 || jj >= gy) continue;
        for (let di = -R; di <= R; di++) {
          const ii = i + di; if (ii < 0 || ii >= gx) continue;
          const d2 = di * di + dj * dj; if (d2 > R * R) continue;
          const v = h[jj * gx + ii] - slope * Math.sqrt(d2);
          if (v > m) m = v;
        }
      }
      tent[j * gx + i] = m;
    }
    const sample = (x, y) => {
      let fx = (x - x0) / c, fy = (y - y0) / c;
      fx = Math.min(gx - 1.001, Math.max(0, fx)); fy = Math.min(gy - 1.001, Math.max(0, fy));
      const i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j, k = j * gx + i;
      return (tent[k] * (1 - tx) + tent[k + 1] * tx) * (1 - ty) + (tent[k + gx] * (1 - tx) + tent[k + gx + 1] * tx) * ty;
    };
    const R0 = this.rest;
    for (let v = 0, i = 0; i < R0.length; i += 3, v++) {
      const x = R0[i], y = R0[i + 1];
      const fold = 0.08 * Math.sin(x * 1.3 + y * 0.45) + 0.05 * Math.sin(y * 1.9 - x * 0.7) + 0.03 * Math.sin(x * 4.1 + y * 2.9);
      const ex = Math.max(0, Math.abs(x - cx) - (W / 2 - 1.2)), ey = Math.max(0, Math.abs(y - cy) - (H / 2 - 1.2));
      this.restZ[v] = Math.max(sample(x, y), support(x, y)) + 0.2 + fold + 0.25 * (ex * ex + ey * ey);
    }
    if (this.state === 'on') this.drape(0, 0);
  }

  drop() { if (this.state === 'off' || this.state === 'lifting') { this.state = 'dropping'; this.t = 0; this.mesh.visible = true; } }
  lift() { if (this.state === 'on' || this.state === 'dropping') { this.state = 'lifting'; this.t = 0; } }
  get isOn() { return this.state === 'dropping' || this.state === 'on'; }

  drape(fall, slide) {
    const P = this.geo.attributes.position.array, R = this.rest, Z = this.restZ;
    for (let v = 0, i = 0; i < P.length; i += 3, v++) {
      const x = R[i], y = R[i + 1];
      P[i] = x; P[i + 1] = y + slide;
      P[i + 2] = Z[v] + fall * (4.5 + 0.4 * Math.sin(x * 0.6 + y * 0.8));
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.computeVertexNormals();
  }

  update(dt) {
    if (this.state === 'dropping') {
      this.t += dt / 0.75;
      const k = ease(this.t);
      this.drape(1 - k, (1 - k) * -2);
      if (this.t >= 1) { this.state = 'on'; this.drape(0, 0); }
    } else if (this.state === 'lifting') {
      this.t += dt / 0.7;
      const k = ease(this.t);
      this.drape(k * 1.8, k * k * 14);
      if (this.t >= 1) { this.state = 'off'; this.mesh.visible = false; }
    }

    // 김 파티클
    const want = this.state === 'on' ? 30 : this.state === 'dropping' ? 12 : this.steamRate;
    this.acc += want * dt;
    while (this.acc > 1) {
      this.acc -= 1;
      const p = this.puffs.find(q => q.life <= 0);
      if (!p) break;
      const x = (Math.random() - 0.5) * 12, y = (this.back ? this.cy : -1.8) + (Math.random() - 0.5) * 15;
      const z = this.support(x, y) + (this.isOn ? 0.9 : 0.3);
      p.s.position.set(x, y, z);
      p.v.set((Math.random() - 0.5) * 0.4, 0.2 + Math.random() * 0.4, 1.2 + Math.random() * 1.0);
      p.max = 1.8 + Math.random() * 1.4;
      p.life = p.max;
      p.s.visible = true;
      p.size = 2.0 + Math.random() * 2.2;
    }
    for (const p of this.puffs) {
      if (p.life <= 0) continue;
      p.life -= dt;
      if (p.life <= 0) { p.s.visible = false; continue; }
      const a = 1 - p.life / p.max;
      p.s.position.addScaledVector(p.v, dt);
      p.s.scale.setScalar(p.size * (0.6 + a * 1.8));
      p.s.material.opacity = 0.3 * Math.sin(Math.PI * a);
      p.s.material.rotation += dt * 0.2;
    }
  }
}
