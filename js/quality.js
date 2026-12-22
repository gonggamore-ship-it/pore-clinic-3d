import * as THREE from 'three';
import { applyClinicEnvironment } from './env.js';

export const QUALITY = ['자동', '낮음', '보통', '높음'].map(label => ({ label }));
export const LEVELS = [
  { ratio: 0.75, shadow: 0, skin: 2, props: 2.5, hair: 0.24, room: 512, micro: 320, texture: 1024, zone: 512 },
  { ratio: 1.5, shadow: 512, skin: 1.5, props: 1.6, hair: 0.75, room: 1024, micro: 800, texture: 1536, zone: 768 },
  { ratio: 2, shadow: 2048, skin: 1, props: 1, hair: 1, room: 2048, micro: Infinity, texture: 2048, zone: 1024 },
];

export function initialLevel(nav, width, height, coarse) {
  const touch = nav.maxTouchPoints > 0 || coarse;
  const small = Math.min(width, height) <= 540;
  const cores = nav.hardwareConcurrency || 6, ram = nav.deviceMemory || 6;
  if (cores <= 4 || ram <= 3 || (touch && small)) return 0;
  return touch || small || cores < 8 || ram < 8 ? 1 : 2;
}

// 탭 복귀, 손님 교체, 캡처 등 단발성 지연은 제외하고 느린 프레임의 비율을 본다.
export class FrameBudget {
  constructor() { this.reset(); }
  reset() {
    this.time = this.frames = this.slow = 0;
  }
  sample(dt) {
    if (!(dt > 0) || dt > 0.5) return false;
    this.time += dt;
    this.frames++;
    if (dt > 0.028) this.slow++;
    if (this.time < 1.2) return false;
    const down = this.slow > this.frames * 0.65;
    this.reset();
    return down;
  }
}

// PlaneGeometry의 원래 위치·법선·UV 버퍼를 유지한다. 1.5칸이면 2,1칸을 번갈아 건넌다.
const originals = new WeakMap();
function sourceIndex(geo) {
  if (!originals.has(geo.index)) originals.set(geo.index, geo.index.array.slice());
  return originals.get(geo.index);
}

// 원본 삼각형을 격자 칸별로 묶는다(칸 = 세 정점의 가장 작은 행·열).
const buckets = new WeakMap();
function cellBuckets(src, row, nx, ny) {
  if (buckets.has(src)) return buckets.get(src);
  const cells = nx * ny, start = new Int32Array(cells + 1), cellOf = new Int32Array(src.length / 3);
  for (let t = 0; t < cellOf.length; t++) {
    const a = src[3*t], b = src[3*t+1], c = src[3*t+2];
    const cy = Math.min(Math.floor(a / row), Math.floor(b / row), Math.floor(c / row));
    const cx = Math.min(a % row, b % row, c % row);
    cellOf[t] = cy * nx + cx;
    start[cellOf[t] + 1]++;
  }
  for (let i = 0; i < cells; i++) start[i + 1] += start[i];
  const tris = new Int32Array(cellOf.length), fill = start.slice(0, cells);
  for (let t = 0; t < cellOf.length; t++) tris[fill[cellOf[t]]++] = t;
  const b = { start, tris };
  buckets.set(src, b);
  return b;
}

export function gridDetail(geo, stride, inside = null) {
  const { widthSegments: nx, heightSegments: ny } = geo.parameters;
  const src = sourceIndex(geo), out = geo.index.array;
  if (stride === 1) {
    out.set(src);
    geo.setDrawRange(0, src.length);
  } else {
    const row = nx + 1;
    // 소품의 잘린 단(얼굴 둘레의 머리 타월 단, 옷깃)이 걸친 칸은 원래 삼각형을 그대로 쓴다.
    // 성긴 사각형으로 덮으면 단이 톱니처럼 보인다(저화질 전체 보기에서 얼굴 둘레).
    const cellsOf = inside ? null : cellBuckets(src, row, nx, ny);
    let count = 0;
    const xy = geo.attributes.position.array;
    function triangle(a, b, c) {
      // 원본 소품의 잘린 경계는 정점이 옷깃·타월 단으로 이동한다.
      // 간격을 넓히며 겹치거나 안으로 접힌 경계 조각만 제외한다.
      if (!inside && (xy[3*b] - xy[3*a]) * (xy[3*c+1] - xy[3*a+1]) <=
          (xy[3*b+1] - xy[3*a+1]) * (xy[3*c] - xy[3*a])) return;
      out[count++] = a; out[count++] = b; out[count++] = c;
    }
    for (let j = 0, y = 0; y < ny; j++) {
      const yn = Math.min(ny, Math.round((j + 1) * stride));
      for (let i = 0, x = 0; x < nx; i++) {
        const xn = Math.min(nx, Math.round((i + 1) * stride));
        const a = y * row + x, b = y * row + xn, c = yn * row + x, d = yn * row + xn;
        let keep;
        if (inside) keep = inside[a] || inside[b] || inside[c] || inside[d];
        else {
          let full = 0, any = 0;
          for (let cy = y; cy < yn; cy++) for (let cx = x; cx < xn; cx++) {
            const k = cy * nx + cx, n = cellsOf.start[k + 1] - cellsOf.start[k];
            if (n >= 2) full++;
            if (n) any++;
          }
          keep = any && full === (yn - y) * (xn - x);
          if (any && !keep) {
            for (let cy = y; cy < yn; cy++) for (let cx = x; cx < xn; cx++) {
              const k = cy * nx + cx;
              for (let q = cellsOf.start[k]; q < cellsOf.start[k + 1]; q++) {
                const t = 3 * cellsOf.tris[q];
                triangle(src[t], src[t + 1], src[t + 2]);
              }
            }
          }
        }
        if (keep) {
          triangle(a, c, b);
          triangle(c, d, b);
        }
        x = xn;
      }
      y = yn;
    }
    // computeVertexNormals는 drawRange 밖까지 읽는다. 타월의 이전 면은 지운다.
    out.fill(0, count);
    geo.setDrawRange(0, count);
  }
  geo.index.needsUpdate = true;
}

