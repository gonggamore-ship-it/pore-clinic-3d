// 도구 메시: 장갑 낀 손가락 2개, 압출기, 바늘, 소독솜, 물티슈, 조준 링
import * as THREE from 'three';
import { Spatula } from './spatula.js';
import { Vacuum } from './vacuum.js';
import { Tweezers } from './tweezers.js';
import { CareTools } from './careTools.js';

const UP = new THREE.Vector3(0, 0, 1);
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _w = new THREE.Vector3();

// 패드가 모였을 때도 타원의 중앙과 양옆에서 올라오는 피지가 보이게 한다.
export const fingerSpread = pressure => 1.03 - 0.2 * pressure;

function alignY(obj, dir) {
  _q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), _v.copy(dir).normalize());
  obj.quaternion.copy(_q);
}

export class Tools {
  constructor(scene, surface, M) {
    this.surface = surface;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.tool = 'finger';

    // 손가락 (장갑): 끝마디가 살짝 굵고 지문면이 납작한 손가락
    this.fingerR = 0.36;
    const R = this.fingerR, LEN = 4.2;
    const fingerGeo = new THREE.CapsuleGeometry(R, LEN, 12, 32);
    fingerGeo.translate(0, R + LEN / 2, 0);          // 끝이 원점에 오도록
    {
      const fp = fingerGeo.attributes.position;
      for (let i = 0; i < fp.count; i++) {
        const x = fp.getX(i), y = fp.getY(i), z = fp.getZ(i);
        // 끝마디(0~1.4) 볼록, 관절 주름 부근 살짝 잘록
        const knuckle = 1 - 0.06 * Math.exp(-((y - 1.55) ** 2) / 0.05);
        const pad = 1 + 0.06 * Math.exp(-((y - 0.7) ** 2) / 0.3);
        fp.setXYZ(i, x * knuckle * pad, y, z * knuckle * (z < 0 ? 0.82 : 1));
      }
      fingerGeo.computeVertexNormals();
    }
    this.fingers = [0, 1].map(() => {
      const m = new THREE.Mesh(fingerGeo, M.glove);
      m.castShadow = true; m.receiveShadow = true;
      this.group.add(m);
      return m;
    });

    this.spatula = new Spatula(this.group, M.steel);
    this.vacuum = new Vacuum(this.group, M.steel);
    this.tweezers = new Tweezers(this.group, M.steel);
    this.care = new CareTools(this.group, M.cotton);

    // 압출기 (루프 + 목 + 손잡이)
    this.extractor = new THREE.Group();
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.026, 14, 48), M.steel);
    loop.castShadow = true;
    this.extractor.add(loop);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.3, 12), M.steel);
    neck.position.set(0.17 + 0.42, 0, 0.5);
    neck.rotation.y = -Math.PI / 2 + 0.75; neck.rotation.order = 'YXZ';
    neck.castShadow = true;
    const neckDir = new THREE.Vector3(Math.cos(0.82), 0, Math.sin(0.82));
    alignY(neck, neckDir);
    neck.position.copy(new THREE.Vector3(0.17, 0, 0.02).addScaledVector(neckDir, 0.65));
    this.extractor.add(neck);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 4.5, 20), M.steel);
    alignY(handle, neckDir);
    handle.position.copy(new THREE.Vector3(0.17, 0, 0.02).addScaledVector(neckDir, 1.3 + 2.25));
    handle.castShadow = true;
    this.extractor.add(handle);
    this.group.add(this.extractor);

    // 바늘
    this.needle = new THREE.Group();
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 1.8, 8), M.steel);
    shaft.position.y = 0.9 + 0.1;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.011, 0.1, 8), M.steel);
    tip.rotation.x = Math.PI; tip.position.y = 0.05;
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.055, 0.7, 16), M.hub);
    hub.position.y = 1.9 + 0.35;
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 3.0, 20), M.hub2);
    barrel.position.y = 2.6 + 1.5;
    [shaft, tip, hub, barrel].forEach(m => { m.castShadow = true; this.needle.add(m); });
    this.group.add(this.needle);

    // 소독솜
    const cottonGeo = new THREE.SphereGeometry(0.75, 40, 20);
    cottonGeo.scale(1, 1, 0.26);
    const cp = cottonGeo.attributes.position;
    for (let i = 0; i < cp.count; i++) {
      const x = cp.getX(i), y = cp.getY(i), z = cp.getZ(i);
      const f = 1 + 0.04 * Math.sin(x * 9 + y * 5) + 0.03 * Math.sin(y * 13 - x * 4);
      cp.setXYZ(i, x * f, y * f, z * (z < 0 ? 0.55 : 1));
    }
    cottonGeo.computeVertexNormals();
    this.cotton = new THREE.Mesh(cottonGeo, M.cotton);
    this.cotton.castShadow = true;
    this.group.add(this.cotton);

    // 물티슈 (구겨진 시트)
    const wipeGeo = new THREE.PlaneGeometry(2.6, 2.0, 40, 30);
    const wp = wipeGeo.attributes.position;
    for (let i = 0; i < wp.count; i++) {
      const x = wp.getX(i), y = wp.getY(i);
      let z = 0.09 * Math.sin(x * 4.1 + y * 1.3) + 0.06 * Math.sin(y * 5.7 - x * 2.2);
      z += 0.32 * Math.pow(Math.max(0, Math.abs(x) - 0.6), 2) + 0.25 * Math.pow(Math.max(0, y - 0.3), 2);
      z -= 0.12 * Math.exp(-(x * x + y * y) * 1.4);
      wp.setZ(i, z + 0.14);
    }
    wipeGeo.computeVertexNormals();
    this.wipeRest = wp.array.slice();          // 피부 곡면에 매 프레임 덮어씌울 기준 형태
    wp.setUsage(THREE.DynamicDrawUsage);
    this.wipe = new THREE.Mesh(wipeGeo, M.wipe);
    this.wipe.castShadow = true;
    this.wipe.frustumCulled = false;
    this.group.add(this.wipe);

    // 조준 링
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.955, 1, 64),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.42, depthWrite: false })
    );
    this.ringRest = this.ring.geometry.attributes.position.array.slice();
    this.ring.geometry.attributes.position.setUsage(THREE.DynamicDrawUsage);
    this.ring.frustumCulled = false;
    this.ring.renderOrder = 5;
    this.group.add(this.ring);

    this.poke = 0;       // 바늘 찌르기 애니메이션
    this.visible = false;
    this.setTool('finger');
  }

  setTool(name) {
    this.tool = name;
    this.care.select(name);
    this.fingers.forEach(f => (f.visible = name === 'finger'));
    this.spatula.group.visible = name === 'spatula';
    this.spatula.aim.visible = false;
    this.vacuum.group.visible = name === 'vacuum';
    this.tweezers.group.visible = name === 'tweezers';
    this.extractor.visible = name === 'extractor';
    this.needle.visible = name === 'needle';
    this.cotton.visible = name === 'cotton';
    this.wipe.visible = name === 'wipe';
  }

  setVisible(v) { this.group.visible = v; }

  doPoke() { this.poke = 1; }

  /**
   * s: { point: Vector3|null, normal, pressing, pressure (0..1), axis (rad), target: {x,y}|null, dragDir }
   */
  update(dt, s) {
    const S = this.surface;
    const shadow = s.contact;
    shadow?.();
    if (this.tool === 'uv') {
      this.group.visible = true;
      this.ring.visible = false;
      return;
    }
    if (!s.point) { this.group.visible = false; return; }
    this.group.visible = true;
    this.poke = Math.max(0, this.poke - dt * 4);
    const p = s.pressing ? s.pressure : 0;
    const c = s.target ? _w.set(s.target.x, s.target.y, 0) : _w.copy(s.point);
    const cx = c.x, cy = c.y;
    const n = S.normalAt(cx, cy);

    // 조준 링
    this.ring.visible = !s.pressing && (!!s.area || (this.tool === 'needle' && !!s.target));
    if (this.ring.visible) {
      // 콧볼의 가파른 옆면에서도 압출 판정과 정확히 같은 외곽선을 그린다.
      const { rx, ry, cos, sin } = s.area || { rx: s.targetRadius, ry: s.targetRadius, cos: 1, sin: 0 };
      const pos = this.ring.geometry.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const a = this.ringRest[3 * i] * rx, b = this.ringRest[3 * i + 1] * ry;
        const x = cx + a * cos - b * sin, y = cy + a * sin + b * cos;
        pos.setXYZ(i, x, y, S.heightAt(x, y) + 0.012);
      }
      pos.needsUpdate = true;
      this.ring.material.opacity = 0.43;
    }

    if (this.tool === 'finger') {
      // 조준 중에는 넓게 벌려 들고, 누르면 지문면으로 피부를 눌러 모음
      const hover = s.pressing ? 0 : 0.7;
      const spread = fingerSpread(p) + hover * 0.55;
      shadow?.(...S.toUV(cx, cy), 0.56, 0.42, s.axis, spread, hover + 0.05 * (1 - p));
      const ax = Math.cos(s.axis), ay = Math.sin(s.axis);
      const R = this.fingerR;
      this.fingers.forEach((f, i) => {
        const side = i === 0 ? -1 : 1;
        const tx = cx + ax * side * spread, ty = cy + ay * side * spread;
        const contactZ = S.heightAt(tx, ty) + hover - 0.02 * p;
        // 옆·아래(손님 턱 쪽)에서 비스듬히 들어오는 손가락
        const dir = _v.set(ax * side * 0.8, ay * side * 0.8 - 0.42, 0.42 + 0.1 * (1 - p)).normalize();
        alignY(f, dir);
        // 가장 낮은 점(지문면)이 접촉점에 오도록 배치
        f.position.set(tx - dir.x * R, ty - dir.y * R, contactZ - dir.z * R + R);
      });
    } else if (this.tool === 'vacuum') {
      this.vacuum.pose(S, cx, cy, s.radius, s.pressing);
      shadow?.(...S.toUV(cx, cy), s.radius + 0.13, s.radius + 0.13, 0, 0, s.pressing ? 0.005 : 0.15);
    } else if (this.tool === 'tweezers') {
      this.tweezers.pose(dt, S, cx, cy, s.press);
      const tip = this.tweezers.group.position;
      shadow?.(...S.toUV(tip.x, tip.y), 0.23, 0.14, 0.6, 0, tip.z - S.heightAt(tip.x, tip.y));
    } else if (this.tool === 'spatula') {
      this.spatula.update(S, cx, cy, s.dragDir, s.pile);
      shadow?.(...S.toUV(cx, cy), 0.49, 0.23, s.dragDir - Math.PI / 2, 0, s.pile ? 0.011 : 0.18);
    } else if (this.tool === 'extractor') {
      const lift = s.pressing ? -0.025 * p : 0.14;
      shadow?.(...S.toUV(cx, cy), 0.31, 0.28, s.axis, 0, lift + 0.03);
      this.extractor.position.set(cx, cy, S.heightAt(cx, cy) + 0.03 + lift);
      this.extractor.quaternion.setFromUnitVectors(UP, n);
      this.extractor.rotateZ(s.axis + 0.6);
    } else if (this.tool === 'needle') {
      const tx = cx, ty = cy;
      const k = Math.sin(this.poke * Math.PI);
      const dir = _v.set(0.35, -0.45, 1).normalize();
      alignY(this.needle, dir);
      const lift = 0.35 * (1 - k) - 0.05 * k;
      shadow?.(...S.toUV(tx, ty), 0.14, 0.1, -0.8, 0, lift);
      this.needle.position.set(tx, ty, S.heightAt(tx, ty)).addScaledVector(dir, lift);
    } else if (this.tool === 'toner' || this.tool === 'cold') {
      this.care.pose(this.tool, S, cx, cy, s);
      shadow?.(...S.toUV(cx, cy), 1.08, 0.96, 0, 0, s.pressing ? 0.038 : 0.25);
    } else if (this.tool === 'cotton') {
      const tx = s.point.x, ty = s.point.y;
      shadow?.(...S.toUV(tx, ty), 0.94, 0.88, 0, 0, s.pressing ? 0.015 : 0.18);
      this.cotton.position.set(tx, ty, S.heightAt(tx, ty) + (s.pressing ? 0.1 : 0.28));
      this.cotton.quaternion.setFromUnitVectors(UP, S.normalAt(tx, ty));
      this.cotton.scale.set(1, 1, s.pressing ? 0.8 : 1);
    } else if (this.tool === 'wipe') {
      // 시트를 피부 곡면에 그대로 덮음 (휘어진 코에서도 파고들지 않게)
      const tx = s.point.x, ty = s.point.y;
      const ang = -0.35 + (s.dragDir || 0) * 0.15;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const lift = s.pressing ? 0.03 : 0.35;
      shadow?.(...S.toUV(tx, ty), 1.35, 1.08, ang, 0, lift);
      const squash = s.pressing ? 0.35 : 1;
      const P = this.wipe.geometry.attributes.position.array, Rr = this.wipeRest;
      for (let i = 0; i < P.length; i += 3) {
        const lx = Rr[i], ly = Rr[i + 1];
        const wx = tx + lx * ca - ly * sa, wy = ty + lx * sa + ly * ca;
        P[i] = wx; P[i + 1] = wy;
        P[i + 2] = S.heightAt(wx, wy) + lift + (Rr[i + 2] - 0.02) * squash;
      }
      this.wipe.position.set(0, 0, 0);
      this.wipe.quaternion.identity();
      this.wipe.geometry.attributes.position.needsUpdate = true;
      this.wipe.geometry.computeVertexNormals();
    }
  }
}
