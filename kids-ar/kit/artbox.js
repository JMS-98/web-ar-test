// 작품함 — 기기 안 저장(IndexedDB 'ssok-artbox'). 계산은 artcore.js(노드 시험 가능)
// 놀이 결과 그림(game.js 의 fillResult)이 여기로 자동으로 들어온다. 앱을 지우기 전까지 남는다.
// 기록(localStorage)과 따로 두는 까닭: 그림은 커서 localStorage(5MB 안팎)에 다 들어가지 않는다.
// 2차(미디어 서버)가 켜져 있으면 넣자마자 artsend.js 가 서버로 보낸다(서버가 없으면 아무것도 안 함).
import { makeMeta, fitSize, hasAlpha, planTrim, filterArt, pickForBackup, validMeta, shotPrint, ART_MAX, BACKUP_ART_BYTES } from './artcore.js';
import { PROGRAMS } from './catalog.js';
import { getProfile } from './kit.js';

const DB_NAME = 'ssok-artbox', DB_V = 1;
let _db = null;
function openDB() {
  if (_db) return _db;
  _db = new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') return rej(new Error('no-idb'));
    const r = indexedDB.open(DB_NAME, DB_V);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('blob')) db.createObjectStore('blob');
    };
    r.onsuccess = () => { const db = r.result; db.onversionchange = () => { db.close(); _db = null; }; res(db); };
    r.onerror = () => rej(r.error);
    r.onblocked = () => rej(new Error('blocked'));
  });
  _db.catch(() => { _db = null; });
  return _db;
}
const done = tx => new Promise((res, rej) => { tx.oncomplete = () => res(); tx.onerror = tx.onabort = () => rej(tx.error || new Error('tx')); });
const ask = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/* ---------- 알림(같은 기기의 다른 화면·전시 화면이 새 작품을 알게) ---------- */
let _bc = null;
try { _bc = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('ssok-art') : null; } catch { _bc = null; }
function announce(msg) {
  try { _bc?.postMessage(msg); } catch { /* 넘어감 */ }
  try { dispatchEvent(new CustomEvent('ssok:art', { detail: msg })); } catch { /* 넘어감 */ }
}
/** 새 작품·지움 알림 받기(이 화면 + 같은 기기의 다른 화면) */
export function onArt(fn) {
  const a = e => fn(e.detail), b = e => fn(e.data);
  addEventListener('ssok:art', a); _bc?.addEventListener('message', b);
  return () => { removeEventListener('ssok:art', a); _bc?.removeEventListener('message', b); };
}

/* ---------- 그림 → 저장 꼴 ---------- */
async function toDrawable(src) {
  if (typeof HTMLCanvasElement !== 'undefined' && src instanceof HTMLCanvasElement) return src;
  let url = src, revoke = null;
  if (typeof Blob !== 'undefined' && src instanceof Blob) { url = revoke = URL.createObjectURL(src); }
  try {
    const im = new Image(); im.src = url;
    await im.decode();
    return im;
  } finally { if (revoke) setTimeout(() => URL.revokeObjectURL(revoke), 1000); }
}
const blobOf = (c, type, q) => new Promise(r => { try { c.toBlob(b => r(b), type, q); } catch { r(null); } });
async function encode(src, cutout) {
  const im = await toDrawable(src);
  const W = im.naturalWidth || im.width, H = im.naturalHeight || im.height;
  if (!W || !H) throw new Error('empty');
  const { w, h } = fitSize(W, H);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(im, 0, 0, w, h);
  let alpha = !!cutout;
  if (!alpha) { try { alpha = hasAlpha(x.getImageData(0, 0, w, h).data); } catch { alpha = false; } }
  let blob = null;
  if (alpha) {   // 비치는 곳을 살린다(바다 물고기처럼 큰 화면에서 오려 쓰는 그림)
    blob = await blobOf(c, 'image/webp', .9);
    if (!blob || blob.type !== 'image/webp') blob = await blobOf(c, 'image/png');
  } else {       // 흰 종이 위 JPEG(작고 어디서나 열림)
    const j = document.createElement('canvas'); j.width = w; j.height = h;
    const jx = j.getContext('2d'); jx.fillStyle = '#fff'; jx.fillRect(0, 0, w, h); jx.drawImage(c, 0, 0);
    blob = await blobOf(j, 'image/jpeg', .88);
  }
  if (!blob) throw new Error('encode');
  return { blob, w, h, mime: blob.type || (alpha ? 'image/png' : 'image/jpeg') };
}

/* ---------- 넣기 ---------- */
let lastPrint = '';
const listeners = [];
/** 저장 뒤에 부를 일(2차 보내기 등) */
export function afterKeep(fn) { listeners.push(fn); }

/**
 * 작품 넣기. img: dataURL·그림 주소·canvas·Blob. 실패해도 놀이는 계속(null 돌려줌).
 * cutout: 비치는 바탕을 살릴 그림(바다 물고기 등). kind: 'art'|'play' 로 분야 기본값을 덮어쓸 때.
 */
