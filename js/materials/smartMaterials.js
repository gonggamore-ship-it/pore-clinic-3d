/*
 * Pass 5B API (compatible with Pass 3)
 * createSkinSmartMaterial(renderer, options) returns
 * { material, stamp, clearMasks, update, setGlobal, setFace, dispose }. Call update(dt)
 * before rendering to flush stamps. unitMM defaults to 6, detailSize to 1024,
 * maskSize to 2048. For a face use worldSize: 25, unitMM: 9.
 * Linear featureMap (lip/brow/dark/beard), zoneMap (oil/flush/orbital/pore
 * size) and shapeMap (AO/curvature/thinness) are optional and caller-owned.
 * face and setFace accept partial { lipColor, browColor, stubbleColor,
 * stubble, yTip, mouthY, mouthW, lipFull } (sRGB hex, amount 0..1, world
 * units). setFace({ shapeMap: null }) restores open, flat, thick skin.
 * Signed photo detail loads in the background. No maps are needed to start.
 * createLinenMaterial(colorHex) returns a disposable physical material.
 * Existing presets, environment and material factories are unchanged.
 */
import * as THREE from 'three';
import { Care } from '../care.js';

/** Average sRGB reflectance and layer controls for four complexions. */
export const SKIN_PRESETS = {
  light:  { baseColor: 0xcfae9f, melanin: 0.20, hemoglobin: 0.45, oiliness: 0.55, poreScale: 0.9, freckles: 0.25, roughness: 0.48 },
  medium: { baseColor: 0xb28f7d, melanin: 0.34, hemoglobin: 0.39, oiliness: 0.58, poreScale: 1.0, freckles: 0.18, roughness: 0.49 },
  tan:    { baseColor: 0xa57e64, melanin: 0.58, hemoglobin: 0.31, oiliness: 0.52, poreScale: 1.06, freckles: 0.23, roughness: 0.51 },
  deep:   { baseColor: 0x724f3d, melanin: 0.86, hemoglobin: 0.24, oiliness: 0.56, poreScale: 1.02, freckles: 0.14, roughness: 0.50 }
};

const clamp = x => Math.min(1, Math.max(0, x));
function randomStream(seed) {
  let state = (seed | 0) ^ 0x518abe23;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let n = Math.imul(state ^ (state >>> 15), state | 1);
    n ^= n + Math.imul(n ^ (n >>> 7), n | 61);
    return ((n ^ (n >>> 14)) >>> 0) / 4294967296;
  };
}

/** Build a warm, PMREM-filtered studio. Dispose the returned texture when done. */
export function createStudioEnvironment(renderer) {
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const box = new THREE.BoxGeometry();
  const ring = new THREE.RingGeometry(1.25, 1.52, 80);
  function panel(geometry, rgb, pos, size, side = THREE.DoubleSide) {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(...rgb), side, toneMapped: false });
    const mesh = new THREE.Mesh(geometry, m);
    mesh.position.set(...pos);
    mesh.scale.set(...size);
    scene.add(mesh);
  }
  try {
    panel(box, [.32,.31,.30], [0,0,0], [14,14,14], THREE.BackSide);
    panel(box, [4.8,4.45,4.1], [-1,4,1], [5,.04,3.8]);
    panel(box, [2.2,2.3,2.45], [4,0,1], [.04,4,1.2]);
    panel(box, [3.6,3.3,3], [-4,1,2], [.04,3.5,2]);
    panel(ring, [5.2,5,4.7], [0,0,3.8], [1,1,1]);
    const target = pmrem.fromScene(scene, .035, .1, 30);
    const release = () => {
      target.texture.removeEventListener('dispose', release);
      target.dispose();
    };
    target.texture.addEventListener('dispose', release);
    return target.texture;
  } finally {
    scene.children.forEach(mesh => mesh.material.dispose());
    box.dispose();
    ring.dispose();
    pmrem.dispose();
  }
}

const quadVertex = `
  out vec2 st;
  void main() {
    st = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`;

const layers = `
  in vec2 st;
  layout(location=0) out vec4 pigment;
  layout(location=1) out vec4 relief;
  uniform vec2 offsetSeed;
  uniform vec3 base;
  uniform vec4 controls;
  uniform float baseRough, span;

  vec3 hash3(vec2 p) {
    vec3 q = fract(p.xyx * vec3(.1031,.1030,.0973));
    q += dot(q, q.yxz + 33.33);
    return fract((q.xxy + q.yxx) * q.zyx);
  }
  float noise2d(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash3(i).x, hash3(i+vec2(1,0)).x, f.x),
               mix(hash3(i+vec2(0,1)).x, hash3(i+1.).x, f.x), f.y);
  }
  void main() {
    // Physical wavelengths in mm. The old 10-unit patch spanned 60 mm.
    vec2 p = (st-.5)*span + offsetSeed;
    float cloud = noise2d(p/14.);
    float blotch = noise2d(p/3.82);
    float grain = noise2d(p/.63);
    float brown = .34*cloud + .32*blotch + .34*noise2d(p/1.05);
    float flush = .3*noise2d(p/10.7+11.) + .39*noise2d(p/3.125+4.) + .31*noise2d(p/.83);
    float oil = controls.z*smoothstep(.12,.85,.55*noise2d(p/8.33)+.3*blotch+.15*grain);
    vec2 warp = vec2(noise2d(p/2.73),noise2d(p/2.31+9.))-.5;
    vec2 spots = p/1.875 + warp*.11;
    vec3 s = hash3(floor(spots)+41.);
    float speck = (1.-smoothstep(.18,1.,length(fract(spots)-.2-.6*s.xy)/(.062+.117*s.y)))
                * step(1.-controls.w*.68,s.z) * (.46+.54*grain);
    // A little more pigment in light skin, less high-frequency contrast in
    // deep skin. Keep the underlying hue intact even at low reflectance.
    vec3 c = base * (1. + vec3(.68,.93,1.08)*(.15+.59*controls.x)*(.5-brown));
    c *= 1.+vec3(.31,-.89,-.72)*controls.y*(flush-.5);
    c *= 1.-vec3(.28,.41,.49)*speck*(.58+controls.x);
    c *= 1.+.075*(grain-.5);
    pigment = vec4(clamp(c,0.,1.),1.);
    float height = .56+.22*(cloud-.5)+.105*(blotch-.5)+.052*(grain-.5);
    relief = vec4(height, baseRough-.08*oil+.025*(grain-.5), flush, oil);
  }
`;

