import * as THREE from 'three';
import { TONER_RADIUS, COLD_RADIUS } from './care.js';

const up = new THREE.Vector3(0, 0, 1);
const axis = new THREE.Vector3(), offset = new THREE.Vector3();

// 위쪽 중심에서 바깥으로 돌고 옆면을 따라 밑면 중심으로 돌아온다.
// 렌즈와 손잡이는 같은 버퍼에 넣어 한 번에 그린다.
function revolved(parts) {
  const xyz = [], colors = [], uv = [], indices = [];
  for (const { rings, sides, handle } of parts) {
    const vertex = (x, y, z, color) => {
      if (handle) xyz.push(0.8 * x - 0.6 * z, 0.6 * x + 0.8 * z, -y - 0.09);
      else xyz.push(x, y, z);
      colors.push(...color);
      uv.push(0.5 + x * 0.49, 0.5 + y * 0.49);
    };
    const start = xyz.length / 3;
    vertex(0, 0, rings[0][1], rings[0][2]);
    for (let j = 1; j < rings.length - 1; j++) {
      const [r, z, color] = rings[j], base = xyz.length / 3;
      for (let k = 0; k < sides; k++) {
        const a = 2 * Math.PI * k / sides;
        vertex(r * Math.cos(a), r * Math.sin(a), z, color);
        const b = base + k, c = base + (k + 1) % sides;
        if (j === 1) indices.push(start, b, c);
        else indices.push(b - sides, b, c, b - sides, c, c - sides);
      }
    }
    const end = xyz.length / 3, last = rings.at(-1);
    vertex(0, 0, last[1], last[2]);
    for (let k = 0; k < sides; k++) indices.push(end, end - sides + (k + 1) % sides, end - sides + k);
  }
  const geo = new THREE.BufferGeometry();
  for (const [name, array, stride] of [['position', xyz, 3], ['color', colors, 3], ['uv', uv, 2]]) {
    geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(array), stride));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function pad(cotton, cold) {
  const white = [1, 1, 1], blue = cold ? [0.79, 0.91, 1] : [0.32, 0.74, 1];
  const r = cold ? COLD_RADIUS : TONER_RADIUS + 0.08, h = cold ? 0.42 : 0.14;
  const geo = revolved([{ sides: 24, rings: [
    [0, h, white], [r * 0.34, h * 0.98, white], [r * 0.68, h * 0.94, white],
    [r * 0.84, h * 0.88, blue], [r * 0.91, h * 0.86, white], [r, h * 0.55, blue],
    [r * 0.98, h * 0.21, blue], [r * 0.79, 0, white], [r * 0.4, 0, white], [0, 0, white],
  ] }]);
  const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({
    vertexColors: true, normalMap: cotton.normalMap, roughnessMap: cotton.roughnessMap,
    roughness: cold ? 0.77 : 0.38, sheen: cold ? 0.72 : 0.24, sheenColor: 0xe6f7ff,
    clearcoat: cold ? 0.09 : 0.52, clearcoatRoughness: 0.18,
    transparent: !cold, opacity: cold ? 1 : 0.82, depthWrite: cold,
  }));
  mesh.frustumCulled = false;
  geo.attributes.position.setUsage(THREE.DynamicDrawUsage);
  mesh.rest = geo.attributes.position.array.slice();
  return mesh;
}

function lamp() {
  const shell = [0.63, 0.68, 0.88], dark = [0.043, 0.034, 0.108], rim = [0.12, 0.1, 0.28];
  const geo = revolved([
    { sides: 24, rings: [
      [0, 0.21, [1.3, 0.9, 2.1]], [0.33, 0.18, [0.63, 0.32, 2.3]],
      [0.58, 0.1, [0.21, 0.037, 0.91]], [0.61, 0.16, [1, 0.57, 2.3]],
      [0.66, 0.16, dark], [0.78, 0.13, shell], [0.83, 0.06, rim],
      [0.81, -0.21, dark], [0.64, -0.32, shell], [0, -0.32, shell],
    ] },
    { sides: 12, handle: true, rings: [
      [0, -0.47, rim], [0.21, -0.52, rim], [0.21, -0.88, shell], [0.24, -0.94, dark],
      [0.24, -1.05, [0.49, 0.29, 1]], [0.25, -1.1, rim], [0.23, -1.85, dark],
      [0.18, -1.92, shell], [0, -1.92, rim],
    ] },
  ]);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }));
}

