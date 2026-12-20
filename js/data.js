// 손님·설정 데이터 (오리지널 캐릭터)
// mix: 여드름 종류 비율, zone: 특히 심한 부위, face: 얼굴형 파라미터 (js/face.js BASE 참고)

export const CUSTOMERS = [
  {
    id: 'minsu', name: '민수', role: '고3 수험생', zone: 'nose', zoneLabel: '코',
    micro: { density: 1.12, black: 0.88, girth: 1 },
    preset: 'medium', seed: 11, swatch: '#d8a98a',
    line: '“시험 끝나고 거울 봤더니 코가 깨알 같아요…”',
    mix: { blackhead: 30, filament: 10, whitehead: 6, pustule: 3, hairy: 1 },
    face: { cheekW: 7.1, jawW: 5.5, chinW: 2.4, noseH: 2.5, lipFull: 0.92, browThick: 1.0, browArch: 0.3,
      lidFold: 0.12, eyeDepth: 0.91, eyeX: 3.28, eyeW: 1.58, browY: 2.72, lashLength: 0.93,
      noseBridge: 0.88, noseTip: 1.04, alarFlare: 0.98, lipBow: 0.82, mouthW: 2.44,
      chinSquare: 0.39, adamsApple: 0.24, cheekFill: 1.18, lineWeight: 0.32, asymSeed: 119,
      lipColor: 0xb46a60, browColor: 0x1f1611, stubble: 0 },
  },
  {
    id: 'jiwon', name: '지원', role: '야근 디자이너', zone: 'cheek', zoneLabel: '볼',
    micro: { density: 0.74, black: 0.32, girth: 0.85 },
    preset: 'light', seed: 23, swatch: '#efc4aa',
    line: '“마감 때마다 볼에 좁쌀이 오톨도톨 올라와요.”',
    mix: { blackhead: 10, filament: 7, whitehead: 12, pustule: 6, hairy: 0 },
    face: { cheekW: 6.95, jawW: 5.0, chinW: 2.15, foreheadW: 6.2, noseH: 2.25, noseW: 0.88, alarW: 1.45,
      lipFull: 1.09, mouthW: 2.38, browThick: 0.78, browArch: 0.5, chinH: 0.45, cheekbone: 0.65,
      lidFold: 0.82, eyeDepth: 0.98, eyeX: 3.13, eyeW: 1.57, browY: 2.7, lashLength: 1.04,
      noseBridge: 0.96, noseTip: 0.98, alarFlare: 0.94, lipBow: 1.18, yTip: -3.26,
      chinSquare: 0.14, adamsApple: 0, cheekFill: 1.09, lineWeight: 0.51, asymSeed: 233,
      lipColor: 0xc4716e, browColor: 0x2e2018, stubble: 0 },
  },
  {
    id: 'taeo', name: '태오', role: '축구부 주장', zone: 'forehead', zoneLabel: '이마',
    micro: { density: 1, black: 0.68, girth: 1 },
    preset: 'tan', seed: 37, swatch: '#bf8a63',
    line: '“헤어밴드 자국에 땀이 차서 이마가 난리예요.”',
    mix: { blackhead: 16, filament: 8, whitehead: 7, pustule: 7, hairy: 1 },
    face: { cheekW: 7.5, jawW: 6.05, chinW: 2.7, noseH: 2.7, browThick: 1.15, browY: 2.35, browArch: 0.25, brow: 1.2,
      lidFold: 0.42, eyeDepth: 1.12, eyeX: 3.34, eyeW: 1.6, lashLength: 0.97,
      noseBridge: 1.13, noseTip: 1.02, alarFlare: 1.01, lipBow: 0.91, mouthW: 2.55, yTip: -3.48,
      chinSquare: 0.84, adamsApple: 0.41, cheekFill: 0.88, lineWeight: 0.66, asymSeed: 373,
      lipFull: 0.95, chinH: 0.62, lipColor: 0xa9625a, browColor: 0x1c140f, stubbleColor: 0x2a221d, stubble: 0.25 },
  },
  {
    id: 'daniel', name: '다니엘', role: '헬스 트레이너', zone: 'chin', zoneLabel: '턱',
    micro: { density: 1.06, black: 0.91, girth: 1.28 },
    preset: 'deep', seed: 41, swatch: '#7d4f34',
    line: '“면도만 하면 턱에 털 박힌 피지가 생겨요.”',
    mix: { blackhead: 14, filament: 6, whitehead: 4, pustule: 5, hairy: 9 },
    face: { cheekW: 7.4, jawW: 6.15, chinW: 2.8, noseH: 2.45, noseW: 1.05, alarW: 1.7, lipFull: 1.23, mouthW: 2.72,
      lidFold: 0.94, eyeDepth: 1.16, eyeX: 3.38, eyeW: 1.65, browY: 2.63, lashLength: 1,
      noseBridge: 0.94, noseTip: 1.06, alarFlare: 1.12, lipBow: 1.04, yTip: -3.14,
      chinSquare: 0.72, adamsApple: 0.35, cheekFill: 0.98, lineWeight: 0.87, asymSeed: 419,
      browThick: 1.05, chinH: 0.6, lipColor: 0x76433b, browColor: 0x120c0a, stubbleColor: 0x15100e, stubble: 0.75 },
  },
];