// Integer lattice periods and integer phase vectors keep every edge continuous.
const tileMM = 22;
const detailHeights = `
  in vec2 st;
  layout(location=0) out vec4 result;
  layout(location=1) out vec4 shaftRank;
  uniform vec2 salt;
  uniform float poreSize;
  vec3 periodicHash(vec2 p, float period) {
    vec3 h = fract((mod(p,period)+salt).xyx*vec3(.1031,.1030,.0973));
    h += dot(h,h.yxz+33.33);
    return fract((h.xxy+h.yxx)*h.zyx);
  }
  float periodicNoise(float n) {
    vec2 p = st*n, i = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(periodicHash(i,n).x,periodicHash(i+vec2(1.,0.),n).x,f.x),
               mix(periodicHash(i+vec2(0.,1.),n).x,periodicHash(i+1.,n).x,f.x),f.y);
  }
  float furrow(float phase, float width) {
    return 1.-smoothstep(0.,width,abs(fract(phase)-.5));
  }
  void main() {
    vec2 warp = vec2(periodicNoise(8.),periodicNoise(11.))-.5;
    float grain = periodicNoise(139.)-.5;
    float dust = periodicHash(floor(gl_FragCoord.xy),1024.).y-.5;
    // One jittered follicle per ~0.54 mm cell. Both profiles share a centre.
    const float count = 41.;
    vec2 q = st*count+warp*.83;
    vec2 cell = floor(q), f = fract(q);
    vec2 pit = vec2(0.), lip = vec2(0.);
    float stub = 0., rankValue = 0.;
    for (int j=-1;j<=1;j++) for (int i=-1;i<=1;i++) {
      vec2 b = vec2(i,j);
      vec3 h = periodicHash(cell+b,count);
      vec2 d = f-b-.5-(h.xy-.5)*.82;
      d.x += d.y*(.24+warp.x*.62+.32*(h.y-.5));
      d.y *= .74+.2*h.x;
      // Radius at half depth in mm, with a sparse enlarged tail.
      float radius = (.049+.028*h.z+.024*smoothstep(.94,1.,h.z))*poreSize;
      vec2 r = length(d)*(${tileMM}.0/count)/max(.001,radius)*vec2(1.,.68);
      float depth = .58+.42*fract(h.x*13.7+h.y*6.1);
      pit = max(pit,(1.-smoothstep(.12,1.88,r))*depth);
      lip = max(lip,1.-smoothstep(0.,.68,abs(r-1.94)));
      // A short, angled shaft, independent of the opening's diameter.
      float shaft = 1.-smoothstep(.047,.103,length(d+vec2(.009,.022)));
      if (shaft > stub) {
        stub = shaft;
        rankValue = fract(17.31*h.z+5.71*h.y);
      }
    }
    // Short, interrupted furrows. Alternate directions locally instead of
    // crossing two continuous families of lines.
    float flow = periodicNoise(5.);
    float broken = periodicNoise(46.);
    vec2 bend = warp*2.6+vec2(grain,periodicNoise(79.)-.5)*.31;
    float folds = mix(furrow(dot(st,vec2(17.,52.))+bend.x,.15),
                      furrow(dot(st,vec2(-39.,32.))+bend.y,.17),
                      smoothstep(.38,.62,flow))*smoothstep(.24,.78,broken);
    float vessels = (1.-smoothstep(.01,.114,abs(periodicNoise(19.)-.5)))
                  * smoothstep(.36,.8,broken);
    result = vec4(.65-.55*pit+.061*lip,.54-.085*folds+.032*grain+.012*dust,stub);
    shaftRank = vec4(stub*rankValue,vessels,0.,1.);
  }
`;

// Two co-located pore profiles and a separate pore-free line field.
const detailNormals = `
  in vec2 st;
  layout(location=0) out vec4 finePores;
  layout(location=1) out vec4 widePores;
  layout(location=2) out vec4 lines;
  uniform sampler2D field, ranks;
  uniform float texel, strength;
  vec2 encodeSlope(float x, float y) {
    return .5+.5*normalize(vec3(vec2(x,y)*strength,1.)).xy;
  }
  void main() {
    vec2 d = vec2(texel,0.);
    vec4 h = texture(field,st);
    vec3 dx = texture(field,st-d).rgb-texture(field,st+d).rgb;
    vec3 dy = texture(field,st-d.yx).rgb-texture(field,st+d.yx).rgb;
    finePores = vec4(encodeSlope(dx.r,dy.r),h.r,h.a);
    vec2 aux = texture(ranks,st).rg;
    widePores = vec4(encodeSlope(dx.g,dy.g),h.g,aux.r);
    lines = vec4(encodeSlope(dx.b,dy.b),aux.g,clamp(.5+4.*(.54-h.b),0.,1.));
  }
`;

const deriveNormals = `
  in vec2 st;
  out vec4 result;
  uniform sampler2D field;
  uniform float texel, strength;
  void main() {
    vec2 d = vec2(texel,0.);
    vec2 slope = vec2(texture(field,st-d).r-texture(field,st+d).r,
                      texture(field,st-d.yx).r-texture(field,st+d.yx).r);
    result = vec4(.5+.5*normalize(vec3(slope*strength,1.)),1.);
  }
`;

function bake(renderer, preset, seed, size, span, detailSize) {
  const opts = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter };
  const fields = new THREE.WebGLRenderTarget(size, size, { ...opts, count: 2 });
  fields.textures[0].colorSpace = THREE.SRGBColorSpace;
  const normals = new THREE.WebGLRenderTarget(size, size, opts);
  const repeat = { depthBuffer:false, wrapS:THREE.RepeatWrapping, wrapT:THREE.RepeatWrapping };
  const heights = new THREE.WebGLRenderTarget(detailSize,detailSize,{ ...repeat, count:2 });
  const detail = new THREE.WebGLRenderTarget(detailSize,detailSize,{
    ...opts, ...repeat, count:3, anisotropy:renderer.capabilities.getMaxAnisotropy()
  });
  const prev = renderer.getRenderTarget();
  const face = renderer.getActiveCubeFace(), level = renderer.getActiveMipmapLevel();
  const xr = renderer.xr.enabled;
  const camera = new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const geo = new THREE.PlaneGeometry(2,2);
  function draw(target, fragmentShader, inputs) {
    const uniforms = {};
    for (const [key,value] of Object.entries(inputs)) uniforms[key] = { value };
    const mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, vertexShader: quadVertex, fragmentShader, uniforms,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false
    });
    const mesh = new THREE.Mesh(geo,mat);
    mesh.frustumCulled = false;
    try {
      renderer.setRenderTarget(target);
      renderer.render(mesh,camera);
    } finally { mat.dispose(); }
  }
  try {
    renderer.xr.enabled = false;
    const rand = randomStream(seed);
    draw(fields, layers, {
      offsetSeed: new THREE.Vector2(rand()*720,rand()*720),
      base: new THREE.Color(preset.baseColor), span,
      controls: new THREE.Vector4(preset.melanin,preset.hemoglobin,preset.oiliness,preset.freckles),
      baseRough: preset.roughness
    });
    draw(normals, deriveNormals, { field: fields.textures[1], texel: 1/size, strength: 1.9*60*size/(2048*span) });
    draw(heights, detailHeights, { salt:new THREE.Vector2(rand()*100,rand()*100), poreSize:preset.poreScale });
    draw(detail, detailNormals, { field:heights.textures[0], ranks:heights.textures[1],
      texel:1/detailSize, strength:1.48*detailSize/1024 });
    return { fields, normals, detail };
  } catch (error) {
    fields.dispose();
    normals.dispose();
    detail.dispose();
    throw error;
  } finally {
    heights.dispose();
    renderer.setRenderTarget(prev,face,level);
    renderer.xr.enabled = xr;
    geo.dispose();
  }
}

const channels = ['redness','pus','comedo','open','wet','disinfect','blood','smear'];

