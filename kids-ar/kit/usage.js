// 화면 시간 — 순수 계산(화면을 모른다, 노드에서도 돈다)
// 핵심서비스 설계서 v0.2 3-3: "태블릿이 번호별로 시간을 세고 넘으면 멈추는 기능".
// 하루 상한 값은 정하지 않았다(대표 결정 대기) → 선생님이 선생님 화면에서 고르고, 처음엔 꺼 둔다(0 = 정하지 않음).
// 세는 것은 "화면이 켜져 있고, 마지막으로 누른 뒤 무입력 시간 안"인 초만. 번호 없이 논 것은 '_'(전시) 한 묶음으로 센다.
// 저장 꼴: { v: 1, days: { 'YYYY-MM-DD': { '<번호>|_': 초 } } } — 기기 안 localStorage 에만.

export const USAGE_KEY = 'ssok.usage.v1';
export const KEEP_DAYS = 62;                 // 두 달 넘은 날은 지운다(운영 요약이 달 단위)
export const LIMIT_CHOICES = [0, 15, 20, 30, 40, 60]; // 분. 0 = 정하지 않음
export const WARN_BEFORE_SEC = 120;          // 끝나기 2분 전에 한 번 알림

const pad2 = n => String(n).padStart(2, '0');
/** 그 시각의 날짜 열쇠(기기 시간대) */
export function dayKey(ts = Date.now()) { const d = new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
/** 번호 → 묶음 열쇠(번호 없으면 '_') */
export const whoKey = child => (child == null || child === '' ? '_' : String(child));

export const emptyUsage = () => ({ v: 1, days: {} });
export function readUsage(store) {
  try {
    const o = JSON.parse(store.getItem(USAGE_KEY));
    if (!o || typeof o !== 'object' || typeof o.days !== 'object' || !o.days) return emptyUsage();
    return { v: 1, days: o.days };
  } catch { return emptyUsage(); }
}
export function writeUsage(store, u) { try { store.setItem(USAGE_KEY, JSON.stringify(u)); } catch { /* 저장 못 해도 놀이는 계속 */ } return u; }

/** 초를 더한 새 묶음(원본은 그대로). 음수·숫자 아님은 무시, 한 번에 10분 넘게는 더하지 않는다(시계가 튄 경우) */
export function addUsage(u, day, who, sec) {
  const s = Number(sec);
  if (!Number.isFinite(s) || s <= 0) return u;
  const add = Math.min(s, 600);
  const d = { ...(u.days[day] || {}) };
  d[who] = Math.round(((d[who] || 0) + add) * 10) / 10;
  return { v: 1, days: { ...u.days, [day]: d } };
}
export const usedSec = (u, day, who) => (u.days[day]?.[who]) || 0;

/** 남은 초(상한이 없으면 Infinity) */
export function leftSec(used, limitMin) {
  const L = Number(limitMin);
  if (!Number.isFinite(L) || L <= 0) return Infinity;
  return Math.max(0, L * 60 - used);
}
/** 번호가 있는 아이만 막는다(번호 없이 노는 전시·체험은 누가 누군지 몰라 막지 않음) */
export const blocks = (child, used, limitMin) => whoKey(child) !== '_' && leftSec(used, limitMin) <= 0;

/** 오래된 날 지우기 — today 로부터 keep 일 안의 날만 남김 */
export function prune(u, today = dayKey(), keep = KEEP_DAYS) {
  const t0 = Date.parse(today + 'T00:00:00');
  const days = Object.fromEntries(Object.entries(u.days).filter(([d]) => { const t = Date.parse(d + 'T00:00:00'); return Number.isFinite(t) && (t0 - t) / 864e5 < keep && t <= t0 + 864e5; }));
  return { v: 1, days };
}

/** 한 번호(또는 '_' 전시, 또는 null=전부)의 기록 지우기 — 선생님 화면의 기록 지우기와 함께 */
export function clearUsage(u, scope, child) {
  if (scope === 'all') return emptyUsage();
  const k = scope === 'exhibit' ? '_' : whoKey(child);
  if (scope === 'child' && k === '_') return u;
  const days = {};
  for (const [d, m] of Object.entries(u.days)) { const n = { ...m }; delete n[k]; if (Object.keys(n).length) days[d] = n; }
  return { v: 1, days };
}

/** 그 날 한 묶음의 시간만 0 으로(선생님이 "오늘 시간 다시 주기") */
export function resetDay(u, day, who) {
  if (!u.days[day] || !(who in u.days[day])) return u;
  const d = { ...u.days[day] }; delete d[who];
  const days = { ...u.days }; if (Object.keys(d).length) days[day] = d; else delete days[day];
  return { v: 1, days };
}

/** 운영 요약용: 그 날(또는 그 달 'YYYY-MM')의 번호별 초 합계 */
export function totals(u, prefix) {
  const out = {};
  for (const [d, m] of Object.entries(u.days)) if (d.startsWith(prefix)) for (const [k, s] of Object.entries(m)) out[k] = (out[k] || 0) + s;
  return out;
}

/** 분·초를 아이·선생님이 읽는 말로 */
export function minText(sec) {
  const m = Math.floor(sec / 60);
  if (m <= 0) return '1분 안';
  if (m < 60) return `${m}분`;
  return `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}`;
}
