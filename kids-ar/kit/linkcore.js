// 대표 체험 '연결' 다리 — 화면을 모르는 순수 계산(주소 다듬기·이어 붙이기·저장 꼴)
// 대표 체험 5종(xrcanvas·sketchstage·onmalgeum·masterpiece·fourcut)이 함께 쓴다.

export const LINK_KEY = 'ssok.link.v1';

/** 사람이 넣은 주소를 http(s) 주소로 다듬는다. 쓸 수 없으면 '' */
export function normUrl(s) {
  s = String(s ?? '').trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) s = 'http://' + s;
  let u;
  try { u = new URL(s); } catch { return ''; }
  if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
  if (!u.hostname) return '';
  return u.href;
}

/** 주소 뒤에 길(예 'draw/')을 붙인다. 이미 길이 있으면(사람이 일부러 넣은 것) 그대로 둔다 */
export function joinUrl(base, path = '') {
  const b = normUrl(base); if (!b) return '';
  const u = new URL(b);
  if (path && (u.pathname === '/' || u.pathname === '')) u.pathname = '/' + String(path).replace(/^\/+/, '');
  return u.href;
}

/** 같은 기기(localhost)를 가리키는가 */
export function isLocal(url) {
  try { const h = new URL(url).hostname; return h === 'localhost' || h === '127.0.0.1' || h === '[::1]'; } catch { return false; }
}

/** 저장 꼴: { [id]: url } — 고장 난 값은 지운다 */
export function cleanLinks(obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj || {})) { const n = normUrl(v); if (n) out[k] = n; }
  return out;
}