export function maskPainter(renderer,size) {
  const maps = [0,1].map(() => {
    const tex = new THREE.DataTexture(new Uint8Array(size*size*4),size,size);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.flipY = false;
    tex.needsUpdate = true;
    renderer.initTexture(tex);
    return tex;
  });
  const data = maps.map(t => t.image.data);
  // Half-open bounds match copyTextureToTexture's source region.
  const dirty = maps.map(() => new THREE.Box2());
  const painted = [false, false];
  const destination = new THREE.Vector2();
  function mark(layer,x,y) {
    painted[layer] = true; // 구멍처럼 바이트를 직접 쓴 층도 다음 판에 비운다.
    const {min,max} = dirty[layer];
    min.x = Math.min(min.x,x);
    min.y = Math.min(min.y,y);
    max.x = Math.max(max.x,x+1);
    max.y = Math.max(max.y,y+1);
  }
  // Fractional byte values prevent slow fading and repeated tiny strokes
  // from rounding away. Only the two volatile channels need this storage.
  const moisture = new Float32Array(size*size*2);
  const active = new Set();
  const tile = 32;
  const care = new Care(size, data[0], mark);
  const lamp = new THREE.DataTexture(care.glow, size, size, THREE.RedFormat);
  lamp.minFilter = lamp.magFilter = THREE.LinearFilter;
  let uploaded = 0;
  function clearMasks() {
    care.reset();
    uploaded = 0;
    for (let i=0; i<2; i++) {
      if (!painted[i]) continue;
      data[i].fill(0);
      if (i === 1) { moisture.fill(0); active.clear(); }
      mark(i,0,0);
      mark(i,size-1,size-1);
      painted[i] = false;
    }
  }
  function stamp(u,v,radius,values,mode='max') {
    if (!(radius > 0)) return;
    const cx = u*size-.5, cy = v*size-.5, r = radius*size;
    const left = Math.max(0,Math.ceil(cx-r)), right = Math.min(size-1,Math.floor(cx+r));
    const bottom = Math.max(0,Math.ceil(cy-r)), top = Math.min(size-1,Math.floor(cy+r));
    for (const key of Object.keys(values)) {
      const toner = key === 'toner';
      const id = toner ? 4 : channels.indexOf(key);
      if (id < 0) continue;
      const layer = id >> 2, ch = id & 3, bytes = data[layer];
      const fading = id === 4 || id === 5;
      const val = 255*clamp(values[key]);
      for (let y=bottom; y<=top; y++) {
        const dy2 = (y-cy)*(y-cy);
        for (let x=left; x<=right; x++) {
          const d2 = (x-cx)*(x-cx)+dy2;
          if (d2 >= r*r) continue;
          const t = Math.min(1,(1-Math.sqrt(d2)/r)/.65);
          // Give pus a continuous crown so the centre also catches light.
          const w = mode === 'bead' ? Math.sqrt(1-d2/(r*r)) :
            key === 'pus' && val > 0 && mode !== 'sub' ? (1-d2/(r*r))**2 : t*t*(3-2*t);
          const p = y*size+x, k = p*4+ch, a = p*2+ch;
          if (toner) care.coat(p);
          const old = fading ? moisture[a] : bytes[k];
          const next = mode === 'erase' ? 0 : mode === 'set' ? old+(val-old)*w :
                       mode === 'add' ? Math.min(255,old+val*w) :
                       mode === 'sub' ? Math.max(0,old-val*w) : Math.max(old,val*w);
          if (old === next) continue;
          if (fading) {
            moisture[a] = next;
            if (next > 0) active.add((y-y%tile)*size+x-x%tile);
          }
          const byte = Math.round(next);
          if (bytes[k] !== byte) {
            if (id === 0) care.redAdded += byte - bytes[k];
            bytes[k] = byte;
            mark(layer,x,y);
          }
        }
      }
    }
  }
  function update(dt) {
    if (uploaded !== care.revision) {
      lamp.needsUpdate = true;
      uploaded = care.revision;
    }
    if (dt > 0 && active.size) {
      const fx = data[1];
      for (const start of active) {
        let alive = false;
        const x = start%size, y = (start-x)/size;
        const width = Math.min(tile,size-x);
        for (let row=0; row<tile && y+row<size; row++) {
          const end = start+row*size+width;
          for (let p=end-width; p<end; p++) {
            for (let i=0; i<2; i++) {
              const k = 2*p+i;
              if (!moisture[k]) continue;
              const v = Math.max(0,moisture[k]-dt*255*(i ? .04 : .12));
              moisture[k] = v;
              if (v > 0) alive = true;
              if (fx[4*p+i] !== Math.round(v)) {
                fx[4*p+i] = Math.round(v);
                mark(1,p%size,y+row);
              }
            }
          }
        }
        if (!alive) active.delete(start);
      }
    }
    for (let i=0; i<2; i++) {
      const rect = dirty[i], tex = maps[i];
      if (rect.isEmpty()) continue;
      const area = (rect.max.x-rect.min.x)*(rect.max.y-rect.min.y);
      if (area >= size*size*.55) {
        tex.needsUpdate = true;
        renderer.initTexture(tex);
      } else {
        renderer.copyTextureToTexture(tex,tex,rect,destination.copy(rect.min));
      }
      rect.makeEmpty();
    }
  }
  return { maps, lamp, care, stamp, update, clearMasks };
}

// Apply dependent edits atomically. An unfamiliar shader keeps its original
// physical shading instead of referencing partially installed declarations.
function patch(shader, edits, name) {
  let source = shader.fragmentShader;
  for (const [anchor, replacement] of edits) {
    if (!source.includes(anchor)) {
      console.warn('Smart material: missing '+name+' shader anchor '+anchor);
      return;
    }
    source = source.replace(anchor, () => replacement);
  }
  shader.fragmentShader = source;
}

const physicalPars = '#include <lights_physical_pars_fragment>';
const mapChunk = '#include <map_fragment>';
const roughChunk = '#include <roughnessmap_fragment>';
const normalChunk = '#include <normal_fragment_maps>';
const physicalChunk = '#include <lights_physical_fragment>';
const endLights = '#include <lights_fragment_end>';

// Keep three's shadowed light color, attenuation, specular and coat BRDFs.
// Only the Lambert term gets a wavelength-dependent incidence angle.
function wrapLights(shader, skin) {
  const src = THREE.ShaderChunk.lights_physical_pars_fragment;
  const diffuse = /reflectedLight\.directDiffuse\s*\+=\s*irradiance\s*\*\s*BRDF_Lambert\s*\(\s*material\.diffuseColor\s*\)\s*;/;
  if (!src || !diffuse.test(src) || !src.includes('geometryNormal') ||
      !src.includes('directLight.direction') || !src.includes('directLight.color')) {
    console.warn('Smart material: physical Lambert term unavailable');
    return;
  }
  const wrapped = src.replace(diffuse, skin ? `
    // Red travels furthest beneath the surface. Use a little of the smooth
    // mesh normal for diffuse only, leaving both specular lobes in focus.
    float smAngle = dot(geometryNormal,directLight.direction);
    float smBroadAngle = dot(smBroadNormal,directLight.direction);
    vec3 smIncidence = mix(vec3(smAngle),vec3(smBroadAngle),
                           vec3(.40,.18,.09)*min(1.,smScatter));
    vec3 smWidth = vec3(.41,.19,.105)*smScatter;
    vec3 smCos = clamp((smIncidence+smWidth)/(1.+smWidth),0.,1.);
    // Confine the colour shift to the terminator and the unlit side of
    // thin cartilage. directLight.color already includes the shadow map.
    smCos = mix(smCos,max(vec3(0.),smIncidence),smoothstep(.02,.84,smBroadAngle));
    smCos += vec3(.185,.062,.032)*smThrough*(1.-smoothstep(-.67,.42,smBroadAngle));
    reflectedLight.directDiffuse += directLight.color*smCos*BRDF_Lambert(material.diffuseColor);
  ` : `
    float smAngle = dot(geometryNormal, directLight.direction);
    vec3 smWidth = vec3(.35,.145,.075)*smScatter;
    vec3 smCos = clamp((smAngle+smWidth)/(1.+smWidth),0.,1.);
    reflectedLight.directDiffuse += directLight.color*smCos*BRDF_Lambert(material.diffuseColor);
  `);
  patch(shader, [[physicalPars,wrapped]], 'wrap');
}

