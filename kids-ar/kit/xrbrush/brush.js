// 붓 엔진 — 실시간 드로잉판(태블릿 `/live`)과 출력 화면(`/output`)이 같이 쓴다.
//
// **XR 캔버스 태블릿 화면(`static/xr/index.html`)의 붓을 그대로 옮겼다** (2026-11-10).
// 연필 · 크레파스 · 수채화 붓 · 유화 붓 · 페더 지우개 · 채우기. 붓 크기 값(SIZES)과
// 재질 배율(MEDIA_SCALE)은 XR 의 2048 캔버스 기준 숫자를 그대로 두고, 캔버스 크기에
// 맞춰 곱한다(태블릿 1024, 출력 미러 512).
//
// **두 화면이 같은 그림을 그려야 한다.** 출력 화면은 태블릿이 보낸 메시지만 받아
// 보이지 않는 512 캔버스에 다시 그리고, 그 그림을 AI 에 보낸다. 그래서
//   - 붓마다 무늬를 만드는 난수는 획 시드(`s`)로 정한다 -- 양쪽이 같은 무늬를 낸다.
//   - 채우기는 「칸 모양」이 아니라 「누른 자리」만 보낸다. 받는 쪽이 제 캔버스에서
//     다시 칸을 찾는다(해상도가 달라 경계가 한두 픽셀 다를 수 있지만 AI 에는 같다).
//
// 예전 `paint.js` 메시지(`m` 없음: 둥근 선, `w` 는 512 기준 픽셀, 필압 `p`)도 그대로
// 받는다 -- 옛 `/` 드로잉 화면을 켜 두어도 출력 화면이 깨지지 않게.
//
// 메시지
//   {t:"down", x,y,p, c, m, k, n, s, w}   m=pencil|crayon|water|oil|rainbow|neon|glitter|eraser, k=크기 이름,
//                                          n=2048 기준 붓 굵기(확대 중이면 작아진다), s=시드
//   {t:"move", x,y,p}  {t:"up"}
//   {t:"fill", x,y,c}  {t:"undo"} {t:"redo"} {t:"clear"} {t:"bg", c}

export const REF = 2048;
export const SIZES = { thin: 4, sm: 10, mid: 18, wide: 32, xl: 56 };
export const MEDIA_SCALE = { pencil: 0.8, crayon: 1.4, water: 2.2, oil: 1.8, rainbow: 1.2, neon: 0.9, glitter: 1.4 };
// 신기한 붓(2026-11-24, 그림판 앱): 무지개 · 네온 · 반짝이
/* 무지개 붓 색(hsl 색상각)을 /live 팔레트의 가까운 색으로 -- 서버가 획 색으로 조각을 나누고 색 이름을 붙이므로 */
const rainBand = h => { h = ((h % 360) + 360) % 360;
  return h < 15 || h >= 340 ? "#e53935" : h < 42 ? "#fb8c00" : h < 80 ? "#fdd835" : h < 170 ? "#43a047"
    : h < 245 ? "#1e88e5" : h < 300 ? "#8e24aa" : "#ec407a"; };
const RAIN_LEN = .4;        // 무지개 한 바퀴(빨강에서 다시 빨강)가 되는 길이, 그림 폭 대비
// 네온: 옅은 겹을 촘촘히 쌓아 가운데부터 바깥까지 진하기가 끊김 없이 줄게 한다(겹 경계 띠가 안 보이게).
// 반지름 r 은 붓 폭 대비(0.5 = 붓 폭의 가장자리).
const NEON_GLOW = .45;      // 붓 폭 가장자리쯤의 빛 진하기
const NEON_REACH = 2.1;     // 빛이 닿는 거리(반지름). 처음 판은 1.8 에서 뚝 끊겼다
const NEON_CORE = .36;      // 고른 색이 꽉 찬 폭(반지름). 여기서 바깥으로 부드럽게 빛에 섞인다
const NEON_SOFT = .14;      // 고른 색 가장자리가 풀리는 너비. 2026-11-27 전에는 r = .5 에서 진하기 1 → .45 로 뚝 끊겨 선이 딱딱해 보였다
const NEON_WHITE = .06;     // 가운데 흰 심이 꽉 찬 폭(반지름). 바깥으로 NEON_WHITE_SOFT 너비에 걸쳐 고른 색으로 풀린다(전에는 .19 에서 뚝 끊겨 흰 줄과 색 줄 두 줄로 보였다)
const NEON_WHITE_SOFT = .16;
/* 반지름 목록 rs(바깥 → 안)마다 겹쳐 쌓은 진하기가 O(r) 가 되도록 각 겹 [폭, 진하기] 를 푼다 */
const neonLayers = (rs, O) => {
  const out = []; let prev = 0;
  for (const r of rs) {
    const o = Math.max(prev, Math.min(1, O(r)));
    out.push([r * 2, prev >= 1 ? 0 : 1 - (1 - o) / (1 - prev)]);
    prev = o;
  }
  return out;
};
const neonR = (a, b, n) => Array.from({ length: n }, (_, k) => a - (a - b) * k / (n - 1));
const NEON_HALO = (() => {  // 고른 색: 꽉 찬 심 + 바깥 빛을 한 곡선으로
  const sd = (NEON_REACH - .5) / 2.4;
  const glow = r => NEON_GLOW * (r <= .5 ? 1 : Math.exp(-(((r - .5) / sd) ** 2)));
  const core = r => r <= NEON_CORE ? 1 : Math.exp(-(((r - NEON_CORE) / NEON_SOFT) ** 2));
  return neonLayers([...neonR(NEON_REACH, .66, 14), ...neonR(.6, NEON_CORE, 6)], r => 1 - (1 - core(r)) * (1 - glow(r)));
})();
const NEON_HOT = neonLayers(neonR(NEON_WHITE + NEON_WHITE_SOFT * 2.2, NEON_WHITE, 8),   // 흰 심: 가운데 .9 에서 바깥으로 풀린다
  r => .9 * Math.exp(-(((r - NEON_WHITE) / NEON_WHITE_SOFT) ** 2)));
const GLIT_STAR = .5;       // 반짝이 별빛이 생기는 정도(0~1)
const GLIT_DARK = .1;       // 반짝이 조각 중 어두운 조각 비율. 처음 판은 .3(어둡기도 -.28~-.48 로 진했다)
export const ERASER_MULT = 2.5;
// 유화 붓 조절값
const OIL_SHADOW = .4;      // 가장자리 그늘 진하기(1 = 처음 판)
const OIL_PICK = .055;      // 밑 색이 붓에 묻는 정도(한 걸음마다)
const OIL_LIGHT_EASE = .8;  // 밝은 색에서 어두운 줄·그늘을 줄이는 정도(0 = 안 줄임, 흰색이면 1 - 이 값 배)
const OIL_RELOAD = .22;     // 붓이 제 색으로 돌아오는 정도 -- 겹친 자리에서 밑 색이 약 16% 섞인다
// 긴 획을 토막 내 그리는 크기(촘촘히 다시 찍은 점 개수). 그리는 동안 끝난 토막은 한 번만 그려 둔다.
const OIL_CH = 40, OIL_M = 8, WAT_CH = 60, WAT_LAG = 5;   // 유화 토막 16 으로 줄이면 조금 빠르지만 토막 이음매(세로 줄)가 자주 보여 40 그대로(2026-11-24)
// 수채화 붓 조절값
const WAT_EDGE = .05;       // 양옆 젖은 테(가장자리에 고인 진한 색) 진하기. 처음 판은 .46 -- 0 이면 테 없음
const WAT_BEAD = .06;       // 붓을 뗀 자리에 고인 물감 진하기. 처음 판은 .16
/* 물감처럼 섞기: 채널마다 곱 평균(파랑+노랑이 회색이 아니라 풀색 쪽으로 간다)과 그냥 평균을 섞어 쓴다.
 * 곱 평균만 쓰면 검정처럼 어두운 색이 조금만 묻어도 확 어두워진다. */
function gmix(a, b, t) {
  const m = i => .6 * (a[i] + (b[i] - a[i]) * t)
               + .4 * Math.exp((1 - t) * Math.log(Math.max(a[i], 6)) + t * Math.log(Math.max(b[i], 6)));
  return [m(0), m(1), m(2)];
}
/* 상태를 밖에 둔 난수 -- 그리는 중에 「여기까지 그렸다」를 적어 두고 이어 그리려고. */
function nextRnd(st) {
  const a = st.a = (st.a + 0x6D2B79F5) | 0;
  let t = Math.imul(a ^ a >>> 15, 1 | a);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}

