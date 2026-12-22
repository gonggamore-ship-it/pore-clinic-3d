// 꾹! 모공 클리닉 3D — 메인 게임 루프
import * as THREE from 'three';
import * as SM from './materials/smartMaterials.js';
import { FrameBudget, initialLevel, LEVELS, QUALITY, sceneDetail, Room } from './quality.js';
import { PerfDisplay, RenderPolicy } from './renderPolicy.js';
import { SkinTiles } from './skinTiles.js';
import { SkinSurface } from './surface.js';
import { LAYOUT, faceParams, buildFace, buildHeadWrap, buildGown, buildPillow } from './face.js';
import { buildBack, buildBackWrap, buildWaistTowel } from './back.js';
import { buildHair } from './hair.js';
import { Worm, makeHairStub } from './sebum.js';
import { Tools, fingerSpread } from './tools.js';
import { Towel } from './towel.js';
import { Sfx } from './audio.js';
import { CUSTOMERS, DENSITY, COOL_SECONDS, AMOUNT, WHITE, REALISM, microCount, SPECIAL, AIM } from './data.js';
import { populateMicro, squeezeArea, startSqueeze, advanceSqueeze } from './micro.js';
import { MicroRenderer } from './microRenderer.js';
import { startPush, advancePush, liftPush, bladeDents, availableLength } from './spatula.js';
import { PoreStrip, backStripShape } from './strip.js';
import { defaultZones, focusRegion, regionPlan, zoneNames, BACK_ZONES, ZONES } from './regions.js';
import { PoreEffects } from './pores.js';
import { placeLarge } from './placement.js';
import { loadProgress, award, unlocked } from './progress.js';
import { depthStamp, workSpecial, longBreak, canRelease, PAPULE_HEAT } from './special.js';
import { startVacuum, advanceVacuum, stopVacuum, NOZZLES } from './vacuum.js';
import { gripTarget, startGrip, dragGrip, gripFrame, releaseGrip } from './tweezers.js';
import { TONER_RADIUS, COLD_RADIUS, zoneOf, looseCount, careScore } from './care.js';

const $ = id => document.getElementById(id);
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const UNIT_MM = 9; // 1 유닛 ≈ 9mm (얼굴 전체 기준)

// ---------------------------------------------------------------- 렌더러/씬
const canvas = $('c');
const deviceLevel = () => initialLevel(navigator, window.innerWidth, window.innerHeight, window.matchMedia('(pointer: coarse)').matches);
const budget = new FrameBudget();
const policy = new RenderPolicy();
const qualityKey = 'kkuk-pore-clinic:quality:v1';
function savedQuality() {
  try {
    const n = Number(localStorage.getItem(qualityKey));
    if (Number.isInteger(n) && QUALITY[n]) return n;
  } catch { /* 저장소 없이 자동으로 시작 */ }
  return 0;
}
const preferred = savedQuality();
let level = preferred ? preferred - 1 : deviceLevel();
let skinTiles = null, reduced = false;
const query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: level > 0, alpha: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, LEVELS[level].ratio));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = false;
renderer.shadowMap.autoUpdate = false;
const perf = query.has('perf') ? new PerfDisplay(renderer, $('perf'), query.has('gpu')) : null;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
scene.environment = SM.createStudioEnvironment(renderer);
scene.environmentIntensity = 0.3;
const room = new Room(renderer, scene);

const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 260);

// 매크로 피부 사진 조명: 낮은 각도의 키 라이트(요철) + 카메라 링 라이트(광택)
const key = new THREE.DirectionalLight(0xfff7f0, 2.6);
key.position.set(-8, 5, 6.5);
key.castShadow = true;
key.shadow.mapSize.set(1024, 1024);
const sc = key.shadow.camera;
sc.left = -8; sc.right = 8; sc.top = 8; sc.bottom = -8; sc.near = 1; sc.far = 80;
key.shadow.bias = -0.0006;
key.shadow.normalBias = 0.03;
key.shadow.radius = 9;
key.shadow.blurSamples = 16;
// 누워 있는 손님 위 천장 조명: 거의 위에서, 살짝 머리 쪽·왼쪽에서 비춤 → 코 그림자가 짧고 부드럽게
const KEY_DIR = new THREE.Vector3(-4.2, 4.4, 9.8).normalize();
scene.add(key, key.target);
// 그림자 범위를 보이는 영역에 맞춰서 (멀리서는 얼굴 전체, 가까이서는 선명하게)
const PENUMBRA = 0.22; // 반그림자 폭(유닛). 큰 소프트박스라 그림자 가장자리가 수 mm 번짐
function fitShadow(cx, cy, cz, half) {
  // 그림자를 쓰지 않아도 키 라이트 방향은 일정해야 한다.
  if (!level) return;
  half = Math.max(5, Math.min(17, half));
  key.shadow.radius = level === 1 ? 1.35 : Math.max(3, Math.min(22, PENUMBRA * key.shadow.mapSize.x / (2 * half)));
  key.target.position.set(cx, cy, cz);
  key.position.set(cx, cy, cz).addScaledVector(KEY_DIR, 30);
  if (Math.abs(sc.right - half) > 0.05 * half) {
    sc.left = -half; sc.right = half; sc.top = half; sc.bottom = -half;
    sc.updateProjectionMatrix();
  }
}
const fill = new THREE.DirectionalLight(0xd8e4ff, 0.30);
fill.position.set(7, -3, 6);
scene.add(fill);
const ringLight = new THREE.DirectionalLight(0xfff6ee, 0.32);
scene.add(ringLight, ringLight.target);

// ---------------------------------------------------------------- 재질
const M = {
  glove: SM.createGloveMaterial(0x7b8fe0),
  steel: SM.createSteelMaterial(),
  towel: SM.createTowelMaterial(),
  wipe: SM.createWipeMaterial(),
  cotton: SM.createCottonMaterial(),
  hair: SM.createHairMaterial(),
  linen: SM.createLinenMaterial(0xd3d9dc),
  gown: SM.createLinenMaterial(0x93b8b1),
  hub: new THREE.MeshPhysicalMaterial({ color: 0x5fb7ff, roughness: 0.25, transmission: 0, clearcoat: 0.6 }),
  hub2: new THREE.MeshPhysicalMaterial({ color: 0xf3f6fa, roughness: 0.3, clearcoat: 0.5 }),
  plug: new THREE.MeshStandardMaterial({ color: 0x492b1f, roughness: 0.54, flatShading: true }),
};

// ---------------------------------------------------------------- 피부
const SKIN_SIZE = LAYOUT.uvSize;   // UV 1 = 25 유닛
const surface = new SkinSurface(LAYOUT);
const skinMesh = new THREE.Mesh(surface.geometry, new THREE.MeshStandardMaterial({ color: 0xd9a88a }));
skinMesh.receiveShadow = true;
skinMesh.castShadow = true;
scene.add(skinMesh);
let skin = null; // createSkinSmartMaterial 결과
let face = null;  // 현재 시술 부위의 높이장 하나만 유지한다.
let faceMaps = null;
let facialHair = null; // 3D 눈썹·속눈썹
let headWrap = null, gown = null;
const pillow = buildPillow(M.linen);
scene.add(pillow.mesh);

const tools = new Tools(scene, surface, M);
const towel = new Towel(scene, surface, M.towel);
const sfx = new Sfx();
const microRenderer = new MicroRenderer(scene, surface);
const wormGroup = new THREE.Group();
scene.add(wormGroup);
const stubGroup = new THREE.Group();
scene.add(stubGroup);

// ---------------------------------------------------------------- 상태
const G = {
  phase: 'loading', siteIdx: 0, otherZones: null,
  zones: defaultZones(CUSTOMERS[0]), poreIdx: 1, bloodIdx: 1, progress: loadProgress(),
  custIdx: 0, densityIdx: 1, amountIdx: 1, whiteIdx: 1, realIdx: 1,
  specialIdx: 1, aimIdx: 1, qualityIdx: preferred, nozzle: 1, power: 1,
  tips: new Set(), inspection: null,
  lesions: [], worms: [], micro: null, orbit: false,
  heat: 0, steam: 0,
  tool: 'finger',
  strip: null, bladeDir: Math.PI / 2, scrapes: new Map(),
  press: null,
  pointer: null,     // 마우스 호버 지점 (Vector3)
  touchMode: false,
  stats: null,
  finishArmed: 0,
  finishing: false, care: null, uv: 0, peekUntil: 0, lastCare: 'wipe',
  before: null,
  seedBump: 1,
  dtCap: 0.05,      // 프레임 시간 상한 (디버그용으로 조절 가능)
};

function applyQuality(next) {
  policy.invalidate();
  budget.reset();
  level = next;
  G.level = level;
  const q = LEVELS[level];
  const grids = sceneDetail(q, { renderer, key, surface, skinMesh, facialHair, headWrap, gown, pillow, towel, microRenderer });
  if (level === 0 && reduced) renderer.setPixelRatio(0.6);
  key.position.copy(KEY_DIR).multiplyScalar(30);
  key.target.position.set(0, 0, 0);
  skin.setLite(level === 0);
  skinTiles = level === 2 ? null : new SkinTiles(surface, grids);
  if (G.strip?.spikes) {
    G.strip.limit = Math.min(G.strip.limit, q.micro);
    G.strip.changed = true;
  }
  $('quality-note').textContent = G.qualityIdx ? '' : '현재 ' + QUALITY[level + 1].label;
  void room.set(q.room).then(() => { policy.dirty = true; }).catch(e => console.warn('진료실 파노라마를 불러오지 못해 기존 조명을 유지합니다.', e));
}

// ---------------------------------------------------------------- 카메라
const siteNames = ['얼굴', '등'];
const backMode = () => G.siteIdx === 1;
// 세로 폰의 위아래 도구 줄 사이에 목덜미부터 허리 수건 단까지 놓는다.
const BACK_BOX = { cx: 0, cy: -0.96, w: 13.3, h: 26.7 };
const FACE_BOX = { cx: 0, cy: -0.6, w: 17.0, h: 25.0 };
const overview = () => face?.isBack ? BACK_BOX : FACE_BOX;
let safeTop = 0, cameraMoving = false;
const CAM = { x: 0, y: -0.6, dist: 40, tx: 0, ty: -0.6, tdist: 40, focus: 5,
  yaw: 0, pitch: 0, tyaw: 0, tpitch: 0, view: 'full' };
const CAM_MIN = 2.6;
let CAM_MAX = 42;
const NEAR_WORK = 16;      // 이보다 가까우면 도구 사용, 멀면 탭 = 확대
const ZOOM_IN = 7.5;       // 탭했을 때 확대 거리
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
function fullDist(box = overview(), aspect = camera.aspect) {
  const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2;
  return Math.max(box.h / t, box.w / (t * aspect)) * 1.02;
}
function zoomT(d = CAM.dist) { return clamp((d - CAM_MIN) / (CAM_MAX - CAM_MIN)); }
function updateCamera(dt, snap = false) {
  const k = snap ? 1 : 1 - Math.exp(-dt * 9);
  CAM.x += (CAM.tx - CAM.x) * k;
  CAM.y += (CAM.ty - CAM.y) * k;
  CAM.dist += (CAM.tdist - CAM.dist) * k;
  // 가까이서는 그 지점 피부 높이, 멀리서는 얼굴 평균 높이를 바라봄
  // 피지가 빠져 높이가 변해도 카메라 초점은 손님의 원래 피부에 고정한다.
  const local = surface.inBounds(CAM.x, CAM.y) ? Math.max(0, surface.faceHeightAt(CAM.x, CAM.y)) : 0;
  const fz = THREE.MathUtils.lerp(local, face?.isBack ? 3.8 : 5.2, sstep(NEAR_WORK, CAM_MAX * 0.68, CAM.dist));
  CAM.focus += (fz - CAM.focus) * (snap ? 1 : 1 - Math.exp(-dt * 5));
  CAM.yaw += (CAM.tyaw - CAM.yaw) * k;
  CAM.pitch += (CAM.tpitch - CAM.pitch) * k;
  cameraMoving = Math.max(Math.abs(CAM.tx - CAM.x), Math.abs(CAM.ty - CAM.y),
    Math.abs(CAM.tdist - CAM.dist), Math.abs(CAM.tyaw - CAM.yaw), Math.abs(CAM.tpitch - CAM.pitch),
    Math.abs(fz - CAM.focus)) > 0.0005;
  placeCamera();
}

const ringOffset = new THREE.Vector3();
function placeCamera() {
  const yaw = THREE.MathUtils.degToRad(CAM.yaw), pitch = THREE.MathUtils.degToRad(CAM.pitch);
  const radius = CAM.dist * Math.cos(pitch);
  camera.position.set(CAM.x + radius * Math.sin(yaw), CAM.y - CAM.dist * Math.sin(pitch),
    CAM.focus + radius * Math.cos(yaw));
  camera.lookAt(CAM.x, CAM.y, CAM.focus);
  camera.updateMatrixWorld();
  ringOffset.set(0.6, 1.2, 0).applyQuaternion(camera.quaternion);
  ringLight.position.copy(camera.position).add(ringOffset);
  ringLight.target.position.set(CAM.x, CAM.y, CAM.focus);
  // 공전 시에도 보이는 네 모서리까지 포함하는 대각선 범위.
  const half = CAM.dist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * Math.hypot(1, camera.aspect);
  if (CAM.view === 'setup') fitShadow(0, overview().cy, CAM.focus, 16);
  else fitShadow(CAM.x, CAM.y, CAM.focus, half + 0.6);
}

// 팩 뒷면을 살펴보는 동안 원래 시점의 보간값과 목표값은 그대로 둔다.
function inspectCamera(dt) {
  const s = G.inspection, k = s.inspect(dt);
  const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const { half, h } = s.shape;
  const fit = Math.max(half / (0.8 * camera.aspect), h / 0.66) / tan;
  const distance = Math.max(1.35, (fit + Math.min(1.1, s.longest) + 0.36) / s.zoom);
  const eye = s.center.clone();
  eye.z += distance;
  camera.position.copy(s.startEye).lerp(eye, k);
  camera.lookAt(ringOffset.copy(s.startAim).lerp(s.center, k));
  camera.updateMatrixWorld();
  ringLight.position.copy(camera.position).add(ringOffset.set(0.6, 1.2, 0));
  ringLight.target.position.copy(s.center);
  fitShadow(s.center.x, s.center.y, s.center.z, 5);
}
function clampCam() {
  CAM_MAX = fullDist();
  CAM.tdist = clamp(CAM.tdist, CAM_MIN, CAM_MAX);
  // 보이는 범위가 얼굴 밖으로 많이 나가지 않게
  const vis = CAM.tdist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const lock = 1 - sstep(0.7, 1.0, zoomT(CAM.tdist));
  const limX = Math.max(0, 7.8 - vis * camera.aspect * 0.5) * lock;
  const limY = Math.max(0, 10.8 - vis * 0.5) * lock;
  const box = overview();
  CAM.tx = clamp(CAM.tx, box.cx - limX, box.cx + limX);
  CAM.ty = clamp(CAM.ty, box.cy - limY, box.cy + limY * (face?.isBack ? 1 : 0.85));
}
function resetCamera(snap) {
  CAM.view = 'full';
  CAM.tyaw = CAM.tpitch = 0;
  CAM_MAX = fullDist();
  CAM.tx = overview().cx; CAM.ty = overview().cy; CAM.tdist = CAM_MAX;
  if (snap) updateCamera(0, true);
}