function install(material, key, declarations, edits, uniforms = {}) {
  material.customProgramCacheKey = () => 'smart-r170-v5b-'+key;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms,uniforms);
    shader.fragmentShader = 'float smScatter = 0.0;\n'+declarations+'\n'+shader.fragmentShader;
    patch(shader,edits,key);
    wrapLights(shader,key === 'skin');
  };
}

// Publish the pair together. Null samplers are never read while pending or
// after a failed request, and changing customers cannot revive an old skin.
function loadSkinPhotos(renderer, uniforms) {
  const loader = new THREE.TextureLoader();
  const anisotropy = renderer.capabilities.getMaxAnisotropy();
  let disposed = false;
  const loaded = [];
  const photos = [
    new URL('../../assets/skin-cheek.jpg',import.meta.url),
    new URL('../../assets/skin-tzone.jpg',import.meta.url)
  ].map(url => loader.loadAsync(url.href).then(texture => {
    if (disposed) { texture.dispose(); return; }
    loaded.push(texture);
    texture.colorSpace = THREE.NoColorSpace; // signed residuals, not sRGB albedo
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    texture.anisotropy = anisotropy;
    return texture;
  }));
  Promise.all(photos).then(([cheek,tzone]) => {
    if (disposed) return;
    uniforms.smCheek.value = cheek;
    uniforms.smTZone.value = tzone;
    uniforms.smHasPhotos.value = true;
  }).catch(error => {
    if (!disposed) console.warn('Skin photo detail unavailable. Using procedural skin.',error);
  });
  return () => {
    disposed = true;
    for (const texture of loaded) texture.dispose();
    loaded.length = 0;
  };
}