// 솜 위의 서리와 가장자리의 작은 김을 한 묶음으로 그린다.
function frost() {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { seconds: { value: 0 }, pixels: { value: 1 }, chill: { value: 1 } },
    vertexShader: `
      uniform float seconds, pixels, chill;
      varying vec2 ice;
      void main() {
        float id = float(gl_VertexID);
        float mist = 1. - step(3., id);
        float t = fract(seconds * .65 + id / 3.);
        vec4 p = modelViewMatrix * vec4(position, 1.);
        p.y += mist * .51 * t;
        gl_Position = projectionMatrix * p;
        float sparkle = pow(.5 + .5 * cos(seconds * 3.7 + id * 2.4), 3.);
        gl_PointSize = clamp(pixels * mix(.05 + .09 * sparkle, .38 + .48 * t, mist) / -p.z, 1., 96.);
        ice = vec2(mist, chill * mix(.23 + .76 * sparkle, .24 * sin(t * 3.14159), mist));
      }`,
    fragmentShader: `
      varying vec2 ice;
      void main() {
        vec2 q = abs(gl_PointCoord * 2. - 1.);
        float glow = max(0., 1. - dot(q,q));
        float star = (1. - smoothstep(.02,.19,min(q.x,q.y))) * glow;
        gl_FragColor = vec4(.83,.96,1.,ice.y * mix(star, glow * glow, ice.x));
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return points;
}

export class CareTools {
  constructor(parent, cotton) {
    this.toner = pad(cotton, false);
    this.cold = pad(cotton, true);
    this.frost = frost();
    this.cold.add(this.frost);
    this.uv = lamp();
    parent.add(this.toner, this.cold, this.uv);
  }

  select(name) {
    for (const key of ['toner', 'cold', 'uv']) this[key].visible = name === key;
  }

  // 카메라를 따라가며 얼굴의 빛나는 부위를 가리지 않게 가장자리에 둔다.
  positionLamp(camera, left, top) {
    const perPixel = 2 * Math.tan(camera.fov * Math.PI / 360) / window.innerHeight;
    this.uv.position.set((left - window.innerWidth / 2) * perPixel,
      (window.innerHeight / 2 - top) * perPixel, -1).applyQuaternion(camera.quaternion).add(camera.position);
    this.uv.scale.setScalar(perPixel * 31);
    this.uv.quaternion.copy(camera.quaternion);
  }

  pose(name, surface, x, y, state) {
    const pad = this[name], p = pad.geometry.attributes.position;
    const lift = state.pressing ? 0.038 : 0.25, squash = state.pressing ? 0.73 : 1;
    const z = surface.heightAt(x, y);
    // 마개보다 넓은 구간의 접평면에 솜을 댄다. 가장자리의 얇은 단이
    // 콧볼 주름에 개별적으로 꺾이지 않게 두 축의 완만한 곡률만 받는다.
    const h = 0.34;
    axis.set(surface.heightAt(x - h, y) - surface.heightAt(x + h, y),
      surface.heightAt(x, y - h) - surface.heightAt(x, y + h), 2 * h).normalize();
    pad.quaternion.setFromUnitVectors(up, axis);
    pad.position.set(x, y, z).addScaledVector(axis, lift);
    function bend(dx, dy) {
      offset.set(dx, dy, 0).applyQuaternion(pad.quaternion);
      const sum = surface.heightAt(x + offset.x, y + offset.y) + surface.heightAt(x - offset.x, y - offset.y);
      return Math.max(-0.55, Math.min(0.55, (sum - 2 * z) * axis.z / (2 * (dx * dx + dy * dy))));
    }
    const bx = bend(0.72, 0), by = bend(0, 0.72);
    for (let i = 0; i < p.count; i++) {
      const local = bx * p.getX(i) ** 2 + by * p.getY(i) ** 2;
      p.setZ(i, local + squash * pad.rest[3 * i + 2]);
    }
    p.needsUpdate = true;
    pad.geometry.computeVertexNormals();
    if (name !== 'cold') return;
    const { geometry, material } = this.frost;
    const attr = geometry.attributes.position;
    for (let i = 0; i < attr.count; i++) {
      const a = i * 2.4, r = i < 3 ? 0.83 : 0.63 * Math.sqrt((i - 2) / 13);
      const dx = r * Math.cos(a), dy = r * Math.sin(a);
      attr.setXYZ(i, dx, dy, bx * dx * dx + by * dy * dy + (0.45 - 0.08 * r * r) * squash);
    }
    attr.needsUpdate = true;
    geometry.setDrawRange(0, state.low ? 9 : 16);
    material.uniforms.seconds.value = performance.now() / 1000;
    material.uniforms.pixels.value = state.pixels;
    material.uniforms.chill.value = 0.15 + 0.85 * state.charge;
  }
}