// 양쪽 콧볼 경계와 중앙 피부 높이 차이까지 반영해 화면 폭을 정한다.
function noseCamera(snap = false) {
  if (face.isBack) return focusCamera(snap);
  const P = face.P, wing = P.alarW * P.alarFlare;
  const y = P.yTip + 0.12;
  const edge = side => {
    let x = P.noseW * 0.6;
    while (x < wing + 0.55 && face.regions(side * x, y).nose > 0.008) x += 0.025;
    return side * (x + 0.17);
  };
  const left = edge(-1), right = edge(1);
  CAM.view = 'nose';
  CAM.tyaw = CAM.tpitch = 0;
  CAM.tx = (left + right) / 2;
  const eye = P.eyeY - 0.5, lip = P.mouthY + 0.69 * P.lipFull;
  const wide = sstep(1, 1.9, camera.aspect);
  CAM.ty = THREE.MathUtils.lerp((eye + lip) * 0.5 - 0.13, P.yTip + 0.12, wide);
  const depth = surface.faceHeightAt(CAM.tx, CAM.ty)
    - (surface.faceHeightAt(left, y) + surface.faceHeightAt(right, y)) * 0.5;
  const scale = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const across = (right - left) / (0.7 * scale * camera.aspect) - depth;
  // 가로로 긴 화면에서는 코끝과 양쪽 주름이 잘리지 않도록 최소 높이 확보.
  // 감은 눈 아래쪽부터 윗입술까지 들어오게(넓은 화면 기준). 세로 화면은 코 폭 기준이 우선.
  const minHeight = Math.max(1.54 + 0.16 * P.noseH, (eye - lip) * 0.85);
  CAM.tdist = clamp(Math.max(across, minHeight / scale), CAM_MIN, NEAR_WORK - 0.5);
  if (snap) updateCamera(0, true);
}
// 코는 기존 콧볼 구도를 유지하고, 나머지는 실제로 피지가 있는 쪽을 정면으로 잡는다.
function focusCamera(snap = false) {
  const { key, x, y } = G.focus;
  if (key === 'nose') return noseCamera(snap);
  CAM.view = 'region';
  CAM.tyaw = CAM.tpitch = 0;
  CAM.tx = x; CAM.ty = y;
  const scale = 2 * Math.tan(camera.fov * Math.PI / 360);
  const width = { cheek: 4.8, forehead: 6.2, glabella: 3.1, chin: 5.6,
    nape: 3.45, shoulder: 4.6, scapula: 4.6, spine: 5.1, lumbar: 5.35 }[key];
  CAM.tdist = clamp(Math.max(width / camera.aspect, 3.6) / scale, CAM_MIN, NEAR_WORK - 0.5);
  if (snap) updateCamera(0, true);
}

// 설정 시트 위의 빈 곳에 시술 부위를 담는다.
function setupCamera() {
  CAM.view = 'setup';
  CAM.tyaw = CAM.tpitch = 0;
  const sheet = $('scr-setup').querySelector('.sheet-inner');
  const w = window.innerWidth, h = window.innerHeight;
  const side = sheet.offsetLeft > 1;
  const left = 0, right = side ? sheet.offsetLeft : w;
  const top = side ? safeTop : $('scr-setup').querySelector('.setup-head').getBoundingClientRect().bottom;
  const bottom = side ? h : sheet.offsetTop;
  const t = 2 * Math.tan(camera.fov * Math.PI / 360);
  const visH = Math.max((face.isBack ? 24.2 : 21.6) * h / Math.max(1, bottom - top),
    17.4 * h / Math.max(1, right - left));
  CAM.tdist = visH / t;
  CAM.tx = overview().cx + (w - left - right) * 0.5 * visH / h;
  CAM.ty = overview().cy - (h - top - bottom) * 0.5 * visH / h;
}
function zoomTo(x, y, d) { CAM.view = 'custom'; CAM.tx = x; CAM.ty = y; CAM.tdist = d; clampCam(); }

