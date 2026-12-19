// 한 메시 안에 눈썹·위/아래 속눈썹을 모두 넣는다. 위치는 실제 피부 위의 중심선,
// 폭은 세계 단위 지름이다. 화면에 투영한 뒤 픽셀보다 가는 모발의 피복률을 보존한다.
import * as THREE from 'three';

const clamp = x => Math.min(1, Math.max(0, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

function hairMaterial(color) {
  return new THREE.ShaderMaterial({
    name: 'Tapered facial hair',
    uniforms: {
      pigment: { value: new THREE.Color(color) },
      pixelScale: { value: 0.001 },
    },
    transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      // fiber: signed side, diameter in world units, pigment variation, root -> tip.
      attribute vec4 fiber;
      attribute vec3 axis;
      uniform float pixelScale;
      varying vec4 vFiber;
      varying float vShine;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        vec3 tangentV = normalize(mat3(modelViewMatrix) * axis);
        vec3 viewDir = normalize(-p.xyz);
        vec3 across = cross(tangentV, viewDir);
        across /= max(length(across), .0001);
        float worldPixel = max(.000001, -p.z * pixelScale);
        float px = fiber.y / worldPixel;
        // The extra pixel holds the two partially covered edges.
        float offset = fiber.x * .5 * (px + 1.);
        p.xyz += across * offset * worldPixel;
        vFiber = vec4(offset, px, fiber.zw);
        vec3 lightDir = normalize(mat3(viewMatrix) * vec3(-.36, .51, .84));
        vec3 halfDir = normalize(lightDir + viewDir);
        float c = dot(tangentV, halfDir) + .065;
        vShine = pow(max(0., 1. - c*c), 15.);
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      uniform vec3 pigment;
      varying vec4 vFiber;
      varying float vShine;
      void main() {
        float px = vFiber.y;
        // Analytic overlap of a one-pixel box with the tapering ribbon.
        float coverage = clamp(min(px, .5*(px+1.) - abs(vFiber.x)), 0., 1.);
        float across = 2. * vFiber.x / max(1., px);
        float highlight = exp(-3.7 * (across-.19) * (across-.19));
        vec3 base = pigment * vFiber.z * mix(.78, 1.36, vFiber.w);
        vec3 sheen = vec3(.056,.045,.037) * (.12+.88*vShine) * (.38+.62*highlight);
        gl_FragColor = vec4(base + sheen, coverage * (.965 - .13 * vFiber.w) * (.68 + .32 * smoothstep(0., .12, vFiber.w)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

/** Returned group is owned by the caller. Dispose before changing the surface. */
export function buildHair(face, surface, P, { seed = 1 } = {}) {
  let state = (seed ^ Math.imul(P.asymSeed, 7919)) >>> 0;
  const rnd = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const jitter = () => rnd() * 2 - 1;
  const positions = [], axes = [], fibers = [], indices = [];
  const group = new THREE.Group();
  group.name = 'Brows and lashes';

  // Sample the same bilinear base that the game uses for tool contact. A short
  // smoothing pass bridges the lid seam without floating off the globe.
  function strand(steps, diameter, tint, maxLength, path) {
    const base = positions.length / 3;
    const points = [];
    // Measure the 3D arc, since an eyebrow on the temple can be significantly
    // longer than its projection. Re-sample overly long fibers nearer the root.
    let end = 1;
    for (let pass = 0; pass < 2; pass++) {
      let length = 0;
      for (let j = 0; j <= steps; j++) {
        const [x, y, lift] = path(end * j / steps);
        const skin = surface.baseHeightAt(x, y);
        const z = skin + lift;
        points[j] = { x, y, skin, z };
        if (j) {
          const p = points[j - 1];
          length += Math.hypot(x - p.x, y - p.y, z - p.z);
        }
      }
      if (length <= maxLength) break;
      end *= 0.967 * maxLength / length;
    }
    for (let j = 1; j < steps; j++) {
      const p = points[j];
      const curved = 0.25 * (points[j - 1].z + 2 * p.z + points[j + 1].z);
      p.z = Math.max(p.skin + 0.014, Math.min(p.skin + 0.133, curved));
    }
    for (let j = 0; j <= steps; j++) {
      const p = points[j];
      // towel.js adds 0.2 plus three waves to its support. Allow another
      // 0.035 units for interpolation between the cloth vertices.
      const { x, y } = p;
      const clearance = 0.165 + 0.08 * Math.sin(x * 1.3 + y * 0.45)
        + 0.05 * Math.sin(y * 1.9 - x * 0.7) + 0.03 * Math.sin(x * 4.1 + y * 2.9);
      p.z = Math.min(p.z, p.skin + Math.max(0.014, clearance));
    }
    for (let j = 0; j <= steps; j++) {
      const p = points[j], t = j / steps;
      const a = points[Math.max(0, j - 1)], b = points[Math.min(steps, j + 1)];
      const width = diameter * (0.9 + 0.1 * smooth(0, 0.15, t)) * (1 - t ** 2.61);
      for (const side of [-1, 1]) {
        positions.push(p.x, p.y, p.z);
        axes.push(b.x - a.x, b.y - a.y, b.z - a.z);
        fibers.push(side, width, tint, t);
      }
      if (j === steps) break;
      const k = base + j * 2;
      indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }

  function brow(side) {
    const count = Math.round(Math.max(250, Math.min(450, 362 * P.browThick + jitter() * 9)));
    const { browStart, browEnd, browHalf, browCenterY } = face;
    for (let i = 0; i < count; i++) {
      const s = ((i + rnd()) / count) ** 0.964;
      const a = lerp(browStart, browEnd - 0.28, s) + (0.075 + 0.092 * (1 - smooth(0, 0.25, s))) * jitter();
      const head = 1 - smooth(0.014, 0.346, s), tail = smooth(0.55, 0.916, s);
      const stray = rnd() < 0.037;
      const layer = stray ? Math.sign(jitter()) * (0.91 + rnd() * 0.371) : (rnd() + rnd() - 1) * 1.15;
      const edge = clamp(Math.abs(layer));
      const start = browHalf(a) * (layer - 0.53 * head);
      const length = (0.455 + 0.578 * rnd()) * (1 - 0.17 * edge - 0.197 * tail);
      // Vertical medial fan, interlocking upper/lower layers in the body,
      // and a finer tail that descends along the brow ridge.
      const angle = 1.003 * head + 0.161 - 0.409 * tail - 0.371 * layer + 0.23 * jitter();
      const reach = Math.min(length * Math.cos(angle), browEnd + 0.169 - a);
      const rise = length * Math.sin(angle) * (1 - 0.23 * head) + 0.059 * jitter();
      const bend = length * (0.123 + jitter() * 0.075);
      const lift = 0.022 + rnd() * 0.052;
      const tint = (0.68 + 0.79 * rnd()) * (1 + edge * 0.284);
      const diameter = (0.0093 + 0.005 * rnd()) * (1 - 0.28 * edge - 0.12 * tail - 0.24 * head) * (stray ? 0.67 : 1);
      strand(12, diameter, tint, 1.075, t => {
        const arc = 4 * t * (1 - t);
        const x = a + reach * t - head * bend * arc * 0.414;
        const guide = browCenterY(x, side) - browCenterY(a, side);
        const y = browCenterY(a, side) + start + rise * t + guide * (0.64 - 0.46 * head)
          + bend * arc * (0.77 - 0.25 * head);
        return [side * x, y, 0.008 + lift * arc + 0.014 * t];
      });
    }
  }

  function lashes(side, lower) {
    const count = lower ? 27 + Math.floor(rnd() * 12) : 100 + Math.floor(rnd() * 19);
    // Irregular little fans share a direction but never a root, length or tip.
    let cluster = 0, left = 0;
    for (let i = 0; i < count; i++) {
      if (--left <= 0) { left = 2 + Math.floor(4 * rnd()); cluster = jitter() * 0.169; }
      const u = clamp((i + rnd() + 0.81 * jitter()) / count);
      const s = u ** 0.895, dx = P.eyeW * lerp(-0.864, 0.956, s);
      const row = lower ? -0.061 : 0.005 + (i % 3) * 0.015;
      const a = face.eyeX(side) + dx;
      const y0 = face.seamY(dx, side) + row + jitter() * 0.016;
      const fan = smooth(0, 0.54, s) * (1 - 0.33 * smooth(0.73, 1, s));
      const short = i % 3 === 2 && rnd() < 0.64;
      const length = lower ? 0.222 + 0.262 * rnd() : (0.388 + 0.617 * fan) * P.lashLength
        * (0.87 + 0.236 * rnd()) * (short ? 0.742 : 1);
      const angle = lerp(-0.393, 0.894, s) + cluster + jitter() * (lower ? 0.317 : 0.131);
      const curl = 0.184 * jitter() + 0.366 * Math.sin(angle) + 0.09;
      const lift = lower ? 0.026 + 0.019 * rnd() : 0.082 + 0.037 * rnd();
      const diameter = (lower ? 0.0053 : 0.0081) * (0.927 + 0.45 * rnd()) * (0.76 + 0.24 * fan);
      const tint = lower ? 0.61 + 0.24 * rnd() : 0.31 + 0.23 * rnd();
      strand(lower ? 9 : 18, diameter, tint, lower ? 0.553 : 1.21, t => {
        const arc = t * (1 - t);
        const run = length * (t + 0.065 * arc);
        const x = a + Math.sin(angle) * run - length * curl * arc;
        const y = y0 - Math.cos(angle) * run - (0.105 + 0.258 * Math.abs(curl)) * length * arc;
        return [side * x, y, 0.008 + lift * (0.625 * Math.sin(1.69 * t) + 0.375 * t * t)];
      });
    }
  }

  for (const side of [-1, 1]) { brow(side); lashes(side, true); lashes(side, false); }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('axis', new THREE.Float32BufferAttribute(axes, 3));
  geo.setAttribute('fiber', new THREE.Float32BufferAttribute(fibers, 4));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  const material = hairMaterial(P.browColor);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'Facial hair ribbons';
  group.add(mesh);

  // Use physical drawing-buffer pixels, including DPR changes and the separate
  // 900 px before/after camera. No per-frame geometry uploads or allocations.
  const size = new THREE.Vector2(1, 1);
  function update(camera) {
    material.uniforms.pixelScale.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(size.y, 1));
  }
  mesh.onBeforeRender = (renderer, scene, camera) => {
    renderer.getDrawingBufferSize(size);
    update(camera);
  };
  function dispose() {
    group.removeFromParent();
    geo.dispose();
    material.dispose();
    group.clear();
  }
  return { group, update, dispose };
}
