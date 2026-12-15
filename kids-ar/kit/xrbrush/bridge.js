// 붓 엔진 다리 — 같은 폴더 brush.js(낙서 프로그램 realtime-draw 의 붓 엔진 원본, 2026-11-27 판,
// sha256 앞자리 c8c9ce2cdc35c738)를 **고치지 않고** 우리 공용 그림판(kit/paint.js)에서 쓰게 잇는다.
//
// 원본 엔진은 캔버스 한 장(불투명 화면)에 종이색 + 채우기 + 붓 층을 합쳐 보여 준다. 우리 그림판은 투명 칠 판 위에
// 밑그림 칸 채우기 · 선 안에만 · 스티커 · 대칭 붓이 얹혀 있어서 엔진에 그림판을 통째로 맡길 수 없다. 그래서
//   1) 엔진을 보이지 않는 캔버스로 두 개 만든다 — 그리는 중 화면용(live)과 되돌리기 뒤 다시 그리기용(replay).
//   2) 획 하나를 그릴 때마다 엔진을 비우고, 엔진의 붓 층에 우리 칠 판을 그대로 옮겨 둔 뒤 획을 보낸다
//      (유화가 밑 색을 묻혀 섞는 것까지 원본 그대로 나온다).
//   3) 다 그리면 엔진의 붓 층(= 우리 칠 판 + 새 획)을 우리 칠 판으로 돌려준다.
// 엔진 안 붓 층은 내보내 주지 않아서, 엔진을 만드는 동안 생기는 캔버스를 차례로 적어 둔다(첫째 채우기 층, 둘째 붓 층 —
// brush.js makePainter 첫 줄의 순서). tools/test_xrbrush.mjs 가 원본 지문과 이 순서를 지킨다.
import { makePainter, SIZES, MEDIA_SCALE, REF } from './brush.js';

export { SIZES as XR_SIZES, MEDIA_SCALE as XR_MEDIA_SCALE, REF as XR_REF };
export const XR_MEDIA = ['pencil', 'crayon', 'water', 'oil', 'rainbow', 'neon', 'glitter'];
/* 우리 그림판 크기 이름 → 엔진 크기 이름 */
export const SIZE_MAP = { fine: 'thin', small: 'sm', mid: 'mid', wide: 'wide', xl: 'xl' };
/* 크기 이름이 없는 예전 획({ w: 우리 픽셀 굵기 })의 엔진 크기 이름 — 예전 우리 크기 값에서 가장 가까운 것 */
const OLD_SIZES = { fine: 4, small: 9, mid: 16, wide: 28, xl: 46 };
export function sizeKeyOf(st) {
  if (st.k && SIZES[st.k]) return st.k;
  if (st.size && SIZE_MAP[st.size]) return SIZE_MAP[st.size];
  let best = 'mid', d = Infinity;
  for (const [k, v] of Object.entries(OLD_SIZES)) { const e = Math.abs(v - (st.w || 16)); if (e < d) { d = e; best = k; } }
  return SIZE_MAP[best];
}

function build(W, H, live) {
  const view = document.createElement('canvas'); view.width = W; view.height = H;
  const made = [], orig = document.createElement;
  document.createElement = function (tag, ...a) { const el = orig.call(this, tag, ...a); if (String(tag).toLowerCase() === 'canvas') made.push(el); return el; };
  let p; try { p = makePainter(view, { live }); } finally { document.createElement = orig; }
  const paintCv = made[1];
  return { p, view, paintCv, paintCtx: paintCv.getContext('2d', { willReadFrequently: true }) };
}

let cache = null;   // 같은 크기 그림판끼리 엔진 한 쌍을 함께 쓴다(한 화면에 그림판은 하나)
export function engines(W, H) {
  if (cache && cache.W === W && cache.H === H) return cache;
  cache = { W, H, live: null, replay: null };
  return cache;
}
const get = (E, kind) => E[kind] || (E[kind] = build(E.W, E.H, kind === 'live'));
/** 첫 화면이 다 뜬 뒤 엔진을 미리 만들어 둔다(앱이 켜지는 도중에 만들면 태블릿 웹뷰에서 유화가 느려졌다 — 원본 안내 5장) */
export function warm(W, H) {
  const go = () => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(() => { const E = engines(W, H); get(E, 'live'); get(E, 'replay'); }, 200)));
  if (document.readyState === 'complete') go(); else addEventListener('load', go, { once: true });
}

/* 엔진을 비우고 붓 층에 지금 그림(src)을 깐다 */
function reset(eng, src, bg) {
  eng.p.apply({ t: 'clear' });
  if (eng.p.bg() !== bg) eng.p.apply({ t: 'bg', c: bg });
  eng.paintCtx.clearRect(0, 0, eng.view.width, eng.view.height);
  if (src) eng.paintCtx.drawImage(src, 0, 0);
  eng.p.apply({ t: 'cancel' });   // 바탕을 다시 합치게(화면에 깐 그림이 보이도록)
}
const msgDown = (st, p, W, H) => ({ t: 'down', x: p.x / W, y: p.y / H, p: .5, c: st.color || '#000000', m: st.eraser ? 'eraser' : st.media,
  k: st.k, n: st.n, s: st.seed | 0 || 1, w: SIZES[st.k] / 4 });

/** 획 하나를 처음부터 끝까지 그려 엔진 붓 층(= src + 획)을 돌려준다. 되돌리기 뒤 다시 그리기·대칭 복사·자동 획에 쓴다 */
export function renderStroke(W, H, st, src, bg) {
  const eng = get(engines(W, H), 'replay');
  reset(eng, src, bg);
  const pts = st.pts;
  eng.p.apply(msgDown(st, pts[0], W, H));
  for (let i = 1; i < pts.length; i++) eng.p.apply({ t: 'move', x: pts[i].x / W, y: pts[i].y / H, p: .5 });
  eng.p.apply({ t: 'up' });
  return eng.paintCv;
}

/** 그리는 중: 손가락이 닿을 때 시작, 움직일 때 이어 가기, 뗄 때 끝(엔진 붓 층을 돌려줌) */
export function liveBegin(W, H, st, src, bg) {
  const eng = get(engines(W, H), 'live');
  reset(eng, src, bg);
  eng.p.apply(msgDown(st, st.pts[0], W, H));
  return eng;
}
export const liveMove = (eng, p, W, H) => eng.p.apply({ t: 'move', x: p.x / W, y: p.y / H, p: .5 });
export function liveEnd(eng) { eng.p.apply({ t: 'up' }); return eng.paintCv; }
export function liveCancel(eng) { eng.p.apply({ t: 'cancel' }); }