function resize() {
  policy.invalidate();
  const w = window.innerWidth, h = window.innerHeight;
  const style = window.getComputedStyle?.(document.documentElement);
  safeTop = parseFloat(style?.getPropertyValue('--safe-t')) || 0;
  const safeBottom = parseFloat(style?.getPropertyValue('--safe-b')) || 0;
  // 상단 안내와 마무리 도구 사이에 목덜미부터 허리 위까지 담는다.
  const roomY = Math.max(0.55, 1 - (214 + safeTop + safeBottom) / h);
  BACK_BOX.h = w < h ? Math.max(26.7, 18.7 / roomY) : 26.7;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // 폭이 좁은 휴대폰에서도 큰 코가 작업 거리 밖으로 밀리지 않게 한다.
  camera.fov = w < h ? clamp(2 * Math.atan(0.211 / camera.aspect) * 180 / Math.PI, 42, 60) : 32;
  camera.updateProjectionMatrix();
  CAM_MAX = fullDist();
  if (G.phase === 'setup') { setupCamera(); updateCamera(0, true); }
  if (G.phase === 'title') CAM.tdist = CAM_MAX * (camera.aspect < 1 ? .84 : .96);
  if (G.phase === 'play') revealTool();
  if (G.finishing) locateLamp();
  if (G.uv) fitLightRow();
  if ((CAM.view === 'nose' || CAM.view === 'region') && face) {
    const { tyaw, tpitch } = CAM;
    if (CAM.view === 'region') focusCamera(); else noseCamera();
    Object.assign(CAM, { tyaw, tpitch });
  } else if (CAM.view === 'full') CAM.tdist = CAM_MAX;
  else if (CAM.view !== 'setup' && CAM.view !== 'title') clampCam();
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- 난수
function mulberry(seed) {
  let a = seed >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- 손님/피부 생성
const LOADING = $('loading');
function showLoading(on, text) {
  LOADING.classList.toggle('hidden', !on);
  if (text) $('loading-text').textContent = text;
}

let builtCust = -1, builtLevel = -1;
function releaseSkin(changed) {
  clearLesions();
  G.care = G.effects = G.scan = hoverTarget = null;
  if (skin) skin.dispose();
  else skinMesh.material.dispose();
  skin = skinMesh.material = null;
  if (faceMaps) for (const map of Object.values(faceMaps)) map.dispose();
  faceMaps = null;
  if (!changed) return;
  facialHair?.dispose();
  for (const o of [headWrap, gown]) if (o) { scene.remove(o.mesh); o.mesh.geometry.dispose(); }
  facialHair = headWrap = gown = face = null;
  surface.insideFn = () => false;
}
async function buildCustomer(force = false) {
  const cust = CUSTOMERS[G.custIdx];
  const back = backMode();
  const changed = !face || builtCust !== G.custIdx || !!face.isBack !== back;
  if (force || changed || builtLevel !== level || !skin) {
    showLoading(true, back ? '등을 만드는 중…' : '얼굴을 만드는 중…');
    $('scr-setup').inert = true;
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const q = LEVELS[level];
    releaseSkin(changed);
    const P = back ? { ...cust.back, seed: cust.seed } : faceParams(cust);
    if (changed) {
      face = back ? buildBack(P) : buildFace(P);
      surface.setShape(face.height, face.inside);
      if (!back) {
        facialHair = buildHair(face, surface, P, { seed: cust.seed });
        scene.add(facialHair.group);
      }
    }
    faceMaps = face.drawMaps(q.texture, q.zone);
    skin = SM.createSkinSmartMaterial(renderer, {
      preset: cust.preset, seed: cust.seed * 101 + 7, textureSize: q.texture, maskSize: q.texture,
      lite: level === 0, detailSize: level === 0 ? 512 : 1024,
      worldSize: SKIN_SIZE, unitMM: UNIT_MM, realism: REALISM[G.realIdx].value,
      featureMap: faceMaps.featureMap, zoneMap: faceMaps.zoneMap, shapeMap: faceMaps.shapeMap ?? null,
      back, face: back ? {} : {
        lipColor: P.lipColor, browColor: P.browColor, stubbleColor: P.stubbleColor, stubble: P.stubble,
        yTip: P.yTip, mouthY: P.mouthY, mouthW: P.mouthW, lipFull: P.lipFull,
      },
    });
    skinMesh.material = skin.material;
    // 머리 타월·가운
    if (changed) {
      headWrap = back ? buildBackWrap(face, M.towel) : buildHeadWrap(face, surface, M.towel);
      gown = back ? buildWaistTowel(face, M.gown) : buildGown(face, surface, M.gown);
      towel.fit(back);
      scene.add(headWrap.mesh, gown.mesh);
    }
    applyQuality(level);
    towel.setSupport((x, y) => {
      // 여드름 볼록함(dyn)까지 포함해야 타월 위로 고름이 비치지 않음
      const sk = surface.inBounds(x, y) && face.inside(x, y) ? surface.heightAt(x, y) + 0.04 : 0.12;
      const w = headWrap.heightAt(x, y);
      const waist = back ? gown.heightAt(x, y) : null;
      return Math.max(sk, w ?? 0.12, waist ?? 0.12, 0.12);
    });
    builtCust = G.custIdx;
    builtLevel = level;
    $('scr-setup').inert = false;
    showLoading(false);
  } else if (G.level !== level) applyQuality(level);
  populate();
}

function clearLesions() {
  removeStrip();
  tools.vacuum.clear();
  for (const m of G.lesions) if (m.type === 'buried') depthStamp(faceMaps.shapeMap, surface, m, -1);
  G.scrapes.clear();
  G.bladeDir = Math.PI / 2;
  microRenderer.clear();
  G.micro = null;
  G.lastDyn = G.releaseDyn = null;
  clearTimeout(G.recordTimer);
  $('hud-record').classList.add('hidden');
  for (const w of G.worms) { wormGroup.remove(w.group); w.dispose(); }
  G.worms = [];
  for (const l of G.lesions) if (l.stub) { stubGroup.remove(l.stub); l.stub.geometry.dispose(); }
  G.lesions = [];
}

function populate() {
  policy.invalidate();
  const cust = CUSTOMERS[G.custIdx];
  const amount = AMOUNT[G.amountIdx];
  if (G.micro) clearLesions();
  surface.restore();
  skin.clearMasks();
  G.care = skin.care;
  G.finishing = false;
  G.lastCare = 'wipe';
  G.peekUntil = 0;
  G.scan = G.pat = null;
  setLight(0);
  resetFinish();
  skin.setGlobal({ heat: 0, steam: 0, realism: REALISM[G.realIdx].value });
  G.heat = 0; G.steam = 0;

  const seed = cust.seed * 977 + G.seedBump * 13;
  const rand = mulberry(seed + G.densityIdx * 131 + G.whiteIdx * 7);
  const plan = regionPlan(face, G.zones);
  const list = G.lesions = placeLarge(plan, cust, G, rand);
  for (const l of list) paintLesion(l);
  G.micro = populateMicro(face, faceMaps.zoneMap, list, cust, G.densityIdx, amount.len, mulberry(seed + 515), plan);
  G.effects = new PoreEffects(surface, skin, G.micro, list, G, REALISM[G.realIdx].value);
  G.focus = focusRegion(list, G.micro.items, face.isBack);
  const name = zoneNames(face)[G.focus.key];
  $('focus-label').textContent = face.isBack ? '확대' : name + (G.focus.key === 'glabella' || G.focus.key === 'chin' ? '으로' : '로');
  $('btn-nose').title = face.isBack ? name + ' 확대 (N)' : $('focus-label').textContent + ' 돌아가기 (N)';
  $('btn-full').title = siteNames[G.siteIdx] + ' 전체 보기 (0)';
  $('tool-strip').title = face.isBack ? '등에 붙이는 모공 팩 (6)' : '모공 팩 (6)';
  // stamp는 CPU에서 사각형만 누적한다. 전체 업로드는 다음 skin.update() 한 번.
  const texel = SKIN_SIZE / G.care.size;
  for (const m of G.micro.items) {
    const [u, v] = uvOf(m.x, m.y);
    m.stampR = Math.min(Math.max(m.stampR, 1.15 * texel), Math.max(m.pitch * 0.41, 0.82 * texel));
    // 옅은 갈색 번짐 + 진한 심 (경계가 딱 떨어지는 검은 원이 되지 않게)
    skin.stamp(u, v, m.stampR * 1.75 / SKIN_SIZE, { comedo: m.dark * 0.27 });
    skin.stamp(u, v, m.stampR / SKIN_SIZE, { comedo: m.dark });
  }
  surface.commit();
  G.stats = {
    site: face.isBack ? 'back' : 'face',
    total: list.length + G.micro.items.length, done: 0, microDone: 0, worms: 0, wiped: 0, longest: 0, totalLen: 0,
    irritation: 0, needle: 0, broke: 0, disinfected: 0, stripPieces: 0, start: performance.now(),
    vacuumPieces: 0, specialDone: 0, specialTotal: list.filter(l => l.special).length,
  };
  updateHUD();
}

function uvOf(x, y) { return surface.toUV(x, y); }
// 반지름은 "10유닛 패치 기준 UV"로 적혀 있으므로 실제 패치 크기에 맞게 환산
const W2UV = 1 / 10;
function skinStamp(u, v, r, values, mode) { skin.stamp(u, v, r * (10 / SKIN_SIZE), values, mode); }

function paintLesion(l) {
  const [u, v] = uvOf(l.x, l.y);
  const R = REALISM[G.realIdx].value;
  if (l.type === 'buried') {
    depthStamp(faceMaps.shapeMap, surface, l, 0);
    surface.addBump(l.x, l.y, 0.092, 0.014);
  } else if (l.special || l.type === 'blackhead' || l.type === 'filament' || l.type === 'hairy') {
    // 산화된 플러그: 짙은 코어 + 갈색 번짐 + 살짝 솟은 마개
    skinStamp(u, v, l.r * 2.1 * W2UV + 0.0012, { comedo: l.dark * 0.32 });
    skinStamp(u, v, l.r * 1.0 * W2UV + 0.0006, { comedo: l.dark });
    surface.addBump(l.x, l.y, l.r * 1.1, l.special ? 0.026 : 0.012);
    if (l.type === 'hairy') {
      l.stub = makeHairStub(surface, l.x, l.y, l.angle, M.hair);
      stubGroup.add(l.stub);
      skinStamp(u, v, 0.012, { redness: 0.25 });
    }
  } else if (l.type === 'papule' || l.type === 'cyst') {
    const deep = l.type === 'cyst';
    surface.addBump(l.x, l.y, l.bumpR, l.bumpH);
    l.bump = l.bumpH;
    skin.stamp(u, v, l.bumpR * 2.18 / SKIN_SIZE, { redness: deep ? 0.72 : 0.59 });
    skin.stamp(u, v, l.bumpR * 1.16 / SKIN_SIZE, { redness: 1 });
    if (deep) skin.stamp(u, v, l.r * 1.22 / SKIN_SIZE, { pus: 0.61 });
  } else if (l.type === 'whitehead') {
    surface.addBump(l.x, l.y, l.bumpR, l.bumpH);
    l.bump = l.bumpH;
    skinStamp(u, v, 0.0095, { pus: 0.92 });
    skinStamp(u, v, 0.018, { redness: 0.22 + 0.1 * R });
  } else if (l.type === 'pustule') {
    surface.addBump(l.x, l.y, l.bumpR, l.bumpH);
    surface.addBump(l.x, l.y, l.bumpR * 2.2, 0.05);
    l.bump = l.bumpH;
    skinStamp(u, v, 0.013, { pus: 1 });
    skinStamp(u, v, 0.04, { redness: 0.85 });
  }
}

// ---------------------------------------------------------------- UI
function toast(text, cls = '', ms = 1800) {
  const t = $('toast');
  clearTimeout(toast.next);
  t.textContent = text;
  t.className = 'toast show ' + cls;
  clearTimeout(toast.h);
  toast.h = setTimeout(() => (t.className = 'toast ' + cls), ms);
}

function updateHUD() {
  const s = G.stats;
  if (!s) return;
  const left = String(s.total - s.done), done = String(s.done);
  if ($('hud-left').textContent !== left) $('hud-left').textContent = left;
  if ($('hud-done').textContent !== done) $('hud-done').textContent = done;
  const bin = tools.vacuum.count + '개';
  if ($('bin-count').textContent !== bin) $('bin-count').textContent = bin;
  const heat = Math.round(G.heat * 100);
  if (G.hudHeat !== heat) {
    G.hudHeat = heat;
    $('heat-bar').style.transform = $('towel-bar').style.transform = 'scaleX(' + heat / 100 + ')';
    $('heat-bar').parentElement.title = '피부 온도 ' + heat + '%';
  }
  if (G.finishing) {
    const c = G.care;
    const progress = `토너 ${percent(c.coverage)} · 진정 ${percent(c.calm)}`;
    if ($('care-progress').textContent !== progress) $('care-progress').textContent = progress;
    if (G.tool === 'cold') {
      const label = c.refill ? `식히는 중 ${Math.ceil(c.refill)}초` : '냉기';
      if ($('cold-label').textContent !== label) $('cold-label').textContent = label;
      const value = Math.round(100 * c.charge);
      if ($('cold-charge').value !== value) $('cold-charge').value = value;
    }
  }
  if (G.strip) {
    const strip = G.strip;
    const text = strip.state === 'drop' ? '팩을 붙이는 중…' :
      strip.state === 'ready' ? '다 말랐어요! 팩을 천천히 당겨 보세요' :
      strip.state === 'peel' ? `팩 떼는 중… ${Math.floor(strip.progress * 100)}%` :
      `팩 마르는 중… ${Math.floor(strip.dry * 100)}%`;
    if ($('hud-strip').textContent !== text) $('hud-strip').textContent = text;
  }
}

function recordPiece(mm) {
  const s = G.stats;
  s.worms++;
  s.totalLen += mm;
  if (mm <= s.longest) return;
  s.longest = mm;
  const record = $('hud-record');
  record.textContent = `최장 ${mm.toFixed(1)}mm`;
  record.classList.remove('hidden');
  clearTimeout(G.recordTimer);
  G.recordTimer = setTimeout(() => record.classList.add('hidden'), 1800);
}

function countDone() {
  if (++G.stats.done !== G.stats.total) return;
  sfx.ding();
  const round = G.stats;
  setTimeout(() => {
    if (G.stats === round && G.phase === 'play' && !G.finishing) toast('전부 뺐어요! 「마무리」에서 닦고 소독해요', 'good', 2600);
  }, 900);
}

function setPhase(p) {
  policy.invalidate();
  budget.reset();
  perf?.reset();
  G.phase = p;
  $('hud').classList.toggle('steaming', p === 'towel');
  $('hud').classList.toggle('finishing', G.finishing);
  $('btn-bin').classList.toggle('hidden', p !== 'play' || G.tool !== 'vacuum');
  hideAim();
  if (p !== 'play') { clearTimeout(toast.next); $('toast').classList.remove('show'); }
  $('strip-view').classList.toggle('hidden', p !== 'inspect');
  $('hud-strip').classList.toggle('hidden', p !== 'play' || !G.strip);
  $('scr-title').classList.toggle('hidden', p !== 'title');
  $('scr-setup').classList.toggle('hidden', p !== 'setup');
  $('hud').classList.toggle('hidden', !(p === 'towel' || p === 'play'));
  $('scr-result').classList.toggle('hidden', p !== 'result');
  $('towel-panel').classList.toggle('hidden', p !== 'towel');
  $('hud-count').disabled = p !== 'play';
  $('toolbar').classList.toggle('hidden', p !== 'play' || G.finishing);
  $('care-toolbar').classList.toggle('hidden', p !== 'play' || !G.finishing);
  $('care-panel').classList.toggle('hidden', p !== 'play' || !G.finishing);
  if (p !== 'play') {
    G.peekUntil = 0;
    $('hud-uv').classList.add('hidden');
    if (G.uv) setLight(0);
  }
  $('vacuum-panel').classList.toggle('hidden', p !== 'play' || G.tool !== 'vacuum');
  if (p === 'play') revealTool();
  if (p === 'setup') {
    $('advanced').open = false;
    showStep(0);
  } else $('setup-toast').classList.remove('show');
  tools.setVisible(p === 'play');
}

function choice(id, options, key, change) {
  const el = $(id);
  el.innerHTML = '';
  const label = el.closest('.row')?.firstElementChild.firstChild.textContent.trim();
  if (label) {
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', label);
  }
  options.forEach((o, i) => {
    const b = document.createElement('button');
    b.textContent = o.label ?? o;
    b.setAttribute('aria-pressed', String(G[key] === i));
    if (G[key] === i) b.className = 'active';
    b.onclick = () => {
      if (G[key] === i) return;
      G[key] = i;
      choice(id, options, key, change);
      change?.();
    };
    el.appendChild(b);
  });
}

choice('seg-nozzle', ['작게', '보통', '크게'], 'nozzle', endPress);
choice('seg-power', ['약', '중', '강'], 'power', endPress);

function setupToast(message) {
  const t = $('setup-toast');
  t.textContent = message;
  t.classList.add('show');
  clearTimeout(setupToast.timer);
  setupToast.timer = setTimeout(() => t.classList.remove('show'), 1900);
}

const steps = ['손님', '부위', '피부 상태'];
let step = 0;
function showTitle() {
  setPhase('title');
  resetCamera(false);
  CAM.view = 'title';
  CAM.tdist = fullDist() * (camera.aspect < 1 ? .84 : .96);
  CAM.ty = -1.35;
  CAM.tpitch = 6;
  updateCamera(0, true);
}

function showCustomer() {
  if (step || G.phase !== 'setup') return;
  const card = $('customer-list').children[G.custIdx];
  card?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function stepDetail() {
  const c = CUSTOMERS[G.custIdx];
  $('step-detail').textContent = step ? c.name + ' · ' + siteNames[G.siteIdx] :
    c.role + ' · ' + (backMode() ? '등드름' : c.zoneLabel);
  $('customer-line').textContent = backMode() ? c.back.line : c.line;
}

function showStep(n) {
  step = n;
  $('step-name').textContent = steps[n];
  $('step-dots').setAttribute('aria-label', (n + 1) + '단계 / 3단계');
  Array.from($('step-dots').children).forEach((dot, i) => dot.classList.toggle('active', i === n));
  document.querySelectorAll('.setup-step').forEach((panel, i) => panel.classList.toggle('hidden', i !== n));
  $('btn-prev').setAttribute('aria-label', n ? '이전 단계' : '시작 화면으로');
  $('btn-next').classList.toggle('hidden', n === 2);
  $('btn-towel').classList.toggle('hidden', n !== 2);
  $('customer-line').classList.toggle('hidden', n === 2);
  $('setup-toast').classList.remove('show');
  stepDetail();
  $('setup-scroll').scrollTop = 0;
  showCustomer();
}

$('btn-next').onclick = () => showStep(Math.min(2, step + 1));
$('btn-prev').onclick = async () => {
  if (step) return showStep(step - 1);
  if (backMode()) {
    G.siteIdx = 0;
    const backZones = G.zones;
    G.zones = G.otherZones || defaultZones(CUSTOMERS[G.custIdx]);
    G.otherZones = backZones;
    await buildCustomer();
  }
  showTitle();
};
$('advanced').ontoggle = () => {
  if ($('advanced').open) $('advanced').scrollIntoView({ block: 'nearest' });
};
// 세로 스크롤과 양 조절은 기본 동작을 유지한다.
let swipe;
$('setup-scroll').addEventListener('touchstart', e => {
  swipe = e.touches.length === 1 && !e.target.closest('input') ? e.touches[0] : null;
}, { passive: true });
$('setup-scroll').addEventListener('touchend', e => {
  if (!swipe || e.touches.length) return;
  const dx = e.changedTouches[0].clientX - swipe.clientX, dy = e.changedTouches[0].clientY - swipe.clientY;
  swipe = null;
  if (Math.abs(dx) > Math.max(65, 2 * Math.abs(dy))) {
    const next = step - Math.sign(dx);
    if (steps[next]) showStep(next);
  }
}, { passive: true });

function zoneChoices() {
  const list = $('zone-list');
  list.innerHTML = '';
  list.classList.toggle('back', backMode());
  $('scr-setup').classList.toggle('back', backMode());
  for (const [key, name] of Object.entries(backMode() ? BACK_ZONES : ZONES)) {
    const b = document.createElement('button');
    b.textContent = name;
    b.setAttribute('aria-pressed', String(G.zones.has(key)));
    b.onclick = () => {
      if (G.zones.has(key)) {
        if (G.zones.size === 1) { setupToast('한 곳은 골라 주세요'); return; }
        G.zones.delete(key);
      } else G.zones.add(key);
      b.setAttribute('aria-pressed', String(G.zones.has(key)));
      populate();
    };
    list.appendChild(b);
  }
}

const pointsText = n => n.toLocaleString('ko-KR');
const swatch = c => `<span class="face" style="background:${c.swatch}" aria-hidden="true">
  <svg viewBox="0 0 36 36"><path d="M9 16q2.5 3 5 0m8 0q2.5 3 5 0M15 23q3 2 6 0"/></svg></span>`;

function buildSetupUI() {
  const list = $('customer-list'), p = G.progress;
  $('point-balance').textContent = pointsText(p.points) + ' 포인트';
  $('save-note').textContent = p.debug ? '모든 손님을 열었어요. 이번 기록은 저장하지 않아요.' : '기록은 이 창에서만 유지돼요.';
  $('save-note').classList.toggle('hidden', !p.debug && !p.temporary);
  const scroll = $('setup-scroll').scrollTop;
  list.innerHTML = '';
  CUSTOMERS.forEach((c, i) => {
    const b = document.createElement('button');
    const locked = !unlocked(p, c);
    b.className = 'cust' + (i === G.custIdx ? ' active' : locked ? ' locked' : '');
    b.setAttribute('aria-pressed', String(i === G.custIdx));
    if (locked) {
      b.setAttribute('aria-label', `잠긴 손님, ${pointsText(c.unlock)}포인트에 만나요`);
      b.innerHTML = `<div class="face silhouette" aria-hidden="true"><svg viewBox="0 0 20 22">
        <path d="M5 10V7a5 5 0 0 1 10 0v3"/><rect x="2" y="9" width="16" height="12" rx="3"/><path d="M10 13v4"/>
        </svg></div><b>${pointsText(c.unlock)}점</b>`;
    } else {
      b.innerHTML = swatch(c) + '<b>' + c.name + '</b>';
      b.title = c.role + ' · ' + (backMode() ? '등드름' : c.zoneLabel);
    }
    b.onclick = async () => {
      if (locked) { setupToast(pointsText(c.unlock - p.points) + '점 더 모으면 만나요'); return; }
      if (G.custIdx === i) return;
      G.custIdx = i;
      G.otherZones = null;
      G.zones = defaultZones(c, backMode());
      buildSetupUI();
      await buildCustomer();
      setupCamera();
    };
    list.appendChild(b);
  });
  $('setup-scroll').scrollTop = scroll;
  showCustomer();
  choice('seg-site', siteNames, 'siteIdx', async () => {
    const previous = G.zones;
    G.zones = G.otherZones || defaultZones(CUSTOMERS[G.custIdx], backMode());
    G.otherZones = previous;
    buildSetupUI();
    await buildCustomer();
    setupCamera();
    updateCamera(0, true);
  });
  zoneChoices();
  choice('seg-pore', ['작게', '보통', '크게'], 'poreIdx');
  choice('seg-blood', ['없음', '조금', '많이'], 'bloodIdx');
  stepDetail();
  updateDensity();
  choice('seg-amount', AMOUNT, 'amountIdx', populate);
  choice('seg-white', WHITE, 'whiteIdx', populate);
  choice('seg-special', SPECIAL, 'specialIdx', populate);
  choice('seg-real', REALISM, 'realIdx', populate);
  choice('seg-aim', AIM, 'aimIdx');
  choice('seg-quality', QUALITY, 'qualityIdx', async () => {
    budget.reset();
    reduced = false;
    try { localStorage.setItem(qualityKey, String(G.qualityIdx)); }
    catch { setupToast('화질은 이 창에서만 유지돼요'); }
    level = G.qualityIdx ? G.qualityIdx - 1 : deviceLevel();
    $('quality-note').textContent = G.qualityIdx ? '' : '현재 ' + QUALITY[level + 1].label;
    if (level === G.level && builtLevel === level) applyQuality(level);
    else await buildCustomer();
    setupCamera();
  });
}

function updateDensity() {
  const idx = G.densityIdx, count = microCount(CUSTOMERS[G.custIdx], idx, backMode());
  $('density').value = idx;
  $('density-note').textContent = `약 ${count.toLocaleString('ko-KR')}개`;
  $('density').setAttribute('aria-valuetext', `${DENSITY[idx].label}, ${$('density-note').textContent}`);
  $('density-labels').innerHTML = DENSITY.map((d, i) =>
    `<span class="${i === idx ? 'active' : ''}">${d.label}</span>`).join('');
}

$('density').oninput = e => {
  const level = e.target.valueAsNumber;
  if (level === G.densityIdx) return;
  G.densityIdx = level;
  updateDensity();
  populate();
};

$('btn-start').onclick = () => {
  sfx.unlock();
  buildSetupUI();
  setPhase('setup');
  setupCamera();
  updateCamera(0, true);
};

$('btn-towel').onclick = () => {
  sfx.unlock();
  selectTool('finger', false);
  // 시술 전 사진
  G.before = capture();
  startTowel();
};

function startTowel() {
  setOrbit(false);
  setPhase('towel');
  if (face.isBack) resetCamera(false);
  else focusCamera();
  if (towel.support) towel.setSupport(towel.support); // 이번 판 여드름 높이로 다시 계산
  towel.drop();
  sfx.towel();
  $('btn-towel-off').disabled = true;
  $('towel-text').textContent = '스팀으로 데우는 중…';
}

$('btn-towel-off').onclick = () => {
  towel.lift();
  sfx.towel();
  G.steam = Math.max(G.steam, 0.75);
  towel.steamRate = 8;
  setPhase('play');
  if (G.strip) G.strip.group.visible = true;
  if (face.isBack) focusCamera();
  const intro = face.isBack ? 'back' : 'face';
  if (!G.tips.has(intro)) {
    G.tips.add(intro);
    const hints = face.isBack ?
      ['붉은 구진은 ' + PAPULE_HEAT * 100 + '%까지 데우거나 바늘로 열어요', '크게 부은 낭종은 손을 뗐다 다시 눌러요'] :
      ['피부를 꾹 누르면 피지가 함께 나와요', '두 손가락으로 옮기거나 확대해요', '돌려 보기로 옆면도 볼 수 있어요'];
    function next() {
      toast(hints.shift(), '', 1900);
      if (hints.length) toast.next = setTimeout(next, 2050);
    }
    next();
  }
};

document.querySelectorAll('.tool').forEach(b => {
  b.setAttribute('aria-label', b.querySelector('span').textContent);
  b.addEventListener('click', () => {
    sfx.unlock();
    if (b.dataset.action === 'towel') { startTowel(); return; }
    if (b.dataset.action === 'back') { backToPlay(); return; }
    selectTool(b.dataset.tool);
  });
});

for (const bar of document.querySelectorAll('.toolbar')) {
  bar.addEventListener('wheel', e => {
    if (bar.scrollWidth <= bar.clientWidth || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
    e.preventDefault();
    bar.scrollBy({ left: Math.sign(e.deltaY) * 63 });
  }, { passive: false });
}

function revealTool() {
  const bar = $(G.finishing ? 'care-toolbar' : 'toolbar');
  const selected = bar.querySelector('.active');
  if (selected) $('tool-name').textContent = selected.querySelector('span').textContent;
  if (selected && bar.scrollWidth > bar.clientWidth) {
    bar.scrollLeft = selected.offsetLeft - (bar.clientWidth - selected.offsetWidth) / 2;
  }
}

function selectTool(name, hint = true) {
  policy.invalidate();
  setOrbit(false);
  G.pat = null;
  clearTimeout(toast.next);
  if (G.finishing && name === 'uv') {
    if (G.tool === 'uv') { name = G.lastCare; hint = false; }
    else G.lastCare = G.tool;
  }
  G.tool = name;
  tools.setTool(name);
  document.querySelectorAll('.tool[data-tool]').forEach(x => {
    x.classList.toggle('active', x.dataset.tool === name);
    x.setAttribute('aria-pressed', String(x.dataset.tool === name));
  });
  $('vacuum-panel').classList.toggle('hidden', name !== 'vacuum' || G.phase !== 'play');
  $('cold-panel').classList.toggle('hidden', name !== 'cold');
  $('btn-bin').classList.toggle('hidden', name !== 'vacuum' || G.phase !== 'play');
  if (name === 'uv') locateLamp();
  revealTool();
  const tips = {
    finger: '손가락으로 꾹 누르면 타원 안의 피지가 함께 나와요',
    spatula: '주걱을 꾹 누른 채 천천히 밀어 보세요',
    extractor: '고리 안의 피지를 빠르게 쏙!',
    vacuum: '노즐을 대고 천천히 움직여 보세요. 오래 대면 자국이 남아요',
    tweezers: '나온 머리나 털을 집고 천천히 당겨 보세요. 확 당기면 끊겨요',
    strip: G.strip ? '팩을 잡고 바깥쪽으로 천천히 당겨 보세요' : face.isBack ?
      '견갑골이나 등 가운데를 톡! 넓은 팩으로 블랙헤드를 빼요' : '코를 톡 눌러 모공 팩을 붙여 보세요',
    needle: face.isBack ? '붉은 구진이나 노란 고름을 바늘로 톡 열어 주세요' : '화이트헤드와 화농은 바늘로 톡 열어요',
    cotton: '문질러서 진정시키고 소독해요',
    wipe: '문질러서 짜낸 피지를 닦아요',
    toner: '뺀 자리에 토너를 톡톡 두드리거나 쓸어 보세요',
    cold: '붉어진 곳에 꾹 대고 천천히 옮겨 보세요',
    uv: G.touchMode && G.aimIdx ? '빛나는 자리에 조준점을 맞춰 톡! 바로 다시 짤 수 있어요' :
      '빛나는 자리를 톡 누르면 바로 다시 짤 수 있어요',
  };
  const id = name + (name === 'strip' || name === 'needle' ? G.siteIdx : '');
  if (hint && !G.tips.has(id)) {
    toast(tips[name], '', tips[name].length > 25 ? 3000 : 1800);
    G.tips.add(id);
  } else $('toast').classList.remove('show');
}

function setOrbit(on) {
  hideAim();
  cancelTouch();
  endPress();
  if (gesture?.orbit) gesture = null;
  G.orbit = on;
  G.pointer = null;
  $('btn-orbit').setAttribute('aria-pressed', String(on));
  canvas.style.cursor = on ? 'grab' : '';
}

function goToView(nose) {
  setOrbit(false);
  if (nose) focusCamera();
  else resetCamera(false);
}

window.addEventListener('keydown', e => {
  if (G.phase === 'inspect' && e.key === 'Escape') closeStrip();
  if (G.phase !== 'play' && G.phase !== 'towel') return;
  const map = G.finishing ? ['','wipe','cotton','toner','cold','uv'] :
    ['','finger','spatula','extractor','vacuum','tweezers','strip','needle','cotton','wipe'];
  if (G.phase === 'play' && !e.repeat && /^[1-9]$/.test(e.key) && map[e.key]) selectTool(map[e.key]);
  if (G.finishing && (e.key.toLowerCase() === 'b' || e.code === 'KeyB')) backToPlay();
  if (e.key === '0' || e.key === 'f') goToView(false);
  if (e.key.toLowerCase() === 'n' || e.code === 'KeyN') goToView(true);
});
$('btn-full').onclick = () => goToView(false);
$('btn-nose').onclick = () => goToView(true);
$('btn-orbit').onclick = () => {
  setOrbit(!G.orbit);
  const tip = '드래그로 돌려 보세요. 한 번 더 누르면 도구로 돌아와요';
  toast(G.orbit ? tip : '이제 도구를 쓸 수 있어요', '', 2000);
};

function resetFinish() {
  clearTimeout(G.finishTimer);
  G.finishArmed = 0;
  $('btn-finish').textContent = G.finishing ? '완성' : '마무리';
  $('btn-finish').classList.remove('confirm');
}

$('btn-finish').onclick = () => {
  if (G.phase !== 'play' && G.phase !== 'towel') return;
  const b = $('btn-finish');
  if (!G.finishArmed) {
    G.finishArmed = 1;
    b.textContent = G.finishing ? '정말 완성?' : '마무리할까요?';
    b.classList.add('confirm');
    clearTimeout(G.finishTimer);
    G.finishTimer = setTimeout(resetFinish, 2500);
    return;
  }
  resetFinish();
  if (G.finishing) finish();
  else beginCare();
};

function beginCare() {
  cleanWorkspace();
  G.finishing = true;
  resetFinish();
  resetCamera(false);
  selectTool('wipe', false);
  setPhase('play');
  updateHUD();
  if (!G.tips.has('care')) {
    G.tips.add('care');
    toast('닦기 → 소독 → 토너 → 차가운 솜', '', 2800);
  }
}

function backToPlay() {
  interruptInput();
  G.finishing = false;
  resetFinish();
  selectTool('finger', false);
  setPhase('play');
}

$('hud-count').onclick = () => {
  if (G.phase !== 'play') return;
  if (G.finishing) selectTool('uv');
  else G.peekUntil = performance.now() + 2000;
};

$('btn-again').onclick = async () => {
  G.before = G.result = null;
  for (const id of ['img-before', 'img-after', 'img-uv', 'share-img']) $(id).removeAttribute('src');
  G.seedBump++;
  await buildCustomer(false);
  buildSetupUI();
  selectTool('finger', false);
  setPhase('setup');
  setupCamera();
};

$('btn-save').onclick = () => saveShareImage();
$('btn-share-close').onclick = () => $('share-modal').classList.add('hidden');

// ---------------------------------------------------------------- 확인등
const percent = value => Math.round(100 * value) + '%';
const violet = new THREE.Color(0xb3abff);
const waxMaterials = new Set([microRenderer.material, M.plug]);

function locateLamp() {
  const bar = $('care-toolbar').getBoundingClientRect();
  G.lampLeft = Math.max(44, bar.left + 38);
  G.lampTop = bar.top - 100;
}

function setLight(value) {
  G.uv = value;
  skin.setGlobal({ inspection: value });
  key.color.set(0xfff7f0).lerp(violet, value * 0.7);
  fill.color.set(0xd8e4ff).lerp(violet, value);
  ringLight.color.set(0xfff6ee).lerp(violet, value * 0.8);
  renderer.toneMappingExposure = 1 - value * 0.2;
  dimRoom(value);
  for (const mat of waxMaterials) mat.emissive.setRGB(1.12 * value, 0.14 * value, 0.042 * value);
}

// 진료실 반사광(환경맵)도 낮춰야 머리 타월·가운이 하얗게 떠 보이지 않고 함께 보랏빛으로 어두워진다.
// 화질이 바뀌면 진료실 파노라마가 밝기를 되돌리므로 확인등이 켜진 동안 매 프레임 다시 맞춘다.
function dimRoom(value) {
  if (value > 0 && !G.envBase) G.envBase = { env: scene.environmentIntensity, bg: scene.backgroundIntensity };
  if (!G.envBase) return;
  scene.environmentIntensity = G.envBase.env * (1 - 0.72 * value);
  scene.backgroundIntensity = G.envBase.bg * (1 - 0.6 * value);
  if (value === 0) G.envBase = null;
}

function scanSkin(force = false) {
  const s = G.stats, loose = looseCount(s);
  // 막 나온 조각은 누운 뒤 중심점이 달라진다. 정착 시 한 번 더 갱신한다.
  const settling = microRenderer.live.some(b => b.items.length) ||
    G.worms.some(w => !w.attached && !w.removing && w.settle < 1);
  if (!force && G.scan?.done === s.done && G.scan.loose === loose && G.scan.wiped === s.wiped &&
      (!G.scan.settling || settling)) return;
  const zones = Object.fromEntries(Object.values(zoneNames(face)).map(name => [name, 0])), spots = [];
  function spot(x, y, radius, strength) {
    const [u, v] = uvOf(x, y);
    spots.push({ x, y, u, v, radius: radius / SKIN_SIZE, strength });
  }
  for (const list of [G.micro.items, G.lesions]) for (const m of list) {
    if (m.state === 'done') continue;
    zones[zoneOf(face, m)]++;
    spot(m.x, m.y, m.type === 'micro' ? 0.055 : Math.max(0.105, m.r * 2.2), 1);
  }
  microRenderer.visitLoose((x, y) => spot(x, y, 0.054, 0.74));
  for (const w of G.worms) {
    if (w.attached || w.removing) continue;
    const mid = w.points[Math.floor(w.points.length / 2)];
    if (mid) spot(mid.x, mid.y, 0.084, 0.8);
  }
  G.care.illuminate(spots);
  G.scan = { zones, spots, done: s.done, loose, wiped: s.wiped, settling };
  // 세로 폰에서 한 줄에 들어가도록 다 끝난(0) 구역은 빼고 보여 준다. 전부 0이면 '남은 피지 없음'.
  const left = Object.entries(zones).filter(([, count]) => count > 0);
  const labels = left.length ? left.map(([name, count]) => name + ' ' + count) : ['남은 피지 없음'];
  if (loose) labels.push('닦을 조각 ' + loose);
  G.scan.labels = labels;
  fitLightRow();
}

function fitLightRow() {
  if (!G.scan?.labels) return;
  const row = $('hud-uv'), labels = G.scan.labels;
  row.textContent = labels.join(' · ');
  row.classList.remove('compact');
  if (row.scrollWidth > row.clientWidth) {
    row.classList.add('compact');
    row.textContent = labels.join('·');
    if (row.scrollWidth > row.clientWidth) {
      row.textContent = labels.join('·').replace('닦을 조각', '조각').replace(/ (\d+)/g, '$1');
    }
  }
}

function updateLight(dt) {
  const on = G.phase === 'play' && (G.tool === 'uv' || performance.now() < G.peekUntil);
  if (!on && !G.uv) return;
  $('hud-uv').classList.toggle('hidden', !on);
  if (on) scanSkin(!G.uv);
  const next = clamp(G.uv + (on ? dt : -dt) / 0.3);
  if (next !== G.uv) setLight(next);
  else dimRoom(G.uv);
}

function tapGlow(p) {
  scanSkin();
  const px = 2 * CAM.dist * Math.tan(camera.fov * Math.PI / 360) / window.innerHeight;
  let best = null, distance = Infinity;
  for (const spot of G.scan.spots) {
    const d = Math.hypot(spot.x - p.x, spot.y - p.y);
    if (d < distance && d <= spot.radius * SKIN_SIZE + Math.min(0.48, 10 * px)) {
      best = spot;
      distance = d;
    }
  }
  if (!best) {
    const piece = G.worms.find(w => !w.removing && w.near(p.x, p.y, 0.11 + 8 * px));
    if (piece) best = p;
  }
  if (best) backToPlay();
  if (best || isFar()) {
    zoomTo((best || p).x, (best || p).y, Math.min(CAM.tdist, best ? 5.8 : ZOOM_IN));
    sfx.tick();
  }
}

// ---------------------------------------------------------------- 입력
const pointers = new Map();
let gesture = null;
let pendingTouch = null;
const aim = $('touch-aim');
const aimY = e => e.clientY - (e.pointerType === 'touch' && G.aimIdx ? 48 : 0);
function hideAim() { aim.classList.add('hidden'); }
function updateAim(e) {
  if (e.pointerType !== 'touch' || !G.aimIdx) { hideAim(); return; }
  aim.style.left = e.clientX + 'px';
  aim.style.top = aimY(e) + 'px';
  aim.classList.remove('hidden');
}
function cancelTouch() {
  if (pendingTouch) clearTimeout(pendingTouch.timer);
  pendingTouch = null;
}
function commitTouch() {
  if (!pendingTouch) return;
  const { point, event } = pendingTouch;
  cancelTouch();
  if (G.phase === 'play' && pointers.size === 1 && !gesture) beginPress(point, event);
}
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();

function pick(clientX, clientY) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hit = surface.raycast(raycaster.ray);
  if (hit && face.isBack) {
    const cover = headWrap.heightAt(hit.x, hit.y) ?? gown.heightAt(hit.x, hit.y);
    if (cover !== null && cover > hit.z) return null;
  }
  return hit;
}

canvas.addEventListener('contextmenu', e => e.preventDefault());

const isFar = () => CAM.tdist > NEAR_WORK;
const planeHit = new THREE.Vector3();
function pickOrPlane(clientX, clientY) {
  const p = pick(clientX, clientY);
  if (p) return p;
  const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -CAM.focus);
  return raycaster.ray.intersectPlane(plane, planeHit) ? planeHit.clone() : null;
}

// 중단한 압출은 길이를 유지하되 붙어 있는 천을 뚫고 보이지 않게 한다.
function coverProtrusions(s) {
  s.hiddenPores = new Set();
  for (const m of G.micro.items) {
    if (m.state !== 'paused' || !m.batch || !s.contains(m)) continue;
    m.batch.remove(m);
    s.hiddenPores.add(m);
  }
  for (const l of G.lesions) {
    if (!s.contains(l)) continue;
    if (l.stub) l.stub.visible = false;
    if (l.continuation) l.continuation.worm.group.visible = false;
    if (l.remnant?.batch) l.remnant.batch.remove(l.remnant);
    s.hiddenPores.add(l);
  }
}

function uncoverProtrusions(s, all = false) {
  if (!s?.hiddenPores) return;
  for (const m of s.hiddenPores) {
    if (!all && s.covers(m)) continue;
    if (m.stub) m.stub.visible = true;
    if (m.continuation) m.continuation.worm.group.visible = true;
    const tube = m.type === 'micro' ? m : m.remnant;
    if (tube?.state === 'paused' && !tube.batch) microRenderer.put(tube, false);
    s.hiddenPores.delete(m);
  }
}

function removeStrip() {
  uncoverProtrusions(G.strip, true);
  G.strip?.dispose();
  G.strip = null;
  $('hud-strip').classList.add('hidden');
}

function showBack() {
  const s = G.strip;
  uncoverProtrusions(s, true);
  s.turnOver();
  $('strip-count').textContent = `팩에 붙어 나온 피지 ${s.pieces.length}개 · 최장 ${(s.longest * UNIT_MM).toFixed(1)}mm`;
  beginInspection(s);
}

function binLabel() {
  const v = tools.vacuum;
  $('strip-count').textContent = `흡입기에 모인 피지 ${v.count}개 · 최장 ${(v.longest * UNIT_MM).toFixed(1)}mm`;
}
$('btn-bin').onclick = () => {
  if (G.phase !== 'play' || G.tool !== 'vacuum') return;
  cancelTouch();
  endPress();
  binLabel();
  beginInspection(tools.vacuum.view(scene, surface, new THREE.Vector3(CAM.x, CAM.y, CAM.focus)));
};
$('btn-bin-empty').onclick = () => {
  tools.vacuum.clear();
  binLabel();
  updateHUD();
};

function beginInspection(s) {
  G.inspection = s;
  $('btn-bin-empty').classList.toggle('hidden', s === G.strip);
  s.startEye = camera.position.clone();
  s.startAim = new THREE.Vector3(CAM.x, CAM.y, CAM.focus);
  G.press = G.pointer = gesture = null;
  pointers.clear();
  $('toast').classList.remove('show');
  canvas.style.cursor = 'grab';
  setPhase('inspect');
}

function closeStrip() {
  if (G.phase !== 'inspect') return;
  if (G.inspection === G.strip) removeStrip();
  else G.inspection.dispose();
  G.inspection = null;
  pointers.clear();
  gesture = null;
  canvas.style.cursor = G.orbit ? 'grab' : '';
  setPhase('play');
  placeCamera();
}
$('btn-strip-close').onclick = closeStrip;

function toolHit(e) {
  const p = pick(e.clientX, aimY(e));
  if (!G.strip || G.tool !== 'strip') return p;
  // 말린 자유단은 그 아래의 피부 점과 다른 위치에 있다.
  G.strip.group.updateMatrixWorld(true);
  const hit = raycaster.intersectObject(G.strip.mesh, false)[0];
  if (hit && (!p || hit.point.z >= p.z - 0.01)) {
    hit.point.onStrip = true;
    return hit.point;
  }
  return p;
}

function beginInspectionGesture() {
  const s = G.inspection;
  gesture = { ...gestureState(), yaw: s.yaw, pitch: s.pitch, zoom: s.zoom };
}

function moveInspection() {
  if (!gesture) return;
  const st = gestureState(), s = G.inspection;
  if (st.n > 1) {
    s.zoom = clamp(gesture.zoom * st.d / Math.max(10, gesture.d), 0.65, 3.5);
  } else {
    s.yaw = gesture.yaw + (st.cx - gesture.cx) * 0.009;
    s.pitch = gesture.pitch + (st.cy - gesture.cy) * 0.009;
  }
}

canvas.addEventListener('pointerdown', e => {
  if (!['play', 'towel', 'inspect'].includes(G.phase)) return;
  sfx.unlock();
  try { canvas.setPointerCapture(e.pointerId); } catch (_) { /* 합성 이벤트 */ }
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, button: e.button, type: e.pointerType });
  G.touchMode = e.pointerType === 'touch';
  if (G.phase === 'inspect') {
    beginInspectionGesture();
    canvas.style.cursor = 'grabbing';
    return;
  }
  if (pointers.size >= 2 || e.button === 1 || e.button === 2) {
    hideAim();
    cancelTouch();
    endPress();
    beginGesture();
    return;
  }
  if (G.orbit || e.altKey || e.shiftKey) {
    G.pointer = null;
    beginGesture();
    gesture.orbit = true;
    gesture.yaw = CAM.tyaw;
    gesture.pitch = CAM.tpitch;
    canvas.style.cursor = 'grabbing';
    return;
  }
  // 멀리서 보는 중이면: 드래그 = 이동, 탭 = 그 부위 확대
  if (G.phase !== 'play' || isFar() || G.tool === 'uv') {
    beginGesture();
    if (gesture) { gesture.tap = true; gesture.t0 = performance.now(); }
    if (G.tool === 'uv') updateAim(e);
    return;
  }
  const p = toolHit(e);
  if (!p) { beginGesture(); return; }
  updateAim(e);
  G.pointer = p;
  // 두 번째 손가락을 놓는 도중에 바늘이나 티슈가 먼저 닿지 않도록 한다.
  if (G.touchMode) pendingTouch = { point: p, event: e, timer: setTimeout(commitTouch, 80) };
  else beginPress(p, e);
});

