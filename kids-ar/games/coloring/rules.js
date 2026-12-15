// 색칠하기 규칙 — 화면을 모르는 순수 계산(오늘의 도안 고르기 · 단계별 미션 판정)

export const CSPEC = {
  levels: {
    1: { name: '새싹', line: 12, mission: null },
    2: { name: '저학년', line: 8, mission: { kind: 'colors', need: 5, text: '다섯 가지 색 이상 써 보기' } },
    3: { name: '고학년', line: 6, mission: { kind: 'coverage', need: 85, text: '하늘·땅까지 빈칸 없이 칠하기(85% 이상)' } },
  },
};

/** 날짜 → 하루 동안 같은 수(씨앗) */
export function daySeed(date = new Date()) { return date.getFullYear() * 372 + date.getMonth() * 31 + date.getDate(); }

/**
 * 오늘의 도안: 날짜로 정한 차례에서, 최근에 칠한 도안(recent)은 건너뛴다(다 칠했으면 차례 첫 번째).
 * ids: 도안 이름 목록 · recent: 최근 칠한 도안 이름(새것이 뒤)
 */
export function pickToday(ids, recent = [], date = new Date()) {
  const s = daySeed(date), n = ids.length, step = [1, 5, 7, 11].find(k => gcd(k, n) === 1) || 1;
  const order = Array.from({ length: n }, (_, i) => ids[(s + i * step) % n]);
  const skip = new Set(recent.slice(-Math.min(recent.length, n - 1)));
  return order.find(id => !skip.has(id)) || order[0];
}
function gcd(a, b) { return b ? gcd(b, a % b) : a; }

/** 단계 미션 판정 → { ok, text } (새싹은 미션 없음 = 늘 ok) */
export function checkMission(level, { colors = 0, coverage = 0 } = {}) {
  const m = CSPEC.levels[level].mission;
  if (!m) return { ok: true, text: '' };
  const v = m.kind === 'colors' ? colors : coverage;
  return { ok: v >= m.need, text: m.text, have: v, need: m.need };
}
