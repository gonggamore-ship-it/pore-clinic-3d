// 손님·설정 데이터 (오리지널 캐릭터)
// mix: 여드름 종류 비율, zone: 특히 심한 부위, face: 얼굴형 파라미터 (js/face.js BASE 참고)

export const CUSTOMERS = [
  {
    back: { shoulder: 7.15, muscle: 0.26, blade: 0.92, line: '“책가방 메는 쪽이 오돌토돌해요.”' },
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
    back: { shoulder: 6.78, muscle: 0.18, blade: 1.09, line: '“이번 마감 끝나면 등도 관리받고 싶었어요.”' },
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
    back: { shoulder: 7.76, muscle: 0.84, blade: 0.98, line: '“훈련 끝나면 등판이 땀으로 흠뻑 젖어요.”' },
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
    back: { shoulder: 8.02, muscle: 1, blade: 0.81, line: '“등 운동할 때마다 신경 쓰이는 데가 있어요.”' },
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
  {
    back: { shoulder: 6.66, muscle: 0.16, blade: 1.16, line: '“교복 깃에 목덜미가 자꾸 걸려요.”' },
    id: 'nari', name: '나리', role: '방송부 학생', age: 17, gender: '여', zone: 'glabella', zoneLabel: '미간', unlock: 100,
    preset: 'light', seed: 53, swatch: '#efc4aa', line: '“앞머리 걷어 보니까 눈썹 사이에 콕콕 박혀 있어요.”',
    micro: { density: 0.82, black: 0.41, girth: 0.87 },
    mix: { blackhead: 12, filament: 9, whitehead: 11, pustule: 3, hairy: 0 },
    face: { cheekW: 7.36, jawW: 5.19, chinW: 2.24, chinSquare: 0.16, cheekFill: 1.18, noseH: 2.28, noseW: 0.91,
      alarW: 1.48, yTip: -3.15, noseBridge: 0.88, browThick: 1.06, browY: 2.53, browArch: 0.27,
      eyeX: 3.37, eyeDepth: 0.92, lidFold: 0.17, lashLength: 1.04, mouthW: 2.39, lipFull: 1.04, lipBow: 1.17,
      lineWeight: 0.32, asymSeed: 531, lipColor: 0xc06f6a, browColor: 0x2d2018 },
  },
  {
    back: { shoulder: 7.65, muscle: 0.69, blade: 1.12, line: '“작업복 아래로 등까지 땀이 차네요.”' },
    id: 'seongho', name: '성호', role: '자전거 정비사', age: 36, gender: '남', zone: 'chin', zoneLabel: '턱', unlock: 180,
    preset: 'tan', seed: 61, swatch: '#bf8a63', line: '“턱에 까슬까슬한 게 수염인 줄 알았는데 피지네요?”',
    micro: { density: 1.05, black: 0.78, girth: 1.21 },
    mix: { blackhead: 17, filament: 5, whitehead: 4, pustule: 4, hairy: 8 },
    face: { cheekW: 7.18, jawW: 6.13, chinW: 2.77, chinSquare: 0.84, chinH: 0.62, cheekFill: 0.91,
      eyeX: 3.14, eyeW: 1.55, eyeDepth: 1.14, lidFold: 0.25, browThick: 1.15, brow: 1.18, browY: 2.36,
      noseH: 2.69, noseBridge: 1.12, noseW: 0.94, alarW: 1.55, yTip: -3.47, mouthW: 2.68, lipFull: 0.94,
      stubble: 0.71, adamsApple: 0.39, lineWeight: 0.74, asymSeed: 612, lipColor: 0xa16354, browColor: 0x201710 },
  },
  {
    back: { shoulder: 7.03, muscle: 0.34, blade: 0.69, line: '“오븐 앞에 오래 서면 등이 후끈해져요.”' },
    id: 'mina', name: '미나', role: '새벽 제빵사', age: 28, gender: '여', zone: 'cheek', zoneLabel: '볼', unlock: 270,
    preset: 'medium', seed: 73, swatch: '#d8a98a', line: '“오늘은 빵 말고 제 볼이 먼저 부풀었어요.”',
    micro: { density: 0.88, black: 0.38, girth: 1.06 },
    mix: { blackhead: 8, filament: 12, whitehead: 13, pustule: 7, hairy: 0 },
    face: { cheekW: 7.49, jawW: 5.7, chinW: 2.41, chinSquare: 0.24, cheekFill: 1.16, cheekbone: 0.65,
      noseH: 2.37, noseW: 1.03, alarW: 1.68, alarFlare: 1.08, noseTip: 1.06, browThick: 0.83, browArch: 0.49,
      eyeW: 1.63, eyeX: 3.35, lidFold: 0.9, lashLength: 1.03, mouthW: 2.68, lipFull: 1.2, lipBow: 0.89,
      lineWeight: 0.45, asymSeed: 737, lipColor: 0xbb6863, browColor: 0x302118 },
  },
  {
    back: { shoulder: 7.42, muscle: 0.73, blade: 1.04, line: '“연습하고 나면 등에 땀이 송골송골 맺혀요.”' },
    id: 'jun', name: '준', role: '드럼 강사', age: 24, gender: '남', zone: 'forehead', zoneLabel: '이마', unlock: 370,
    preset: 'deep', seed: 83, swatch: '#7d4f34', line: '“한 곡만 쳐도 이마에 땀이 송골송골 맺혀요.”',
    micro: { density: 1.09, black: 0.72, girth: 1.12 },
    mix: { blackhead: 19, filament: 10, whitehead: 8, pustule: 6, hairy: 2 },
    face: { cheekW: 7.02, jawW: 5.36, chinW: 2.32, chinSquare: 0.58, chinH: 0.6, cheekFill: 0.94,
      noseH: 2.4, noseBridge: 0.9, noseW: 1.05, alarW: 1.69, alarFlare: 1.12, browThick: 1.13, browArch: 0.47,
      eyeX: 3.22, eyeW: 1.54, eyeDepth: 1.11, lidFold: 0.78, mouthW: 2.71, lipFull: 1.17, lipBow: 1.15,
      adamsApple: 0.28, stubble: 0.14, lineWeight: 0.42, asymSeed: 831, lipColor: 0x814842, browColor: 0x150e0b },
  },
  {
    back: { shoulder: 6.92, muscle: 0.23, blade: 1.18, line: '“앞치마 끈 닿는 데가 자꾸 신경 쓰이네요.”' },
    id: 'mira', name: '미라', role: '꽃집 사장', age: 46, gender: '여', zone: 'nose', zoneLabel: '코', unlock: 480,
    preset: 'tan', seed: 97, swatch: '#bf8a63', line: '“꽃 향기 맡다가 거울에 비친 코끝만 한참 봤네요.”',
    micro: { density: 0.94, black: 0.86, girth: 1.14 },
    mix: { blackhead: 24, filament: 6, whitehead: 6, pustule: 2, hairy: 0 },
    face: { cheekW: 7.28, jawW: 5.14, chinW: 2.16, chinSquare: 0.31, cheekFill: 0.89, cheekbone: 0.65,
      noseH: 2.67, noseW: 0.9, alarW: 1.46, yTip: -3.46, noseBridge: 1.11, browThick: 0.78, browY: 2.68,
      eyeX: 3.16, eyeW: 1.61, eyeDepth: 1.06, lidFold: 0.67, mouthW: 2.4, lipFull: 0.96, lipBow: 1.16,
      lineWeight: 0.81, asymSeed: 974, lipColor: 0xa75a51, browColor: 0x362219 },
  },
  {
    back: { shoulder: 7.37, muscle: 0.42, blade: 0.88, line: '“거울로 잘 안 보이던 등도 좀 봐 주세요.”' },
    id: 'dohyun', name: '도현', role: '안경사', age: 32, gender: '남', zone: 'glabella', zoneLabel: '미간', unlock: 600,
    preset: 'medium', seed: 101, swatch: '#d8a98a', line: '“안경을 고쳐 쓸 때마다 여기 하나가 꼭 걸려요.”',
    micro: { density: 0.97, black: 0.6, girth: 0.94 },
    mix: { blackhead: 14, filament: 16, whitehead: 7, pustule: 5, hairy: 1 },
    face: { cheekW: 6.96, jawW: 5.65, chinW: 2.56, chinSquare: 0.74, cheekFill: 0.98, foreheadW: 6.2,
      noseH: 2.58, noseW: 0.93, noseBridge: 1.13, alarFlare: 0.95, browThick: 1.12, browY: 2.42, browArch: 0.26,
      eyeX: 3.18, eyeW: 1.53, lidFold: 0.13, eyeDepth: 0.95, mouthW: 2.46, lipBow: 0.86, lashLength: 0.94,
      adamsApple: 0.23, lineWeight: 0.57, stubble: 0.31, asymSeed: 1015, lipColor: 0xaa6659, browColor: 0x19120f },
  },
  {
    back: { shoulder: 7.69, muscle: 0.86, blade: 1.03, line: '“물에서 나오면 어깨 쪽이 오돌토돌해요.”' },
    id: 'sora', name: '소라', role: '수영 코치', age: 39, gender: '여', zone: 'forehead', zoneLabel: '이마', unlock: 730,
    preset: 'deep', seed: 113, swatch: '#7d4f34', line: '“수영모 벗으면 이마에 작은 알갱이가 만져져요.”',
    micro: { density: 0.79, black: 0.49, girth: 0.91 },
    mix: { blackhead: 11, filament: 12, whitehead: 12, pustule: 4, hairy: 0 },
    face: { cheekW: 7.43, jawW: 5.34, chinW: 2.36, cheekFill: 1.13, chinSquare: 0.29, chinH: 0.46,
      noseH: 2.32, noseW: 1.03, alarW: 1.69, alarFlare: 1.1, yTip: -3.16, browThick: 0.91, browY: 2.7, browArch: 0.5,
      lidFold: 0.93, eyeX: 3.37, eyeW: 1.64, eyeDepth: 1.01, lashLength: 1.04, lipFull: 1.23, mouthW: 2.61,
      lineWeight: 0.63, asymSeed: 1132, lipColor: 0x884943, browColor: 0x1c100e },
  },
  {
    back: { shoulder: 7.58, muscle: 0.44, blade: 0.65, line: '“오래 운전하는 날은 등에 땀이 차요.”' },
    id: 'jinuk', name: '진욱', role: '택시 기사', age: 54, gender: '남', zone: 'cheek', zoneLabel: '볼', unlock: 870,
    preset: 'light', seed: 127, swatch: '#efc4aa', line: '“볼에 난 게 신경 쓰여서 자꾸 거울을 보게 되네요.”',
    micro: { density: 1.02, black: 0.67, girth: 1.17 },
    mix: { blackhead: 15, filament: 9, whitehead: 9, pustule: 7, hairy: 5 },
    face: { cheekW: 7.47, jawW: 6.1, chinW: 2.72, cheekFill: 1.09, chinSquare: 0.76, chinH: 0.58,
      noseH: 2.56, noseTip: 1.06, alarW: 1.7, yTip: -3.44, browThick: 1.07, browArch: 0.25, brow: 1.19,
      eyeDepth: 1.15, eyeX: 3.34, eyeW: 1.59, lidFold: 0.56, lipFull: 0.92, mouthW: 2.66, lashLength: 0.93,
      adamsApple: 0.37, stubble: 0.57, lineWeight: 0.87, asymSeed: 1274, lipColor: 0xb56f68, browColor: 0x392b25 },
  },
  {
    back: { shoulder: 6.86, muscle: 0.38, blade: 0.82, line: '“물레 앞에 앉으면 등이 금세 후끈해져요.”' },
    id: 'yeonsu', name: '연수', role: '도예가', age: 61, gender: '여', zone: 'chin', zoneLabel: '턱', unlock: 1020,
    preset: 'medium', seed: 139, swatch: '#d8a98a', line: '“작업하다 턱을 괴는 버릇이 있는데, 여기도 좀 봐 줘요.”',
    micro: { density: 0.76, black: 0.53, girth: 1.01 },
    mix: { blackhead: 9, filament: 14, whitehead: 8, pustule: 4, hairy: 0 },
    face: { cheekW: 7.05, jawW: 5.52, chinW: 2.66, chinH: 0.61, chinSquare: 0.53, cheekFill: 0.9,
      noseH: 2.63, alarW: 1.52, noseBridge: 1.1, yTip: -3.46, browThick: 0.8, browY: 2.59, browArch: 0.48,
      eyeDepth: 1.1, eyeW: 1.52, eyeX: 3.14, lidFold: 0.89, lipFull: 0.93, mouthW: 2.54, lipBow: 1.11,
      lineWeight: 0.87, asymSeed: 1396, lipColor: 0xad655f, browColor: 0x42312a },
  },
  {
    back: { shoulder: 7.52, muscle: 0.78, blade: 1.2, line: '“무대 의상 갈아입다 등에 난 걸 봤어요.”' },
    id: 'ian', name: '이안', role: '댄스 동아리원', age: 19, gender: '남', zone: 'nose', zoneLabel: '코', unlock: 1180,
    preset: 'deep', seed: 149, swatch: '#7d4f34', line: '“내일 첫 무대인데 코에 까만 점만 보여요!”',
    micro: { density: 1.12, black: 0.9, girth: 1.22 },
    mix: { blackhead: 29, filament: 8, whitehead: 4, pustule: 3, hairy: 1 },
    face: { cheekW: 7.31, jawW: 5.54, chinW: 2.34, chinSquare: 0.36, cheekFill: 1.17, chinH: 0.49,
      noseH: 2.27, noseW: 1.05, alarW: 1.7, alarFlare: 1.12, noseBridge: 0.89, noseTip: 1.06,
      browThick: 1.15, browArch: 0.37, eyeW: 1.65, eyeX: 3.36, lidFold: 0.42, eyeDepth: 0.94, lipFull: 1.22,
      mouthW: 2.69, lipBow: 0.88, adamsApple: 0.2, lineWeight: 0.33, asymSeed: 1497, lipColor: 0x78403a, browColor: 0x120c0a },
  },
  {
    back: { shoulder: 6.74, muscle: 0.14, blade: 1.14, line: '“하루 종일 의자에 기대 있으니 등이 답답해요.”' },
    id: 'yuju', name: '유주', role: '게임 기획자', age: 27, gender: '여', zone: 'glabella', zoneLabel: '미간', unlock: 1350,
    preset: 'light', seed: 157, swatch: '#efc4aa', line: '“집중하면 눈썹부터 모이는데 그 사이에 뭐가 났어요.”',
    micro: { density: 0.91, black: 0.36, girth: 0.9 },
    mix: { blackhead: 10, filament: 15, whitehead: 12, pustule: 6, hairy: 0 },
    face: { cheekW: 6.96, jawW: 5.05, chinW: 2.19, chinH: 0.47, chinSquare: 0.15, cheekFill: 0.98,
      noseH: 2.49, alarW: 1.45, noseW: 0.88, noseTip: 0.98, yTip: -3.29, browY: 2.72, browArch: 0.26,
      browThick: 0.93, eyeX: 3.29, eyeW: 1.62, eyeDepth: 1.08, lidFold: 0.38, lipBow: 0.83, lipFull: 1.16,
      mouthW: 2.43, lineWeight: 0.41, asymSeed: 1579, lipColor: 0xc16666, browColor: 0x302018 },
  },
  {
    back: { shoulder: 7.82, muscle: 0.75, blade: 0.73, line: '“나무 다듬다가 등에 땀이 흠뻑 났네요.”' },
    id: 'taesik', name: '태식', role: '목공 선생님', age: 64, gender: '남', zone: 'chin', zoneLabel: '턱', unlock: 1530,
    preset: 'tan', seed: 167, swatch: '#bf8a63', line: '“수염을 짧게 다듬으니 턱 밑에 숨은 게 보이더라고요.”',
    micro: { density: 1.04, black: 0.82, girth: 1.28 },
    mix: { blackhead: 13, filament: 7, whitehead: 6, pustule: 3, hairy: 9 },
    face: { cheekW: 7.32, jawW: 6.15, chinW: 2.8, chinH: 0.61, chinSquare: 0.83, cheekFill: 0.88,
      noseH: 2.69, noseW: 1.05, alarW: 1.65, noseBridge: 1.09, yTip: -3.47, browThick: 1.1, brow: 1.2,
      eyeDepth: 1.16, eyeW: 1.5, eyeX: 3.25, lidFold: 0.92, lashLength: 0.93, lipFull: 0.94, mouthW: 2.71,
      adamsApple: 0.41, stubble: 0.75, stubbleColor: 0x392f29, lineWeight: 0.87, asymSeed: 1675, lipColor: 0x975649, browColor: 0x382c26 },
  },
  {
    back: { shoulder: 7.13, muscle: 0.46, blade: 0.96, line: '“화구 가방을 메면 어깨가 살짝 따끔해요.”' },
    id: 'bora', name: '보라', role: '거리 화가', age: 34, gender: '여', zone: 'forehead', zoneLabel: '이마', unlock: 1720,
    preset: 'medium', seed: 179, swatch: '#d8a98a', line: '“모자를 푹 눌러쓰고 그렸더니 이마가 오돌토돌해요.”',
    micro: { density: 0.86, black: 0.58, girth: 0.98 },
    mix: { blackhead: 14, filament: 11, whitehead: 10, pustule: 4, hairy: 0 },
    face: { cheekW: 7.46, jawW: 5.87, chinW: 2.57, chinSquare: 0.62, cheekFill: 1.05, cheekbone: 0.65,
      noseH: 2.33, noseBridge: 0.92, noseW: 0.98, alarW: 1.56, yTip: -3.2, browThick: 1.1, browArch: 0.48,
      eyeX: 3.34, eyeW: 1.64, lidFold: 0.64, eyeDepth: 0.96, lipFull: 1.08, mouthW: 2.65, lipBow: 1.18,
      lashLength: 1.04, lineWeight: 0.57, asymSeed: 1791, lipColor: 0xbe695d, browColor: 0x211710 },
  },
  {
    back: { shoulder: 7.6, muscle: 0.56, blade: 1.1, line: '“기타 멜빵이 닿는 쪽도 살펴봐 주세요.”' },
    id: 'leo', name: '레오', role: '재즈 기타리스트', age: 48, gender: '남', zone: 'cheek', zoneLabel: '볼', unlock: 1920,
    preset: 'deep', seed: 191, swatch: '#7d4f34', line: '“공연 사진을 크게 보니까 양 볼이 꽤 울퉁불퉁하네요.”',
    micro: { density: 1.01, black: 0.77, girth: 1.24 },
    mix: { blackhead: 16, filament: 8, whitehead: 7, pustule: 8, hairy: 5 },
    face: { cheekW: 7.48, jawW: 5.81, chinW: 2.63, chinSquare: 0.49, cheekFill: 0.89, cheekbone: 0.65,
      noseH: 2.61, noseW: 1.02, alarW: 1.68, alarFlare: 1.04, yTip: -3.42, browThick: 0.94, browY: 2.67,
      eyeX: 3.15, eyeW: 1.52, eyeDepth: 1.16, lidFold: 0.73, mouthW: 2.69, lipFull: 1.19, lipBow: 1.12,
      stubble: 0.63, adamsApple: 0.31, lineWeight: 0.81, asymSeed: 1913, lipColor: 0x82483f, browColor: 0x1d1612 },
  },
  {
    back: { shoulder: 7.29, muscle: 0.8, blade: 1.08, line: '“연습복이 등에 달라붙는 날이 많아요.”' },
    id: 'hayun', name: '하윤', role: '빙상 선수', age: 21, gender: '여', zone: 'nose', zoneLabel: '코', unlock: 2130,
    preset: 'light', seed: 199, swatch: '#efc4aa', line: '“코 옆에 길게 나올 것 같은 게 하나 있어요. 보이죠?”',
    micro: { density: 1, black: 0.54, girth: 0.95 },
    mix: { blackhead: 10, filament: 22, whitehead: 5, pustule: 3, hairy: 0 },
    face: { cheekW: 7.14, jawW: 5.16, chinW: 2.25, chinSquare: 0.23, cheekFill: 1.12, chinH: 0.52,
      noseH: 2.64, noseW: 0.9, alarW: 1.49, alarFlare: 0.94, noseTip: 1.02, noseBridge: 1.1,
      browThick: 0.83, browArch: 0.39, eyeX: 3.16, eyeW: 1.53, lidFold: 0.15, eyeDepth: 0.91, lipFull: 1.02,
      mouthW: 2.54, lipBow: 1.04, lashLength: 1.03, lineWeight: 0.36, asymSeed: 1994, lipColor: 0xc27169, browColor: 0x322219 },
  },
  {
    back: { shoulder: 6.98, muscle: 0.29, blade: 0.76, line: '“혼자 보기 힘든 등도 오늘 부탁해요.”' },
    id: 'gyeongja', name: '경자', role: '합창단 단장', age: 68, gender: '여', zone: 'glabella', zoneLabel: '미간', unlock: 2350,
    preset: 'tan', seed: 211, swatch: '#bf8a63', line: '“발표회 전에 눈썹 사이만 말끔하게 부탁해요.”',
    micro: { density: 0.93, black: 0.69, girth: 1.08 },
    mix: { blackhead: 18, filament: 9, whitehead: 7, pustule: 5, hairy: 0 },
    face: { cheekW: 7.39, jawW: 5.92, chinW: 2.58, chinSquare: 0.59, chinH: 0.55, cheekFill: 1.02,
      noseH: 2.42, noseW: 1.01, alarW: 1.65, noseTip: 1.05, yTip: -3.43, browThick: 0.81, browY: 2.62,
      browArch: 0.5, eyeDepth: 1.13, eyeW: 1.57, eyeX: 3.31, lidFold: 0.94, lashLength: 0.95, mouthW: 2.59,
      lipFull: 0.97, lipBow: 0.85, lineWeight: 0.87, asymSeed: 2116, lipColor: 0xa05751, browColor: 0x45352d },
  },
];

export const COOL_SECONDS = 110;
export const DENSITY = [
  { label: '적게', count: 150, large: 6 },
  { label: '보통', count: 450, large: 10 },
  { label: '많이', count: 1000, large: 14 },
  { label: '빽빽', count: 2000, large: 18 },
];

export const microCount = (cust, level, back = false) =>
  Math.round((back ? [8, 22, 54, 112][level] : DENSITY[level].count) * cust.micro.density);

// 등은 붉은 구진과 농포가 주된 대상이다. '없음'은 낭종까지 포함한 염증 전체를 끈다.
export function backCounts(cust, level, whiteIdx, rand) {
  const plugs = Math.round([2, 4, 6, 9][level] * cust.micro.density);
  const filament = Math.round(plugs * (0.55 - 0.27 * cust.micro.black));
  const n = whiteIdx ? (whiteIdx === 1 ? 13 : 28) + Math.round(cust.mix.pustule * 0.65) : 0;
  const cyst = !n || rand() >= (whiteIdx === 1 ? 0.32 : 0.67) ? 0 : 1 + Number(whiteIdx === 2 && rand() < 0.28);
  const whitehead = Math.round(n * (0.08 + cust.mix.whitehead * 0.006));
  const papule = Math.round((n - whitehead - cyst) * (0.45 + 0.08 * cust.micro.black));
  return { cyst, papule, pustule: n - papule - cyst - whitehead, whitehead, blackhead: plugs - filament, filament };
}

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
  papule:    { label: '붉은 구진', kind: 'white', needle: true,  resist: 0.66 },
  cyst:      { label: '낭종성 여드름', kind: 'pus', needle: true,  resist: 0.52 },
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