canvas.addEventListener('pointermove', e => {
  const pt = pointers.get(e.pointerId);
  if (pt) { pt.x = e.clientX; pt.y = e.clientY; }
  if (G.phase === 'inspect') { if (pt) moveInspection(); return; }
  if (gesture) {
    if (gesture.tap && G.tool === 'uv') updateAim(e);
    updateGesture();
    return;
  }
  if (G.phase !== 'play') return;
  if ((G.orbit || e.altKey || e.shiftKey) && !G.press) { G.pointer = null; canvas.style.cursor = 'grab'; return; }
  canvas.style.cursor = isFar() ? 'zoom-in' : '';
  if (isFar()) { G.pointer = null; return; }
  if (e.pointerType === 'mouse' || pt) {
    G.touchMode = e.pointerType === 'touch';
    const p = pick(e.clientX, aimY(e));
    G.pointer = p;
    updateAim(e);
    if (pendingTouch && p && Math.hypot(p.x - pendingTouch.point.x, p.y - pendingTouch.point.y) > 0.07) commitTouch();
    if (G.press?.tool === 'strip') movePeel(e);
    else if (G.press?.tool === 'tweezers') dragGrip(G.press, e, camera, p, toolContext());
    else if (G.press) {
      if (G.press.tool === 'vacuum' || G.press.tool === 'cold' || G.press.tool === 'toner') G.press.offSkin = !p;
      if (p) movePress(p);
    }
  }
});