const skinEdits = [
  [mapChunk, mapChunk+`
    vec4 lesion = texture2D(smLesion,vMapUv);
    vec4 treatment = texture2D(smFx,vMapUv);
    vec4 fieldData = texture2D(roughnessMap,vMapUv);
    float alcohol = treatment.g;
    float film = 1.-(1.-smSteam)*(1.-treatment.r);
    float redPatch = lesion.r*(1.-.45*alcohol);
    float head = lesion.g, plug = lesion.b, crater = lesion.a;
    float stain = treatment.b, wax = treatment.a;
    float irritation = redPatch*mix(.5,1.,smRealism);
    float cavity = smoothstep(.09,1.,crater)*(1.-stain);
    float rim = 1.-smoothstep(0.,.24,abs(crater-.24));
    float core = smoothstep(.28,.75,plug);
    float gloss = max(film,max(wax,stain));
    #ifdef SM_FEATURES
      vec4 smFeatures = texture2D(smFeatureMap,vMapUv);
    #else
      vec4 smFeatures = vec4(0.);
    #endif
    #ifdef SM_ZONES
      vec4 smZones = texture2D(smZoneMap,vMapUv);
    #else
      vec4 smZones = vec4(0.,0.,0.,.5);
    #endif
    // One shape fetch. Screen derivatives below give us the matching relief
    // without sampling four neighbours. Keep this neutral when no bake exists.
    vec4 smRelief = smHasShape ? texture2D(smShapeMap,vMapUv) : vec4(1.,.5,0.,1.);
    vec3 smShape = smRelief.rgb;
    float smAO = 1.-smShape.r;
    float smCrease = max(0.,1.-2.*smShape.g);
    float smRidge = max(0.,2.*(smShape.g-128./255.));
    float smThin = smShape.b;
    #ifdef SM_BACK
      // 등 특징 지도의 RG는 예전 자국이다. 시술·확인등 마스크와 섞지 않는다.
      vec2 smMarks = smFeatures.rg;
      smFeatures = vec4(0.);
    #endif
    float smLips = smFeatures.r*(.76+.24*smFeatures.r);
    float smBrow = smFeatures.g, smOrbit = smZones.b;
    float smDark = smFeatures.b;
    float smBare = (1.-smLips)*(1.-smOrbit)*(1.-smBrow)*(1.-smDark);
    float smOil = smZones.r*smBare;
    float smPores = smoothstep(.07,.46,smZones.a)*smBare;
    float smWide = smoothstep(.44,.91,smZones.a);
    vec2 smMM = (vMapUv-.5)*smSpan;
    vec2 smTile = smMM/smPeriod;
    float smPixel = max(length(dFdx(smMM)),length(dFdy(smMM)));
    float smNear = 1.-smoothstep(.042,.185,smPixel);
    mat2 smRot = mat2(.8,.6,-.6,.8);
    vec2 smOther = smRot*smTile*1.09+vec2(.37,.81);
    // Different orientation, period and low frequency warp keep the two
    // photographs from repeating in lockstep. Never add a second set of pits.
    vec3 smPhoto = vec3(0.);
    #ifndef SM_LITE
    if (smHasPhotos) {
      vec2 smWarp = .026*(fieldData.ba-.5);
      vec3 smDryPhoto = texture2D(smCheek,smTile+smWarp).rgb;
      vec3 smOilPhoto = texture2D(smTZone,smOther-smWarp.yx).rgb;
      float smZoneMix = .12+.76*saturate(.64*smWide+.55*smOil+.31*(fieldData.b-.5));
      smPhoto = (mix(smDryPhoto,smOilPhoto,smZoneMix)-128./255.)*smNear;
    }
    #endif
    float smGrain = dot(smPhoto,vec3(.27,.59,.14));
    #ifdef SM_LITE
    // 한 방향만 읽되 넓은 모공과 수염의 피복률은 같은 타일에서 유지한다.
    vec2 smUV = smTile + .042 * (fieldData.ba - .5);
    vec4 smFineA = texture2D(smFine,smUV), smWideA = texture2D(smWideMap,smUV);
    vec3 smA = mix(smFineA.rgb,smWideA.rgb,smWide);
    vec2 smSlope = smA.xy*2.-1.;
    float smOpening = smA.b;
    vec4 smLines = vec4(.5,.5,0.,.5);
    #else
    float smBlend = smoothstep(.46,.54,fieldData.b);
    vec4 smFineA = texture2D(smFine,smTile), smFineB = texture2D(smFine,smOther);
    vec4 smWideA = texture2D(smWideMap,smTile), smWideB = texture2D(smWideMap,smOther);
    vec3 smA = mix(smFineA.rgb,smWideA.rgb,smWide);
    vec3 smB = mix(smFineB.rgb,smWideB.rgb,smWide);
    // Rotate slopes back into mesh tangent space before blending.
    vec2 smSlope = mix(smA.xy*2.-1.,(smB.xy*2.-1.)*smRot,smBlend);
    float smOpening = mix(smA.b,smB.b,smBlend);
    vec4 smLines = texture2D(smLinesMap,smTile+fieldData.ba*.034);
    #endif
    float smPit = max(0.,.65-smOpening)*smPores*smNear;
    float smCapillary = smLines.b*smWide*smBare*smNear;
    float smBeard = saturate(smFeatures.a*smStubble*smPores*(.78+.44*fieldData.b));
    // Alpha holds shaft coverage and coverage-weighted random rank. Thin
    // individual follicles up close, then converge to mean coverage at a distance.
    #ifdef SM_LITE
    float smStub = smFineA.a * smBeard;
    #else
    vec2 smShaft = vec2(smFineA.a,smFineB.a);
    vec2 smRank = vec2(smWideA.a,smWideB.a)/max(smShaft,vec2(.004));
    vec2 smVisible = smoothstep(0.,.10,vec2(smBeard)-.80*smRank);
    vec2 smStubs = smShaft*mix(vec2(smBeard),smVisible,smNear);
    float smStub = mix(smStubs.x,smStubs.y,smBlend);
    #endif
    // Face UVs span [-12.5,12.5] x [-14.5,10.5]. Locate the broad pigment
    // fields in that frame so their scale is independent of camera distance.
    vec2 smFaceXY = vMapUv*25.-vec2(12.5,14.5);
    vec2 smMouth = vec2(smFaceXY.x/smLandmarks.z,(smFaceXY.y-smLandmarks.y)/smLandmarks.w);
    float smLower = smLips*smSpot((smMouth-vec2(0.,-.29))/vec2(.48,.27));
    float smLid = smOrbit*(.68+.32*smThin);
    vec3 skinTone = diffuseColor.rgb;
    #ifdef SM_BACK
      skinTone *= 1.+vec3(.05,-.14,-.10)*smZones.g;
      skinTone *= 1.-vec3(.07,.53,.43)*smMarks.r-vec3(.39,.52,.57)*smMarks.g;
    #elif defined(SM_ZONES)
      float smForehead = smoothstep(2.,4.6,smFaceXY.y);
      float smBridge = smSpot((smFaceXY-vec2(0.,.35))/vec2(.64,3.2));
      float smNose = smSpot(vec2(smFaceXY.x/1.97,(smFaceXY.y-smLandmarks.x)/.87));
      float smPerioral = smSpot(smMouth/vec2(1.36,1.82))*smBare;
      float smFlush = saturate(1.19*smZones.g+.52*smNose)*(.74+.52*fieldData.b);
      skinTone *= 1.+vec3(-.056,.012,-.102)*smForehead;
      skinTone *= 1.+.078*smBridge+.037*smOil;
      skinTone *= 1.+vec3(.06,-.162,-.124)*smFlush*(1.-.34*smMelanin);
      skinTone *= 1.-vec3(.13,.115,.087)*smPerioral;
    #endif
    skinTone *= mix(vec3(1.),vec3(.56,.49,.585),smOrbit*(1.42-.42*smOrbit));
    skinTone *= 1.+vec3(.022,-.018,.027)*smLid;
    // Multiply by signed, zero-mean detail so deep skin retains its hue.
    skinTone *= 1.+(.74*smPhoto+.17*smGrain)*(smBare+.32*smLid);
    skinTone *= 1.-vec3(.79,.91,1.)*smPit*(.73+.55*smWide);
    skinTone *= 1.+vec3(.064,-.126,-.109)*smCapillary;
    skinTone = mix(skinTone,skinTone*vec3(.53,.66,.81)+.09*smStubbleColor,smBeard);
    skinTone = mix(skinTone,smStubbleColor,min(1.,1.38*smStub));

    // Where the sculpt already has broken lip lines, leave only fine striae
    // between them. Filter the phase before it becomes subpixel.
    float smPhase = 9.8*smMM.x+2.9*sin(1.03*smMM.x+.37*smMM.y)
                  + .94*sin(2.84*smMM.x-.44*smMM.y)+9.*fieldData.b;
    float smLipAA = .52*(1.-smoothstep(1.,3.1,fwidth(smPhase)));
    float smLine = (.5+.5*cos(smPhase))*(.44+.56*fieldData.b);
    float smUpper = smoothstep(-.14,.27,smMouth.y);
    vec3 smVermilion = mix(skinTone*vec3(1.01,.56,.75),smLipColor*vec3(.85,.93,1.12),.68);
    skinTone = mix(skinTone,smVermilion*(1.03-.235*smUpper+.24*(fieldData.b-.5)
      -.15*smLine*smLine*smLipAA+.38*smGrain),smLips);
    skinTone *= 1.+.047*smRidge-vec3(.22,.35,.39)*smCrease;
    skinTone = mix(skinTone,smBrowColor*(.84+.32*fieldData.b),smBrow);
    // Partial dark features read as warm shade; only the core goes near black.
    skinTone = mix(skinTone,skinTone*vec3(.36,.2,.17),smoothstep(0.,.55,smDark));
    skinTone = mix(skinTone,vec3(.014,.007,.005),smoothstep(.5,1.,smDark));

    float smCover = max(max(head,core),max(cavity,max(wax,stain)));
    float smExposed = 1.-max(smCover,gloss);
    float smOcclusion = smDark*(1.-max(smCover,film));
    float smHair = smBrow*(1.-smCover)*(1.-smDark);
    vec2 smBrowGrad = vec2(dFdx(smBrow),dFdy(smBrow));
    vec2 smMicro = smSlope*smPores*(.62+.55*smWide) + (smLines.xy*2.-1.)*.39*(1.-smLips);
    smMicro.x -= .105*smLips*smLine*sin(smPhase)*smLipAA;
    skinTone *= 1.+smHeat*(vec3(.08,-.018,-.065)+vec3(.16,-.24,-.19)*fieldData.b);
    vec3 pink = skinTone*vec3(1.05,.54,.59)+vec3(.075,.009,.012);
    vec3 inflamed = mix(pink,skinTone*vec3(.93,.19,.21)+vec3(.084,.006,.009),smRealism);
    // The stamp already has a smooth shoulder. Keep pigment visible through it.
    // 붉은 기가 쌓여도 물감 원판처럼 포화되지 않게: 완만하게 차오르고 최대 약 60%
    float smIrr = .62*(1.-exp(-1.7*irritation));
    skinTone = mix(skinTone,inflamed,smIrr*(1.-.72*head));
    float smHalo = smoothstep(.015,.15,head)*(1.-smoothstep(.15,.44,head));
    skinTone = mix(skinTone,pink,.44*smHalo);
    vec3 cream = mix(vec3(.95,.86,.7),vec3(.94,.81,.51),smRealism);
    skinTone = mix(skinTone,cream,.94*smoothstep(.1,.88,head));
    skinTone = mix(skinTone,skinTone*vec3(.24,.46,.69)+vec3(.006,.011,.024),1.-smRelief.a);
    // The wider, weaker comedo stamp stains the pore without polishing it.
    skinTone = mix(skinTone,vec3(.105,.078,.063),min(.62,1.55*plug));
    skinTone = mix(skinTone,vec3(.0232,.0152,.011),core);
    skinTone = mix(skinTone,pink,.48*rim);
    vec3 smWell = mix(skinTone*vec3(.39,.16,.12),vec3(.009,.0022,.0016),crater*crater);
    skinTone = mix(skinTone,smWell,cavity);
    skinTone = mix(skinTone,vec3(.82,.655,.343),wax*.49);
    vec3 bloodTone = mix(vec3(.58,.022,.014),vec3(.195,.003,.006),stain*stain);
    skinTone = mix(skinTone,mix(pink,bloodTone,smRealism),stain);
    diffuseColor.rgb = skinTone*(1.-.08*film)*mix(vec3(1.),vec3(.964,1.,1.045),alcohol);
    smScatter = (.88+.49*irritation+.78*head+.24*smHeat*fieldData.b)*(1.-.91*plug)*(1.-.65*cavity);
    smScatter *= (1.+.24*smLips+.09*smOrbit)*(1.-smOcclusion)*(1.-.8*smHair);
    smScatter *= 1.-.25*smMelanin+.27*smThin*(1.-smCover);
    smThrough = smThin*smScatter*(1.-smCover);
  `],
  [roughChunk, `
    // The packed field is already resident from the pigment stage.
    float roughnessFactor = roughness*fieldData.g;
    roughnessFactor += .048+.068*(smLines.a-.5)*smNear+.14*smPit-.102*smOil;
    roughnessFactor = mix(roughnessFactor,.48-.078*smLid,smOrbit);
    roughnessFactor = mix(roughnessFactor,.39+.065*smLine*smLipAA,smLips)-.07*smLower;
    roughnessFactor += .14*smCrease-.18*smGrain;
    roughnessFactor = mix(roughnessFactor,.54,smBrow);
    roughnessFactor = mix(roughnessFactor,.92,smDark);
    roughnessFactor = mix(roughnessFactor,.32,core);
    roughnessFactor = max(.145,roughnessFactor-.049*irritation-.065*alcohol);
    roughnessFactor = mix(roughnessFactor,.31,head);
    roughnessFactor = mix(roughnessFactor,.19,gloss*.86);
    #ifdef SM_LITE
      roughnessFactor = max(.145,roughnessFactor - .027*smOil - .024*film);
    #endif
  `],
  [normalChunk, `
    vec3 smSmoothNormal = normal;
    smBroadNormal = normal;
    #ifndef SM_LITE
  `+normalChunk+`
    #endif
    #ifdef USE_NORMALMAP_TANGENTSPACE
      normal = normalize(normal + tbn*vec3(smMicro*normalScale*smNear*(1.-smDark),0.));
    #endif
    // Screen x/y are view x/y. Divide by the pixel footprint in mm so a
    // crease keeps its depth through a zoom. Limit the steepest slopes.
    vec2 smFold = vec2(dFdx(smShape.g),dFdy(smShape.g))/max(.012,smPixel);
    smFold *= .092/(1.+.30*length(smFold));
    normal = normalize(normal-vec3((smFold+.19*smBrowGrad)*(1.-smCover),0.));
    // The crown slopes outward and the crater slopes inward.
    float smDrop = smoothstep(.36,.96,stain);
    float smCap = head + .13*plug + .36*smDrop;
    vec2 smCrown = vec2(dFdx(smCap),dFdy(smCap))/max(.001,smPixel);
    vec2 grad = vec2(dFdx(crater),dFdy(crater))*(1.-stain);
    normal = normalize(mix(normal,smSmoothNormal,min(.94,.64*head+.24*film+.62*core+.32*wax+.85*smDrop))
                     + vec3(.34*grad/max(.04,length(grad))-.26*smCrown,0.));
  `],
  [physicalChunk, physicalChunk+`
    float smSpecAO = mix(1.,(1.-.88*smAO)*(1.-.63*smCrease),smExposed);
    float smSkinSpec = mix(.56,.82,smNear)*(.86+.22*smOil)*(1.-.78*smPit);
    float smSpec = mix(smSkinSpec,1.,max(max(smCover,gloss),max(smLips,smBrow)));
    material.specularColor *= smSpec*smSpecAO*(1.-smOcclusion)*(1.-.94*cavity);
    material.specularF90 *= smSpecAO*(1.-smOcclusion);
    #ifdef USE_SHEEN
      material.sheenColor *= smSpecAO*(1.-smOcclusion);
    #endif
    #ifdef USE_CLEARCOAT
      // The oil film follows the pore rims. Wet patches and lesion crowns
      // retain their own smoother highlights on top of the skin.
      float smCoatDetail = mix(.42+.36*smNear,smoothstep(.0,.28,head),max(smCover,gloss));
      clearcoatNormal = normalize(mix(clearcoatNormal,normal,max(smDrop,smCoatDetail)));
      float smOilCoat = (.014+.074*fieldData.a+.105*smOil)*smBare*(1.-smPit);
      smOilCoat += .045*smLid+.071*smLips+.126*smLower;
      material.clearcoat = clamp(smOilCoat*mix(.62,1.,smNear)*(1.-smDark)*smSpecAO
        +.52*film+.19*head+.085*core+.21*alcohol+.34*wax+.41*stain,0.,.92)*(1.-.8*cavity);
      float smCoatRough = .34-.074*smOil-.048*smLips-.058*smLower+.13*smCrease-.16*smGrain;
      smCoatRough = mix(smCoatRough,.31-.035*head-.045*core,smCover);
      material.clearcoatRoughness = mix(clamp(smCoatRough,.19,.56),.115,max(gloss,.56*alcohol));
    #endif
  `],
  [endLights,endLights+`
    // A broad grazing highlight across the brow strokes.
    #ifdef USE_NORMALMAP_TANGENTSPACE
      float smAlong = dot(tbn[0],geometryViewDir);
      float smEdge = 1.-saturate(dot(normal,geometryViewDir));
      reflectedLight.indirectSpecular += vec3(.034,.027,.021)*smHair*
        (1.-smAlong*smAlong)*(.12+smEdge);
    #endif
    // Shadowed skin still receives warm light through surrounding tissue.
    // Tint the existing irradiance so the material stays dark without lights.
    float smShadow = 1.-saturate(reflectedLight.directDiffuse.r/max(.01,diffuseColor.r));
    float smBounce = smScatter*(.13+.87*smShadow+.35*irritation+.48*crater);
    reflectedLight.indirectDiffuse *= 1.+vec3(.21,.072,.034)*(smBounce+.54*smThrough);
    float smShelter = smAO*(1.-.78*smCover);
    reflectedLight.indirectDiffuse *= 1.-vec3(.70,.86,.91)*smShelter;
    reflectedLight.directDiffuse *= 1.-vec3(.14,.24,.28)*smShelter;
    #ifdef SM_LITE
      reflectedLight.directDiffuse *= 1.-.19*smShelter;
    #endif
  `],
  ['#include <opaque_fragment>',`
    #ifdef SM_LITE
      // 피부 UV에 투영하는 타원 데칼 하나. 두 손끝은 축을 접어서 동시에 표시한다.
      if (smPad.w > 0.) {
        vec2 d = (vMapUv-smContact.xy)*smSpan/smUnit;
        vec2 p = vec2(dot(d,smPad.xy),dot(d,vec2(-smPad.y,smPad.x)));
        p.x = abs(p.x)-smPad.z;
        p *= smContact.zw;
        outgoingLight *= 1.-smPad.w*(1.-smoothstep(.015,1.,dot(p,p)));
      }
    #endif
    if (smLamp > 0.) {
      float smSignal = texture2D(smRemaining, vMapUv).r * (1.-step(.025,crater));
      vec3 smCool = outgoingLight * vec3(.44,.49,.86) + vec3(.012,.008,.048);
      vec3 smCoral = vec3(1.38,.165,.048) * smSignal;
      outgoingLight = mix(outgoingLight, smCool + smCoral, smLamp);
    }
    #include <opaque_fragment>
  `]
];