export const COOL_SECONDS = 110;
export const DENSITY = [
  { label: '적게', count: 150, large: 6 },
  { label: '보통', count: 450, large: 10 },
  { label: '많이', count: 1000, large: 14 },
  { label: '빽빽', count: 2000, large: 18 },
];

export const microCount = (cust, level) => Math.round(DENSITY[level].count * cust.micro.density);

export function largeCounts(cust, level, whiteIdx) {
  const m = cust.mix;
  const plugs = Math.max(5, Math.min(20, Math.round(DENSITY[level].large * cust.micro.density)));
  const blackhead = Math.round(plugs * m.blackhead / (m.blackhead + m.filament));
  const share = (m.whitehead + m.pustule) / (m.whitehead + m.pustule + m.blackhead + m.filament);
  const { min, max } = WHITE[whiteIdx];
  const inflamed = Math.round(min + (max - min) * Math.min(1, Math.max(0, (share - 0.18) / 0.33)));
  const whitehead = Math.round(inflamed * m.whitehead / (m.whitehead + m.pustule));
  const hairy = Math.round(plugs * m.hairy / (m.blackhead + m.filament));
  return { blackhead, filament: plugs - blackhead, whitehead, pustule: inflamed - whitehead, hairy };
}

export const AMOUNT = [
  { label: '적게', len: 0.75 },
  { label: '보통', len: 1.0 },
  { label: '많이', len: 1.35 },
];

export const WHITE = [
  { label: '없음', min: 0, max: 0 },
  { label: '조금', min: 4, max: 8 },
  { label: '많이', min: 12, max: 20 },
];

export const REALISM = [
  { label: '순한맛', value: 0.35 },
  { label: '리얼', value: 1.0 },
];

export const SPECIAL = ['없음', '조금', '많이'].map(label => ({ label }));
export const AIM = ['끔', '켬'].map(label => ({ label }));

// 여드름 종류별 기본 성질
export const LESION_TYPES = {
  micro:     { label: '미세 피지', kind: 'micro', needle: false, resist: 0.22 },
  blackhead: { label: '블랙헤드', kind: 'blackhead', needle: false, resist: 0.45 },
  filament:  { label: '피지',     kind: 'white',     needle: false, resist: 0.35 },
  whitehead: { label: '화이트헤드', kind: 'white',   needle: true,  resist: 0.55 },
  pustule:   { label: '화농',     kind: 'pus',       needle: true,  resist: 0.60 },
  hairy:     { label: '털 피지',  kind: 'hair',      needle: false, resist: 0.50 },
  long:      { label: '긴 피지',   kind: 'blackhead', needle: false, resist: 0.36 },
  hard:      { label: '단단한 피지', kind: 'hard',     needle: false, resist: 0.46 },
  buried:    { label: '묻힌 피지', kind: 'blackhead', needle: false, resist: 0.39 },
};

// 종류별로 잘 생기는 부위 (face.regions 의 키)
export const PREFER = {
  blackhead: { nose: 1.0, forehead: 0.35, chin: 0.45, cheek: 0.16, jaw: 0.08, upperlip: 0.2 },
  filament:  { nose: 1.0, forehead: 0.25, chin: 0.35, cheek: 0.28, jaw: 0.05, upperlip: 0.1 },
  whitehead: { nose: 0.2, forehead: 0.9, chin: 0.8, cheek: 0.7, jaw: 0.5, upperlip: 0.3 },
  pustule:   { nose: 0.15, forehead: 0.55, chin: 1.0, cheek: 0.9, jaw: 0.8, upperlip: 0.3 },
  hairy:     { nose: 0, forehead: 0, chin: 1.0, cheek: 0.2, jaw: 0.9, upperlip: 0.8 },
};