const endPointer = e => {
  hideAim();
  if (G.phase === 'inspect') {
    pointers.delete(e.pointerId);
    if (pointers.size) beginInspectionGesture();
    else { gesture = null; canvas.style.cursor = 'grab'; }
    return;
  }
  if (e.type === 'pointerup') commitTouch();
  else cancelTouch();
  pointers.delete(e.pointerId);
  if (gesture) {
    const g0 = gesture;
    if (pointers.size === 0) {
      gesture = null;
      canvas.style.cursor = G.orbit ? 'grab' : '';
      if (e.type === 'pointerup' && g0.tap && g0.moved < 8 && performance.now() - g0.t0 < 500 && G.phase === 'play') {
        const p = pick(e.clientX, G.tool === 'uv' ? aimY(e) : e.clientY);
        if (p && G.tool === 'uv') tapGlow(p);
        else if (p) { zoomTo(p.x, p.y, Math.min(CAM.tdist, ZOOM_IN)); sfx.tick(); }
      }
    } else beginGesture();
    return;
  }
  if (e.type === 'pointerup' && G.press?.tool === 'strip') movePeel(e);
  if (e.type === 'pointerup' && G.press?.tool === 'tweezers') {
    dragGrip(G.press, e, camera, pick(e.clientX, aimY(e)), toolContext());
  }
  endPress();
  if (e.pointerType === 'touch') G.pointer = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
function interruptInput() {
  hideAim();
  cancelTouch();
  pointers.clear();
  gesture = null;
  G.pointer = null;
  endPress();
}
window.addEventListener('blur', interruptInput);
window.addEventListener('pagehide', interruptInput);
window.addEventListener('pageshow', () => sfx.resume());
window.addEventListener('focus', () => sfx.resume());
window.addEventListener('pointerdown', () => sfx.unlock(), { passive: true });
document.addEventListener('visibilitychange', () => {
  budget.reset();
  perf?.reset();
  policy.invalidate();
  if (document.hidden) interruptInput();
  else sfx.resume();
});
document.addEventListener('contextmenu', e => { if (e.target !== $('share-img')) e.preventDefault(); });
document.addEventListener('gesturestart', e => e.preventDefault(), { passive: false });
canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !pointers.size) G.pointer = null; });

canvas.addEventListener('wheel', e => {
  e.preventDefault();
  if (G.phase === 'inspect') {
    const s = G.inspection;
    s.zoom = clamp(s.zoom * Math.exp(-e.deltaY * 0.0012), 0.65, 3.5);
    return;
  }
  if (G.phase !== 'play' && G.phase !== 'towel') return;
  CAM.view = 'custom';
  G.pointer = null;
  const before = CAM.tdist;
  CAM_MAX = fullDist();
  CAM.tdist = clamp(CAM.tdist * Math.exp(e.deltaY * 0.0012), CAM_MIN, CAM_MAX);
  // 커서 아래 지점을 향해 확대
  const hit = pickOrPlane(e.clientX, e.clientY);
  if (hit) {
    const r = CAM.tdist / before;
    CAM.tx = hit.x + (CAM.tx - hit.x) * r;
    CAM.ty = hit.y + (CAM.ty - hit.y) * r;
  }
  clampCam();
}, { passive: false });

function gestureState() {
  const pts = [...pointers.values()];
  const cx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
  const cy = pts.reduce((a, p) => a + p.y, 0) / pts.length;
  const d = pts.length >= 2 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0;
  return { cx, cy, d, n: pts.length };
}
function beginGesture() {
  if (!pointers.size) return;
  const st = gestureState();
  const hit = pickOrPlane(st.cx, st.cy);
  G.pointer = null;
  gesture = { ...st, tx: CAM.tx, ty: CAM.ty, tdist: CAM.tdist, hit: hit && hit.clone(), moved: 0 };
}
function updateGesture() {
  if (G.phase !== 'play' && G.phase !== 'towel') return;
  const st = gestureState();
  if (st.n !== gesture.n) { beginGesture(); return; }
  gesture.moved = Math.max(gesture.moved, Math.hypot(st.cx - gesture.cx, st.cy - gesture.cy));
  const dx = st.cx - gesture.cx, dy = st.cy - gesture.cy;
  if (gesture.orbit) {
    const angle = 130 / Math.min(window.innerWidth, window.innerHeight);
    const side = face.isBack ? 42 : 55;
    CAM.tyaw = clamp(gesture.yaw - dx * angle, -side, side);
    CAM.tpitch = clamp(gesture.pitch - dy * angle, -15, face.isBack ? 29 : 40);
    return;
  }
  if (!gesture.moved && st.n === 1) return;
  CAM.view = 'custom';
  const wpp = (2 * gesture.tdist * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))) / window.innerHeight;
  const yaw = THREE.MathUtils.degToRad(CAM.yaw), pitch = THREE.MathUtils.degToRad(CAM.pitch);
  let tx = gesture.tx - dx * wpp / Math.cos(yaw);
  let ty = gesture.ty + dy * wpp / Math.cos(pitch) - (tx - gesture.tx) * Math.sin(yaw) * Math.tan(pitch);
  if (st.n >= 2 && gesture.d > 10) {
    CAM_MAX = fullDist();
    const nd = clamp(gesture.tdist * (gesture.d / Math.max(10, st.d)), CAM_MIN, CAM_MAX);
    if (gesture.hit) {
      const r = nd / gesture.tdist;
      tx = gesture.hit.x + (tx - gesture.hit.x) * r;
      ty = gesture.hit.y + (ty - gesture.hit.y) * r;
    }
    CAM.tdist = nd;
  }
  CAM.tx = tx; CAM.ty = ty;
  clampCam();
}

// ---------------------------------------------------------------- 도구 동작
function nearestLesion(x, y, maxD, filter = () => true) {
  let best = null, bd = maxD;
  for (const l of G.lesions) {
    if (!filter(l)) continue;
    const d = Math.hypot(l.x - x, l.y - y);
    if (d < bd) { bd = d; best = l; }
  }
  return best;
}

const FINGER_AXIS = 0.12;
const covered = p => G.strip?.covers(p) || false;
function blockedBand({ x, y, w, f }) {
  if (!G.strip) return false;
  for (let j = -3; j <= 3; j++) for (const b of [0, 0.14]) {
    if (covered({ x: x + w.x * j * 0.116 + f.x * b, y: y + w.y * j * 0.116 + f.y * b })) return true;
  }
  return false;
}

// 열이나 압력으로 열린 자리에도 바늘과 같은 소독·토너 기록을 둔다.
function openSite(l) {
  l.opened = true;
  const [u, v] = uvOf(l.x, l.y);
  G.care.opened(l, u, v, 0.035 / SKIN_SIZE);
}

function toolContext() {
  return {
    surface, field: G.micro, lesions: G.lesions, renderer: microRenderer, heat: G.heat,
    covered, open: openSite, blocked: blockedBand, collect: collectPiece, sound: sfx,
    vacuum: tools.vacuum, worm: makeWorm, discard: discardWorm, hint: toast, eye: camera.position,
    shade(m, level) { depthStamp(faceMaps.shapeMap, surface, m, level); },
    crack(m) {
      sfx.crack();
      // 마개 위에 옅은 틈을 한 갈래씩 낸다.
      const a = m.angle + m.cracks * 2.4;
      for (let i = 1; i < 6; i++) {
        const t = a + 0.19 * Math.sin(i * 2);
        const [u, v] = uvOf(m.x + i * 0.011 * Math.cos(t), m.y + i * 0.011 * Math.sin(t));
        skin.stamp(u, v, 0.018 / SKIN_SIZE, { comedo: 0.23 }, 'sub');
      }
      if (m.cracks < m.required) toast(`조금씩 풀려요! ${m.cracks}/${m.required}`, '', 950);
    },
    expose(m) {
      const [u, v] = uvOf(m.x, m.y);
      skin.stamp(u, v, 0.054 / SKIN_SIZE, { comedo: m.dark });
      m.exposeWait = 0.55;
      showRemnant(m, 0.115);
      toast('나왔다! 이제 짜거나 핀셋으로 집어 보세요', 'good');
      sfx.micro(0, 1);
    },
    mark(x, y, radius, amount) {
      const [u, v] = uvOf(x, y);
      skin.stamp(u, v, radius / SKIN_SIZE, { redness: 0.029 * amount }, 'add');
      G.stats.irritation += amount * 0.023;
    },
    irritate(m, intensity) {
      const [u, v] = uvOf(m.x, m.y);
      skin.stamp(u, v, 0.105 / SKIN_SIZE, { redness: intensity * 0.24 }, 'add');
      G.stats.irritation += intensity * 0.016;
    },
  };
}

// 피부 굴곡이나 팩의 말린 높이가 드래그 속도에 섞이지 않게 잡은 깊이의 평면으로 투영한다.
function peelPoint(e, z) {
  const r = canvas.getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, 1 - (aimY(e) - r.top) / r.height * 2);
  raycaster.setFromCamera(ndc, camera);
  const { origin, direction } = raycaster.ray;
  return origin.clone().addScaledVector(direction, (z - origin.z) / direction.z);
}

function beginStrip(p, e) {
  if (!G.strip) {
    const shape = face.isBack ? backStripShape(face, p) : null;
    if (face.isBack && !shape) { toast('넓은 팩은 견갑골이나 등 가운데에 붙여 주세요', 'warn'); return; }
    if (!face.isBack && face.regions(p.x, p.y).nose <= 0) { toast('팩은 코에 붙여 주세요', 'warn'); return; }
    G.strip = new PoreStrip(scene, surface, face.P, p, shape);
    if (shape) {
      // 세로 폰에서도 팩 양 끝과 한 손가락으로 당길 공간을 남긴다.
      const fit = (shape.half + 0.38) / (camera.aspect * Math.tan(camera.fov * Math.PI / 360));
      zoomTo(shape.x, shape.y, Math.min(NEAR_WORK - 0.5, Math.max(CAM.tdist, fit)));
    }
    coverProtrusions(G.strip);
    $('hud-strip').classList.remove('hidden');
    sfx.towel();
    toast('다 마르면 천천히 당겨 주세요', '', 1700);
    return;
  }
  if (G.strip.state === 'drop') return;
  if (!p.onStrip && !G.strip.contains(p)) { toast('붙여 둔 팩을 잡고 당겨 보세요'); return; }
  G.press = { tool: 'strip', x: p.x, y: p.y, z: p.z, last: peelPoint(e, p.z),
    stamp: e.timeStamp, pressure: 0, speed: 0 };
}

function movePeel(e) {
  const pr = G.press, s = G.strip;
  const hit = peelPoint(e, pr.z);
  const dx = hit.x - pr.last.x, dy = hit.y - pr.last.y, dist = Math.hypot(dx, dy);
  if (dist < (s.progress ? 0.002 : 0.055)) return;
  const ctx = toolContext();
  if (!s.progress) {
    s.startPeel(dx / dist, dy / dist, ctx);
    if (s.dry < 1) toast('아직 축축해서 잘 안 붙어요', 'warn');
  }
  const dt = clamp((e.timeStamp - pr.stamp) / 1000, 1 / 240, 0.1);
  const travel = dx * s.dx + dy * s.dy;
  pr.last = hit;
  pr.stamp = e.timeStamp;
  if (travel <= 0) return;
  pr.speed += (Math.min(16, travel / dt) - pr.speed) * (pr.speed ? 1 - Math.exp(-dt * 17) : 1);
  s.peel(travel, pr.speed, ctx);
  uncoverProtrusions(s);
  if (s.progress === 1) showBack();
}