export function mulberry32(a) {
  return function () {
    a |= 0; a = a + 0x6D2B79F5 | 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

function hexToRgb(h) {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function rgbToHex(r, g, b) {
  return "#" + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
}
function shade(hex, f) {                       // f>0 밝게, f<0 어둡게
  const [r, g, b] = hexToRgb(hex);
  const t = f > 0 ? 255 : 0, a = Math.abs(f);
  return rgbToHex(r + (t - r) * a, g + (t - g) * a, b + (t - b) * a);
}

function mk(w, h) {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  return c;
}
const CV_OPTS = { willReadFrequently: true };    // 색을 읽는 그림 · 붓끝 무늬 조각(CPU)
// 그리기만 하는 그림은 아무것도 정하지 않는다(Chrome 이 GPU 에 둔다). `willReadFrequently: false` 로 못 박으면
// 이 태블릿 WebView 에서는 오히려 유화 한 프레임이 8.6ms → 45ms 로 느려졌다(2026-11-24 잼).
const GPU_OPTS = {};

function eachStep(pts, step, fn) {
  if (pts.length === 1) { fn(pts[0].x, pts[0].y, 0); return; }
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    let t = acc;
    while (t < d) { const r = t / d; fn(a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r, ang); t += step; }
    acc = t - d;
  }
}
/* eachStep 과 같지만 앞 토막에서 남은 거리(acc)를 받아 이어 가고, 다 걸은 뒤 남은 거리를 돌려준다. */
function eachStepAcc(pts, step, acc, fn) {
  if (pts.length === 1) { fn(pts[0].x, pts[0].y, 0); return acc; }
  let a = acc;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i - 1], q = pts[i], d = Math.hypot(q.x - p.x, q.y - p.y), ang = Math.atan2(q.y - p.y, q.x - p.x);
    let t = a;
    while (t < d) { const r = t / d; fn(p.x + (q.x - p.x) * r, p.y + (q.y - p.y) * r, ang); t += step; }
    a = t - d;
  }
  return a;
}
function strokePath(ctx, pts, width, color, cap = "round") {
  if (color) ctx.strokeStyle = color;
  ctx.lineWidth = width; ctx.lineCap = cap; ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  if (pts.length === 1) ctx.lineTo(pts[0].x + .01, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  if (pts.length > 1) { const l = pts[pts.length - 1]; ctx.lineTo(l.x, l.y); }
  ctx.stroke();
}
function offsetPath(pts, off) {
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
    out.push({ x: pts[i].x - dy / L * off, y: pts[i].y + dx / L * off });
  }
  return out;
}
function makeGrainTiles(rnd, dia, count, drawDot) {
  const tiles = [];
  for (let v = 0; v < 3; v++) {
    const cv = mk(Math.ceil(dia * 1.15), Math.ceil(dia * 1.15));
    const c = cv.getContext("2d", CV_OPTS);
    const cx = cv.width / 2, cy = cv.height / 2, R = dia / 2;
    for (let i = 0; i < count; i++) {
      const rr = Math.sqrt(rnd()) * R, a = rnd() * 6.2832;
      drawDot(c, cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, rr / R);
    }
    tiles.push(cv);
  }
  return tiles;
}
const _eraserTips = {};
function eraserTip(w) {
  const key = Math.round(w * 2);
  if (_eraserTips[key]) return _eraserTips[key];
  const R = Math.max(w * .55, 2);
  const cv = mk(Math.ceil(R * 2), Math.ceil(R * 2));
  const c = cv.getContext("2d", CV_OPTS);
  const g = c.createRadialGradient(R, R, R * .45, R, R, R);
  g.addColorStop(0, "rgba(0,0,0,1)");
  g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.beginPath(); c.arc(R, R, R, 0, 7); c.fill();
  return (_eraserTips[key] = cv);
}
function waterTip(color, w, rnd) {
  const R = Math.max(w * .55, 2);
  const cv = mk(Math.ceil(R * 2), Math.ceil(R * 2));
  const c = cv.getContext("2d", CV_OPTS);
  const [r, g, b] = hexToRgb(color);
  const paint = (cx, cy, rad, a0) => {
    const grad = c.createRadialGradient(cx, cy, 0, cx, cy, rad);
    grad.addColorStop(0, `rgba(${r},${g},${b},${a0})`);
    grad.addColorStop(.65, `rgba(${r},${g},${b},${a0 * .6})`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    c.fillStyle = grad; c.beginPath(); c.arc(cx, cy, rad, 0, 7); c.fill();
  };
  if (w <= 16 || !rnd) { paint(R, R, R, .9); return cv; }
  paint(R, R, R * .96, .38);
  const strands = Math.max(4, Math.round(w / 5));
  for (let i = 0; i < strands; i++) {
    const ang = (i / strands) * 6.2832 + rnd() * 1.1;
    const dist = (.12 + .5 * rnd()) * R;
    const rad = R * (.30 + .30 * rnd());
    paint(R + Math.cos(ang) * dist, R + Math.sin(ang) * dist, rad, .5 + rnd() * .25);
  }
  return cv;
}

/* ---------- 수채화 붓 · 유화 붓 공용 (2026-11-10 고도화) ----------
 * 획 중심선을 곡선으로 다듬어 촘촘히 다시 찍는다. 점마다
 *   s = 처음부터 온 거리(px), nx·ny = 옆 방향, v = 빠르기(0 느림 ~ 1 빠름), p = 필압, f = 굵기 배율.
 * 빠르기는 받은 점 사이 간격으로 잰다(시간을 안 보내도 두 화면이 같은 값을 얻는다).
 * 획이 자라도 앞쪽 점의 s 는 그대로다 -- s 로 정한 무늬(붓털 줄, 가장자리 흔들림)가 그리는 동안 안 떨린다. */
function makePath(K, step) {
  return { K, step, n: 0, out: [], sp: [], sv: 0, stable: 0, s: 0, lx: 0, ly: 0, a: null, next: 1, started: false, dirty: 0 };
}
/* 점이 늘어난 만큼만 이어 만든다. `pb.stable` 앞의 점은 다시는 안 바뀐다(마지막 받은 점 근처만 다시 만든다).
 * `pb.dirty` = 이번에 새로 만들었거나 고친 첫 점. */
function extendPath(pb, pts) {
  const n = pts.length, out = pb.out, sp = pb.sp, step = pb.step;
  if (n === pb.n) { pb.dirty = out.length; return out; }
  for (let i = sp.length; i < n; i++) {
    const dd = i ? Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) / pb.K : 0;
    const v = Math.min(1, Math.max(0, (dd - 8) / 48));
    pb.sv = i ? pb.sv * .7 + v * .3 : 0;
    sp.push(pb.sv);
  }
  const P = i => pts[i].p ?? .5;
  const from = Math.max(0, pb.stable - 2);
  out.length = pb.stable;
  let s = pb.s, lx = pb.lx, ly = pb.ly;
  const push = (x, y, v, p) => {
    if (out.length) s += Math.hypot(x - lx, y - ly);
    lx = x; ly = y;
    out.push({ x, y, s, v, p, nx: 0, ny: 1, f: 1, h: 0, o: 0, turn: false });
  };
  const mark = () => { pb.stable = out.length; pb.s = s; pb.lx = lx; pb.ly = ly; };
  const line = (ax, ay, av, ap, bx, by, bv, bp) => {
    const m = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / step));
    for (let k = 1; k <= m; k++) { const t = k / m; push(ax + (bx - ax) * t, ay + (by - ay) * t, av + (bv - av) * t, ap + (bp - ap) * t); }
  };
  const mid = i => ({ x: (pts[i].x + pts[i + 1].x) / 2, y: (pts[i].y + pts[i + 1].y) / 2, v: (sp[i] + sp[i + 1]) / 2, p: (P(i) + P(i + 1)) / 2 });
  if (!out.length) { push(pts[0].x, pts[0].y, sp[0], P(0)); mark(); }
  if (n === 2) line(pts[0].x, pts[0].y, sp[0], P(0), pts[1].x, pts[1].y, sp[1], P(1));
  else if (n > 2) {
    if (!pb.started) {
      const a = pb.a = mid(0);
      line(pts[0].x, pts[0].y, sp[0], P(0), a.x, a.y, a.v, a.p);
      pb.started = true; pb.next = 1; mark();
    }
    for (let i = pb.next; i < n - 1; i++) {
      const a = pb.a, c = pts[i], b = mid(i);
      const m = Math.max(1, Math.ceil((Math.hypot(c.x - a.x, c.y - a.y) + Math.hypot(b.x - c.x, b.y - c.y)) / step));
      for (let k = 1; k <= m; k++) {
        const t = k / m, u = 1 - t;
        push(u * u * a.x + 2 * u * t * c.x + t * t * b.x, u * u * a.y + 2 * u * t * c.y + t * t * b.y,
             a.v + (b.v - a.v) * t, a.p + (b.p - a.p) * t);
      }
      pb.a = b; mark();
    }
    pb.next = n - 1;
    const a = pb.a, l = pts[n - 1];
    line(a.x, a.y, a.v, a.p, l.x, l.y, sp[n - 1], P(n - 1));
  }
  let px = 0, py = 1;
  if (from > 0) { px = out[from - 1].nx; py = out[from - 1].ny; }
  for (let i = from; i < out.length; i++) {
    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)];
    const dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy);
    if (L > 1e-6) { px = -dy / L; py = dx / L; }
    out[i].nx = px; out[i].ny = py;
  }
  // 되돌아 꺾인 자리(지그재그 끝): 띠가 뾰족해지므로 그리는 쪽이 둥글게 덮는다.
  for (let i = Math.max(1, from); i < out.length - 1; i++) {
    const a = out[i - 1], b = out[i], c = out[i + 1];
    const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - b.x, vy = c.y - b.y;
    b.turn = ux * vx + uy * vy < .2 * Math.hypot(ux, uy) * Math.hypot(vx, vy);
  }
  pb.n = n; pb.dirty = from;
  return out;
}
/* s 가 처음으로 sA 이상이 되는 점(없으면 마지막 점). */
function firstIdx(d, sA) {
  let lo = 0, hi = d.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (d[m].s < sA) lo = m + 1; else hi = m; }
  return lo;
}
const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
function hash1(i, seed) {
  let t = Math.imul((i | 0) ^ seed, 0x9E3779B1);
  t ^= t >>> 15; t = Math.imul(t, 0x85EBCA6B); t ^= t >>> 13;
  return (t >>> 0) / 4294967296;
}
function noise1(x, seed) {                     // 0~1, 부드럽게 이어지는 1차원 잡음
  const i = Math.floor(x), u = ease(x - i);
  return hash1(i, seed) * (1 - u) + hash1(i + 1, seed) * u;
}
/* s 가 [sA, sB] 안인 점 구간. 없으면 null. */
function rangeS(d, sA, sB) {
  let lo = 0, hi = d.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (d[m].s < sA) lo = m + 1; else hi = m; }
  const i0 = lo;
  lo = 0; hi = d.length - 1;
  while (lo < hi) { const m = (lo + hi + 1) >> 1; if (d[m].s > sB) hi = m - 1; else lo = m; }
  return (d[i0].s < sA - 1e-6 || lo < i0) ? null : [i0, lo];
}
/* 띠(굵기가 점마다 다른 획)를 한 번에 채운다. half(i) = 반 폭, shift(i) = 중심이 옆으로 비킨 거리. */
function ribbon(ctx, d, half, i0 = 0, i1 = d.length - 1, round = true, shift = null) {
  const sh = shift || (() => 0);
  const caps = round === true ? 3 : (round || 0);
  ctx.beginPath();
  for (let i = i0; i <= i1; i++) { const q = d[i], r = sh(i) + half(i); ctx.lineTo(q.x + q.nx * r, q.y + q.ny * r); }
  if (caps & 2) {
    const q = d[i1], a = Math.atan2(q.ny, q.nx), o = sh(i1);
    ctx.arc(q.x + q.nx * o, q.y + q.ny * o, Math.max(half(i1), .01), a, a - Math.PI, true);
  }
  for (let i = i1; i >= i0; i--) { const q = d[i], r = sh(i) - half(i); ctx.lineTo(q.x + q.nx * r, q.y + q.ny * r); }
  if (caps & 1) {
    const q = d[i0], a = Math.atan2(q.ny, q.nx), o = sh(i0);
    ctx.arc(q.x + q.nx * o, q.y + q.ny * o, Math.max(half(i0), .01), a + Math.PI, a, true);
  }
  ctx.closePath(); ctx.fill();
}
/* 중심선에서 off(i) 만큼 비킨 가는 줄(붓털 한 가닥). */
function hairLine(ctx, d, off, i0, i1) {
  ctx.beginPath();
  for (let i = i0; i <= i1; i++) { const q = d[i], r = off(i); ctx.lineTo(q.x + q.nx * r, q.y + q.ny * r); }
  if (i0 === i1) { const q = d[i0], r = off(i0); ctx.lineTo(q.x + q.nx * r + .01, q.y + q.ny * r); }
  ctx.stroke();
}
/* 일정한 간격으로 걸으며 fn(x, y, 앞 점, 뒤 점, 사이 비율). */
function walk(d, step, fn) {
  if (d.length === 1) { fn(d[0].x, d[0].y, d[0], d[0], 0); return; }
  let acc = 0;
  for (let i = 1; i < d.length; i++) {
    const a = d[i - 1], b = d[i], L = b.s - a.s;
    if (L <= 0) continue;
    let t = acc;
    while (t < L) { const r = t / L; fn(a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r, a, b, r); t += step; }
    acc = t - L;
  }
}
/* 종이 결(수채 물감이 덜 앉는 볼록한 자리)과 캔버스 올(유화) -- 시드를 박아 두어 어느 화면이든 같은 무늬.
 * 1024 캔버스 기준 픽셀로 만들고, 캔버스 크기에 맞춰 늘이거나 줄여 깐다. */