export async function keepArt({ program, img, cutout = false, kind, tag = '' } = {}) {
  try {
    try { if (JSON.parse(localStorage.getItem('ssok.settings') || '{}').demo) return null; } catch { /* 설정이 깨졌으면 그냥 넣는다 */ }   // 둘러보기(체험판)는 작품함에 넣지 않음
    if (!img || !program) return null;
    if (typeof HTMLCanvasElement !== 'undefined' && img instanceof HTMLCanvasElement) {   // 놀이가 곧 다시 그릴 수 있으니 지금 바로 베낌
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); img = c;
    }
    const pr = typeof img === 'string' ? shotPrint(img) : '';
    if (pr && pr === lastPrint) return null;           // 같은 결과 그림을 두 번 넣지 않음
    const P = PROGRAMS.find(p => p.id === program);
    const prof = getProfile();
    const { blob, w, h, mime } = await encode(img, cutout);
    const meta = makeMeta({ program, cat: P?.cat, level: prof.level, child: prof.child, w, h, mime, bytes: blob.size, cutout, kind, tag });
    const db = await openDB();
    const tx = db.transaction(['meta', 'blob'], 'readwrite');
    tx.objectStore('meta').put(meta); tx.objectStore('blob').put(blob, meta.id);
    await done(tx);
    if (pr) lastPrint = pr;
    trim().catch(() => { });
    announce({ type: 'new', id: meta.id });
    for (const f of listeners) { try { f(meta); } catch { /* 넘어감 */ } }
    // 2차(교실 서버가 있을 때만): 큰 화면에 곧바로 나오게 바로 보냄. 서버 주소가 없으면 artsend 가 아무것도 안 함
    if (meta.kind === 'art') import('./artsend.js').then(m => m.kickSend()).catch(() => { });
    return meta;
  } catch { return null; }
}

async function trim() {
  const all = await listArt();
  const ids = planTrim(all, ART_MAX);
  if (ids.length) await removeArt(ids, { quiet: true });
}

/* ---------- 읽기 ---------- */
/** 작품 정보 목록(새것 먼저). 거르기는 artcore.filterArt 와 같음 */
export async function listArt(filter = {}) {
  try {
    const db = await openDB();
    const all = await ask(db.transaction('meta').objectStore('meta').getAll());
    return filterArt(all.filter(validMeta), filter);
  } catch { return []; }
}
export async function countArt() { try { const db = await openDB(); return await ask(db.transaction('meta').objectStore('meta').count()); } catch { return 0; } }
export async function getBlob(id) { try { const db = await openDB(); return (await ask(db.transaction('blob').objectStore('blob').get(id))) || null; } catch { return null; } }

const _urls = new Map();
/** 화면에 띄울 주소(같은 화면에서는 한 번 만든 것을 다시 씀) */
export async function artURL(id) {
  if (_urls.has(id)) return _urls.get(id);
  const b = await getBlob(id); if (!b) return '';
  const u = URL.createObjectURL(b); _urls.set(id, u); return u;
}

/* ---------- 지우기 ---------- */
export async function removeArt(ids, { quiet = false } = {}) {
  if (!ids?.length) return 0;
  const db = await openDB();
  const tx = db.transaction(['meta', 'blob'], 'readwrite');
  for (const id of ids) { tx.objectStore('meta').delete(id); tx.objectStore('blob').delete(id); const u = _urls.get(id); if (u) { URL.revokeObjectURL(u); _urls.delete(id); } }
  await done(tx);
  if (!quiet) announce({ type: 'remove', ids });
  return ids.length;
}
export async function clearArt() {
  const db = await openDB();
  const tx = db.transaction(['meta', 'blob'], 'readwrite');
  tx.objectStore('meta').clear(); tx.objectStore('blob').clear();
  await done(tx);
  for (const u of _urls.values()) URL.revokeObjectURL(u); _urls.clear();
  announce({ type: 'clear' });
}

/* ---------- 백업에 담기·되살리기 ---------- */
const readURL = b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = () => rej(f.error); f.readAsDataURL(b); });
function dataToBlob(s) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(s || ''));
  if (!m) return null;
  const bin = atob(m[2]); const u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return new Blob([u], { type: m[1] });
}
/** 백업 파일에 넣을 작품(새것부터 크기 상한까지) */
export async function exportArt(maxBytes = BACKUP_ART_BYTES) {
  const all = await listArt();
  const { ids, total } = pickForBackup(all, maxBytes);
  const keep = new Set(ids), items = [];
  for (const m of all) if (keep.has(m.id)) { const b = await getBlob(m.id); if (b) items.push({ ...m, data: await readURL(b) }); }
  return { items, total, packed: items.length };
}
/** 백업 파일의 작품으로 바꾸기(지금 작품은 지움). 쓸 수 없는 것은 건너뜀 */
export async function importArt(items = []) {
  await clearArt();
  const db = await openDB(); let n = 0;
  for (const it of Array.isArray(items) ? items : []) {
    const { data, ...meta } = it || {};
    if (!validMeta(meta)) continue;
    const b = dataToBlob(data); if (!b) continue;
    const tx = db.transaction(['meta', 'blob'], 'readwrite');
    tx.objectStore('meta').put({ ...meta, bytes: b.size }); tx.objectStore('blob').put(b, meta.id);
    await done(tx); n++;
  }
  announce({ type: 'clear' });
  return n;
}