/** Bake skin and return its physical material, UV painter and frame controls. */
export function createSkinSmartMaterial(renderer, options = {}) {
  const { preset='medium', seed=1, textureSize=2048, maskSize=2048, worldSize=10, realism=1,
    unitMM=6, detailSize=1024, featureMap=null, zoneMap=null, shapeMap=null, face={} } = options;
  const skin = typeof preset === 'string' ? SKIN_PRESETS[preset] || SKIN_PRESETS.medium : preset;
  const span = worldSize*unitMM;
  const { fields, normals, detail } = bake(renderer,skin,seed,textureSize,span,detailSize);
  const { maps,lamp,care,stamp,update,clearMasks } = maskPainter(renderer,maskSize);
  const material = new THREE.MeshPhysicalMaterial({
    map: fields.textures[0], normalMap: normals.texture, normalScale: new THREE.Vector2(1.12,1.12),
    roughnessMap: fields.textures[1], roughness: 1, specularIntensity: .51,
    clearcoat: .2, clearcoatRoughness: .3, sheen: .085, sheenColor: 0xffcbaa, sheenRoughness: .82
  });
  const uniforms = {
    smFine: {value:detail.textures[0]}, smWideMap: {value:detail.textures[1]},
    smLinesMap: {value:detail.textures[2]}, smSpan: {value:span}, smPeriod: {value:options.back ? tileMM*1.43 : tileMM},
    smFeatureMap: {value:featureMap}, smZoneMap: {value:zoneMap},
    smShapeMap: {value:shapeMap}, smHasShape: {value:!!shapeMap},
    smCheek: {value:null}, smTZone: {value:null}, smHasPhotos: {value:false},
    smLandmarks: {value:new THREE.Vector4(-3.35,-6.25,2.6,1)},
    smMelanin: {value:skin.melanin},
    smLipColor: {value:new THREE.Color(0xb8655f)}, smBrowColor: {value:new THREE.Color(0x2a1d16)},
    smStubbleColor: {value:new THREE.Color(0x2b2420)}, smStubble: {value:0},
    smLesion: {value:maps[0]}, smFx: {value:maps[1]}, smRemaining: {value:lamp}, smLamp: {value:0},
    smContact: {value:new THREE.Vector4()}, smPad: {value:new THREE.Vector4()}, smUnit: {value:unitMM},
    smHeat: {value:0}, smSteam: {value:0}, smRealism: {value:clamp(realism)}
  };
  function setFace({lipColor,browColor,stubbleColor,stubble,shapeMap,yTip,mouthY,mouthW,lipFull} = {}) {
    if (lipColor !== undefined) uniforms.smLipColor.value.set(lipColor);
    if (browColor !== undefined) uniforms.smBrowColor.value.set(browColor);
    if (stubbleColor !== undefined) uniforms.smStubbleColor.value.set(stubbleColor);
    if (stubble !== undefined) uniforms.smStubble.value = clamp(stubble);
    if (shapeMap !== undefined) {
      uniforms.smShapeMap.value = shapeMap;
      uniforms.smHasShape.value = !!shapeMap;
    }
    const landmarks = uniforms.smLandmarks.value;
    if (yTip !== undefined) landmarks.x = yTip;
    if (mouthY !== undefined) landmarks.y = mouthY;
    if (mouthW > 0) landmarks.z = mouthW;
    if (lipFull > 0) landmarks.w = lipFull;
  }
  setFace(face);
  if (options.back) material.defines.SM_BACK = 1;
  if (featureMap) material.defines.SM_FEATURES = 1;
  if (zoneMap) material.defines.SM_ZONES = 1;
  install(material,'skin',`
    uniform sampler2D smFine, smWideMap, smLinesMap, smFeatureMap, smZoneMap;
    uniform sampler2D smShapeMap, smCheek, smTZone;
    uniform bool smHasShape, smHasPhotos;
    uniform vec4 smLandmarks;
    uniform vec3 smLipColor, smBrowColor, smStubbleColor;
    uniform float smStubble, smSpan, smPeriod, smMelanin;
    uniform sampler2D smLesion, smFx, smRemaining;
    uniform float smLamp;
    #ifdef SM_LITE
      uniform vec4 smContact, smPad;
      uniform float smUnit;
    #endif
    uniform float smHeat, smSteam, smRealism;
    float smThrough = 0.;
    vec3 smBroadNormal = vec3(0.);
    float smSpot(vec2 d) { return exp2(-dot(d,d)); }
  `,skinEdits,uniforms);
  let releasePhotos = null;
  function setLite(lite) {
    if (lite) material.defines.SM_LITE = 1;
    else delete material.defines.SM_LITE;
    // Three의 USE_CLEARCOAT, USE_SHEEN 정의도 함께 제거한다.
    material.clearcoat = lite ? 0 : .2;
    material.sheen = lite ? 0 : .085;
    material.specularIntensity = lite ? .60 : .51;
    material.needsUpdate = true;
    if (!lite && !releasePhotos) releasePhotos = loadSkinPhotos(renderer,uniforms);
    if (lite && releasePhotos) {
      releasePhotos();
      releasePhotos = null;
      uniforms.smCheek.value = uniforms.smTZone.value = null;
      uniforms.smHasPhotos.value = false;
    }
  }
  setLite(!!options.lite);
  function contact(u, v, rx, ry, angle, spread, height) {
    const pad = uniforms.smPad.value;
    if (u === undefined) { pad.w = 0; return; }
    const lift = Math.max(0, height);
    const blur = 1 + lift * 1.3;
    uniforms.smContact.value.set(u, v, 1/(rx*blur), 1/(ry*blur));
    pad.set(Math.cos(angle), Math.sin(angle), spread, .43/(1+lift*8));
  }
  function setGlobal({heat,steam,realism,inspection}) {
    if (inspection !== undefined) uniforms.smLamp.value = clamp(inspection);
    if (heat !== undefined) uniforms.smHeat.value = clamp(heat);
    if (steam !== undefined) uniforms.smSteam.value = clamp(steam);
    if (realism !== undefined) uniforms.smRealism.value = clamp(realism);
  }
  function dispose() {
    releasePhotos?.();
    material.dispose();
    fields.dispose();
    normals.dispose();
    detail.dispose();
    lamp.dispose();
    maps.forEach(t => t.dispose());
  }
  return { material,care,stamp,clearMasks,setGlobal,setFace,setLite,contact,update,dispose };
}

