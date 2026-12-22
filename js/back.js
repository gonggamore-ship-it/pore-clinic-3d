// 엎드린 손님. 얼굴과 같은 격자와 UV를 사용하고 +Y가 머리, +Z가 피부 바깥쪽이다.
import * as THREE from 'three';
import { LAYOUT } from './face.js';

const clamp = t => Math.max(0, Math.min(1, t));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const sq = x => x * x;
const bell = (x, w) => Math.exp(-0.5 * sq(x / w));
const mound = (x, y, w, h) => Math.exp(-0.5 * (sq(x / w) + sq(y / h)));
const union = (a, b, k) => Math.max(a, b) + sq(Math.max(0, k - Math.abs(a - b))) / (4 * k) * smooth(0, k, Math.min(a, b));
// 타원의 끝에서 제곱근의 기울기가 발산하지 않게, 바깥쪽은 시트 밑으로 둥글게 감는다.
const section = t => t >= 1 ? 0 : (1 - 0.38 * t - 0.12 * t * t) * (1 - smooth(0.47, 1, t));
const hem = x => -10.32 + 0.34 * Math.sin(0.46 * x - 0.62) + 0.14 * Math.cos(1.08 * x);
const wrapEdge = x => 8.03 + 0.155 * x * x + 0.085 * Math.sin(2.1 * x + 0.35);

