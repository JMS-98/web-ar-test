// 기록 백업·되살리기 — 순수 계산(화면을 모른다, 노드에서도 돈다)
// 핵심서비스 설계서 v0.2 9절 6번: 태블릿을 바꾸거나 고칠 때 번호별 기록·도장·작품이 사라지지 않게.
// 이 기기의 'ssok.' 로 시작하는 저장값을 한 파일(JSON)로 묶는다. 인터넷으로 보내지 않는다 — 파일은 선생님이 고른 곳에만.
// 되살릴 때: 잠금 번호는 지금 기기 것을 그대로 두고(잊은 번호로 잠기지 않게), 나머지는 파일 내용으로 바꾼다.

export const BACKUP_KIND = 'sangsangon-kids-backup';
export const BACKUP_V = 1;
export const PREFIX = 'ssok.';
// 묶지 않는 값: 지금 놀고 있는 아이(기기마다 다름)
export const SKIP_KEYS = new Set(['ssok.profile']);
export const TEACHER_KEY = 'ssok.teacher.v1';
const MAX_BYTES = 60 * 1024 * 1024;

/** 저장소(localStorage 꼴)에서 묶을 열쇠·값 모으기 */
export function collect(store) {
  const out = {};
  const n = typeof store.length === 'number' ? store.length : 0;
  const keys = typeof store.key === 'function' ? Array.from({ length: n }, (_, i) => store.key(i)) : Object.keys(store._m || {});
  for (const k of keys) if (k && k.startsWith(PREFIX) && !SKIP_KEYS.has(k)) { const v = store.getItem(k); if (v != null) out[k] = v; }
  return out;
}

/**
 * 파일 내용 만들기. art: 작품함(artbox.exportArt 의 items)을 함께 담을 때만(2026-12-10).
 * 판 번호(v)는 그대로 1 — 옛 앱은 art 를 모르고 넘어가고, 새 앱은 art 가 없으면 작품함을 건드리지 않는다.
 */
export function makeBackup(entries, now = Date.now(), art = null) {
  return JSON.stringify(Array.isArray(art) ? { kind: BACKUP_KIND, v: BACKUP_V, at: now, keys: entries, art } : { kind: BACKUP_KIND, v: BACKUP_V, at: now, keys: entries });
}

/** 파일 이름: 상상온어린이_백업_20261209_1530.json */
export function backupName(now = Date.now()) {
  const d = new Date(now), p = n => String(n).padStart(2, '0');
  return `상상온어린이_백업_${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}.json`;
}

/** 묶음 안의 수 세기(화면에 보여 줄 요약) */
export function summarize(entries) {
  const j = k => { try { return JSON.parse(entries[k]); } catch { return null; } };
  const recs = j('ssok.records.v1'), stamps = j('ssok.stamps.v1'), meta = j(TEACHER_KEY);
  const galleries = Object.keys(entries).filter(k => /\.(gallery|works|made|saved|design|fish|paint|face|dex|bank)$/.test(k)).length;
  return {
    records: Array.isArray(recs) ? recs.length : 0,
    stamps: stamps && typeof stamps === 'object' ? Object.keys(stamps).length : 0,
    kids: Array.isArray(meta?.kids) ? meta.kids.length : 0,
    works: galleries,
    keys: Object.keys(entries).length,
    bytes: Object.entries(entries).reduce((s, [k, v]) => s + k.length + String(v).length, 0),
  };
}

/** 파일 읽기 — 꼴이 맞지 않으면 { error } */
export function parseBackup(text) {
  if (typeof text !== 'string' || !text.trim()) return { error: 'empty' };
  if (text.length > MAX_BYTES) return { error: 'big' };
  let o; try { o = JSON.parse(text); } catch { return { error: 'notjson' }; }
  if (!o || o.kind !== BACKUP_KIND) return { error: 'kind' };
  if (o.v !== BACKUP_V) return { error: 'version' };
  if (!o.keys || typeof o.keys !== 'object' || Array.isArray(o.keys)) return { error: 'kind' };
  const entries = {};
  for (const [k, v] of Object.entries(o.keys)) if (typeof k === 'string' && k.startsWith(PREFIX) && !SKIP_KEYS.has(k) && typeof v === 'string') entries[k] = v;
  // 작품함(있을 때만). 하나하나의 꼴은 되살릴 때 artbox.importArt 가 다시 따진다
  const art = Array.isArray(o.art) ? o.art.filter(a => a && typeof a === 'object' && typeof a.data === 'string') : null;
  return { at: Number(o.at) || 0, entries, art, summary: { ...summarize(entries), art: art ? art.length : 0 } };
}
export const BACKUP_ERR = {
  empty: '빈 파일이에요.', big: '파일이 너무 커요.', notjson: '백업 파일 꼴이 아니에요.',
  kind: '상상온 어린이 백업 파일이 아니에요.', version: '이 앱이 읽을 수 없는 백업 판이에요. 앱을 먼저 새로 깔아 주세요.',
};

/**
 * 되살리기: 지금 기기의 'ssok.' 값을 지우고 파일 값으로 채운다. 잠금 번호(lock)는 지금 기기 것을 남긴다.
 * 쓰다 실패하면(저장 공간 부족) 원래 값으로 되돌리고 { error: 'space' }.
 */
export function applyBackup(store, entries) {
  const before = collect(store);
  const keepLock = (() => { try { return JSON.parse(before[TEACHER_KEY] ?? 'null')?.lock ?? null; } catch { return null; } })();
  const next = { ...entries };
  if (next[TEACHER_KEY] != null || keepLock) {
    let m; try { m = JSON.parse(next[TEACHER_KEY] ?? 'null'); } catch { m = null; }
    if (!m || typeof m !== 'object') m = { v: 1, lock: null, tries: { fails: 0, until: 0 }, kids: [] };
    m.lock = keepLock; m.tries = { fails: 0, until: 0 };
    next[TEACHER_KEY] = JSON.stringify(m);
  }
  const put = src => { for (const k of Object.keys(before)) store.removeItem(k); for (const [k, v] of Object.entries(src)) store.setItem(k, v); };
  try { put(next); }
  catch { try { put(before); } catch { /* 되돌리기도 못 하면 그대로 */ } return { error: 'space' }; }
  return { ok: true, summary: summarize(next) };
}
