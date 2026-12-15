// 작품함 — 순수 계산(화면·저장소를 모른다, 노드에서도 돈다)
// 현장 구성 구상(docs/현장구성_구상_태블릿단독_미디어서버_20261210.md) 1차 1번:
// 놀이 결과 그림을 번호·놀이·단계·날짜와 함께 기기 안에 모은다. 2차에서는 같은 목록을 미디어 서버로 보낸다.
// 원칙: 누구 것인지는 번호만(이름 없음). 점수·비교 없음. 바깥 인터넷 전송 없음.

export const ART_MAX = 2000;                 // 기기 안에 두는 작품 수 상한(넘으면 오래된 것부터 지움)
export const ART_SIDE = 1280;                // 긴 변 상한(px)
export const BACKUP_ART_BYTES = 30 * 1024 * 1024;   // 백업 파일에 담는 작품 크기 상한(파일 전체 60MB 안, 태블릿 앱이 한 번에 넘길 수 있게)
export const KINDS = { art: '작품', play: '놀이 기록' };

// 분야 → 종류. 미술·대표 체험·전통놀이(꾸미기)는 작품, 판놀이·생각 놀이는 놀이 기록(판 사진 등)
const CAT_KIND = { art: 'art', xr: 'art', folk: 'art', board: 'play', think: 'play' };
export function kindOf(cat, override) {
  if (override === 'art' || override === 'play') return override;
  return CAT_KIND[cat] || 'play';
}

const pad2 = n => String(n).padStart(2, '0');
/** 날짜 열쇠 'YYYY-MM-DD'(kit/usage.js 의 dayKey 와 같은 꼴) */
export function dayOf(ts = Date.now()) { const d = new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; }
export function dayLabel(day) { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day || ''); return m ? `${+m[2]}월 ${+m[3]}일` : String(day || ''); }

/** 작품 번호: 때(36진) + 무작위 4자 — 기기 안에서 겹치지 않고, 서버에 보낼 때 기기 번호와 합쳐 쓴다 */
export function newArtId(now = Date.now(), rnd = Math.random) {
  let r = ''; for (let i = 0; i < 4; i++) r += 'abcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(rnd() * 36)];
  return now.toString(36) + r;
}
export const ART_ID_RE = /^[a-z0-9]{8,20}$/;

/** 작품 정보 만들기(그림 자체는 따로 둔다) */
export function makeMeta({ program, cat, level, child, at = Date.now(), w = 0, h = 0, mime = 'image/jpeg', bytes = 0, cutout = false, kind, tag = '', id } = {}) {
  const lv = [1, 2, 3].includes(+level) ? +level : 2;
  const ch = child == null || child === '' ? null : String(child).slice(0, 12);
  return {
    id: id || newArtId(at), at, day: dayOf(at), program: String(program || ''), level: lv, child: ch,
    kind: kindOf(cat, kind), cutout: !!cutout, tag: String(tag || '').slice(0, 24),
    w: Math.round(w) || 0, h: Math.round(h) || 0, mime, bytes: Math.round(bytes) || 0,
  };
}

/** 되살리기·받기 때 정보가 쓸 만한가 */
export function validMeta(m) {
  return !!m && typeof m === 'object' && ART_ID_RE.test(m.id || '') && typeof m.program === 'string' && /^[a-z0-9]{2,20}$/.test(m.program)
    && Number.isFinite(m.at) && m.at > 0 && /^image\/(jpeg|png|webp)$/.test(m.mime || '')
    && (m.child == null || (typeof m.child === 'string' && m.child.length <= 12));
}

/** 긴 변 상한에 맞춘 크기 */
export function fitSize(w, h, side = ART_SIDE) {
  w = Math.max(1, Math.round(w)); h = Math.max(1, Math.round(h));
  const k = Math.min(1, side / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * k)), h: Math.max(1, Math.round(h * k)), scaled: k < 1 };
}

/** 그림 픽셀(RGBA)에 비치는 곳이 있는가(일부만 훑음) — 있으면 투명을 살린 형식으로 둔다 */
export function hasAlpha(data, step = 7) {
  for (let i = 3; i < data.length; i += 4 * step) if (data[i] < 250) return true;
  return false;
}

/** 거르기: child(번호, '_' 는 번호 없이), day, program, kind. 새것 먼저 */
export function filterArt(list, { child, day, program, kind, since } = {}) {
  return list.filter(m => (child === undefined || (child === '_' ? m.child == null : m.child === (child == null ? null : String(child))))
    && (!day || m.day === day) && (!program || m.program === program) && (!kind || m.kind === kind) && (!since || m.at > since))
    .sort((a, b) => b.at - a.at);
}

/** 상한을 넘으면 지울 번호(오래된 것부터) */
export function planTrim(list, max = ART_MAX) {
  if (list.length <= max) return [];
  return list.slice().sort((a, b) => a.at - b.at).slice(0, list.length - max).map(m => m.id);
}

/** 날짜별 개수(새 날짜 먼저) */
export function daysOf(list) {
  const n = {}; for (const m of list) n[m.day] = (n[m.day] || 0) + 1;
  return Object.keys(n).sort().reverse().map(day => ({ day, count: n[day] }));
}

/** 번호별 개수(번호 없이는 '_') */
export function kidsOf(list) {
  const n = {}; for (const m of list) { const k = m.child == null ? '_' : m.child; n[k] = (n[k] || 0) + 1; }
  return Object.keys(n).sort((a, b) => (a === '_') - (b === '_') || (+a - +b) || a.localeCompare(b)).map(child => ({ child, count: n[child] }));
}

/** 백업에 담을 것: 새것부터 크기 상한까지. bytes 를 모르면 base64 길이로 어림 */
export function pickForBackup(list, maxBytes = BACKUP_ART_BYTES) {
  const out = []; let sum = 0;
  for (const m of list.slice().sort((a, b) => b.at - a.at)) {
    const b = Math.ceil((m.bytes || 0) * 4 / 3) + 400;
    if (sum + b > maxBytes) continue;
    sum += b; out.push(m.id);
  }
  return { ids: out, bytes: sum, total: list.length };
}

/** 같은 그림을 두 번 넣지 않기 위한 짧은 지문(FNV-1a, 앞·가운데·끝 일부와 길이) */
export function shotPrint(s) {
  s = String(s || ''); const n = s.length, parts = [s.slice(0, 256), s.slice(Math.max(0, (n >> 1) - 128), (n >> 1) + 128), s.slice(-256)];
  let h = 0x811c9dc5; for (const p of parts) for (let i = 0; i < p.length; i++) { h ^= p.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return n.toString(36) + '.' + h.toString(36);
}

/** 전시 순서: 같은 번호가 잇달아 나오지 않게 섞는다(누구 것인지 안 보여도 한 아이 것만 몰리지 않게) */
export function showOrder(list, rnd = Math.random) {
  const by = new Map(); for (const m of list) { const k = m.child == null ? '_' + m.id : m.child; if (!by.has(k)) by.set(k, []); by.get(k).push(m); }
  const groups = [...by.values()].map(g => g.sort((a, b) => a.at - b.at));
  for (let i = groups.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [groups[i], groups[j]] = [groups[j], groups[i]]; }
  const out = []; let left = true;
  while (left) { left = false; for (const g of groups) if (g.length) { out.push(g.shift()); left = true; } }
  return out;
}
