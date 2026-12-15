// 작품 보내기 — 현장 구성 2차(2026-12-10). 이 기기 작품함(artbox.js)의 「작품」을 교실 서버로 한 점씩 보낸다.
// 켜지는 때: hubsync.hubBase() 가 주소를 줄 때만(30종을 교실 서버 /play/ 로 열었거나, 선생님이 「교실 서버 주소」를 넣었을 때).
// 주소가 없으면 아무것도 하지 않는다. 보내는 곳은 그 교실 서버 하나(바깥 인터넷 없음).
// 서버에서 큰 화면(작품 벽·모두의 바다)·협동 영상·반 모음 포스터·번호별 꾸러미에 쓴다. 큰 화면에는 번호가 나오지 않는다.
//
// 어디까지 보냈나: localStorage 'ssokdev.artsent' = { base, at, ids }  ('ssok.' 로 시작하지 않게 — 백업·기록 묶음에 섞이지 않음)
//   서버 주소가 바뀌면(다른 교실 서버) 그날 0시부터 다시 보낸다. 처음 켤 때도 그날 0시부터(예전 작품을 한꺼번에 올리지 않음).
// 이 파일은 작품함(IndexedDB)을 직접 부르지 않는다 — 부르는 쪽이 { listFn, dataFn } 을 넘긴다(노드 시험용).
import { hubBase, deviceId } from './hubsync.js';

export const SENT_KEY = 'ssokdev.artsent';
const EVERY_MS = 30_000, BATCH = 20;

const dayStart = now => { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** 어디까지 보냈나. 주소가 다르거나 없으면 오늘 0시부터 */
export function readCursor(store, base, now = Date.now()) {
  let c = null; try { c = JSON.parse(store.getItem(SENT_KEY) || 'null'); } catch { /* 고장 */ }
  if (!c || c.base !== base || !Number.isFinite(c.at)) return { base, at: dayStart(now) - 1, ids: [] };
  return { base, at: c.at, ids: Array.isArray(c.ids) ? c.ids.slice(-20) : [] };
}
export function writeCursor(store, cur) { try { store.setItem(SENT_KEY, JSON.stringify(cur)); } catch { /* 저장 공간 */ } }

/** 보낼 차례(오래된 것부터). since 와 같은 시각에 이미 보낸 번호는 뺀다 */
export function pending(list, cur) {
  return list.filter(m => m.kind === 'art' && (m.at > cur.at || (m.at === cur.at && !cur.ids.includes(m.id)))).sort((a, b) => a.at - b.at);
}

/**
 * 한 차례 보내기. 실패하면 그 자리에서 멈춘다(다음 차례에 이어서).
 * deps: { listFn(filter) → 정보 목록, dataFn(id) → dataURL }
 * 돌려주는 값: { off:true } | { sent, left, error? }
 */
export async function sendArtOnce({ store = globalThis.localStorage, fetchFn = globalThis.fetch, base = hubBase(), now = Date.now(), listFn, dataFn } = {}) {
  if (!base) return { off: true };
  const cur = readCursor(store, base, now);
  const todo = pending(await listFn({ kind: 'art', since: cur.at - 1 }), cur);
  let sent = 0;
  for (const m of todo.slice(0, BATCH)) {
    const data = await dataFn(m.id);
    if (data) {
      let r;
      try {
        r = await fetchFn(base + '/api/ssok/art', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ssok-Device': deviceId(store) }, body: JSON.stringify({ meta: m, data }) });
      } catch { return { sent, left: todo.length - sent, error: 'net' }; }
      if (!r.ok && r.status !== 400) return { sent, left: todo.length - sent, error: r.status };   // 400(꼴이 안 맞음)은 건너뜀 — 그 한 점에 막히지 않게
      sent++;
    }
    cur.ids = cur.at === m.at ? [...cur.ids, m.id] : [m.id];
    cur.at = m.at;
    writeCursor(store, cur);
  }
  return { sent, left: Math.max(0, todo.length - BATCH) };
}

/**
 * 고학년 작가 노트를 교실 서버의 그 작품에 붙인다(함께 보기에서 큰 화면이 읽어 줌). 이 기기·이 아이·이 놀이의 30분 안 마지막 작품에만.
 * 작품이 아직 안 갔으면(404) 보내기를 한 번 돌리고 다시 해 본다. 주소가 없으면 아무것도 안 함
 */
export async function sendNote(program, note, { store = globalThis.localStorage, fetchFn = globalThis.fetch, base = hubBase(), now = Date.now(), listFn, child } = {}) {
  if (!base) return { off: true };
  if (!listFn) listFn = (await deps()).listFn;
  if (child === undefined) { try { child = (JSON.parse(store.getItem('ssok.profile') || '{}').child) ?? null; } catch { child = null; } }
  const m = (await listFn({ program, kind: 'art', child: child == null ? '_' : child })).find(a => now - a.at < 30 * 60_000);
  if (!m) return { none: true };
  const post = () => fetchFn(base + '/api/ssok/art/note', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Ssok-Device': deviceId(store) },
    body: JSON.stringify({ id: m.id, title: String(note.title || '').slice(0, 20), text: String(note.text || '').slice(0, 80) }) });
  try {
    let r = await post();
    if (r.status === 404) { await kickSend(); r = await post(); }
    return { ok: r.ok, id: m.id };
  } catch { return { error: 'net' }; }
}

/* ---------- 화면에서 쓰는 부분(작품함을 이어 줌) ---------- */
let busy = false, again = false;
async function deps() {
  const AB = await import('./artbox.js');
  return { listFn: AB.listArt, dataFn: async id => { const b = await AB.getBlob(id); return b ? blobToDataURL(b) : null; } };
}
function blobToDataURL(b) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(b); });
}
/** 지금 보낼 것이 있으면 보냄(겹치면 끝난 뒤 한 번 더). 결과를 돌려줌 */
export async function kickSend() {
  if (!hubBase()) return { off: true };
  if (busy) { again = true; return { busy: true }; }
  busy = true;
  let r;
  try { do { again = false; r = await sendArtOnce(await deps()); } while ((again || r.left > 0) && !r.error && !r.off); }
  catch { r = { error: 'x' }; }
  finally { busy = false; }
  return r;
}
/** 첫 화면·선생님 화면에서 부름: 조금 뒤 한 번, 그 뒤 30초마다 */
export function startArtSend() {
  setTimeout(kickSend, 2000);
  setInterval(kickSend, EVERY_MS);
  return true;
}