function pressTarget(p, tool) {
  return nearestLesion(p.x, p.y, tool === 'finger' ? 0.42 : 0.3,
    l => l.state !== 'done' && (tool !== 'needle' || (l.needle && !l.opened)));
}

function beginPress(p, e) {
  const tool = G.tool;
  if (tool === 'strip') { beginStrip(p, e); return; }
  if (covered(p) && ['finger', 'extractor', 'spatula', 'vacuum', 'tweezers', 'needle'].includes(tool)) {
    toast('팩 위로는 못 짜요', 'warn'); return;
  }
  if (tool === 'vacuum') {
    G.press = startVacuum(p, G.nozzle, G.power);
    G.effects.repeat(G.press, G.press.r);
    sfx.motor(true, G.power, 0);
    return;
  }
  if (tool === 'tweezers') {
    const ctx = toolContext(), m = gripTarget(p, ctx);
    if (!m) { toast('먼저 짜서 머리를 내 주세요', 'warn'); return; }
    // 짧은 피지는 약 20~80px, 롱 피지도 한 손가락으로 뽑을 수 있는 거리로 제한.
    const perPixel = 2 * CAM.dist * Math.tan(camera.fov * Math.PI / 360) / window.innerHeight;
    const scale = clamp(perPixel, 0.004, 0.012);
    const reach = Math.min(window.innerHeight, window.innerWidth) * 0.44;
    G.press = startGrip(m, e, ctx, Math.max(scale, availableLength(m) / reach));
    return;
  }
  if (tool === 'spatula') {
    G.press = startPush(p, G.bladeDir);
    return;
  }
  if (tool === 'finger' || tool === 'extractor') {
    const l = pressTarget(p, tool);
    if (l && covered(l)) { toast('팩 위로는 못 짜요', 'warn'); return; }
    const { x, y } = l || p;
    const area = squeezeArea(tool, FINGER_AXIS, surface.normalAt(x, y));
    G.press = {
      tool, x, y, lesion: l, pressure: 0, t: 0, axis: FINGER_AXIS, heatAtStart: G.heat,
      micro: startSqueeze(G.micro, x, y, area, covered),
      worm: null, chunk: 0, stuckT: 0, hinted: false, ...l?.continuation,
    };
    if (l?.continuation) l.strained = true;
    if (l) l.continuation = null;
    G.effects.repeat(G.press, tool === 'finger' ? 0.28 : 0.14);
    if (l?.type === 'long' && performance.now() - l.lastRelease < 320) G.press.surge = true;
    if (l?.type === 'hard') {
      const pr = G.press;
      pr.pressure = 0.15;
      if (workSpecial(l, pr, 0, toolContext())) {
        const w = makeWorm(l);
        w.grow(l.remaining);
        l.remaining = 0;
        l.extracted = l.len;
        finishChunk(pr, l, w);
      }
      pr.chunkEnded = true;
    }
  } else if (tool === 'needle') {
    tools.doPoke();
    sfx.tick();
    const l = pressTarget(p, tool) || nearestLesion(p.x, p.y, 0.3, o => o.state !== 'done');
    if (l && l.needle && !l.opened && !covered(l)) {
      openSite(l);
      if (l.type === 'cyst') l.resist = 0.36;
      G.stats.needle++;
      G.care.wound(l.x, l.y);
      G.effects.blood(l.x, l.y, 0.028, 0.35);
      toast('톡! 이제 꾹 눌러서 짜 보세요', 'good', 1400);
    } else {
      const [u, v] = uvOf(p.x, p.y);
      skinStamp(u, v, 0.004, { redness: 0.35 }, 'add');
      G.effects.blood(p.x, p.y, 0.022, 0.25);
      G.effects.repeat(p, 0.13);
      G.care.wound(p.x, p.y);
      G.stats.irritation += 0.6;
      if (l && !l.needle) toast('이건 바늘 없이 짜도 돼요', '', 1300);
    }
    const target = l?.needle && l.opened && !covered(l) ? l : p;
    G.press = { tool, x: target.x, y: target.y, pressure: 0, t: 0 };
  } else if (tool === 'cold') {
    G.press = { tool, x: p.x, y: p.y, pressure: 1 };
    sfx.cold();
  } else if (tool === 'cotton' || tool === 'wipe' || tool === 'toner') {
    G.press = { tool, x: p.x, y: p.y, lastX: p.x, lastY: p.y, pressure: 1, t: 0, dir: 0, sfxT: 0 };
    if (tool === 'toner') sfx.toner();
    rubAt(p.x, p.y, 0, 0);
  }
}

function movePress(p) {
  const pr = G.press;
  if (pr.tool === 'cold') { pr.x = p.x; pr.y = p.y; return; }
  if (pr.tool === 'spatula' || pr.tool === 'vacuum') { pr.tx = p.x; pr.ty = p.y; return; }
  if (pr.lesion?.type === 'long' && pr.t < 0.35 && Math.hypot(pr.x - p.x, pr.y - p.y) > 0.36) pr.surge = true;
  if (pr.tool === 'cotton' || pr.tool === 'wipe' || pr.tool === 'toner') {
    const dx = p.x - pr.lastX, dy = p.y - pr.lastY;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.03) return;
    const steps = Math.min(20, Math.ceil(dist / (pr.tool === 'toner' ? 0.22 : 0.08)));
    for (let i = 1; i <= steps; i++) rubAt(pr.lastX + (dx * i) / steps, pr.lastY + (dy * i) / steps, dx / dist, dy / dist);
    pr.dir = Math.atan2(dy, dx);
    pr.lastX = p.x; pr.lastY = p.y; pr.x = p.x; pr.y = p.y;
    pr.travel = (pr.travel || 0) + dist;
    if (pr.travel > 0.9) { pr.travel = 0; if (pr.tool === 'toner') sfx.toner(); else sfx.wipe(); }
  }
}

function stainRadius(m) {
  return m.type === 'micro' ? m.stampR * 1.75 : m.r * 2.1 + 0.012;
}

function toneSite(m) {
  const c = G.care, site = c.sites.get(m);
  if (!site || site.treated) return;
  const r = stainRadius(m), protectedDisks = [];
  const protect = other => {
    if (other.state === 'done' || other === m) return;
    const reach = stainRadius(other);
    if (Math.hypot(m.x - other.x, m.y - other.y) >= r + reach) return;
    const [u, v] = uvOf(other.x, other.y);
    protectedDisks.push({ x: u * c.size - 0.5, y: v * c.size - 0.5, r: reach * c.size / SKIN_SIZE });
  };
  G.micro.nearby(m.x, m.y, r + 0.08, protect);
  G.lesions.forEach(protect);
  c.toner(m, r / SKIN_SIZE, protectedDisks);
  G.effects.tone(m);
}

function rubAt(x, y, dx, dy) {
  const [u, v] = uvOf(x, y);
  if (G.press.tool === 'toner') {
    if (G.care.stings(x, y)) {
      if (!G.press.stung) {
        G.press.stung = true;
        G.stats.irritation += 0.3;
        toast('따끔! 소독솜으로 먼저 닦아 주세요', 'warn');
      }
      return;
    }
    skin.stamp(u, v, TONER_RADIUS / SKIN_SIZE, { toner: 0.39 });
    G.micro.nearby(x, y, TONER_RADIUS, toneSite);
    for (const l of G.lesions) if (Math.hypot(l.x - x, l.y - y) <= TONER_RADIUS) toneSite(l);
  } else if (G.press.tool === 'cotton') {
    G.care.disinfect(x, y);
    skinStamp(u, v, 0.055, { disinfect: 1 });
    skinStamp(u, v, 0.05, { wet: 0.45 });
    G.effects.wipe(x, y, true);
    G.micro.nearby(x, y, 0.55, m => {
      if (m.state === 'done' && !m.disinfected) {
        m.disinfected = true;
        G.stats.disinfected++;
      }
    });
    for (const l of G.lesions) {
      if (!l.disinfected && (l.opened && l.needle || l.state === 'done') && Math.hypot(l.x - x, l.y - y) < 0.55) {
        l.disinfected = true; G.stats.disinfected++;
      }
    }
  } else {
    skinStamp(u, v, 0.07, { wet: 0.85 });
    skinStamp(u, v, 0.065, { smear: 0.35 }, 'sub');
    G.effects.wipe(x, y, false);
    G.stats.wiped += microRenderer.wipe(G.micro, x, y);
    for (const w of G.worms) {
      if (!w.attached && !w.removing && w.near(x, y, 0.75)) {
        if (w.wipe(dx || 0.3, dy || 0.6)) { G.stats.wiped++; }
      }
    }
  }
}

function endPress() {
  const pr = G.press;
  if (!pr) return;
  if (pr.tool === 'toner' && G.touchMode && !pr.offSkin) G.pat = { x: pr.x, y: pr.y, t: 0.13 };
  if (pr.tool === 'vacuum') stopVacuum(pr, toolContext());
  if (pr.tool === 'tweezers') releaseGrip(pr, toolContext());
  if (pr.lesion?.type === 'long') pr.lesion.lastRelease = performance.now();
  if (pr.tool === 'spatula') {
    const ctx = toolContext();
    if (pr.x !== pr.tx || pr.y !== pr.ty) advancePush(pr, 1 / 60, ctx);
    const before = pr.pile.count;
    liftPush(pr, ctx);
    sfx.micro(0, pr.pile.count - before);
    G.bladeDir = pr.dir;
    sfx.scrape(0, 0);
  }
  if (pr.micro) {
    for (const { m } of pr.micro.targets) {
      if (m.state === 'rising') m.strained = true;
      microRenderer.pause(m);
    }
    if (pr.worm?.attached) {
      pr.lesion.continuation = { worm: pr.worm, chunk: pr.chunk, maxChunk: pr.maxChunk };
    }
  }
  G.press = null;
  sfx.squish(0);
}

function startMicro(m) {
  microRenderer.put(m, true);
}

function finishMicro(m, length = m.extracted) {
  m.state = 'done';
  m.remaining = 0;
  const [u, v] = uvOf(m.x, m.y);
  skin.stamp(u, v, m.stampR / SKIN_SIZE, { comedo: 1 }, 'sub');
  skin.stamp(u, v, m.stampR * 1.75 / SKIN_SIZE, { comedo: 0.18 }, 'sub');
  G.effects.open(m, G.press);
  skin.stamp(u, v, 0.065 / SKIN_SIZE, { redness: 0.07 + 0.09 * (1 - G.heat) }, 'add');
  G.stats.irritation += 0.0006 * (2 - G.heat);
  G.stats.microDone++;
  recordPiece(length * UNIT_MM);
  countDone();
}

function softness() { return 0.32 + 0.68 * G.heat; }

function removeRemnant(l) {
  if (l.remnant) {
    l.remnant.batch?.remove(l.remnant);
    l.remnant = null;
  }
}

function showRemnant(m, length) {
  const stub = m.type === 'micro' ? m : (m.remnant = { x: m.x, y: m.y, dark: m.dark || 0.18, r: m.r,
    angle: m.angle, state: 'paused', settle: 0, curl: 0 });
  stub.extracted = length;
  microRenderer.put(stub, false);
}

function makeWorm(l) {
  const kind = l.hairGone && !l.continuation?.worm.hair ? 'white' : l.kind;
  const w = new Worm({
    surface, x: l.x, y: l.y, radius: l.r * (l.type === 'micro' || kind === 'hard' ? 1 : kind === 'pus' ? 1.35 : 1.6),
    angle: l.angle, kind, long: l.type === 'long', detail: LEVELS[level].skin, seed: (l.seed || 1) + l.extracted * 1000 + 1,
    material: kind === 'hard' ? M.plug : SM.createSebumMaterial({ kind: kind === 'hair' ? 'white' : kind, realism: REALISM[G.realIdx].value }),
    hairMaterial: kind === 'hair' ? M.hair : null,
  });
  wormGroup.add(w.group);
  waxMaterials.add(w.mesh.material);
  w.mesh.material.emissive.setRGB(1.12 * G.uv, 0.14 * G.uv, 0.042 * G.uv);
  G.worms.push(w);
  return w;
}

function discardWorm(w) {
  wormGroup.remove(w.group);
  const i = G.worms.indexOf(w);
  if (i >= 0) G.worms.splice(i, 1);
  w.dispose();
}

function removeHair(l) {
  if (l.stub) { stubGroup.remove(l.stub); l.stub.geometry.dispose(); l.stub = null; }
  if (l.type === 'hairy') l.hairGone = true;
}

// 피부에 남은 길이와 이미 집어 올린 조각을 분리한다. 중단한 손가락 압출도 여기서 인계한다.
function collectPiece(m, length, destination = 'skin') {
  const micro = m.type === 'micro';
  // 도구에 건넨 한 단계가 끝나도 나머지 낭종은 피부에 남는다.
  const left = Math.max(0, m.remaining + (m.continuation?.chunk || 0) - length);
  if (left > 1e-4 && G.press?.speed > 1.55) m.strained = true;
  if (destination === 'strip') G.stats.stripPieces++;
  if (destination === 'vacuum') G.stats.vacuumPieces++;
  if (micro) {
    m.batch?.remove(m);
    if (left < 1e-5) { finishMicro(m, length); return; }
    G.stats.broke++;
    m.remaining = left;
    m.state = 'paused';
  } else {
    if (m.continuation) {
      discardWorm(m.continuation.worm);
      m.continuation = null;
    }
    removeRemnant(m);
    removeHair(m);
    m.remaining = left;
    m.extracted = m.len - left;
    resolveLarge(m);
    if (m.type === 'long' && m.state !== 'done' && destination !== 'tweezers') {
      sfx.snap();
      toast('뚝! 남은 끝을 천천히 당겨 보세요', 'warn');
    }
  }
  recordPiece(length * UNIT_MM);
  if (m.state === 'done') return;
  showRemnant(m, Math.min(0.05, availableLength(m) * 0.55));
}

function pushFrame(pr, dt) {
  const ok = advancePush(pr, dt, toolContext());
  sfx.micro(pr.starts, pr.pops);
  if (!ok) {
    pr.tx = pr.x; pr.ty = pr.y;
    endPress();
    toast('팩 위로는 못 짜요', 'warn');
    return [];
  }
  const p = pr.pressure;
  sfx.scrape(pr.speed, p);
  // 천천히 미는 것(≈0.15 유닛/초 이상)은 정상. 거의 멈춘 채 누를 때만 자극이 커진다
  const idle = 1 - clamp(pr.speed / 0.12);
  const cell = Math.floor(pr.x * 4) + Math.floor(pr.y * 4) * 128;
  if (cell !== pr.cell) {
    pr.cell = cell;
    const visits = G.scrapes.get(cell) || 0;
    pr.repeat = Math.min(3, visits);
    G.scrapes.set(cell, visits + 1);
  }
  const irr = dt * p * (0.03 + 0.3 * idle + 0.22 * pr.repeat);
  G.stats.irritation += 2 * irr;
  // 8비트 마스크에서 프레임별 미세한 붉은 기가 반올림으로 사라지지 않게 모은다.
  pr.red = (pr.red || 0) + irr;
  if (pr.red > 0.009) {
    const { w } = pr.frame;
    for (const a of [-0.23, 0, 0.23]) {
      const [u, v] = uvOf(pr.x + w.x * a, pr.y + w.y * a);
      skin.stamp(u, v, 0.25 / SKIN_SIZE, { redness: pr.red * 1.15 }, 'add');
    }
    pr.red = 0;
  }
  return bladeDents(pr.frame, p);
}