export function hairDetail(group, ratio) {
  for (const { geometry: geo } of group.children) {
    const src = sourceIndex(geo), dst = geo.index.array, fiber = geo.attributes.fiber;
    let count = 0, strand = -1, keep = false;
    for (let i = 0; i < src.length; i += 6) {
      // fiber.w는 각 가닥의 뿌리에서만 0이다. 한쪽 눈만 사라지지 않도록 가닥별로 표본화.
      if (fiber.array[4 * src[i] + 3] === 0) {
        strand++;
        keep = Math.floor((strand + 1) * ratio) !== Math.floor(strand * ratio);
      }
      if (keep) for (let j = 0; j < 6; j++) dst[count++] = src[i + j];
    }
    geo.setDrawRange(0, count);
    geo.index.needsUpdate = true;
  }
}

// 보통 화질의 PCF는 시야 밖에서 드리우는 그림자도 필요하다. 남는 인덱스 공간에
// 성긴 전체 격자를 두고 그림자 패스에서만 선택한다. 위치·법선은 그대로 공유한다.
function prepareGrid(mesh, stride, inside, pcf) {
  const geo = mesh.geometry;
  delete mesh.onBeforeShadow;
  delete mesh.onAfterShadow;
  mesh.material.shadowSide = pcf ? THREE.FrontSide : null;
  geo.index.clearUpdateRanges();
  let shadow;
  if (pcf && mesh.castShadow) {
    gridDetail(geo, 3, inside);
    shadow = geo.index.array.slice(0, geo.drawRange.count);
  }
  gridDetail(geo, stride, inside);
  if (!shadow) return true;
  const offset = geo.drawRange.count;
  // 잘린 경계가 너무 복잡한 경우 이 메시만 항상 전체를 그린다.
  if (offset + shadow.length > geo.index.count) return false;
  const count = shadow.length;
  geo.index.array.set(shadow, offset);
  let viewCount;
  mesh.onBeforeShadow = () => {
    viewCount = geo.drawRange.count;
    geo.setDrawRange(offset, count);
  };
  mesh.onAfterShadow = () => geo.setDrawRange(0, viewCount);
  return true;
}

export function sceneDetail(q, { renderer, key, surface, skinMesh, facialHair, headWrap, gown, pillow, towel, microRenderer }) {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, q.ratio));
  const shadows = renderer.shadowMap;
  shadows.enabled = key.castShadow = q.shadow > 0;
  shadows.autoUpdate = false;
  shadows.needsUpdate = shadows.enabled;
  shadows.type = q.shadow === 2048 ? THREE.VSMShadowMap : THREE.PCFShadowMap;
  if (!shadows.enabled || key.shadow.mapSize.x !== q.shadow) {
    for (const slot of ['map', 'mapPass']) {
      key.shadow[slot]?.dispose();
      key.shadow[slot] = null;
    }
    if (shadows.enabled) key.shadow.mapSize.set(q.shadow, q.shadow);
  }
  key.shadow.blurSamples = 16;
  const pcf = q.shadow === 512;
  const grids = [skinMesh, headWrap.mesh, gown.mesh, pillow.mesh].filter(mesh =>
    mesh === skinMesh ? prepareGrid(mesh, q.skin, surface.inside, pcf) : prepareGrid(mesh, q.props, null, pcf));
  if (facialHair) {
    hairDetail(facialHair.group, q.hair);
    for (const mesh of facialHair.group.children) mesh.castShadow = false;
  }
  gridDetail(towel.geo, q.skin);
  microRenderer.limit = q.micro;
  return grids;
}

// 작은 파노라마를 먼저 만들어 반사와 배경에 공유한다. 원본 크기는 기존 로더를 사용한다.
export class Room {
  constructor(renderer, scene) {
    this.renderer = renderer;
    this.scene = scene;
    this.studio = scene.environment;
  }
  async set(width) {
    if (width === this.width) return;
    this.width = width;
    const { renderer, scene } = this;
    const next = new THREE.Scene();
    let handle;
    if (width === 2048) {
      handle = await applyClinicEnvironment(renderer, next, { intensity: 0.55, blur: 0.6 });
    } else {
      const source = await new THREE.TextureLoader().loadAsync(new URL('../assets/clinic.jpg', import.meta.url).href);
      const c = document.createElement('canvas');
      c.width = width; c.height = width / 2;
      c.getContext('2d').drawImage(source.image, 0, 0, width, width / 2);
      source.dispose();
      const room = new THREE.CanvasTexture(c);
      room.colorSpace = THREE.SRGBColorSpace;
      room.mapping = THREE.EquirectangularReflectionMapping;
      next.background = next.environment = room;
      handle = { dispose: () => room.dispose() };
    }
    if (width !== this.width) { handle.dispose(); return; }
    this.current?.dispose();
    this.current = handle;
    scene.environment = next.environment;
    scene.background = next.background;
    scene.environmentIntensity = scene.backgroundIntensity = 0.55;
    scene.backgroundBlurriness = 0.6;
    scene.environmentRotation.set(Math.PI / 2, 0, 0);
    scene.backgroundRotation.copy(scene.environmentRotation);
    this.studio?.dispose();
    this.studio = null;
  }
}