let _paper = null, _weave = null;
function paperTile() {
  if (_paper) return _paper;
  const N = 128, cv = mk(N, N), c = cv.getContext("2d"), img = c.createImageData(N, N);
  const rnd = mulberry32(20261110);
  const lat = n => Array.from({ length: n * n }, () => rnd());
  const g1 = lat(32), g2 = lat(8);
  const vn = (g, n, x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), u = ease(x - xi), v = ease(y - yi);
    const at = (a, b) => g[((b % n + n) % n) * n + ((a % n + n) % n)];
    return (at(xi, yi) * (1 - u) + at(xi + 1, yi) * u) * (1 - v) + (at(xi, yi + 1) * (1 - u) + at(xi + 1, yi + 1) * u) * v;
  };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const n = .22 * vn(g2, 8, x / 16, y / 16) + .43 * vn(g1, 32, x / 4, y / 4) + .35 * rnd();
    img.data[(y * N + x) * 4 + 3] = Math.round(255 * Math.min(1, Math.max(0, (n - .53) / .2)));
  }
  c.putImageData(img, 0, 0);
  return (_paper = cv);
}
function weaveTile() {
  if (_weave) return _weave;
  const N = 60, P = 6, cv = mk(N, N), c = cv.getContext("2d"), img = c.createImageData(N, N);
  const rnd = mulberry32(20261111);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const h = Math.cos(6.2832 * x / P) * Math.cos(6.2832 * y / P) * .5 + (rnd() - .5) * .8;
    const j = (y * N + x) * 4, t = h > 0 ? 255 : 0;
    img.data[j] = t; img.data[j + 1] = t; img.data[j + 2] = t;
    img.data[j + 3] = Math.round(Math.min(1, Math.abs(h)) * 15);
  }
  c.putImageData(img, 0, 0);
  return (_weave = cv);
}
/* 유화 붓털: 가닥마다 자리 · 굵기 · 밝기 · 물감 묻은 정도를 획 시드로 정한다. */
function oilBristles(seed, wRef, color) {
  const rb = mulberry32((seed ^ 0x2F6E2B1) | 0);
  const N = Math.min(18, Math.max(4, Math.round(wRef / 6.5)));
  const out = [];
  for (let j = 0; j < N; j++) {
    const u = ((j + .5) / N - .5) * .92 + (rb() - .5) * .5 / N;
    const tone = -u * .22 + (rb() - .5) * .42;
    out.push({
      u, bw: (1 + rb() * .5) / N, a0: rb() * .32, a1: rb() * .32,
      tone, alpha: .55 + rb() * .30, ridge: rb() < .55,
      seed: (seed + (j + 1) * 7919) | 0,
    });
  }
  return out;
}

/* 512 기준으로 본 실제 선 폭 -- 서버에 보내는 획 목록(`snapshot`)에 쓴다. */
export function widthAt512(st) {
  if (st.m === "round") return st.w;
  const k = 512 / REF;
  if (st.m === "pencil") {
    const mid = SIZES.mid * MEDIA_SCALE.pencil;
    if (st.k === "wide") return mid * 1.5 * k;
    if (st.k === "xl") return mid * 2.5 * k;
    return Math.max(st.n * MEDIA_SCALE.pencil, 1.6) * k;
  }
  return st.n * (MEDIA_SCALE[st.m] || 1) * k;
}