function updatePress(dt) {
  const pr = G.press;
  let dynItems = null;
  if (pr && pr.autoRelease !== undefined) {
    // 다 빠지면 손가락을 자동으로 뗌
    pr.autoRelease -= dt;
    if (pr.autoRelease <= 0) { endPress(); return updatePress(0); }
  }
  if (pr?.tool === 'cold' && !pr.offSkin) {
    const [u, v] = uvOf(pr.x, pr.y);
    if (G.care.cold(u, v, COLD_RADIUS / SKIN_SIZE, dt)) toast('솜을 다시 식혀요', '', 2500);
  } else if (pr?.tool === 'vacuum') {
    dynItems = pr.lastDyn = advanceVacuum(pr, dt, toolContext());
  } else if (pr?.tool === 'tweezers') {
    dynItems = pr.lastDyn = gripFrame(pr, dt, toolContext());
  } else if (pr?.tool === 'spatula') {
    dynItems = pr.lastDyn = pushFrame(pr, dt);
  } else if (pr && (pr.tool === 'finger' || pr.tool === 'extractor')) {
    pr.t += dt;
    const rate = pr.tool === 'extractor' ? 1.25 : 0.95;
    const before = pr.pressure;
    pr.pressure = pr.surge ? 1 : Math.min(1, before + dt * rate * (1.1 - before * 0.5));
    pr.peakRise = Math.max(pr.peakRise || 0, (pr.pressure - before) / Math.max(dt, 0.001));
    const p = pr.pressure;
    const l = pr.lesion;
    const ax = Math.cos(pr.axis), ay = Math.sin(pr.axis);
    const hasTarget = pr.micro.pending > 0 || (l && l.state !== 'done');
    const bulge = (hasTarget ? 0.1 : 0.035) * p;
    if (pr.tool === 'finger') {
      const spread = fingerSpread(p);
      dynItems = [
        { x: pr.x + ax * spread, y: pr.y + ay * spread, r: 0.3, h: -0.14 * p },
        { x: pr.x - ax * spread, y: pr.y - ay * spread, r: 0.3, h: -0.14 * p },
        { x: pr.x, y: pr.y, r: 0.2, h: bulge },
      ];
    } else {
      dynItems = [];
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * Math.PI * 2;
        dynItems.push({ x: pr.x + Math.cos(a) * 0.17, y: pr.y + Math.sin(a) * 0.17, r: 0.05, h: -0.045 * p });
      }
      dynItems.push({ x: pr.x, y: pr.y, r: 0.09, h: bulge * 0.8 });
    }
    pr.lastDyn = dynItems;

    // 누른 자국 (자극)
    const [u, v] = uvOf(pr.x, pr.y);
    const irr = dt * p * (hasTarget ? 0.05 : 0.18);
    if (pr.tool === 'finger') {
      const s = fingerSpread(p);
      const [u1, v1] = uvOf(pr.x + ax * s, pr.y + ay * s), [u2, v2] = uvOf(pr.x - ax * s, pr.y - ay * s);
      skinStamp(u1, v1, 0.03, { redness: irr * 2.2 }, 'add');
      skinStamp(u2, v2, 0.03, { redness: irr * 2.2 }, 'add');
    } else {
      skinStamp(u, v, 0.024, { redness: irr * 2.5 }, 'add');
    }
    G.stats.irritation += irr * 2;

    sfx.squish(0.15 + 0.55 * p);

    if (pr.micro.pending) {
      const { starts, pops } = advanceSqueeze(pr, dt, G.heat, startMicro, finishMicro);
      sfx.micro(starts, pops);
    }
    if (l && l.state !== 'done' && !pr.chunkEnded) extrude(pr, l, dt);
    if (!pr.micro.pending && (!l || pr.chunkEnded) && pr.autoRelease === undefined) {
      if (pr.chunkEnded || pr.micro.targets.length) pr.autoRelease = 0.36;
      else if (pr.t > 1.4 && !pr.hinted) {
        pr.hinted = true;
        toast('여기엔 나올 게 없어요. 다른 모공을 눌러 보세요', 'warn', 1500);
      }
    }
  } else if (G.releaseDyn) {
    // 손 뗀 뒤 피부가 돌아오는 애니메이션
    G.releaseDyn.k -= dt * 5;
    if (G.releaseDyn.k <= 0) { dynItems = []; G.releaseDyn = null; }
    else dynItems = G.releaseDyn.items.map(it => ({ ...it, h: it.h * G.releaseDyn.k }));
  }
  if (pr?.lastDyn) { G.lastDyn = pr.lastDyn; G.releaseDyn = null; }
  else if (G.lastDyn) { G.releaseDyn = { items: G.lastDyn, k: 1 }; G.lastDyn = null; }
  if (dynItems) surface.setDynamic(dynItems);
}

function extrude(pr, l, dt) {
  if (l.type === 'buried') {
    if (!l.exposed && !workSpecial(l, pr, dt, toolContext())) return;
    if (l.exposeWait > 0) { l.exposeWait -= dt; return; }
  }
  const soft = softness();
  const th = clamp(l.resist * (1.25 - 0.75 * soft), 0.15, 0.95);
  const p = pr.pressure;
  // 압력이 오르는 몇 프레임 사이에 식어도 처음 누른 순간의 구진 온도를 인정한다.
  if (!canRelease(l, pr.heatAtStart)) {
    if (l.type === 'papule') {
      const dose = dt * p * 0.72;
      G.stats.irritation += dose;
      pr.stuckT += dose;
      if (pr.stuckT >= 0.048) {
        const [u, v] = uvOf(l.x, l.y);
        skin.stamp(u, v, l.bumpR * 2.55 / SKIN_SIZE, { redness: pr.stuckT * 0.7 }, 'add');
        pr.stuckT = 0;
      }
      if (!pr.hinted && pr.t >= 0.47) {
        pr.hinted = true;
        toast(`붉은 구진이에요. 바늘로 톡 열거나 타월로 ${PAPULE_HEAT * 100}%까지 데워 주세요`, 'warn', 2400);
      }
      return;
    }
    if (p > th + 0.15) {
      pr.stuckT += dt;
      if (pr.stuckT > 1.1 && !pr.hinted) {
        pr.hinted = true;
        toast('단단하게 막혀 있어요 — 바늘로 먼저 톡 열어 주세요', 'warn', 2200);
        const [u, v] = uvOf(l.x, l.y);
        skinStamp(u, v, 0.03, { redness: 0.25 }, 'add');
        G.stats.irritation += 1;
      }
    }
    return;
  }
  if (p < th) return;
  if (!l.opened) openSite(l);
  if (!pr.worm) {
    const raised = Math.min(l.remaining, l.remnant?.extracted || 0);
    removeRemnant(l);
    const w = makeWorm(l);
    // 피지가 눕는 방향: 손가락 축과 수직
    w.angle = pr.axis + Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1) + (Math.random() - 0.5) * 0.6;
    pr.worm = w;
    pr.chunk = raised;
    w.grow(raised);
    // 한 번에 나올 수 있는 길이 (덜 데우면 뚝 끊김)
    const cont = soft >= 0.62 ? 1 : 0.45 + soft * 0.85;
    if (l.type === 'cyst') pr.maxChunk = availableLength(l);
    else if (l.type === 'long' || l.type === 'papule') pr.maxChunk = l.remaining;
    else pr.maxChunk = Math.min(l.remaining, Math.max(raised, 0.12, l.len * cont + 0.05));
    l.remaining -= raised;
    l.extracted += raised;
    removeHair(l);
    sfx.slurp();
    l.state = 'extruding';
    // 머리 부분 착색 제거 시작
    const [u, v] = uvOf(l.x, l.y);
    skinStamp(u, v, l.r * 1.3 * W2UV + 0.002, { comedo: 0.5, pus: 0.5 }, 'sub');
  }
  const w = pr.worm;
  if (!pr.fracture && longBreak(l, pr.tool, pr.peakRise)) {
    pr.fracture = true;
    pr.maxChunk = pr.chunk + l.remaining * 0.47;
  }
  const toolF = pr.tool === 'extractor' ? 1.25 : 1;
  const flow = l.type === 'cyst' ? 1.32 : l.kind === 'pus' ? 0.6 : l.type === 'long' ? 1.28 : 1;
  const speed = (p - th) * (0.35 + 0.75 * soft) * toolF * flow;
  const dL = Math.min(speed * dt, pr.maxChunk - pr.chunk);
  if (dL > 0) {
    w.grow(dL);
    pr.chunk += dL;
    l.remaining -= dL;
    l.extracted += dL;
    // 부풀었던 여드름이 꺼짐
    if (l.bump > 0) {
      const target = l.bumpH * clamp(l.remaining / l.len, 0.12, 1);
      const d = l.bump - target;
      if (d > 0.0005) { surface.addBump(l.x, l.y, l.bumpR, -d); l.bump = target; }
    }
  }
  if (pr.chunk >= pr.maxChunk - 1e-4) finishChunk(pr, l, w);
}

function finishChunk(pr, l, w) {
  w.detach();
  const mm = w.L * UNIT_MM;
  recordPiece(mm);
  pr.worm = null;
  pr.chunkEnded = true;
  const [u, v] = uvOf(l.x, l.y);
  skinStamp(u, v, l.r * 1.2 * W2UV + 0.0015, { smear: 0.45 });
  resolveLarge(l);
  if (l.state === 'done') {
    sfx.pop(l.kind === 'pus' ? 0.8 : 1.15);
    const praise = mm > 15 ? `우와! ${mm.toFixed(1)}mm 롱 피지!` : l.kind === 'pus' ? '고름까지 깔끔하게!' : '쏙!';
    if (l.type !== 'long') toast(praise, 'good', 1200);
  } else if (l.type === 'cyst') {
    showRemnant(l, Math.min(0.05, availableLength(l) * 0.55));
  } else {
    sfx.snap();
    showRemnant(l, Math.min(0.05, l.remaining * 0.55));
    toast(l.type === 'long' ? '뚝! 남은 끝을 천천히 당겨 보세요' : '뚝! 끊겼어요 — 스팀으로 더 데우면 길게 나와요', 'warn', 1800);
  }
  updateHUD();
}

function resolveLarge(l) {
  const [u, v] = uvOf(l.x, l.y);
  if (l.type === 'cyst') {
    const previous = l.stage;
    l.stage = Math.floor((l.len - l.remaining + 1e-4) * l.stages / l.len);
    if (l.remaining > 1e-4) {
      const height = l.bumpH * Math.max(0.12, l.remaining / l.len);
      surface.addBump(l.x, l.y, l.bumpR, height - l.bump);
      l.bump = height;
      l.state = 'closed';
      skin.stamp(u, v, l.r * 1.22 / SKIN_SIZE, { pus: 0.8 });
      if (l.stage === previous) {
        sfx.snap();
        toast('조금 남았어요. 나온 끝을 천천히 당겨 보세요', '', 1750);
      } else {
        sfx.pop(0.79);
        toast(`낭종이 가라앉고 있어요! ${l.stage}/${l.stages} · 손을 떼고 다시 꾹`, '', 1750);
      }
      return;
    }
  }
  if (l.remaining <= 1e-4) {
    removeRemnant(l);
    l.state = 'done';
    l.remaining = 0;
    countDone();
    if (l.special) G.stats.specialDone++;
    if (l.type === 'long') toast(`우와! ${(l.len * UNIT_MM / 10).toFixed(1)}cm 롱 피지!`, 'good', 2300);
    skinStamp(u, v, l.r * 1.4 * W2UV + 0.002, { comedo: 0, pus: 0 }, 'set');
    if (l.type === 'cyst') skin.stamp(u, v, l.r * 1.22 / SKIN_SIZE, { pus: 0 }, 'erase');
    // 먼저 마개와 염증 융기를 빼야 미세한 함몰이 원래 볼록함에 묻히지 않는다.
    if (l.bump > 0) { surface.addBump(l.x, l.y, l.bumpR, -l.bump); l.bump = 0; }
    else if (l.type === 'buried') surface.addBump(l.x, l.y, 0.092, -0.014);
    else if (!l.needle) surface.addBump(l.x, l.y, l.r * 1.1, l.special ? -0.026 : -0.012);
    if (l.type === 'pustule') surface.addBump(l.x, l.y, l.bumpR * 2.2, -0.05);
    G.effects.open(l, G.press);
    skinStamp(u, v, (l.r * 3.2 + 0.08) * W2UV, { redness: 0.18 + 0.25 * (1 - softness()) }, 'add');
    if (l.kind === 'pus') {
      G.effects.blood(l.x, l.y, 0.06, 0.55);
      if (!l.disinfected) G.care.wound(l.x, l.y);
    }
  } else {
    l.state = 'closed';
    G.stats.broke++;
    skinStamp(u, v, l.r * 1.25 * W2UV + 0.001, { comedo: (l.dark || 0) * 0.5 });
  }
}

// ---------------------------------------------------------------- 캡처/결과
function capture() {
  const prevTools = tools.group.visible;
  tools.group.visible = false;
  const camSave = { ...CAM };
  // 정사각형으로 시술 부위 전체를 찍음 (같은 작업 안에서 되돌리므로 화면 깜빡임 없음)
  const size = new THREE.Vector2();
  renderer.getSize(size);
  const pr = renderer.getPixelRatio();
  const S = 900;
  renderer.setPixelRatio(1);
  renderer.setSize(S, S, false);
  camera.aspect = 1; camera.updateProjectionMatrix();
  const box = face.isBack ? { cx: 0, cy: -1.1, w: 17.2, h: 21.8 } : { cx: 0, cy: -1.5, w: 15.5, h: 21 };
  CAM.tx = CAM.x = box.cx; CAM.ty = CAM.y = box.cy;
  CAM.tdist = CAM.dist = fullDist(box, 1); CAM.focus = face.isBack ? 3.8 : 5.2;
  CAM.yaw = CAM.pitch = 0;
  placeCamera();
  skin.contact();
  if (skin) skin.update(0);
  skinTiles?.update(camera, true);
  renderer.shadowMap.needsUpdate = level > 0;
  policy.invalidate();
  facialHair?.update(camera);
  renderer.render(scene, camera);
  const c = document.createElement('canvas');
  c.width = c.height = 720;
  const g = c.getContext('2d');
  g.fillStyle = '#0d0d0e';
  g.fillRect(0, 0, 720, 720);
  g.drawImage(renderer.domElement, 0, 0, S, S, 0, 0, 720, 720);
  renderer.setPixelRatio(pr);
  renderer.setSize(size.x, size.y, false);
  resize();
  Object.assign(CAM, camSave);
  placeCamera();
  facialHair?.update(camera);
  tools.group.visible = prevTools;
  return c.toDataURL('image/jpeg', 0.9);
}

function score() {
  const c = G.care;
  return careScore(G.stats, c.sites.size, c.coverage, c.calm);
}

function careStats(sc) {
  return [['토너', percent(sc.coverage)], ['진정', percent(sc.calm)],
    ['남은 피지', sc.left + '개'], ['닦을 조각', sc.loose + '개']];
}

function cleanWorkspace() {
  interruptInput();
  G.peekUntil = 0;
  G.pat = null;
  setLight(0);
  $('hud-uv').classList.add('hidden');
  removeStrip();
  if (towel.isOn) towel.lift();
  towel.mesh.visible = false;
  for (const p of towel.puffs) { p.life = 0; p.s.visible = false; }
  towel.steamRate = 0;
  tools.group.visible = false;
  for (const w of G.worms) if (w.removing) w.group.visible = false;
  // 미완성은 뺀 개수와 닦을 조각에 포함하지 않는다.
  G.lastDyn = G.releaseDyn = null;
  surface.setDynamic([]);
  surface.commit();
  microRenderer.update(0);
}

