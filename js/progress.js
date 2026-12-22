import { CUSTOMERS } from './data.js';

export const SAVE_KEY = 'kkuk-pore-clinic:progress:v1';
const bonus = { S: 30, A: 15, B: 5, C: 0 };

export function loadProgress(host = window) {
  const debug = new URLSearchParams(host.location?.search).has('unlockall');
  const progress = { points: 0, cleared: new Set(), debug, temporary: false };
  try {
    const saved = JSON.parse(host.localStorage?.getItem(SAVE_KEY) || 'null');
    if (Number.isSafeInteger(saved?.points) && saved.points >= 0) {
      progress.points = saved.points;
      if (Array.isArray(saved.cleared)) {
        for (const c of CUSTOMERS) for (const key of [c.id, 'back/' + c.id]) {
          if (saved.cleared.includes(key)) progress.cleared.add(key);
        }
      }
    }
  } catch { progress.temporary = true; }
  return progress;
}

export const unlocked = (p, c) => p.debug || p.points >= (c.unlock || 0);

// 한 판의 통계에 지급 내역을 보관해 결과를 다시 표시해도 중복 적립하지 않는다.
export function award(p, round, customer, score, host = window) {
  if (round.reward) return round.reward;
  // 첫 클리어는 C 등급을 넘겨야(B 이상) 인정한다. 손님만 바꿔 빈 판을 끝내는 것으로 잠금을 풀지 못하게.
  // 기존 손님 ID는 얼굴 기록이다. 같은 v1 저장 안에서 등 기록만 구분한다.
  const key = round.site === 'back' ? 'back/' + customer.id : customer.id;
  const first = !p.cleared.has(key) && score.grade !== 'C';
  const grade = bonus[score.grade] || 0;
  const earned = score.total + grade + (first ? 20 : 0);
  const before = p.points;
  p.points += earned;
  if (first) p.cleared.add(key);
  const arrivals = p.debug ? [] : CUSTOMERS.filter(c => before < c.unlock && c.unlock <= p.points);
  if (!p.debug) {
    try {
      host.localStorage.setItem(SAVE_KEY, JSON.stringify({ points: p.points, cleared: [...p.cleared] }));
      p.temporary = false;
    } catch { p.temporary = true; }
  }
  return round.reward = { earned, grade, first, arrivals, total: p.points };
}