const sebumCache = new Map();

/** Shared waxy extrusion material. Tube u=1 is the exposed, oxidized tip. */
export function createSebumMaterial({ kind = 'blackhead', realism = 1 } = {}) {
  const level = Math.round(clamp(realism)*10);
  const key = kind+'-'+level;
  if (sebumCache.has(key)) return sebumCache.get(key);
  const pus = kind === 'pus', white = kind === 'white', hair = kind === 'hair';
  const material = new THREE.MeshPhysicalMaterial({
    color: pus ? 0xf1d98f : white ? 0xf6ead0 : hair ? 0xd8c9ae : 0xeedcaa,
    roughness: pus ? .32 : .44, specularIntensity: .46,
    clearcoat: pus ? .36 : .16, clearcoatRoughness: pus ? .16 : .21
  });
  material.defines = { ...material.defines, USE_UV: '' };
  install(material,'wax',`
    uniform vec3 smWax;
    float waxNoise(vec2 p) {
      vec3 h = fract(p.xyx*vec3(.113,.107,.097));
      h += dot(h,h.yzx+19.19);
      return fract((h.x+h.y)*h.z);
    }
  `,[
    [mapChunk,mapChunk+`
      vec2 waxCell = vUv*vec2(164.,32.);
      vec2 waxF = smoothstep(vec2(0.),vec2(1.),fract(waxCell));
      vec2 waxI = floor(waxCell);
      float waxGrain = mix(mix(waxNoise(waxI),waxNoise(waxI+vec2(1,0)),waxF.x),
                           mix(waxNoise(waxI+vec2(0,1)),waxNoise(waxI+1.),waxF.x),waxF.y)-.5;
      float oxide = smoothstep(.85,.985,vUv.x+.008*waxGrain)*smWax.x;
      vec3 tip = mix(vec3(.0423,.0252,.016),vec3(.013,.0086,.006),smWax.z);
      diffuseColor.rgb = mix(diffuseColor.rgb,tip,oxide);
      float grainStrength = .42+.58*smWax.z;
      diffuseColor.rgb *= 1.+waxGrain*.044*grainStrength;
      smScatter = smWax.y*(1.-.95*oxide);
    `],
    [normalChunk,normalChunk+`
      vec2 waxSlope = vec2(dFdx(waxGrain),dFdy(waxGrain));
      normal = normalize(normal+vec3(waxSlope*.057*grainStrength,0.));
    `],
    [endLights,endLights+`
      float waxEdge = 1.-saturate(dot(normal,geometryViewDir));
      // Bias the warm fill toward the unlit side and the thin silhouette.
      float waxShade = 1.-saturate(reflectedLight.directDiffuse.r);
      reflectedLight.indirectDiffuse += diffuseColor.rgb*vec3(.105,.079,.046)*
        smScatter*(.24+.58*waxShade+waxEdge*waxEdge);
    `]
  ],{smWax:{value:new THREE.Vector3(pus || white ? 0 : 1,
    pus ? 2.65 : white ? 2.35 : 2.1,level/10)}});
  sebumCache.set(key,material);
  material.addEventListener('dispose',() => {
    if (sebumCache.get(key) === material) sebumCache.delete(key);
  });
  return material;
}