export function buildBack(P) {
  const { shoulder, muscle, blade, seed = 1 } = P;
  const neck = 2.08 + 0.39 * muscle;
  const neckWidth = y => neck + 1.29 * smooth(7.75, 4.62, y);
  const shift = Math.sin(seed * 0.17);
  const midline = y => 0.083 * Math.sin(0.49 * y + seed);
  const waist = 4.38 + 0.39 * muscle + 0.17 * shift;
  const width = y => waist + (shoulder - 1.48 - waist) * smooth(-9.2, 2.2, y)
    + 0.28 * bell(y + 1.9, 3.6) + 0.25 * smooth(-8.8, -11, y);
  const slope = a => 5.47 + 2.26 * bell(a, 2.44);
  const armAxis = y => shoulder - 1.72 + 0.36 * smooth(4.8, 0.1, y) - 0.35 * smooth(0, -8.9, y);
  const armWidth = y => 1.36 + 0.25 * muscle + 0.38 * bell(y - 2.68, 1.97);
  const scapula = y => 2.61 + 0.15 * y + 0.31 * (shoulder - 7.35);
  const armR2 = (a, y) => sq((a - armAxis(y)) / armWidth(y)) + sq(Math.max(0, y - 2.18) / 2.64);
  const ribR2 = (a, y) => sq(a / (width(y) + 1.83 * bell(y - 3.74, 1.86)))
    + sq(Math.max(0, y - slope(a) + 3.36) / 3.36);
  // 어깨 위에서는 팔과 갈비뼈를 하나의 폭넓은 단면으로 잇는다.
  const capR2 = (a, y) => sq(Math.max(0, a - shoulder + 3.34) / 3.59)
    + sq(Math.max(0, y - 2.13) / (2.68 + 2.71 * bell(a, 2.37)));
  function inside(x, y) {
    const a = Math.abs(x);
    return y >= -12.75 && y <= LAYOUT.y1 &&
      (ribR2(a, y) < 1 || armR2(a, y) < 1 || (y > 0 && capR2(a, y) < 1) || (y > 3 && a < neckWidth(y)));
  }

  function height(x, y) {
    const a = Math.abs(x), ribs = section(ribR2(a, y)), arm = section(armR2(a, y));
    const cap = y > 0 ? section(capR2(a, y)) : 0;
    const nape = section(sq(x / neckWidth(y))) * smooth(3.1, 5.2, y);
    if ((!ribs && !arm && !nape && !cap) || y <= -12.75) return -0.36;
    const u = x - midline(y), b = Math.sqrt(u * u + 0.06);
    const side = Math.tanh(u * 1.2) * shift;
    const v = y + 0.15 * side;
    // 흉곽과 허리의 만곡. 날개뼈는 위에서 넓고 아래쪽 내각으로 갈수록 좁아진다.
    let z = 3.75 + 0.46 * bell(y - 0.24, 4.9) - 0.25 * bell(y + 8, 2.5);
    const dx = b - scapula(v);
    z += blade * (1 + 0.09 * side) * (
      0.57 * mound(dx, v - 1.36, 0.78 + 0.36 * smooth(-2.3, 2.5, v), 1.89) +
      0.18 * mound(dx + 0.41, v + 0.41, 0.46, 0.76) -
      0.125 * mound(dx + 1.16, v - 0.43, 0.31, 1.48));
    z += (0.27 + 0.37 * muscle) * mound(b - 1.46 + 0.43 * (v - 4.35), v - 4.09, 1.44, 1.94);
    z += (0.12 + 0.43 * muscle) * mound(b - 3.69 - 0.17 * v, v + 2.25, 0.93, 3.0);
    z += (0.125 + 0.33 * muscle) * mound(b - 0.94, y + 4.1, 0.59, 4.9);
    const shoulderZ = arm * (2.62 + 0.28 * muscle + 0.91 * bell(v - 2.7, 1.98) + 0.18 * bell(v + 3, 2.8));
    const neckZ = nape * (3.62 + 0.26 * muscle + 0.23 * bell(b - 0.89, 0.34) + 0.39 * smooth(7.1, 9.3, y));
    const lower = union(z * ribs, shoulderZ, 1.32);
    const upper = cap * (z - 0.73 * smooth(2.18, 5.7, a)
      + (0.28 + 0.26 * muscle) * mound(a - (shoulder - 1.76), v - 2.49, 0.9, 1.23));
    const blend = smooth(0.12, 2.75, y) * smooth(1.74, 4.16, a);
    z = union(lower + (upper - lower) * blend, neckZ, 1.27);
    // 척추 고랑과 목 아래의 작은 돌기. 중앙선을 따라 연속적으로 이어진다.
    z -= (0.21 + 0.09 * muscle) * bell(u, 0.35 + 0.12 * bell(y, 4.1)) * smooth(8, 4.8, y);
    z += 0.13 * mound(u, y - 5.24, 0.23, 0.34) + 0.034 * Math.cos(y * 4.83) * bell(u, 0.2);
    return -0.36 + z * smooth(-12.75, -10.82, y);
  }

  // 피부 안쪽만 시술한다. 겨드랑이·팔, 가파른 바깥 경사와 두 수건 단에는 놓지 않는다.
  function regions(x, y) {
    const a = Math.abs(x);
    if (y > 7.46 || y < hem(x) + 0.73 || a > 6.16) return { ok: 0 };
    let key, value;
    if (y >= 5.05 && a < neck * 0.69) {
      key = 'nape'; value = bell(a, 1.26);
    } else if ((y > 2.85 && y < 5.05 && ribR2(a, y) < 0.46) ||
        (a > 3.65 && y > 1.84 && y < 3.7 && capR2(a, y) < 0.42)) {
      key = 'shoulder'; value = bell(a - 3.7, 1.6);
    } else if (y <= 2.85 && a < width(y) * 0.68) {
      if (y < -5.48) { key = 'lumbar'; value = bell(a - 1.76, 1.64); }
      else if (y > -2.17 && a > 1.15 + 0.08 * y) {
        key = 'scapula'; value = mound(a - scapula(y), y - 0.66, 1.11, 1.96);
      } else { key = 'spine'; value = bell(a, 1.63); }
    } else return { ok: 0 };
    return { ok: 1, key, [key]: value };
  }

  function drawMaps(featureSize = 2048, zoneSize = 1024) {
    const { uvOrigin: [x0, y0], uvSize } = LAYOUT;
    const features = new Uint8Array(featureSize * featureSize * 4);
    const zones = new Uint8Array(zoneSize * zoneSize * 4), shape = new Uint8Array(zones.length);
    const step = uvSize / zoneSize;
    for (let j = 0; j < zoneSize; j++) {
      const y = y0 + (j + 0.5) * step, axis = midline(y);
      for (let i = 0; i < zoneSize; i++) {
        const x = x0 + (i + 0.5) * step, k = 4 * (i + j * zoneSize);
        shape[k] = shape[k + 3] = 255; // A는 묻힌 피지용
        shape[k + 1] = 128;
        if (!inside(x, y)) continue;
        const a = Math.abs(x - axis), groove = bell(a, 0.49) * smooth(7.2, 4.7, y);
        const bone = mound(a - scapula(y), y - 1.08, 0.98, 1.93);
        const upper = mound(x, y - 1.63, 4.88, 4.42);
        const seam = mound(a - (width(y) * 0.82), y + 4, 0.28, 4.5);
        zones[k] = 255 * (0.12 + 0.48 * upper + 0.13 * groove);
        zones[k + 1] = 255 * (0.075 + 0.25 * bone + 0.1 * upper);
        zones[k + 3] = 255 * (0.54 + 0.24 * upper + 0.085 * bone);
        shape[k] = 255 * clamp(1 - 0.125 * groove - 0.21 * seam - 0.15 * bell(y - hem(x), 0.21));
        shape[k + 1] = 128 + 17 * bone * blade - 14 * groove - 18 * seam;
      }
    }
    // 오래된 붉은 자국·갈색 착색은 고정 지도에만 그려 점수, 진정률과 확인등에서 분리한다.
    let state = seed ^ 0x35db2;
    const rand = () => (state = (Math.imul(1664525, state) + 1013904223) >>> 0) / 4294967296;
    const scale = featureSize / uvSize;
    for (let i = 0; i < 155; i++) {
      const x = rand() * 10 - 5, y = rand() * 15 - 9.3;
      if (!regions(x, y).ok) continue;
      const u = (x - x0) * scale - 0.5, v = (y - y0) * scale - 0.5;
      const r = (0.041 + 0.129 * rand() ** 2) * scale, channel = rand() < 0.55 ? 0 : 1;
      const alpha = 55 + 132 * rand(), skew = rand() * 0.6 - 0.3;
      for (let j = Math.ceil(v - r); j <= v + r; j++) for (let k = Math.ceil(u - 1.4*r); k <= u + 1.4*r; k++) {
        const dy = (j - v) / r, dx = (k - u) / r - dy * skew;
        const t = clamp(1 - sq(dx) - 1.32 * sq(dy));
        const off = 4 * (j * featureSize + k) + channel;
        features[off] = Math.max(features[off], alpha * t * t);
      }
    }
    return { featureMap: texture(features, featureSize), zoneMap: texture(zones, zoneSize), shapeMap: texture(shape, zoneSize) };
  }
  return { P, isBack: true, height, inside, regions, drawMaps, width };
}

