// 교실 허브로 기록 모으기 — 핵심서비스 설계서 v0.2 9절 2번(기록 저장 하나로)
// 30종을 교실 서버(강사 노트북)에서 /play/ 주소로 열었을 때, 또는 선생님이 선생님 화면 설정에 「교실 서버 주소」(링크 'hub')를
// 넣었을 때만 돈다(현장 구성 2차, 2026-12-10). 둘 다 아니면 아무것도 보내지 않는다.
// 보내는 곳은 그 교실 서버 하나뿐이다(바깥 인터넷 없음). 서버 주소를 비우면 곧바로 멈춘다.
// 보내는 꼴은 백업 파일(backup.js)과 같다 — 태블릿을 바꿀 때 선생님 화면에서 그 파일을 받아 새 태블릿에 그대로 되살린다.
import { collect, makeBackup } from './backup.js';
import { LINK_KEY, cleanLinks } from './linkcore.js';
import { CLASS_KEY, cleanClass, readClass } from './course.js';

const DEV_KEY = 'ssokdev.id';     // 'ssok.' 로 시작하지 않게: 백업을 되살려도 기기 번호는 따라가지 않는다
const SENT_KEY = 'ssokdev.sent';  // 마지막으로 보낸 내용의 지문(같으면 다시 안 보냄)
const EVERY_MS = 60_000;

/** 교실 서버가 /play/ 로 내준 화면인가 */
export function hubEligible(loc = globalThis.location) {
  return !!loc && /^https?:$/.test(loc.protocol) && String(loc.pathname).startsWith('/play/');
}

/**
 * 보낼 교실 서버 주소(끝 / 없음). /play/ 로 열렸으면 그 서버, 아니면 선생님이 넣은 'hub' 주소의 앞부분(http://IP:포트), 없으면 ''.
 * 매번 새로 읽는다 — 선생님이 주소를 비우면 다음 차례부터 보내지 않는다.
 */
export function hubBase(loc = globalThis.location, store = globalThis.localStorage) {
  if (hubEligible(loc)) return loc.origin;
  let links = {}; try { links = cleanLinks(JSON.parse(store?.getItem(LINK_KEY) || '{}')); } catch { /* 고장 난 값 */ }
  try { return links.hub ? new URL(links.hub).origin : ''; } catch { return ''; }
}

/** 이 태블릿 번호(처음 한 번 만들어 둠) */
export function deviceId(store) {
  let id = store.getItem(DEV_KEY);
  if (!id || !/^[a-z0-9]{8,32}$/.test(id)) {
    id = (Date.now().toString(36) + Math.random().toString(36).slice(2, 12)).slice(0, 16);
    store.setItem(DEV_KEY, id);
  }
  return id;
}

/** 같은 교실 서버에서 모듈 1 아이 앱(/kid/)에 들어온 접속 코드. 어느 아이 태블릿인지 선생님 표에 보이는 데만 쓴다(기록은 합치지 않음) */
export function kidCodeOf(store) {
  try { const c = JSON.parse(store.getItem('kidCode') || 'null'); return c && /^[1-3]-\d{4}$/.test(c.code) ? c.code : ''; } catch { return ''; }
}

/** 바뀌었는지만 보는 지문(FNV-1a). 내용이 조금만 달라도 달라진다 */
export function digest(entries) {
  let h = 0x811c9dc5;
  for (const k of Object.keys(entries).sort()) {
    const s = k + '\u0000' + entries[k] + '\u0001';
    for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  }
  return (h >>> 0).toString(16);
}

/** 한 번 보내기. 바뀐 게 없으면 건너뜀 */
export async function syncOnce({ store = globalThis.localStorage, fetchFn = globalThis.fetch, force = false, now = Date.now(), base = '' } = {}) {
  const entries = collect(store);
  const kid = kidCodeOf(store);
  const d = digest(kid ? { ...entries, '\u0000kid': kid } : entries);   // 아이 코드가 바뀌어도 한 번 다시 보냄
  if (!force && store.getItem(SENT_KEY) === d) return { skipped: true };
  const headers = { 'Content-Type': 'application/json', 'X-Ssok-Device': deviceId(store) };
  if (kid) headers['X-Ssok-Kid'] = kid;
  const r = await fetchFn(base + '/api/ssok/sync', {
    method: 'POST',
    headers,
    body: makeBackup(entries, now),
  });
  if (!r.ok) return { error: r.status };
  store.setItem(SENT_KEY, d);
  return { ok: true, digest: d };
}

/** 첫 화면에서 부름: 조금 뒤 한 번, 그 뒤 1분마다, 화면이 가려질 때 한 번. 서버 주소는 차례마다 새로 본다 */
export function startHubSync() {
  let busy = false;
  const run = async () => {
    const base = hubBase(); if (!base || busy) return;
    busy = true; try { await syncOnce({ base: hubEligible() ? '' : base }); } catch { /* 다음에 */ }
    try { await pullClass(); } catch { /* 다음에 */ } finally { busy = false; }
  };
  setTimeout(run, 1500);
  setInterval(run, EVERY_MS);
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') run(); });
  return true;
}

/* ---------- 반 설정(오늘 회차) 주고받기 — 재설계서 v0.2 4-1 ----------
 * 선생님이 어느 태블릿에서든 오늘 회차를 정하면 교실 서버로 올리고(pushClass), 다른 태블릿은 마을 지도를 열 때·1분마다 받아 온다(pullClass).
 * 더 나중에 정한 값(at)이 이긴다. 교실 서버가 없으면 아무것도 안 함(이 기기 설정 그대로). */
export async function pullClass({ store = globalThis.localStorage, fetchFn = globalThis.fetch } = {}) {
  const base = hubBase(); if (!base) return false;
  const r = await fetchFn((hubEligible() ? '' : base) + '/api/ssok/class', { cache: 'no-store' });
  if (!r.ok) return false;
  const got = cleanClass(await r.json());
  if (!got.at || got.at <= readClass(store).at) return false;
  store.setItem(CLASS_KEY, JSON.stringify(got));
  return true;
}
export async function pushClass(cls, { fetchFn = globalThis.fetch } = {}) {
  const base = hubBase(); if (!base) return { skipped: true };
  const r = await fetchFn((hubEligible() ? '' : base) + '/api/ssok/class', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cleanClass(cls)) });
  return r.ok ? { ok: true } : { error: r.status };
}