export function makePainter(canvas, opts = {}) {
  const W = canvas.width, H = canvas.height, K = W / REF;
  const live = !!opts.live;
  const view = canvas.getContext("2d", { alpha: false });
  const fillCv = mk(W, H), paintCv = mk(W, H), tmpCv = mk(W, H);
  const fillCtx = fillCv.getContext("2d", CV_OPTS);
  const paintCtx = paintCv.getContext("2d", CV_OPTS);
  const tmpCtx = tmpCv.getContext("2d", CV_OPTS);
  // 수채·유화 작업 그림 넷: `strokeCv`(토막 하나) · `edgeCv`(테·붓털 줄·그늘) · `liveCv`(이미 끝난 토막을 모아 둔 층) ·
  // `tailCv`(붓끝 쪽 마지막 토막, 수채는 화면에 보일 완성 그림). 그리는 동안 한 프레임에 하는 일이 획 길이와 상관없게 된다.
  // **GPU 판과 CPU 판을 따로 둔다**(2026-11-24): 그리는 중에는 GPU 판, 되돌리기 뒤 다시 그릴 때(CPU 붓 층에 바로
  // 그린다)는 CPU 판(`onCpu`). GPU 판을 CPU 층으로 읽어 오는 일이 쌓이면 Chrome 이 그 GPU 판을 몰래 CPU 로 옮겨,
  // 그 뒤로 유화 붓이 프레임마다 느려졌다(태블릿에서 초당 35~45장).
  const kit = cpu => {
    const o = cpu ? CV_OPTS : GPU_OPTS, k = {};
    for (const n of ["stroke", "live", "edge", "tail"]) { k[n + "Cv"] = mk(W, H); k[n + "Ctx"] = k[n + "Cv"].getContext("2d", o); }
    return k;
  };
  let gpuKit = kit(false);
  let cpuKit = null, onCpuNow = false;
  let { strokeCv, strokeCtx, liveCv, liveCtx, edgeCv, edgeCtx, tailCv, tailCtx } = gpuKit;
  const useKit = k => ({ strokeCv, strokeCtx, liveCv, liveCtx, edgeCv, edgeCtx, tailCv, tailCtx } = k);
  function onCpu(fn) {
    if (onCpuNow) return fn();
    cpuKit = cpuKit || kit(true);
    useKit(cpuKit); onCpuNow = true;
    try { return fn(); } finally { useKit(gpuKit); onCpuNow = false; }
  }
  /* GPU 그림의 한 자리를 CPU 붓 층에 옮긴다. 작업 그림을 바로 읽지 않고 매번 새로 만든 그림을 거친다
   * -- 읽히는 쪽은 매번 새 그림이라 Chrome 이 작업 그림을 CPU 로 옮기지 않는다. */
  function toPaint(src, b, alpha = 1) {
    if (!b) return;
    const x = mk(b.w, b.h);
    x.getContext("2d").drawImage(src, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
    paintCtx.save(); paintCtx.globalAlpha = alpha; paintCtx.globalCompositeOperation = "source-over";
    paintCtx.drawImage(x, b.x, b.y);
    paintCtx.restore();
  }
  const mkPattern = tile => {
    const p = strokeCtx.createPattern(tile, "repeat");
    try { p.setTransform(new DOMMatrix().scale(W / 1024)); } catch (_) {}
    return p;
  };
  const paperPat = mkPattern(paperTile()), weavePat = mkPattern(weaveTile());

  let ops = [], redoStack = [], cur = null, bg = "#ffffff";
  let raf = 0;

  /* ---------- 되돌리기를 빠르게 (2026-11-24) ----------
   * 예전에는 되돌릴 때마다 첫 획부터 다 다시 그렸다. 유화 아주 넓은 붓 25획이면 한 번에 2.5초(태블릿) --
   * 연달아 누르면 그만큼 쌓여 화면이 멈춘 것처럼 됐다. 그래서
   *   1) 무거운 획 몇 개마다 그림 상태를 찍어 두고(쉼표), 되돌릴 때는 가장 가까운 쉼표부터만 다시 그린다.
   *   2) 되돌리기를 빠르게 여러 번 누르면 다시 그리기는 다음 프레임에 한 번만 한다. */
  const CK_MAX = 10;         // 쉼표 최대 개수(하나에 그림 두 장 -- 1024 그림이면 약 7.6MB, 열 개면 약 76MB)
  const CK_WEIGHT = 1.5;     // 쉼표 사이 무게: 유화·수채 획 1(+ 점 120개마다 1), 채우기 .6, 반짝이 .4, 나머지 .15
  const opWeight = op => op.t === "fill" ? .6
    : (op.m === "oil" || op.m === "water") ? 1 + op.pts.length / 120 : op.m === "glitter" ? .4 : .15;
  let cks = [], spare = [], ckW = 0, pend = 0;
  function saveCk(i) {
    const ck = spare.pop() || { f: mk(W, H), p: mk(W, H) };
    const f = ck.f.getContext("2d", CV_OPTS), p = ck.p.getContext("2d", CV_OPTS);
    f.clearRect(0, 0, W, H); f.drawImage(fillCv, 0, 0);
    p.clearRect(0, 0, W, H); p.drawImage(paintCv, 0, 0);
    ck.i = i; cks.push(ck); ckW = 0;
    if (cks.length > CK_MAX) {
      // 처음과 마지막은 두고, 「이웃 간격 ÷ 지금부터 떨어진 획 수」가 가장 작은 것을 뺀다
      // -- 최근 쉼표는 촘촘히, 오래된 쉼표일수록 듬성듬성 남는다(최근 획 되돌리기가 늘 빠르게). 나이는 제곱근으로 -- 그대로 나누면
      //    되돌릴 수 있는 끝(바닥) 근처 간격이 60획 넘게 벌어져 유화 되돌리기 한 번이 1초 가까이 걸렸다
      let best = 1, gap = Infinity;
      for (let j = 1; j < cks.length - 1; j++) {
        const g = (cks[j + 1].i - cks[j - 1].i) / Math.sqrt(i - cks[j].i + 1);
        if (g < gap) { gap = g; best = j; }
      }
      spare.push(cks.splice(best, 1)[0]);
    }
  }
  function noteOp(op) { ckW += opWeight(op); if (ckW >= CK_WEIGHT) { saveCk(ops.length); bake(); } }
  /* 바닥(굳힌 그림)은 지우지 않는다 -- 배경색이 바뀌어 처음부터 다시 그릴 때도 바닥부터 */
  function dropCks() {
    const floor = baked.n && cks[0] && cks[0].i === 0 ? cks.shift() : null;
    spare.push(...cks); cks = floor ? [floor] : []; ckW = 0;
  }

  /* ---------- 되돌리기는 최근 HIST_MAX 번까지 (2026-11-24) ----------
   * 획이 한없이 쌓이면 쉼표 사이가 벌어져, 오래 그린 그림(태블릿 유화 500획)에서 되돌리기 한 번이 3초 넘게 멈췄다.
   * 그보다 오래된 획은 쉼표 한 장(바닥, i = 0)에 굳힌다. 굳힌 획은 화면에 그대로 남고 되돌릴 수만 없다.
   * 서버에 보낼 획 목록(snapshot)·획 수(strokeCount)에는 계속 들어간다 -- 그림 조각(_cache)과 채우기 칸(_mask)만 버린다. */
  const HIST_MAX = 100;
  const baked = { list: [], n: 0, strokes: 0 };
  function bake() {
    let j = -1;
    for (let q = 0; q < cks.length; q++) if (cks[q].i > 0 && ops.length - cks[q].i >= HIST_MAX) j = q;
    if (j < 0) return;
    const n = cks[j].i;
    for (const op of ops.slice(0, n)) {
      if (op.t === "fill") { baked.list.push({ t: "fill", c: op.c, segs: fillSegs(op) }); baked.strokes++; }
      else if (op.m !== "eraser") { delete op._cache; baked.list.push(op); baked.strokes++; }
    }
    baked.n += n;
    ops = ops.slice(n);
    spare.push(...cks.splice(0, j));
    for (const ck of cks) ck.i -= n;
  }
  /* 가장 가까운 쉼표에서 지금 획 목록까지 다시 그린다 */
  function rebuild() {
    if (pend) { cancelAnimationFrame(pend); pend = 0; }
    while (cks.length && cks[cks.length - 1].i > ops.length) spare.push(cks.pop());
    const ck = cks[cks.length - 1];
    fillCtx.clearRect(0, 0, W, H); paintCtx.clearRect(0, 0, W, H);
    baseDirty = true;
    let from = 0;
    if (ck) { fillCtx.drawImage(ck.f, 0, 0); paintCtx.drawImage(ck.p, 0, 0); from = ck.i; }
    ckW = 0;
    for (let i = from; i < ops.length; i++) {
      commit(ops[i]);
      ckW += opWeight(ops[i]);
      if (ckW >= CK_WEIGHT) saveCk(i + 1);
    }
    compose();
  }
  const settle = () => { if (pend) rebuild(); };

  /* 획을 따로 그릴 자리(획을 감싼 네모)를 비운다. 캔버스 전체를 매번 지우고 옮기지 않으려고. */
  function scratchBox(pts, pad) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    x0 = Math.max(0, Math.floor(x0 - pad)); y0 = Math.max(0, Math.floor(y0 - pad));
    x1 = Math.min(W, Math.ceil(x1 + pad)); y1 = Math.min(H, Math.ceil(y1 + pad));
    if (x1 <= x0 || y1 <= y0) return null;
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  /* 이 자리에 이미 칠해진 색(채우기 위에 붓 층). 획 폭 안 세 곳을 읽어 평균한다. 없으면 null. */
  /* 그리는 중(실시간)에는 붓을 댈 때 그림 전체를 한 번 읽어 두고 거기서 읽는다(`underSnap`).
   * 프레임마다 작은 조각을 수십 번 읽으면, 같은 그림을 화면에 올리는 일과 부딪혀 태블릿에서 유화 붓이
   * 초당 20장까지 떨어졌다(2026-11-24). 다시 그릴 때(되돌리기)는 예전처럼 조각만 읽는다 -- 결과는 같다. */
  let underSnap = null;
  function under(q, side, r) {
    let R = 0, G = 0, B = 0, A = 0, n = 0;
    for (const t of [-1, 0, 1]) {
      const x = Math.round(q.x + q.nx * side * t - r / 2), y = Math.round(q.y + q.ny * side * t - r / 2);
      if (underSnap) {
        const SP = underSnap.P, SF = underSnap.F;
        for (let yy = y; yy < y + r; yy++) for (let xx = x; xx < x + r; xx++) {
          n++;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;      // 그림 밖은 빈 칸(getImageData 와 같다)
          const i = (yy * W + xx) * 4, ap = SP[i + 3] / 255, af = SF[i + 3] / 255 * (1 - ap);
          R += SP[i] * ap + SF[i] * af; G += SP[i + 1] * ap + SF[i + 1] * af; B += SP[i + 2] * ap + SF[i + 2] * af;
          A += ap + af;
        }
        continue;
      }
      const P = paintCtx.getImageData(x, y, r, r).data, F = fillCtx.getImageData(x, y, r, r).data;
      for (let i = 0; i < P.length; i += 4) {
        const ap = P[i + 3] / 255, af = F[i + 3] / 255 * (1 - ap);
        R += P[i] * ap + F[i] * af; G += P[i + 1] * ap + F[i + 1] * af; B += P[i + 2] * ap + F[i + 2] * af;
        A += ap + af; n++;
      }
    }
    if (A / n < .15) return null;
    return [R / A, G / A, B / A, A / n];
  }
  function pathOf(st, pts, step, prop) {
    const c = st._cache || (st._cache = {});
    const pb = c.pb || (c.pb = makePath(K, step));
    const d = extendPath(pb, pts);
    for (let i = pb.dirty; i < d.length; i++) prop(d[i]);
    return d;
  }
  const clampBox = (x0, y0, x1, y1) => {
    x0 = Math.max(0, Math.floor(x0)); y0 = Math.max(0, Math.floor(y0));
    x1 = Math.min(W, Math.ceil(x1)); y1 = Math.min(H, Math.ceil(y1));
    return (x1 <= x0 || y1 <= y0) ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };
  function boxOf(d, i0, i1, pad) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = i0; i <= i1; i++) { const p = d[i]; if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    return clampBox(x0 - pad, y0 - pad, x1 + pad, y1 + pad);
  }
  const joinBox = (a, b) => !a ? b : !b ? a
    : clampBox(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x + a.w, b.x + b.w), Math.max(a.y + a.h, b.y + b.h));
  /* 획 전체를 감싼 네모 -- 받은 점이 늘어난 만큼만 넓힌다. */
  function strokeBox(st, pts, pad) {
    const c = st._cache, b = c.bb || (c.bb = { n: 0, x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity });
    for (let i = b.n; i < pts.length; i++) { const p = pts[i]; if (p.x < b.x0) b.x0 = p.x; if (p.x > b.x1) b.x1 = p.x; if (p.y < b.y0) b.y0 = p.y; if (p.y > b.y1) b.y1 = p.y; }
    b.n = pts.length;
    return clampBox(b.x0 - pad, b.y0 - pad, b.x1 + pad, b.y1 + pad);
  }
  const blit = (C, cv, b) => C.drawImage(cv, b.x, b.y, b.w, b.h, b.x, b.y, b.w, b.h);

  /* ================= 수채화 붓 =================
   * 한 획 안은 고르게, 획이 겹친 곳만 진하게 -- 획을 따로 그린 뒤 .7 로 얹는다.
   * 물 번짐 가장자리(흔들리는 윤곽) · 가장자리에 고인 안료(젖은 테) · 종이 결에 안 앉은 자리(과립) ·
   * 빠르게 그으면 가늘고 옅게 · 붓을 뗀 자리에 고인 물감.
   * 붓 자국은 앞에서부터 차례로 찍기만 하므로 `liveCv` 에 이어 찍어 나간다(지난 자국을 다시 안 찍는다). */
  function waterSetup(st, pts) {
    const wRef = st.n * MEDIA_SCALE.water, w = wRef * K, seed = st.s | 0, c = st._cache || (st._cache = {});
    const d = pathOf(st, pts, Math.max(w * .2, 1), q => {
      q.f = (1 - .25 * q.v) * (.6 + .8 * q.p) * (.55 + .45 * ease(q.s / (w * 1.2)))
          * (1 + (noise1(q.s / (w * 1.1), seed + 77) - .5) * .18);
      q.o = (noise1(q.s / (w * 1.6), seed) - .5) * w * .14;      // 중심이 옆으로 흔들린 거리
      q.h = w * .44 * q.f;                                       // 물감이 찬 반 폭
    });
    // 붓끝 무늬(가닥)는 2048 기준 굵기로 만들고 줄여 찍는다 -- 해상도가 달라도 같은 무늬.
    const tip = c.wt || (c.wt = waterTip(st.c, wRef, mulberry32((seed ^ 0x5BD1E995) | 0)));
    return { wRef, w, d, seed, tip, D: tip.width * K, last: d.length - 1, c: st.c, pad: w * .9 + 4 };
  }
  const waterState = seed => ({ i: 0, acc: 0, kacc: 0, ri: 0, rs: { a: (seed ^ 0x1B873593) | 0 }, rk: { a: (seed ^ 0x52DCE729) | 0 } });
  const cloneWs = t => ({ ...t, rs: { a: t.rs.a }, rk: { a: t.rk.a } });
  /* 붓 자국을 `ws.i` 다음부터 i1 까지 찍는다. */
  function waterStamp(C, o, ws, i1) {
    const { d, w, tip, D } = o;
    C.save();
    const stamp = (x, y, a, b, r) => {
      const f = a.f + (b.f - a.f) * r, off = a.o + (b.o - a.o) * r, v = a.v + (b.v - a.v) * r;
      const ox = (nextRnd(ws.rs) - .5) * w * .06 + a.nx * off, oy = (nextRnd(ws.rs) - .5) * w * .06 + a.ny * off;
      const Df = D * f;
      C.globalAlpha = .55 * (1 - .3 * v);
      C.drawImage(tip, x - Df / 2 + ox, y - Df / 2 + oy, Df, Df);
    };
    const speck = (x, y) => {
      for (let i = 0; i < 2; i++) {
        C.globalAlpha = .05 + nextRnd(ws.rk) * .07;
        C.beginPath();
        C.arc(x + (nextRnd(ws.rk) - .5) * w * .8, y + (nextRnd(ws.rk) - .5) * w * .8, w * .04 + nextRnd(ws.rk) * w * .04, 0, 7);
        C.fill();
      }
    };
    C.fillStyle = shade(o.c, -.08);
    if (d.length === 1) { stamp(d[0].x, d[0].y, d[0], d[0], 0); speck(d[0].x, d[0].y); C.restore(); return; }
    const step = Math.max(w * .16, .6), kstep = w * 1.1, i0 = ws.i + 1;
    for (let i = i0; i <= i1; i++) {
      const a = d[i - 1], b = d[i], L = b.s - a.s;
      if (L <= 0) continue;
      let t = ws.acc;
      while (t < L) { const r = t / L; stamp(a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r, a, b, r); t += step; }
      ws.acc = t - L;
    }
    for (let i = i0; i <= i1; i++) {
      const a = d[i - 1], b = d[i], L = b.s - a.s;
      if (L <= 0) continue;
      let t = ws.kacc;
      while (t < L) { const r = t / L; speck(a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r); t += kstep; }
      ws.kacc = t - L;
    }
    ws.i = i1;
    C.restore();
  }
  /* 젖은 테를 `ws.ri` 부터 r1 까지: 윤곽을 따라 안쪽으로 좁은 띠만 남겨 진한 색을 얹는다. */
  function waterRing(C, o, ws, r1, endCap) {
    const { d, w } = o, r0 = ws.ri;
    if (o.wRef < 18 || (r1 <= r0 && !(endCap && r1 === r0))) { ws.ri = Math.max(r0, r1); return; }
    const a0 = Math.max(0, r0 - 1), box = boxOf(d, a0, r1, o.pad);
    ws.ri = r1;
    if (!box) return;
    const E = edgeCtx, e = Math.max(w * .11, 1), sh = i => d[i].o;
    const caps = (r0 === 0 ? 1 : 0) | (endCap ? 2 : 0);
    E.clearRect(box.x, box.y, box.w, box.h);
    E.save();
    E.fillStyle = shade(o.c, -.40);
    ribbon(E, d, i => d[i].h, r0, r1, caps, sh);
    E.globalCompositeOperation = "destination-out";
    E.globalAlpha = .5;
    ribbon(E, d, i => Math.max(d[i].h - e * .5, .01), a0, r1, caps, sh);
    E.globalAlpha = 1;
    ribbon(E, d, i => Math.max(d[i].h - e, .01), a0, r1, caps, sh);
    E.restore();
    C.save();
    C.globalCompositeOperation = "source-atop";
    C.globalAlpha = WAT_EDGE;
    blit(C, edgeCv, box);
    C.restore();
  }
  /* 붓을 뗀 자리에 고인 물감 */
  function waterBead(C, o) {
    if (o.wRef < 18) return;
    const { d } = o, l = d[d.length - 1], R = Math.max(l.h, 1), [r0, g0, b0] = hexToRgb(shade(o.c, -.25));
    const gx = l.x + l.nx * l.o, gy = l.y + l.ny * l.o;
    const grad = C.createRadialGradient(gx, gy, 0, gx, gy, R);
    grad.addColorStop(0, `rgba(${r0},${g0},${b0},${WAT_BEAD})`);
    grad.addColorStop(1, `rgba(${r0},${g0},${b0},0)`);
    C.save();
    C.globalCompositeOperation = "source-atop";
    C.fillStyle = grad;
    C.beginPath(); C.arc(gx, gy, R, 0, 7); C.fill();
    C.restore();
  }
  /* 끝난 토막을 `liveCv` 에 이어 찍는다. lim = 다시는 안 바뀌는 마지막 점. */
  function waterAdvance(o, ws, lim) {
    while (ws.i + WAT_CH <= lim) {
      waterStamp(liveCtx, o, ws, ws.i + WAT_CH);
      waterRing(liveCtx, o, ws, Math.max(ws.ri, ws.i - WAT_LAG), false);   // 테는 붓 자국보다 조금 뒤처져 얹는다
    }
  }
  /* 화면에 보일 그림을 `tailCv` 에 만든다: 모아 둔 층 + (final 이 아니면) 붓끝 쪽 + 종이 결. */
  function waterShow(o, ws, box, final) {
    const X = tailCtx;
    X.clearRect(box.x, box.y, box.w, box.h);
    blit(X, liveCv, box);
    if (!final) {
      const t = cloneWs(ws);
      waterStamp(X, o, t, o.last);
      waterRing(X, o, t, o.last, true);
      waterBead(X, o);
    }
    X.save();
    X.globalCompositeOperation = "destination-out";      // 종이 결: 볼록한 자리는 물감이 덜 앉는다
    X.globalAlpha = .24; X.fillStyle = paperPat;
    X.fillRect(box.x, box.y, box.w, box.h);
    X.restore();
  }
  function waterFinish(ctx, o, ws, box) {
    waterAdvance(o, ws, o.last - 1);
    waterStamp(liveCtx, o, ws, o.last);
    waterRing(liveCtx, o, ws, o.last, true);
    waterBead(liveCtx, o);
    waterShow(o, ws, box, true);
    if (ctx === paintCtx && !onCpuNow) toPaint(tailCv, box, .7);   // 그리던 중 GPU 판 → CPU 붓 층
    else { ctx.save(); ctx.globalAlpha = .7; blit(ctx, tailCv, box); ctx.restore(); }
    liveCtx.clearRect(box.x, box.y, box.w, box.h);
    tailCtx.clearRect(box.x, box.y, box.w, box.h);
  }
  function drawWater(ctx, st, pts) {                     // 한 번에 다 그리기(미러 · 되돌리기 뒤 다시 그리기)
    const o = waterSetup(st, pts), box = strokeBox(st, pts, o.pad);
    if (box) waterFinish(ctx, o, waterState(o.seed), box);
  }
  function liveWater(st, final) {                        // 그리는 중: 늘어난 만큼만
    const pts = px(st), o = waterSetup(st, pts), c = st._cache, box = strokeBox(st, pts, o.pad);
    if (!box) return;
    const ws = c.ws || (c.ws = waterState(o.seed));
    if (final) { waterFinish(paintCtx, o, ws, box); c.ws = null; return; }
    waterAdvance(o, ws, c.pb.stable - 3);
    waterShow(o, ws, box, false);
  }

  /* ================= 유화 붓 =================
   * 붓털 가닥(획마다 다른 줄무늬, 물감이 끊기는 자리) · 두께(임파스토: 왼쪽 위 빛, 오른쪽 아래 그늘) ·
   * 털끝이 들쭉날쭉한 획 처음과 끝 · 빠르기·필압에 따른 굵기 · 캔버스 올 · 겹친 색과 섞기.
   * 긴 획은 토막(`OIL_CH` 점)으로 나눠 차례로 얹는다 -- 뒤 토막이 앞 토막을 덮는다. */
  function oilSetup(st, pts) {
    const wRef = st.n * MEDIA_SCALE.oil, w = wRef * K, c = st._cache || (st._cache = {});
    const d = pathOf(st, pts, Math.max(w * .28, 1.2), q => {
      q.f = (1 - .2 * q.v) * (.6 + .8 * q.p) * (.72 + .28 * ease(q.s / (w * .8)));
    });
    const B = c.ob || (c.ob = oilBristles(st.s | 0, wRef, st.c));
    // 밝은 색(파스텔)일수록 어두운 줄·그늘이 훨씬 도드라져 보인다 -- 색의 밝기만큼 어두운 쪽을 줄인다.
    const base = hexToRgb(st.c);
    const dk = 1 - OIL_LIGHT_EASE * (base[0] * .299 + base[1] * .587 + base[2] * .114) / 255;
    const last = d.length - 1, L = d[last].s, ds = Math.max(w * .56, 2);
    return { w, d, B, dk, base, last, L, ds, nS: Math.floor(L / ds) + 1, c: st.c, pad: w * 1.1 + 4 };
  }
  /* 겹친 색과 섞기: 붓이 지나며 밑에 있던 물감을 조금 묻혀 끌고 간다. 밑 색은 이 획을 긋기 전 그림에서
   * 읽어 획에 적어 둔다(그리는 중 · 뗀 뒤 · 되돌리기 뒤 다시 그릴 때 모두 같은 값). `mix[k]` = k 걸음째 붓 색. */
  function oilPicks(st, o) {
    const c = st._cache, mix = c.mix || (c.mix = []), { d, w } = o;
    for (let k = mix.length; k < o.nS; k++) {
      const q = d[firstIdx(d, k * o.ds)];
      const u = under(q, w * .3 * q.f, Math.max(1, Math.round(w * .1)));
      let cb = k ? mix[k - 1] : o.base;
      if (u) cb = gmix(cb, u, OIL_PICK * u[3]);
      mix.push(gmix(cb, o.base, OIL_RELOAD));
    }
    return mix;
  }
  /* 토막 하나(점 a ~ b)를 `strokeCv` 에 그려 ctx 에 얹는다. first = 획의 처음, end = 획의 끝. 그린 네모를 돌려준다. */
  function renderOil(ctx, st, o, a, b, first, end) {
    const { w, d, B, dk, L, base } = o, mix = st._cache.mix;
    const m0 = first ? 0 : a - 1;                  // 물감 덩어리는 앞 토막과 한 걸음 겹친다(틈이 안 보이게)
    const sA = d[m0].s, sB = end ? L : d[b].s;
    const box = boxOf(d, m0, b, o.pad);
    if (!box) return null;
    const S = strokeCtx;
    S.clearRect(box.x, box.y, box.w, box.h);
    S.save();
    S.lineCap = "round"; S.lineJoin = "round";
    const half = i => w * .5 * d[i].f;
    const ragged = L > w * 1.4;                    // 짧은 획·점은 둥글게
    const inset = ragged ? w * .5 : 0;
    const mass = (C, i0) => {                      // 물감 덩어리: 몸 + 털끝
      const s0 = d[i0].s;
      const body = rangeS(d, first ? inset : s0, end ? L - inset : sB);
      if (body) {
        ribbon(C, d, half, body[0], body[1], (first ? 1 : 0) | (end ? 2 : 0));
        for (let i = body[0]; i <= body[1]; i++) if (d[i].turn) { C.beginPath(); C.arc(d[i].x, d[i].y, half(i), 0, 7); C.fill(); }
      }
      for (const br of B) {
        const r = rangeS(d, first ? (ragged ? br.a0 * w : 0) : s0, end ? (ragged ? L - br.a1 * w : L) : sB);
        if (!r) continue;
        C.lineWidth = Math.max(br.bw * w * 1.35, .6);
        hairLine(C, d, i => br.u * w * d[i].f, r[0], r[1]);
      }
    };
    S.fillStyle = S.strokeStyle = o.c;
    mass(S, m0);
    // 섞인 색: 걸음 사이는 앞 색에서 지금 색으로 번지는 띠로 칠한다(계단이 안 보이게). 띠끼리는 한 점 겹친다
    // (맞닿은 자리에 가는 금이 안 생기게). 획의 둥근 처음·끝도 같이 칠한다.
    {
      const far = c => Math.abs(c[0] - base[0]) + Math.abs(c[1] - base[1]) + Math.abs(c[2] - base[2]) >= 5;
      const k0 = Math.max(0, Math.floor(sA / o.ds) - 1), k1 = Math.min(mix.length - 1, o.nS - 1, Math.floor(sB / o.ds));
      S.globalCompositeOperation = "source-atop";
      for (let k = k0; k <= k1; k++) {
        const was = k ? mix[k - 1] : base, cb = mix[k];
        if (!far(cb) && !far(was)) continue;
        const tip = end && k === o.nS - 1;
        const j = firstIdx(d, k * o.ds), j1 = tip ? o.last : firstIdx(d, (k + 1) * o.ds);
        if (j1 === j && !tip) continue;
        if (j1 > j) {
          const g = S.createLinearGradient(d[j].x, d[j].y, d[j1].x, d[j1].y);
          g.addColorStop(0, rgbToHex(was[0], was[1], was[2]));
          g.addColorStop(1, rgbToHex(cb[0], cb[1], cb[2]));
          S.fillStyle = g;
        } else S.fillStyle = rgbToHex(cb[0], cb[1], cb[2]);
        ribbon(S, d, i => half(i) * 1.2, j, Math.min(o.last, j1 + 1), (k === 0 && first ? 1 : 0) | (tip ? 2 : 0));
      }
      S.globalCompositeOperation = "source-over";
    }
    // 붓털 밝기 줄무늬: 줄을 물감 위에 바로 얹으면 한 획이 제 몸 위를 여러 번 지날 때(문질러 칠하기) 어두운 줄이
    // 겹겹이 쌓여 검게 된다. 줄은 따로 회색 층에 그리고(뒤에 그은 줄이 앞 줄을 덮는다 -- 쌓이지 않는다)
    // 그 층을 한 번만 입힌다. 회색 50% = 그대로, 어두우면 그만큼 어둡게.
    const T = edgeCtx;
    const gray = k => { const v = Math.round(255 * Math.min(1, Math.max(0, .5 + k / 2))); return `rgb(${v},${v},${v})`; };
    T.clearRect(box.x, box.y, box.w, box.h);
    T.save();
    T.lineCap = "round"; T.lineJoin = "round";
    for (const br of B) {
      const r = mulberry32(br.seed);
      const off = i => br.u * w * d[i].f;
      const bw = br.bw * w, stop = end ? (ragged ? L - br.a1 * w : L) : Infinity, e2 = Math.max(bw * .3, .45);
      let s0 = ragged ? br.a0 * w : 0;
      while (s0 <= stop && s0 <= sB) {
        // 한 가닥에 물감이 묻어 나가는 길이와 끊기는 틈 -- 멀리 갈수록 틈이 길어진다(물감이 닳는다).
        const len = (2 + 5 * r()) * w, gap = (.2 + r()) * w * (1 + Math.min(1.5, s0 / (w * 30))), tj = r();
        const s1 = Math.min(s0 + len, stop);
        const g = s1 >= sA ? rangeS(d, Math.max(s0, sA), Math.min(s1, sB)) : null;
        if (g) {
          let k = Math.max(-1, Math.min(1, br.tone)) * br.alpha * (.7 + .3 * tj);
          if (k < 0) k *= dk;
          T.strokeStyle = gray(k); T.lineWidth = Math.max(bw, .5);
          hairLine(T, d, off, g[0], g[1]);
          if (br.ridge) {
            T.lineWidth = Math.max(bw * .22, .5);
            T.strokeStyle = gray(k + .16);
            T.translate(-e2, -e2); hairLine(T, d, off, g[0], g[1]);
            T.strokeStyle = gray(k - .13 * dk);
            T.translate(2 * e2, 2 * e2); hairLine(T, d, off, g[0], g[1]);
            T.translate(-e2, -e2);
          }
        }
        s0 = s1 + gap;
        if (s1 >= stop) break;
      }
    }
    T.globalCompositeOperation = "destination-in";      // 물감이 있는 자리만 남긴다
    blit(T, strokeCv, box);
    T.restore();
    S.globalAlpha = 1;
    S.globalCompositeOperation = "hard-light";
    blit(S, edgeCv, box);
    // 캔버스 올: 물감 위에만 옅게.
    S.globalCompositeOperation = "source-atop";
    S.fillStyle = weavePat;
    S.fillRect(box.x, box.y, box.w, box.h);
    // 두께가 드리운 그늘: 물감 덩어리를 어두운 색으로 따로 그려 오른쪽 아래로 비켜 밑에 깐다.
    // 토막 처음 한 걸음은 뺀다 -- 안 그러면 그늘이 앞 토막 위로 삐져나와 획을 가로지르는 줄이 된다.
    {
      const E = edgeCtx, e = Math.max(w * .045, .5);
      E.clearRect(box.x, box.y, box.w, box.h);
      E.save();
      E.lineCap = "round"; E.lineJoin = "round";
      E.fillStyle = E.strokeStyle = shade(o.c, -.48 * dk);
      mass(E, first ? 0 : a);
      E.restore();
      S.globalCompositeOperation = "destination-over";
      S.globalAlpha = OIL_SHADOW;
      S.drawImage(edgeCv, box.x, box.y, box.w, box.h, box.x + e, box.y + e, box.w, box.h);
    }
    S.restore();
    ctx.save();
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    blit(ctx, strokeCv, box);
    ctx.restore();
    return box;
  }
  function drawOil(ctx, st, pts) {                       // 한 번에 다 그리기(미러 · 되돌리기 뒤 다시 그리기)
    const o = oilSetup(st, pts);
    oilPicks(st, o);                                     // 밑 색은 이 획을 얹기 전에 다 읽어 둔다
    let a = 0;
    while (a + OIL_CH + OIL_M <= o.last) { renderOil(ctx, st, o, a, a + OIL_CH, a === 0, false); a += OIL_CH; }
    renderOil(ctx, st, o, a, o.last, a === 0, true);
  }
  function liveOil(st, final) {                          // 그리는 중: 끝난 토막은 한 번만, 붓끝 토막만 다시
    const pts = px(st), o = oilSetup(st, pts), c = st._cache;
    if (!c.snap) c.snap = { P: paintCtx.getImageData(0, 0, W, H).data, F: fillCtx.getImageData(0, 0, W, H).data };
    underSnap = c.snap;
    try { oilPicks(st, o); } finally { underSnap = null; }
    if (final) c.snap = null;                              // 다 그렸으면 버린다(획에 남기지 않는다)
    const lim = final ? o.last : c.pb.stable - 3;
    let a = c.baked || 0;
    while (a + OIL_CH + OIL_M <= lim) { c.lbox = joinBox(c.lbox, renderOil(liveCtx, st, o, a, a + OIL_CH, a === 0, false)); a += OIL_CH; }
    c.baked = a;
    if (c.tbox) tailCtx.clearRect(c.tbox.x, c.tbox.y, c.tbox.w, c.tbox.h);
    if (!final) { c.tbox = renderOil(tailCtx, st, o, a, o.last, a === 0, true); return; }
    c.lbox = joinBox(c.lbox, renderOil(liveCtx, st, o, a, o.last, a === 0, true));
    if (c.lbox) { toPaint(liveCv, c.lbox); liveCtx.clearRect(c.lbox.x, c.lbox.y, c.lbox.w, c.lbox.h); }
    c.baked = 0; c.lbox = c.tbox = null;
  }
  const chunked = st => st.m === "water" || st.m === "oil";
  function clearLive() { liveCtx.clearRect(0, 0, W, H); tailCtx.clearRect(0, 0, W, H); }

  /* ---------- 획 그리기 (XR drawStroke 를 픽셀 좌표로) ---------- */
  function px(st) {
    if (!st._px) st._px = st.pts.map(p => ({ x: p.x * W, y: p.y * H, p: p.p }));
    else if (st._px.length !== st.pts.length) {
      for (let i = st._px.length; i < st.pts.length; i++) st._px.push({ x: st.pts[i].x * W, y: st.pts[i].y * H, p: st.pts[i].p });
    }
    return st._px;
  }

  /* ---------- 연필 · 크레파스 · 무지개: 받은 점 DOT_CH 개씩 토막으로 그린다 (2026-11-24) ----------
   * 예전에는 그리는 동안 매 프레임 획 전체를 처음부터 다시 그려, 길게 그을수록 느려졌다(태블릿 8초 낙서 초당 47장).
   * 토막마다 무늬 난수를 따로 정하고(시드 + 토막 번호), 앞 토막에서 남은 걸음 거리를 이어 받는다 -- 다 찬 토막은
   * 한 번만 그려 두고 붓끝 토막만 다시 그린다. 다 그린 뒤·되돌리기 뒤 다시 그릴 때도 같은 토막 순서로 그리므로
   * 그리던 모습과 똑같다. */
  const DOT_CH = 24;
  const dotMedia = m => m === "pencil" || m === "crayon" || m === "rainbow";
  function dotChunk(ctx, st, pts, j) {
    const c = st._cache || (st._cache = {}), ds = c.dot || (c.dot = { acc: [[0, 0, 0]], done: 0 });
    const a = j * DOT_CH, b = Math.min(pts.length - 1, a + DOT_CH);
    if (j > 0 && b <= a) return;
    const S0 = ds.acc[j];
    if (!S0) return;
    const sl = pts.slice(a, b + 1);
    let A = S0[0], B = S0[1], Sx = S0[2];
    const R = mulberry32(((st.s | 0) ^ Math.imul(j + 1, 0x9E3779B1)) | 0);
    ctx.save();
    switch (st.m) {
      case "pencil": {
        const wMid = SIZES.mid * MEDIA_SCALE.pencil * K;
        let w = Math.max(st.n * MEDIA_SCALE.pencil * K, 1.6 * K, .8);
        if (st.k === "wide") w = wMid * 1.5;
        else if (st.k === "xl") w = wMid * 2.5;
        ctx.fillStyle = st.c;
        if (w <= wMid + .01) {
          A = eachStepAcc(sl, Math.max(w * .32, .6), A, (x, y) => {
            ctx.globalAlpha = .34 + R() * .30;
            ctx.beginPath();
            ctx.arc(x + (R() - .5) * w * .24, y + (R() - .5) * w * .24, w * .5 * (.82 + R() * .32), 0, 7);
            ctx.fill();
          });
        } else {
          const dia = Math.max(wMid, w - wMid * .45);
          const count = Math.ceil(Math.pow(dia / wMid, 2) * 2.2);
          const tr = mulberry32(((st.s | 0) ^ 0x2545F491) | 0);
          const tiles = c.pt || (c.pt = makeGrainTiles(tr, dia, count, (cc, x, y) => {
            cc.fillStyle = st.c; cc.globalAlpha = .34 + tr() * .30;
            cc.beginPath(); cc.arc(x, y, wMid * .5 * (.82 + tr() * .32), 0, 7); cc.fill();
          }));
          A = eachStepAcc(sl, Math.max(wMid * .32, .6), A, (x, y) => {
            const t = tiles[(R() * tiles.length) | 0];
            ctx.globalAlpha = 1;
            ctx.drawImage(t, x - t.width / 2 + (R() - .5) * wMid * .24, y - t.height / 2 + (R() - .5) * wMid * .24);
          });
        }
        B = eachStepAcc(sl, w * 2.0, B, (x, y) => {
          for (let i = 0; i < 2; i++) {
            ctx.globalAlpha = .05 + R() * .09;
            ctx.beginPath();
            ctx.arc(x + (R() - .5) * w * 1.6, y + (R() - .5) * w * 1.6, w * .10 + R() * w * .08, 0, 7);
            ctx.fill();
          }
        });
        break;
      }
      case "crayon": {
        const w = st.n * MEDIA_SCALE.crayon * K;
        const wMidC = SIZES.mid * MEDIA_SCALE.crayon * K;
        const cDark = shade(st.c, -.14);
        if (w <= wMidC + .01) {
          const dots = Math.max(5, Math.round(st.n * MEDIA_SCALE.crayon / 2.6));
          A = eachStepAcc(sl, Math.max(w * .15, .8), A, (x, y, ang) => {
            const nx = Math.cos(ang + 1.5708), ny = Math.sin(ang + 1.5708);
            for (let i = 0; i < dots; i++) {
              const t = (R() + R()) - 1;
              if (R() < .08 + Math.abs(t) * .42) continue;
              const off = t * w * .5;
              ctx.fillStyle = R() < .12 ? cDark : st.c;
              ctx.globalAlpha = .45 + R() * .45;
              ctx.beginPath();
              ctx.arc(x + nx * off + (R() - .5) * w * .06, y + ny * off + (R() - .5) * w * .06, w * .05 + R() * w * .06, 0, 7);
              ctx.fill();
            }
          });
        } else {
          const count = Math.ceil(st.n * MEDIA_SCALE.crayon * 1.45);
          const tr = mulberry32(((st.s | 0) ^ 0x2545F491) | 0);
          const tiles = c.ct || (c.ct = makeGrainTiles(tr, w, count, (cc, x, y, t) => {
            if (tr() < .08 + t * .42) return;
            cc.fillStyle = tr() < .12 ? cDark : st.c;
            cc.globalAlpha = .45 + tr() * .45;
            cc.beginPath(); cc.arc(x, y, wMidC * .05 + tr() * wMidC * .06, 0, 7); cc.fill();
          }));
          A = eachStepAcc(sl, Math.max(wMidC * .5, .8), A, (x, y) => {
            const t = tiles[(R() * tiles.length) | 0];
            ctx.globalAlpha = 1;
            ctx.drawImage(t, x - t.width / 2 + (R() - .5) * wMidC * .1, y - t.height / 2 + (R() - .5) * wMidC * .1);
          });
        }
        // 가는 결 두 줄: 토막끼리 맞닿는 끝이 겹쳐 진해지지 않게 납작하게
        ctx.globalAlpha = .22;
        strokePath(ctx, offsetPath(sl, w * .18), w * .05, cDark, "butt");
        strokePath(ctx, offsetPath(sl, -w * .24), w * .05, shade(st.c, .08), "butt");
        break;
      }
      case "rainbow": {                       // 그은 길이만큼 빨주노초파남보로 바뀐다(고른 색과 상관없음)
        const w = Math.max(st.n * MEDIA_SCALE.rainbow * K, 1.2), per = W * RAIN_LEN;
        ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.lineWidth = w;
        const hue = v => `hsl(${(v / per * 360) % 360},92%,55%)`;
        if (pts.length === 1) { ctx.fillStyle = hue(0); ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, w / 2, 0, 7); ctx.fill(); break; }
        // 짧은 조각으로 잘라 색을 바꾼다 -- 길게 자르면 조각 끝의 둥근 머리가 구슬처럼 보인다
        const step = Math.max(w * .12, 1.5);
        for (let i = 1; i < sl.length; i++) {
          const p = sl[i - 1], q = sl[i], d = Math.hypot(q.x - p.x, q.y - p.y);
          if (d <= 0) continue;
          const m = Math.max(1, Math.ceil(d / step));
          for (let k = 0; k < m; k++) {
            ctx.strokeStyle = hue(Sx + d * (k + .5) / m);
            ctx.beginPath();
            ctx.moveTo(p.x + (q.x - p.x) * k / m, p.y + (q.y - p.y) * k / m);
            ctx.lineTo(p.x + (q.x - p.x) * (k + 1) / m, p.y + (q.y - p.y) * (k + 1) / m);
            ctx.stroke();
          }
          Sx += d;
        }
        if (w > 5) { ctx.globalAlpha = .3; strokePath(ctx, offsetPath(sl, -w * .2), w * .15, "#ffffff", "butt"); }   // 윤기
        break;
      }
    }
    ctx.restore();
    if (b - a === DOT_CH && !ds.acc[j + 1]) ds.acc[j + 1] = [A, B, Sx];
  }
  /* 그리는 중: 다 찬 토막은 `liveCv` 에 한 번만, 붓끝 토막은 `tailCv` 에 매 프레임 */
  function liveDots(st) {
    const pts = px(st), N = pts.length, c = st._cache || (st._cache = {}), ds = c.dot || (c.dot = { acc: [[0, 0, 0]], done: 0 });
    const nFull = N > 1 ? Math.floor((N - 1) / DOT_CH) : 0;
    while (ds.done < nFull) dotChunk(liveCtx, st, pts, ds.done++);
    tailCtx.clearRect(0, 0, W, H);
    if (N === 1 || (N - 1) % DOT_CH) dotChunk(tailCtx, st, pts, nFull);
  }

  function drawStroke(ctx, st, fillTarget) {
    const pts = px(st);
    if (!pts.length) return;
    const rnd = mulberry32(st.s || 1);
    const cache = st._cache || (st._cache = {});
    ctx.save();
    switch (st.m) {
      case "round": {                         // 예전 paint.js 선
        const sc = W / 512;
        ctx.strokeStyle = st.c; ctx.fillStyle = st.c;
        ctx.lineCap = "round"; ctx.lineJoin = "round";
        const lw = p => st.w * sc * (0.30 + 0.70 * (p ?? .5));
        if (pts.length === 1) {
          ctx.beginPath(); ctx.arc(pts[0].x, pts[0].y, lw(pts[0].p) / 2, 0, 7); ctx.fill();
        }
        for (let i = 1; i < pts.length; i++) {
          ctx.lineWidth = lw((pts[i - 1].p + pts[i].p) / 2);
          ctx.beginPath(); ctx.moveTo(pts[i - 1].x, pts[i - 1].y); ctx.lineTo(pts[i].x, pts[i].y); ctx.stroke();
        }
        break;
      }
      case "eraser": {
        const ew = st.n * K * ERASER_MULT, tip = eraserTip(ew);
        const step = Math.max(ew * .22, .8);
        for (const c of [ctx, fillTarget]) {
          if (!c) continue;
          c.save(); c.globalCompositeOperation = "destination-out";
          eachStep(pts, step, (x, y) => c.drawImage(tip, x - ew * .55, y - ew * .55));
          c.restore();
        }
        break;
      }
      case "pencil": case "crayon": case "rainbow": {          // 토막마다(위 dotChunk)
        const N = pts.length, n = N === 1 ? 1 : Math.ceil((N - 1) / DOT_CH);
        for (let j = 0; j < n; j++) dotChunk(ctx, st, pts, j);
        break;
      }
      case "water": drawWater(ctx, st, pts); break;
      case "oil": drawOil(ctx, st, pts); break;
      case "neon": {                          // 가운데 밝은 심 + 바깥으로 번지는 빛
        const w = Math.max(st.n * MEDIA_SCALE.neon * K, 1.2);
        for (const [f, a] of NEON_HALO) { ctx.globalAlpha = a; strokePath(ctx, pts, w * f, st.c); }
        const hot = shade(st.c, .8);
        for (const [f, a] of NEON_HOT) { ctx.globalAlpha = a; strokePath(ctx, pts, w * f, hot); }
        break;
      }
      case "glitter": {                       // 칠한 위에 반짝이 조각과 별빛
        const w = Math.max(st.n * MEDIA_SCALE.glitter * K, 1.5);
        // 바탕: 가운데는 꽉 차게, 가장자리는 두 겹으로 옅어지게(딱 잘린 테두리가 안 보이게)
        const base = shade(st.c, -.05);
        ctx.globalAlpha = .22; strokePath(ctx, pts, w * .98, base);
        ctx.globalAlpha = .45; strokePath(ctx, pts, w * .86, base);
        ctx.globalAlpha = 1; strokePath(ctx, pts, w * .72, base);
        // 조각 무늬는 따로 정한 난수로 만든다 -- 처음 그릴 때와 다시 그릴 때 별빛 자리가 같게.
        // 조각은 바탕보다 조금 넓게 흩뿌리되 바깥으로 갈수록 드문드문(가루가 흩날린 듯)
        const tr = mulberry32((st.s ^ 0x5bd1e995) | 0);
        const tiles = cache.gt || (cache.gt = makeGrainTiles(tr, w * 1.2, Math.ceil(w * 2.4) + 4, (c, x, y, t) => {
          if (t > .55 && tr() < (t - .55) / .45 * .85) return;
          // 어두운 조각은 입체감용으로 조금만, 덜 어둡게, 바탕 안쪽에만(흰 종이 위로 흩어지면 먼지처럼 보인다)
          const f = tr(), dark = t <= .55 && f < GLIT_DARK;
          c.fillStyle = dark ? shade(st.c, -.1 - tr() * .12) : f < .8 ? shade(st.c, .25 + tr() * .4) : "#ffffff";
          c.globalAlpha = .55 + tr() * .45;
          const r = Math.max(.5, w * (.025 + tr() * .045));
          c.fillRect(x - r, y - r, r * 2, r * 2);
        }));
        eachStep(pts, Math.max(w * .45, 1), (x, y) => {
          const t = tiles[(rnd() * tiles.length) | 0];
          ctx.drawImage(t, x - t.width / 2, y - t.height / 2);
        });
        ctx.fillStyle = "#ffffff";
        eachStep(pts, Math.max(w * 1.5, 4), (x, y) => {
          const go = rnd() < GLIT_STAR, a = rnd() * 6.2832, rr = Math.sqrt(rnd()) * w * .4, r = Math.max(2, w * (.22 + rnd() * .22));
          if (!go) return;
          const sx = x + Math.cos(a) * rr, sy = y + Math.sin(a) * rr;
          ctx.globalAlpha = .45;
          ctx.beginPath(); ctx.arc(sx, sy, r * .35, 0, 7); ctx.fill();
          ctx.globalAlpha = .95;
          ctx.beginPath();
          ctx.moveTo(sx, sy - r); ctx.quadraticCurveTo(sx, sy, sx + r, sy); ctx.quadraticCurveTo(sx, sy, sx, sy + r);
          ctx.quadraticCurveTo(sx, sy, sx - r, sy); ctx.quadraticCurveTo(sx, sy, sx, sy - r);
          ctx.fill();
        });
        break;
      }
    }
    ctx.restore();
  }

  /* ---------- 채우기: 누른 자리에서 같은 색이 이어진 곳 ---------- */
  function fillMask(op) {
    if (op._mask) return op._mask;
    tmpCtx.globalCompositeOperation = "source-over";
    tmpCtx.fillStyle = bg; tmpCtx.fillRect(0, 0, W, H);
    tmpCtx.drawImage(fillCv, 0, 0); tmpCtx.drawImage(paintCv, 0, 0);
    const d = tmpCtx.getImageData(0, 0, W, H).data;
    const sx = Math.min(W - 1, Math.max(0, Math.floor(op.x * W)));
    const sy = Math.min(H - 1, Math.max(0, Math.floor(op.y * H)));
    const i0 = (sy * W + sx) * 4, r0 = d[i0], g0 = d[i0 + 1], b0 = d[i0 + 2];
    const TOL = 90;                              // 연필 결의 옅은 알갱이까지는 같은 칸으로 본다
    const same = i => Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0) <= TOL;
    const mask = new Uint8Array(W * H);
    const stack = [sx, sy];
    while (stack.length) {
      const y = stack.pop(), x0 = stack.pop();
      let x = x0;
      while (x >= 0 && !mask[y * W + x] && same((y * W + x) * 4)) x--;
      x++;
      let upOpen = false, dnOpen = false;
      while (x < W && !mask[y * W + x] && same((y * W + x) * 4)) {
        mask[y * W + x] = 1;
        if (y > 0) {
          const ok = !mask[(y - 1) * W + x] && same(((y - 1) * W + x) * 4);
          if (ok && !upOpen) { stack.push(x, y - 1); upOpen = true; } else if (!ok) upOpen = false;
        }
        if (y < H - 1) {
          const ok = !mask[(y + 1) * W + x] && same(((y + 1) * W + x) * 4);
          if (ok && !dnOpen) { stack.push(x, y + 1); dnOpen = true; } else if (!ok) dnOpen = false;
        }
        x++;
      }
    }
    // 선 가장자리의 반투명 픽셀 아래까지 넓힌다 -- 안 그러면 선과 색 사이에 흰 틈이 남는다.
    const grow = Math.max(1, Math.round(W / 400));
    let m = mask;
    for (let g = 0; g < grow; g++) {
      const n = m.slice();
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (m[y * W + x]) continue;
        if ((x > 0 && m[y * W + x - 1]) || (x < W - 1 && m[y * W + x + 1]) ||
            (y > 0 && m[(y - 1) * W + x]) || (y < H - 1 && m[(y + 1) * W + x])) n[y * W + x] = 1;
      }
      m = n;
    }
    return (op._mask = m);
  }
  function drawFill(op) {
    const m = fillMask(op);
    const img = tmpCtx.createImageData(W, H);
    const [r, g, b] = hexToRgb(op.c);
    for (let i = 0, j = 0; i < m.length; i++, j += 4) {
      if (!m[i]) continue;
      img.data[j] = r; img.data[j + 1] = g; img.data[j + 2] = b; img.data[j + 3] = 255;
    }
    tmpCtx.clearRect(0, 0, W, H);
    tmpCtx.putImageData(img, 0, 0);
    fillCtx.drawImage(tmpCv, 0, 0);
  }

  /* 다 그린 획을 CPU 붓 층에 그린다. 수채·유화는 CPU 작업 그림으로(위 `onCpu` 설명) */
  function paintStroke(st) {
    if (st.m === "oil" || st.m === "water") onCpu(() => drawStroke(paintCtx, st, fillCtx));
    else drawStroke(paintCtx, st, fillCtx);
  }
  function commit(op) {
    if (op.t === "fill") drawFill(op);
    else paintStroke(op);
  }

  /* 바탕(종이색 + 채우기 + 다 그린 붓 층)은 GPU 그림 한 장에 합쳐 두고, 바뀐 때만 다시 합친다.
   * 채우기·붓 층은 색을 읽어야 해서 CPU 그림이라, 매 프레임 화면에 올리면 그때마다 통째로 GPU 로 옮겨진다. */
  const baseCv = mk(W, H), baseCtx = baseCv.getContext("2d", { alpha: false });
  let baseDirty = true;
  function compose() {
    if (baseDirty) {
      baseDirty = false;
      baseCtx.globalAlpha = 1; baseCtx.globalCompositeOperation = "source-over";
      baseCtx.fillStyle = bg; baseCtx.fillRect(0, 0, W, H);
      baseCtx.drawImage(fillCv, 0, 0);
      baseCtx.drawImage(paintCv, 0, 0);
    }
    view.save();
    view.globalAlpha = 1; view.globalCompositeOperation = "source-over";
    view.drawImage(baseCv, 0, 0);
    if (live && cur && cur.m !== "eraser") {
      if (cur.m === "water") { view.globalAlpha = .7; view.drawImage(tailCv, 0, 0); }
      else { view.drawImage(liveCv, 0, 0); if (cur.m === "oil" || dotMedia(cur.m)) view.drawImage(tailCv, 0, 0); }
    }
    view.restore();
  }
  function scheduleLive() {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (cur && cur.m === "water") liveWater(cur, false);
      else if (cur && cur.m === "oil") liveOil(cur, false);
      else if (cur && dotMedia(cur.m)) liveDots(cur);
      else if (cur && cur.m !== "eraser") { liveCtx.clearRect(0, 0, W, H); drawStroke(liveCtx, cur); }
      compose();
    });
  }

  function redrawAll() {                       // 처음부터 다시(배경색이 바뀌면 채우기 칸이 달라진다)
    dropCks();
    rebuild();
  }

  function apply(msg) {
    if (pend && msg.t !== "undo" && msg.t !== "redo") rebuild();
    if (msg.t !== "move" && msg.t !== "down") baseDirty = true;   // 그리는 중이 아니면 바탕이 바뀌었을 수 있다
    switch (msg.t) {
      case "down": {
        const m = msg.m || "round";
        cur = { t: "stroke", m, c: msg.c, w: msg.w, k: msg.k, n: msg.n || SIZES.mid, s: msg.s || 1,
                pts: [{ x: msg.x, y: msg.y, p: msg.p ?? .5 }] };
        if (live) {
          if (m === "eraser") eraseLive(cur, 0);
          else {
            // 획마다 GPU 작업 그림을 새로 만든다(2026-11-24). 같은 작업 그림을 여러 획 쓰면 이 태블릿 WebView 에서
            // 점점 느려졌다(유화 59→33장, 수채 60→37장) -- 새로 만들면 바로 돌아온다. 작업 그림은 획이 끝나면 비우므로 잃는 것이 없다.
            if (!onCpuNow) { gpuKit = kit(false); useKit(gpuKit); }
            scheduleLive();
          }
        }
        break;
      }
      case "move": {
        if (!cur) return;
        if (chunked(cur)) {
          // 붓을 누른 채 가만히 있을 때의 손떨림(아주 조금 움직인 점)은 버린다 -- 안 그러면 제자리에서
          // 붓 자국이 계속 쌓여 색이 진해지거나 물감 덩어리가 자란다. 문턱은 붓 굵기의 6%(2048 기준 3 이상).
          const lp = cur.pts[cur.pts.length - 1];
          if (Math.hypot(msg.x - lp.x, msg.y - lp.y) < Math.max(3, cur.n * MEDIA_SCALE[cur.m] * .06) / REF) return;
        }
        cur.pts.push({ x: msg.x, y: msg.y, p: msg.p ?? .5 });
        if (live) {
          if (cur.m === "eraser") eraseLive(cur, cur.pts.length - 2);
          else scheduleLive();
        }
        break;
      }
      case "up": {
        if (!cur) return;
        const st = cur; cur = null;
        ops.push(st); redoStack = [];
        if (live && st.m === "eraser") { compose(); noteOp(st); break; }   // 이미 지웠다
        if (live && st.m === "water") liveWater(st, true);        // 모아 둔 층에 남은 붓끝만 더해 옮긴다
        else if (live && st.m === "oil") liveOil(st, true);
        else paintStroke(st);
        if (live) clearLive();
        compose();
        noteOp(st);
        break;
      }
      case "cancel":                           // 두 손가락 확대로 바뀐 획: 남기지 않는다(태블릿 안에서만)
        cur = null;
        if (live) { clearLive(); compose(); }
        break;
      case "fill": {
        const op = { t: "fill", x: msg.x, y: msg.y, c: msg.c };
        ops.push(op); redoStack = [];
        drawFill(op); compose();
        noteOp(op);
        break;
      }
      case "undo":
        if (cur) { cur = null; if (live) clearLive(); }
        if (ops.length) {
          redoStack.push(ops.pop());
          // 다시 그리기는 다음 프레임에 한 번만 -- 빠르게 여러 번 눌러도 쌓이지 않는다
          if (!pend) pend = requestAnimationFrame(() => { pend = 0; rebuild(); });
        }
        break;
      case "redo":
        if (redoStack.length) {
          const op = redoStack.pop(); ops.push(op);
          if (pend) break;                     // 곧 다시 그린다
          commit(op); compose(); noteOp(op);
        }
        break;
      case "clear":
        ops = []; redoStack = []; cur = null; baked.list = []; baked.n = baked.strokes = 0; clearLive(); redrawAll();
        break;
      case "bg":
        bg = msg.c || "#ffffff";
        for (const op of ops) if (op.t === "fill") op._mask = null;
        redrawAll();
        break;
    }
  }
  /* 지우개는 그리는 동안 바로 지운다(미리보기 층에 담을 수 없다). 다시 그릴 때는 전체 경로로.
   * 새로 받은 구간만 찍되, 앞 구간에서 남은 걸음 거리를 이어 받아 다시 그릴 때와 같은 자리에 찍는다(2026-11-24:
   * 예전에는 구간마다 처음부터 찍어 자국이 더 촘촘했고, 되돌리기 뒤 지운 가장자리가 조금 달라졌다). */
  function eraseLive(st) {
    const pts = px(st), c = st._cache || (st._cache = {});
    const ew = st.n * K * ERASER_MULT, tip = eraserTip(ew), step = Math.max(ew * .22, .8), at = [];
    if (c.eDone == null) { at.push([pts[0].x, pts[0].y]); c.eacc = step; c.eDone = 0; }
    const last = pts.length - 1;
    if (last > c.eDone) { c.eacc = eachStepAcc(pts.slice(c.eDone, last + 1), step, c.eacc, (x, y) => at.push([x, y])); c.eDone = last; }
    for (const C of [paintCtx, fillCtx]) {
      C.save(); C.globalCompositeOperation = "destination-out";
      for (const [x, y] of at) C.drawImage(tip, x - ew * .55, y - ew * .55);
      C.restore();
    }
    baseDirty = true;
    compose();
  }

  /* ---------- 서버에 보낼 획 목록 ----------
   * XR `serverStrokes()` 와 같은 규칙: 지우개 획은 빼고, 지워져 안 보이는 구간은 잘라 낸다.
   * 채우기는 칸을 가로줄 몇 개로 바꿔 넣는다(색과 자리가 남는다). 좌표는 0~1, 굵기는 512 기준. */
  const MAX_PTS = 24;
  const r3 = v => Math.round(v * 1000) / 1000;
  function thin(run) {
    const n = run.length;
    if (n <= MAX_PTS) return run;
    return Array.from({ length: MAX_PTS }, (_, i) => run[Math.round(i * (n - 1) / (MAX_PTS - 1))]);
  }
  /* 채우기 칸을 가로줄 몇 개로 */
  function fillSegs(op) {
    const m = op._mask, out = [];
    if (!m) return out;
    const row = Math.max(1, Math.round(H / 32));
    for (let y = Math.floor(row / 2); y < H; y += row) {
      let x0 = -1;
      for (let x = 0; x <= W; x++) {
        const on = x < W && m[y * W + x];
        if (on && x0 < 0) x0 = x;
        if (!on && x0 >= 0) {
          if (x - x0 > row) out.push({ c: op.c, w: r3(row * 512 / H * 1.3), pts: [[r3(x0 / W), r3(y / H), 1], [r3((x - 1) / W), r3(y / H), 1]] });
          x0 = -1;
        }
      }
    }
    return out;
  }
  function snapshot() {
    settle();
    const A = paintCtx.getImageData(0, 0, W, H).data;
    const seen = (x, y) => {
      const X = Math.min(W - 1, Math.max(0, Math.floor(x * W))), Y = Math.min(H - 1, Math.max(0, Math.floor(y * H)));
      return A[(Y * W + X) * 4 + 3] > 12;
    };
    const out = [];
    for (const op of baked.list.concat(ops)) {
      if (op.t === "fill") { for (const s of op.segs || fillSegs(op)) out.push(s); continue; }
      if (op.m === "eraser") continue;
      const w = r3(Math.max(1, widthAt512(op)));
      let run = [], col = op.c;
      const flush = () => { if (run.length) out.push({ c: col, w, pts: thin(run) }); run = []; };
      if (op.m === "rainbow") {               // 무지개: 그은 길이로 띠 색을 정해 색마다 토막 (2026-11-25, /live)
        let len = 0, prev = null;
        for (const p of op.pts) {
          if (prev) len += Math.hypot((p.x - prev.x) * W, (p.y - prev.y) * H);
          const c = rainBand(len / (W * RAIN_LEN) * 360);
          if (c !== col && run.length) { const last = run[run.length - 1]; flush(); run.push(last); }
          col = c; prev = p;
          if (seen(p.x, p.y)) run.push([r3(p.x), r3(p.y), 1]);
          else flush();
        }
        flush();
        continue;
      }
      for (const p of op.pts) {
        if (seen(p.x, p.y)) run.push([r3(p.x), r3(p.y), +(op.m === "round" ? (p.p ?? .5) : 1).toFixed(2)]);
        else flush();
      }
      flush();
    }
    return out;
  }

  compose();
  return {
    apply, redrawAll, snapshot, compose,
    _hist: () => ({ ops: ops.length, redo: redoStack.length, baked: baked.n, cks: cks.map(c => c.i) }),   // 시험용
    _renewKit() { gpuKit = kit(false); if (!onCpuNow) useKit(gpuKit); },   // 시험용: GPU 작업 그림을 새로 만든다
    strokeCount: () => baked.strokes + ops.filter(o => o.t === "fill" || o.m !== "eraser").length,
    opCount: () => ops.length,
    canUndo: () => ops.length > 0,
    canRedo: () => redoStack.length > 0,
    bg: () => bg,
    /* 펜이 닿은 곳에 무언가 있는지(빈 그림 막기용) */
    coverage() {
      settle();
      const d = paintCtx.getImageData(0, 0, W, H).data, f = fillCtx.getImageData(0, 0, W, H).data;
      let n = 0;
      for (let i = 3; i < d.length; i += 16) if (d[i] > 12 || f[i] > 12) n++;
      return n / (d.length / 16);
    },
  };
}