function texture(bytes, size) {
  const t = new THREE.DataTexture(bytes, size, size, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = t.needsUpdate = true;
  return t;
}

// 각 열을 두 단 사이에서 단조 보간한다. 축소 인덱스에서도 왼쪽 아래 → 오른쪽 위로 +Z 감기.
function cloth(material, half, nx, ny, bottom, top, z) {
  const geo = new THREE.PlaneGeometry(2 * half, 1, nx, ny);
  const pos = geo.attributes.position, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), t = 0.5 + pos.getY(i);
    const y = bottom(x) + t * (top(x) - bottom(x));
    pos.setXYZ(i, x, y, z(x, y));
    uv.setXY(i, x / 9.6, y / 7.6);
  }
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = mesh.receiveShadow = true;
  return { mesh, heightAt: (x, y) => Math.abs(x) <= half && y >= bottom(x) && y <= top(x) ? z(x, y) : null };
}

export function buildBackWrap(back, material) {
  const top = x => 15.08 - 0.18 * x * x;
  return cloth(material, 3.37, 96, 80, wrapEdge, top, (x, y) => {
    const t = (y - wrapEdge(x)) / (top(x) - wrapEdge(x));
    const d = y - wrapEdge(x), a = Math.abs(x);
    const base = back.height(x, Math.min(y, 9.8)) + 0.12;
    const dome = 4.98 * section(sq(x / 3.37) + sq((y - 11.35) / 3.8));
    const folds = 0.11 * Math.sin(4.46 * x + y * 1.74) + 0.061 * Math.sin(7.6 * x - y * 3.27);
    const band = 0.39 * bell(d - 0.39, 0.24) + 0.19 * bell(d - 1.14 - 0.2 * x, 0.48);
    return -0.29 + (union(base + 0.24, dome, 0.4) + band + folds * smooth(0, 1.3, d))
      * smooth(3.37, 2.85, a) * smooth(1, 0.69, t);
  });
}

export function buildWaistTowel(back, material) {
  return cloth(material, 9.54, 144, 88, () => -24, hem, (x, y) => {
    const d = hem(x) - y;
    const base = back.height(x, Math.max(-10.48, y));
    const fold = 0.16 * Math.sin(x * 1.55 - y * 0.39) + 0.08 * Math.sin(x * 3.1 + y * 0.75);
    const roll = 0.33 * bell(d - 0.34, 0.23) + 0.1 * bell(d - 0.91, 0.12);
    const core = 3.39 * section(sq(x / (6.62 + 1.28 * smooth(0, 6, d))));
    const fabric = union(base + 0.17, core, 0.88) + roll + fold * smooth(0.41, 1.93, d);
    const resting = union(fabric, 1.03 + 0.47 * smooth(6.12, 8.62, Math.abs(x)) + fold, 0.83);
    return resting - (resting + 0.26) * smooth(8.72, 9.54, Math.abs(x));
  });
}