function displayReward(sc, s, cust) {
  const p = G.progress;
  const { earned, grade, first, arrivals, total } = award(p, s, cust, sc);
  const detail = [];
  if (grade) detail.push(sc.grade + ' 등급 +' + grade);
  if (first) detail.push('첫 클리어 +20');
  if (p.debug || p.temporary) detail.push('이 창에서만 유지');
  $('reward').innerHTML = '+' + pointsText(earned) + ' 포인트<small>누적 ' + pointsText(total) +
    ' 포인트</small>' + (detail.length ? '<small>' + detail.join(' · ') + '</small>' : '');
  const card = $('new-customer');
  card.classList.toggle('hidden', !arrivals.length);
  if (arrivals.length) {
    card.innerHTML = `<div><b>새 손님이 찾아왔어요!</b><small>${
      arrivals.map(c => c.name + ' · ' + c.role).join('<br>')}</small></div>`;
  }
  const note = $('bleeding-note');
  note.classList.toggle('hidden', G.bloodIdx !== 2 || G.effects.dropCount < 8);
  note.textContent = '핏방울이 많이 맺혔어요. 다음엔 조금 더 살살 눌러 주세요.';
}

function finish() {
  cleanWorkspace();
  const after = capture();
  scanSkin(true);
  let uv;
  try {
    setLight(1);
    uv = capture();
  } finally { setLight(0); }
  const sc = score();
  const s = G.stats;
  const cust = CUSTOMERS[G.custIdx];
  displayReward(sc, s, cust);
  G.result = { after, uv, sc };
  $('img-before').src = G.before || after;
  $('img-after').src = after;
  $('img-uv').src = uv;
  $('res-care').innerHTML = careStats(sc).map(([name, value]) => `<span>${name} ${value}</span>`).join('');
  $('res-customer').textContent = (face.isBack ? '등 · ' : '') + `${cust.name} · ${cust.role} · 블랙헤드 양 ${DENSITY[G.densityIdx].label}`;
  $('stats').innerHTML = [
    [`${s.done}/${s.total}`, '뺀 모공'],
    [`${s.longest.toFixed(1)}mm`, '가장 긴 피지'],
    [`${s.wiped}`, `닦은 피지${s.stripPieces ? ` · 팩 ${s.stripPieces}개` : ''}`],
    [percent((sc.penalty - sc.refund) / 20), '자극도'],
    [`${s.specialDone}/${s.specialTotal}`, '특이한 피지'],
    [`${s.vacuumPieces}개`, '흡입기로 모은 피지'],
  ].map(([b, t]) => `<div class="stat"><b>${b}</b><span>${t}</span></div>`).join('');
  $('rank').innerHTML = '<span class="grade">' + sc.grade + '</span> ' + sc.total + '점';
  $('res-msg').textContent = sc.msg;
  $('care-msg').textContent = sc.careMsg;
  setPhase('result');
  document.querySelector('.result-scroll').scrollTop = 0;
  photos.scrollLeft = 0;
  markPhoto();
  sfx.ding();
}

const photos = $('photos');
const photoDots = Array.from($('photo-dots').children);
function markPhoto() {
  const current = Math.round(photos.scrollLeft / Math.max(1, photos.clientWidth));
  photoDots.forEach((dot, i) => dot.setAttribute('aria-current', String(current === i)));
}
photos.addEventListener('scroll', markPhoto, { passive: true });
photoDots.forEach((dot, i) => {
  dot.onclick = () => { photos.scrollLeft = i * photos.clientWidth; };
});

function loadImg(src) { return new Promise(r => { const i = new Image(); i.onload = () => r(i); i.src = src; }); }

async function saveShareImage() {
  const { after, uv, sc } = G.result;
  const s = G.stats, cust = CUSTOMERS[G.custIdx];
  const W = 1080, H = 1350;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  g.fillStyle = '#0d0d0e'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#fff'; g.font = '800 64px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('꾹! 모공 클리닉 3D', W / 2, 110);
  g.fillStyle = '#bdbdc1'; g.font = '500 32px system-ui, sans-serif';
  g.fillText((face.isBack ? '등 · ' : '') + `${cust.name} (${cust.role}) · 블랙헤드 양 ${DENSITY[G.densityIdx].label}`, W / 2, 165);
  const [ib, ia, iu] = await Promise.all([loadImg(G.before || after), loadImg(after), loadImg(uv)]);
  const S = 500, y0 = 210;
  const rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r); };
  [[ib, 30, '시술 전'], [ia, 550, '시술 후']].forEach(([im, x, label]) => {
    g.save(); rr(x, y0, S, S, 28); g.clip(); g.drawImage(im, x, y0, S, S); g.restore();
    g.fillStyle = 'rgba(0,0,0,.82)'; rr(x + 18, y0 + 18, 150, 46, 23); g.fill();
    g.fillStyle = '#fff'; g.font = '800 24px sans-serif'; g.textAlign = 'center'; g.fillText(label, x + 93, y0 + 50);
  });
  const stats = [[`${s.done}/${s.total}`, '뺀 모공'], [`${s.longest.toFixed(1)}mm`, '가장 긴 피지'], [`${s.wiped}`, '닦은 피지'], [`${sc.total}점`, '점수']];
  stats.forEach(([b, t], i) => {
    const x = 30 + i * 258;
    g.fillStyle = 'rgba(255,255,255,.06)'; rr(x, 730, 242, 130, 24); g.fill();
    g.fillStyle = '#f2f2f2'; g.font = '800 50px sans-serif'; g.textAlign = 'center'; g.fillText(b, x + 121, 795, 222);
    g.fillStyle = '#bdbdc1'; g.font = '500 26px system-ui, sans-serif'; g.fillText(t, x + 121, 836);
  });
  g.fillStyle = '#222'; rr(30, 880, 1020, 222, 26); g.fill();
  g.save(); rr(40, 890, 202, 202, 21); g.clip(); g.drawImage(iu, 40, 890, 202, 202); g.restore();
  g.fillStyle = 'rgba(0,0,0,.65)'; rr(51, 900, 95, 33, 16); g.fill();
  g.fillStyle = '#fff'; g.font = '700 21px sans-serif'; g.fillText('확인등', 98, 924);
  g.fillStyle = '#f2f2f2'; g.font = '800 32px sans-serif'; g.fillText('마무리', 645, 936);
  careStats(sc).forEach(([name, value], i) => {
    const x = 350 + i * 196;
    g.fillStyle = '#f2f2f2'; g.font = '800 40px sans-serif'; g.fillText(value, x, 1010, 185);
    g.fillStyle = '#bdbdc1'; g.font = '500 25px sans-serif'; g.fillText(name, x, 1055);
  });
  g.fillStyle = '#fff'; g.font = '900 124px sans-serif'; g.fillText(sc.grade, 125, 1241);
  g.fillStyle = '#f2f2f2'; g.font = '600 34px system-ui, sans-serif'; g.fillText(sc.msg, 610, 1180, 825);
  g.fillStyle = '#f2f2f2'; g.font = '600 30px system-ui, sans-serif'; g.fillText(sc.careMsg, 610, 1235, 825);
  g.fillStyle = '#9a9a9e'; g.font = '500 24px sans-serif'; g.fillText(new Date().toLocaleDateString('ko-KR'), W / 2, 1302);
  const a = document.createElement('a');
  a.download = `모공클리닉_${s.site === 'back' ? '등_' : ''}${cust.name}_${sc.grade}.png`;
  a.href = c.toDataURL('image/png');
  try { a.click(); } catch (_) { /* 샌드박스에서는 다운로드가 막힐 수 있음 */ }
  if (G.stats !== s || G.phase !== 'result') return;
  $('share-img').src = a.href;
  $('share-modal').classList.remove('hidden');
}

// ---------------------------------------------------------------- 메인 루프
const clock = new THREE.Clock();
let hoverTarget = null;

// 대기 중에도 다음 rAF에서 바로 깨어난다. 단순 마우스 호버는 마지막 이동까지만 그린다.
function wake() { policy.dirty = true; }
for (const type of ['pointerdown', 'pointerup', 'pointermove', 'pointercancel', 'pointerleave', 'wheel']) {
  canvas.addEventListener(type, wake, { passive: true });
}
for (const type of ['keydown', 'click', 'focus', 'blur', 'pageshow']) {
  window.addEventListener(type, wake, { capture: true, passive: true });
}
let restingTime = 0;
function frame() {
  const elapsed = clock.getDelta(), tick = Math.min(G.dtCap, elapsed);
  const now = performance.now();
  requestAnimationFrame(frame);
  if (document.hidden || G.phase === 'result') return;

  const viewing = G.phase === 'inspect';
  const moving = viewing ? G.inspection.time <= 0.87 : cameraMoving || !!G.camOverride ||
    Math.max(Math.abs(CAM.x - CAM.tx), Math.abs(CAM.y - CAM.ty), Math.abs(CAM.dist - CAM.tdist),
      Math.abs(CAM.yaw - CAM.tyaw), Math.abs(CAM.pitch - CAM.tpitch)) > 0.0005;
  const toolMotion = G.press || G.pat || G.lastDyn || G.releaseDyn || pendingTouch || gesture ||
    (G.pointer && ((G.tool === 'needle' && tools.poke > 0) ||
      (G.tool === 'tweezers' && tools.tweezers.closed > .001)));
  const stripMoving = !viewing && G.strip && (G.strip.changed || G.strip.wasDeformed ||
    G.strip.state === 'drop' || G.strip.state === 'dry');
  const casting = !!(moving || toolMotion || stripMoving ||
    towel.state === 'dropping' || towel.state === 'lifting' ||
    G.worms.some(w => w.removing || (!w.attached && w.settle < 1)));
  const lamp = G.phase === 'play' && (G.tool === 'uv' || now < G.peekUntil);
  const active = casting || (lamp ? G.uv < 1 : G.uv > 0) || towel.isOn || towel.steamRate > 0 ||
    towel.puffs.some(p => p.life > 0) || tools.vacuum.flying.length > 0 ||
    G.effects.drops.some(d => !d.full) || microRenderer.live.some(b => b.items.length);
  const input = policy.dirty;
  if (!policy.draw(now, active)) { restingTime += tick; return; }
  // 자동 하향은 실제 연속 렌더 구간만 센다. 멈춰 둔 15Hz를 과부하로 해석하지 않는다.
  if (!G.qualityIdx && (level > 0 || !reduced) && policy.continuous &&
      (G.phase === 'play' || G.phase === 'towel') && budget.sample(elapsed)) {
    if (level > 0) applyQuality(level - 1);
    else { reduced = true; renderer.setPixelRatio(0.6); }
  }
  // 생략한 시간은 식힘·자국에만 전달한다. 새로 누른 손가락에는 소급 적용하지 않는다.
  const dt = tick, slowDt = tick + restingTime;
  restingTime = 0;

  // 열/스팀
  if (towel.isOn) {
    G.heat = Math.min(1, G.heat + dt / 5.5);
    G.steam = Math.min(1, G.steam + dt / 3);
    if (G.phase === 'towel') {
      const ok = G.heat > 0.25;
      $('btn-towel-off').disabled = !ok;
      const warming = face.isBack && G.heat < PAPULE_HEAT && G.lesions.some(l => l.type === 'papule' && !l.opened);
      const message = warming ? '붉은 구진은 ' + PAPULE_HEAT * 100 + '%까지 데워 주세요' :
        G.heat >= .98 ? '이제 타월을 치워 주세요' : '스팀으로 데우는 중';
      const text = message + ' · ' + Math.floor(G.heat * 100) + '%';
      if ($('towel-text').textContent !== text) $('towel-text').textContent = text;
    }
  } else {
    G.heat = Math.max(0, G.heat - slowDt / COOL_SECONDS);
    G.steam = Math.max(0, G.steam - slowDt / 25);
    towel.steamRate = Math.max(0, towel.steamRate - dt * 2);
  }
  if (skin) skin.setGlobal({ heat: G.heat * 0.65, steam: G.steam * 0.85 });
  G.care.advance(slowDt);
  G.effects.advance(slowDt);
  updatePress(dt);
  tools.vacuum.animate(dt);
  microRenderer.update(dt, G.strip ? Math.min(G.strip.limit || 0, G.strip.pieces.length) : 0);
  if (G.strip && (G.phase === 'play' || G.phase === 'towel')) {
    G.strip.update(dt, G.heat, !!surface.dynRect);
    // 다시 데울 때 말린 끝이 타월 위로 뚫고 나오지 않게 가린다.
    if (G.phase === 'towel') G.strip.group.visible = towel.state === 'dropping' && towel.t < 0.38;
  }
  if (G.phase === 'play' || G.phase === 'towel') updateHUD();

  for (const w of G.worms) {
    w.update(dt);
    if (w.removing && G.uv) w.group.visible = false;
  }
  for (let i = G.worms.length - 1; i >= 0; i--) {
    const w = G.worms[i];
    if (w.dead) { wormGroup.remove(w.group); w.dispose(); G.worms.splice(i, 1); }
  }
  // 짜는 중인 피지 뿌리는 피부를 따라 움직임
  if (G.press && G.press.worm) G.press.worm.rebuild();

  towel.update(dt);
  const deformed = !!surface.dirty;
  surface.commit();
  updateLight(dt);
  skin.update(slowDt);

  // 도구
  if (G.phase === 'play') {
    if (G.pat && (G.pat.t -= dt) <= 0) G.pat = null;
    const pt = G.press ? new THREE.Vector3(G.press.x, G.press.y, 0) : G.pat || G.pointer;
    hoverTarget = null;
    if (!G.press && G.pointer && (G.tool === 'finger' || G.tool === 'extractor' || G.tool === 'needle')) {
      hoverTarget = pressTarget(G.pointer, G.tool);
    }
    const pressing = !!(G.press || G.pat);
    const visible = !!pt && !isFar() && (!G.orbit || pressing) && !gesture && (!G.touchMode || pressing || !!pendingTouch);
    const center = hoverTarget || pt;
    let area = null;
    const radius = G.tool === 'vacuum' ? NOZZLES[G.nozzle] : 0.25;
    if (visible && !pressing) {
      if (G.tool === 'finger' || G.tool === 'extractor') area = squeezeArea(G.tool, FINGER_AXIS, surface.normalAt(center.x, center.y));
      if (G.tool === 'vacuum' || G.tool === 'tweezers') {
        const n = surface.normalAt(center.x, center.y), a = Math.atan2(n.x, -n.y);
        area = { rx: radius, ry: radius * n.z, cos: Math.cos(a), sin: Math.sin(a) };
      }
    }
    tools.update(dt, {
      point: visible && !G.press?.offSkin ? pt : null, pressing, area, press: G.press, radius,
      pressure: G.press ? G.press.pressure : 0,
      axis: FINGER_AXIS,
      target: G.press?.lesion || hoverTarget,
      targetRadius: hoverTarget ? Math.max(0.12, (hoverTarget.bumpR || hoverTarget.r * 3) * 0.9) : 0,
      dragDir: G.press?.dir ?? (G.tool === 'spatula' ? G.bladeDir : 0),
      pile: G.press?.pile,
      low: level === 0, contact: level === 0 ? skin.contact : null, charge: G.care.charge,
      pixels: canvas.height / (2 * Math.tan(camera.fov * Math.PI / 360)),
    });
  }

  else if (!level) skin.contact();

  if (G.phase === 'inspect') inspectCamera(dt);
  else updateCamera(dt);
  if (G.camOverride) G.camOverride(camera);
  if (G.phase === 'play' && G.tool === 'uv') tools.care.positionLamp(camera, G.lampLeft, G.lampTop);
  facialHair?.update(camera);
  skinTiles?.update(camera, CAM.dist > NEAR_WORK || viewing || !!G.camOverride);
  renderer.shadowMap.needsUpdate = policy.shadow(level, casting || input || deformed);
  perf?.begin();
  renderer.render(scene, camera);
  perf?.end(now, QUALITY[level + 1].label);
}

// ---------------------------------------------------------------- 시작
(async function boot() {
  try {
    await buildCustomer(true);
    resetCamera(true);
    showTitle();
    requestAnimationFrame(frame);
  } catch (err) {
    console.error(err);
    showLoading(true, '초기화 실패: ' + err.message);
  }
})();

// 디버그용
window.__game = { perf: policy, G, surface, CAM, scene, renderer, camera, skin: () => skin, face: () => face, selectTool, zoomTo, resetCamera, noseCamera, populate, capture };