/** Dark follicular hair with a narrow reflected highlight. */
export function createHairMaterial() {
  return new THREE.MeshPhysicalMaterial({ color: 0x261b17, roughness: .39, specularIntensity: .46 });
}

function repeating(bytes, n, x, y) {
  const texture = new THREE.DataTexture(bytes,n,n);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(x,y);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

// Small periodic height fields. Red and green in the companion map store
// ambient occlusion and roughness respectively, sharing the same UV set.
function fabric(kind, props, repeatX, repeatY, gain) {
  const n = 256, rand = randomStream(397), tau = 2*Math.PI;
  const heights = new Float32Array(n*n);
  const normal = new Uint8Array(n*n*4), surface = new Uint8Array(n*n*4);
  const { sin, cos, exp } = Math;
  const cells = 32;
  const jitter = Float32Array.from({length:cells*cells*3},rand);
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const i = y*n+x, u = x/n, v = y/n, grain = rand()-.5;
    let h, ao, rough;
    if (kind === 'glove') {
      h = grain*.49;
      ao = .975+.05*grain;
      rough = .45+.08*grain;
    } else if (kind === 'towel') {
      const a = u*cells, b = v*cells;
      const k = 3*(Math.floor(b)*cells+Math.floor(a));
      const dx = a%1-.5+.16*(jitter[k]-.5), dy = b%1-.5+.12*(jitter[k+1]-.5);
      const r = Math.hypot(dx*1.23,dy+dx*(jitter[k+2]-.5));
      const loop = exp(-80*(r-.31)**2);
      h = loop*(.56+.42*jitter[k])+.31*grain;
      ao = .71+.26*loop+.055*grain;
      rough = .9+.1*grain;
    } else if (kind === 'wipe') {
      const a = sin(tau*8*(u+v)), b = sin(tau*8*(u-v));
      const seam = exp(-18*a*a)+exp(-18*b*b);
      const dot = exp(-9*(a*a+b*b));
      const damp = .5+.25*sin(tau*(u+v))+.25*cos(tau*(3*u-v));
      h = grain*.15-.17*seam-.49*dot;
      ao = 1-.22*dot-.044*seam;
      rough = .43-.23*damp+.045*grain;
    } else if (kind === 'linen') {
      // Alternate which yarn crosses on top at each warp/weft intersection.
      const a = Math.PI*cells*u+.09*sin(tau*3*v);
      const b = Math.PI*cells*v+.09*cos(tau*2*u);
      const warp = cos(a), weft = cos(b);
      const over = .5+.5*warp*weft;
      const yarn = over*warp*warp+(1-over)*weft*weft;
      h = .29*yarn+.064*grain;
      ao = .935+.064*yarn+.019*grain;
      rough = .87+.055*grain;
    } else if (kind === 'cotton') {
      h = .33*grain+.11*sin(tau*(71*u+13*v)+2*sin(tau*9*v))
        +.09*cos(tau*(53*v-35*u)+2*sin(tau*8*u));
      ao = .95+.09*grain;
      rough = .86+.1*grain;
    }
    heights[i] = h;
    surface[4*i] = 255*clamp(ao);
    surface[4*i+1] = 255*clamp(rough);
    surface[4*i+3] = 255;
  }
  for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
    const i = y*n+x;
    const dx = gain*(heights[y*n+(x+n-1)%n]-heights[y*n+(x+1)%n]);
    const dy = gain*(heights[((y+n-1)%n)*n+x]-heights[((y+1)%n)*n+x]);
    const scale = 127.5/Math.hypot(dx,dy,1);
    normal[4*i] = Math.round(127.5+dx*scale);
    normal[4*i+1] = Math.round(127.5+dy*scale);
    normal[4*i+2] = Math.round(127.5+scale);
    normal[4*i+3] = 255;
  }
  const normalMap = repeating(normal,n,repeatX,repeatY);
  const packed = repeating(surface,n,repeatX,repeatY);
  const mat = new THREE.MeshPhysicalMaterial({ ...props, normalMap, roughness: 1, roughnessMap: packed, aoMap: packed });
  mat.addEventListener('dispose',() => { normalMap.dispose(); packed.dispose(); });
  return mat;
}

/** Fine-grained, softly scattering nitrile rubber. */
export function createGloveMaterial(colorHex = 0x7b8fe0) {
  const mat = fabric('glove',{color:colorHex,specularIntensity:.63,sheen:.22,sheenColor:0xcbd4ff,sheenRoughness:.62},6,6,.73);
  install(mat,'nitrile','',[[mapChunk,mapChunk+'\nsmScatter = .27;']]);
  return mat;
}

/** Brushed stainless steel with directional polishing streaks. */
export function createSteelMaterial() {
  const n = 256, rand = randomStream(911);
  const bytes = new Uint8Array(n*n*4), rough = new Uint8Array(n*n*4);
  for (let y=0;y<n;y++) {
    const line = rand()-.5;
    for (let x=0;x<n;x++) {
      const k = 4*(y*n+x);
      const scratch = line+.18*Math.sin(2*Math.PI*(x*3+y)/n)+.17*(rand()-.5);
      bytes[k] = 255;
      bytes[k+1] = 128+scratch*6;
      bytes[k+2] = 207+scratch*57;
      bytes[k+3] = rough[k+3] = 255;
      rough[k+1] = 255*(.255+.125*scratch);
    }
  }
  const anisotropyMap = repeating(bytes,n,2,4), roughnessMap = repeating(rough,n,2,4);
  const mat = new THREE.MeshPhysicalMaterial({
    color:0xd4d7da,metalness:1,roughness:1,anisotropy:.68,anisotropyMap,roughnessMap
  });
  mat.addEventListener('dispose',() => { anisotropyMap.dispose(); roughnessMap.dispose(); });
  return mat;
}

/** Warm white terry cloth with individual irregular pile loops. */
export function createTowelMaterial() {
  return fabric('towel',{color:0xfff8ec,sheen:.72,sheenColor:0xfff8ed,sheenRoughness:.92,specularIntensity:.32},5,4,.85);
}

/** Damp, double-sided nonwoven sheet with embossed quilting. */
export function createWipeMaterial() {
  return fabric('wipe',{color:0xf5f8f7,transparent:true,opacity:.96,side:THREE.DoubleSide,
    clearcoat:.23,clearcoatRoughness:.21,specularIntensity:.53},3,3,.88);
}

/** Soft fibrous cotton with broad grazing-angle sheen. */
export function createCottonMaterial() {
  return fabric('cotton',{color:0xfffcf6,sheen:.67,sheenColor:0xfffaf4,sheenRoughness:.94,specularIntensity:.29},2,2,.65);
}


/** Cotton percale. 90 mm per UV / (9 repeats × 32 yarns) ≈ 0.31 mm. */
export function createLinenMaterial(colorHex = 0xe9eef0) {
  return fabric('linen',{color:colorHex,sheen:.38,sheenColor:0xf5f7fa,
    sheenRoughness:.91,specularIntensity:.19},9,9,.78);
}
