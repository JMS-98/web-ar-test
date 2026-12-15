// 공용 그림판 엔진 — 칸 채우기, 선 안에만, 스티커, 되돌리기/다시하기.
// 붓(연필·크레파스·수채화·유화·무지개·네온·반짝이)과 지우개는 낙서 프로그램 붓 엔진 원본(kit/xrbrush/brush.js,
// 2026-12-10 적용)이 그린다 — 잇는 법은 kit/xrbrush/bridge.js. 엔진 원본은 고치지 않는다.
// 칸 나누기: 밑그림(선)의 불투명 픽셀을 벽으로 보고 나머지를 이어진 칸으로 번호 매긴다.
import { XR_MEDIA, XR_SIZES, SIZE_MAP, sizeKeyOf, renderStroke, liveBegin, liveMove, liveEnd, warm } from './xrbrush/bridge.js';

const SIZES = { fine: 4, small: 9, mid: 16, wide: 28, xl: 46 };   // 예전 붓 굵기(우리 픽셀) — 획의 w 로만 남긴다
export const PAINT_SIZES = SIZES;
/* 스티커 종류별 크기 — XR Canvas(C:\render_pipeline data/static/app/index.html STICKER_SCALE, 2026-08-27)와 같은 표.
 * 꽃잎·낙엽 기준으로 나무 +70% · 무지개·해·달 +50% · 새·곤충 +30% · 별 0.75 · 분홍·노랑 꽃잎과 낙엽 0.7. 목록에 없는 스티커는 1.0 */
export const STICKER_SCALE = {
  '🌳': 1.7, '🌲': 1.7, '🎋': 1.7, '🌈': 1.5, '☀️': 1.5, '🌙': 1.5, '⭐': .75,
  '🦋': 1.3, '🐝': 1.3, '🐞': 1.3, '🐦': 1.3, '🕊️': 1.3, '🌸': .7, '🌼': .7, '🍁': .7, '🍂': .7,
};
export const stickerBase = (P, s) => Math.round((P.tool.stickerSize || 120) * (STICKER_SCALE[s] || 1));

/** 칠 판(투명 바탕) 픽셀에서 칠해진 비율 — 칸이 없는 흰 종이 그림판용(칸 안만 세는 coverage() 와 다름). step 픽셀마다 하나씩 센다 */
export function paintedRatio(data, step = 16) {
  let n = 0, p = 0; for (let i = 3; i < data.length; i += 4 * step) { n++; if (data[i] > 40) p++; }
  return n ? p / n : 0;
}

/**
 * createPaint(host, { width, height, lineArt(ctx,w,h) | lineImage, bg, suggested })
 * host 안에 종이(칠 + 밑그림 두 장)를 깐다. 화면 크기는 host 에 맞춰 늘어난다.
 */
export function createPaint(host, { width = 1024, height = 1024, lineArt = null, lineImage = null, bg = '#ffffff', zoom = false, stickerEdit = false } = {}) {
  const W = width, H = height;
  host.classList.add('paper'); host.innerHTML = '';
  const mk = cls => { const c = document.createElement('canvas'); c.width = W; c.height = H; c.className = cls; host.appendChild(c); return c; };
  const bgCv = mk('pp-bg'), paintCv = mk('pp-paint'), liveCv = mk('pp-live'), lineCv = mk('pp-line');
  const bgCtx = bgCv.getContext('2d'), paintCtx = paintCv.getContext('2d', { willReadFrequently: false }), liveCtx = liveCv.getContext('2d'), lineCtx = lineCv.getContext('2d');
  const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H; const tmpCtx = tmp.getContext('2d');
  bgCtx.fillStyle = bg; bgCtx.fillRect(0, 0, W, H);
  warm(W, H);

  const P = {
    W, H, host, paintCv, lineCv, tool: { media: 'crayon', color: '#e53935', size: 'mid', eraser: false, fill: false, clip: false, sticker: null, stickerSize: 120 },
    strokes: [], redoStack: [], checkpoints: [], labels: null, nLabels: 0, regionMasks: new Map(), onChange: null,
  };

  /* ---------- 밑그림과 칸 나누기 ---------- */
  function setLineArt(fn, img) {
    lineCtx.clearRect(0, 0, W, H);
    if (fn) fn(lineCtx, W, H);
    if (img) lineCtx.drawImage(img, 0, 0, W, H);
    computeLabels();
  }
  function computeLabels() {
    const d = lineCtx.getImageData(0, 0, W, H).data, N = W * H;
    const wall = new Uint8Array(N); for (let i = 0; i < N; i++) wall[i] = d[i * 4 + 3] > 110 ? 1 : 0;
    const lab = new Int32Array(N); let n = 0; const stack = new Int32Array(N);
    for (let s = 0; s < N; s++) {
      if (wall[s] || lab[s]) continue; n++; let sp = 0; stack[sp++] = s; lab[s] = n;
      while (sp) { const p = stack[--sp], x = p % W, y = (p / W) | 0;
        if (x > 0 && !wall[p - 1] && !lab[p - 1]) { lab[p - 1] = n; stack[sp++] = p - 1; }
        if (x < W - 1 && !wall[p + 1] && !lab[p + 1]) { lab[p + 1] = n; stack[sp++] = p + 1; }
        if (y > 0 && !wall[p - W] && !lab[p - W]) { lab[p - W] = n; stack[sp++] = p - W; }
        if (y < H - 1 && !wall[p + W] && !lab[p + W]) { lab[p + W] = n; stack[sp++] = p + W; } }
    }
    // 선 픽셀은 가장 가까운 칸 번호를 물려받아(최대 4px) 채울 때 선 밑 빈틈이 안 생기게
    for (let pass = 0; pass < 4; pass++) {
      const add = [];
      for (let p = 0; p < N; p++) if (!lab[p]) { const x = p % W;
        const v = (x > 0 && lab[p - 1]) || (x < W - 1 && lab[p + 1]) || (p >= W && lab[p - W]) || (p < N - W && lab[p + W]); if (v) add.push(p, v); }
      for (let i = 0; i < add.length; i += 2) lab[add[i]] = -add[i + 1];
      for (let i = 0; i < add.length; i += 2) lab[add[i]] = add[i + 1];
    }
    P.labels = lab; P.nLabels = n; P.regionMasks.clear();
    // 칸 크기 — 바깥(가장 큰, 가장자리에 닿는 칸)을 알아 둔다
    P.outside = lab[0] || 0;
  }
  function labelAt(x, y) { if (!P.labels) return 0; x = Math.max(0, Math.min(W - 1, x | 0)); y = Math.max(0, Math.min(H - 1, y | 0)); return Math.abs(P.labels[y * W + x]); }
  function regionMask(L) {
    if (P.regionMasks.has(L)) return P.regionMasks.get(L);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d'); const id = x.createImageData(W, H); const d = id.data, lab = P.labels;
    for (let p = 0; p < lab.length; p++) if (lab[p] === L) d[p * 4 + 3] = 255;
    x.putImageData(id, 0, 0);
    if (P.regionMasks.size > 24) P.regionMasks.delete(P.regionMasks.keys().next().value);
    P.regionMasks.set(L, c); return c;
  }

  /* ---------- 획 그리기 ---------- */
  const isBrush = st => st.eraser || (st.media && st.media !== 'fill' && st.media !== 'sticker');
  /* 엔진에 보낼 획: 붓 이름·크기 이름(k)·2048 기준 굵기(n). 크기 이름이 없는 예전·자동 획은 w 에서 고른다 */
  function brushSt(st) {
    if (!st.k) st.k = sizeKeyOf(st);
    if (!st.n) st.n = XR_SIZES[st.k] * (P.scaleBrush || 1);
    return XR_MEDIA.includes(st.media) || st.eraser ? st : { ...st, media: 'oil' };
  }
  /* 엔진이 그린 결과(그 전 그림 + 새 획)를 ctx 에 옮긴다. 선 안에만이면 그 칸만 바꾼다 */
  function applyResult(ctx, st, out) {
    ctx.save();
    if (st.clip && st.region) {
      const m = regionMask(st.region);
      tmpCtx.save(); tmpCtx.globalCompositeOperation = 'copy'; tmpCtx.drawImage(out, 0, 0);
      tmpCtx.globalCompositeOperation = 'destination-in'; tmpCtx.drawImage(m, 0, 0); tmpCtx.restore();
      ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(m, 0, 0);
      ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(tmp, 0, 0);
    } else { ctx.globalCompositeOperation = 'copy'; ctx.drawImage(out, 0, 0); }
    ctx.restore();
  }
  function drawStroke(ctx, st) {
    const pts = st.pts; if (!pts.length) return;
    if (st.media === 'fill') {
      const L = st.region; if (!L) return; const m = regionMask(L);
      tmpCtx.clearRect(0, 0, W, H); tmpCtx.globalCompositeOperation = 'source-over'; tmpCtx.drawImage(m, 0, 0);
      tmpCtx.globalCompositeOperation = 'source-in'; tmpCtx.fillStyle = st.color; tmpCtx.fillRect(0, 0, W, H); tmpCtx.globalCompositeOperation = 'source-over';
      ctx.drawImage(tmp, 0, 0); return;
    }
    if (isBrush(st)) { applyResult(ctx, st, renderStroke(W, H, brushSt(st), ctx.canvas, bg)); return; }
    if (st.media === 'sticker') {
      ctx.save(); ctx.translate(pts[0].x, pts[0].y); if (st.rot) ctx.rotate(st.rot);
      ctx.font = `${st.size}px "Segoe UI Emoji","Noto Color Emoji","Apple Color Emoji",serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(st.sticker, 0, 0); ctx.restore();
    }
  }

  /* ---------- 기록·되돌리기 ----------
   * 무거운 획이 쌓이면 쉼표(그림 한 장)를 찍어 두고, 되돌릴 때는 가장 가까운 쉼표부터 다시 그린다. 무게는 붓 엔진 원본과 같다
   * (유화·수채 1 + 점 120개마다 1, 채우기 .6, 반짝이 .4, 나머지 .15 — 합이 1.5 를 넘으면 쉼표). 쉼표는 새 획을 그리기 직전에 찍으므로
   * 대칭 붓이 덧붙인 복사 획까지 담긴다. 쉼표는 최대 10장(1024 그림이면 약 40MB). */
  const CK_WEIGHT = 1.5, CK_MAX = 10;
  const weightOf = s => s.media === 'fill' ? .6 : s.eraser || s.media === 'sticker' ? .15 : s.media === 'oil' || s.media === 'water' ? 1 + s.pts.length / 120 : s.media === 'glitter' ? .4 : .15;
  function snapshot() { const c = document.createElement('canvas'); c.width = W; c.height = H; c.getContext('2d').drawImage(paintCv, 0, 0); return c; }
  function commit(st, out) {
    const from = P.checkpoints.length ? P.checkpoints[P.checkpoints.length - 1].n : 0; let w = 0;
    for (let i = from; i < P.strokes.length; i++) w += weightOf(P.strokes[i]);
    if (w >= CK_WEIGHT) { P.checkpoints.push({ n: P.strokes.length, c: snapshot() }); if (P.checkpoints.length > CK_MAX) P.checkpoints.splice(0, 1); }
    P.strokes.push(st); P.redoStack.length = 0; if (out) applyResult(paintCtx, st, out); else drawStroke(paintCtx, st);
    P.onChange?.('stroke', st);
  }
  function rebuild() {
    const n = P.strokes.length; const cp = [...P.checkpoints].reverse().find(c => c.n <= n);
    paintCtx.clearRect(0, 0, W, H); let from = 0;
    if (cp) { paintCtx.drawImage(cp.c, 0, 0); from = cp.n; } else if (P.base) paintCtx.drawImage(P.base, 0, 0);
    for (let i = from; i < n; i++) drawStroke(paintCtx, P.strokes[i]);
  }
  P.undo = () => { stkDone(); if (!P.strokes.length) return false; P.redoStack.push(P.strokes.pop()); P.checkpoints = P.checkpoints.filter(c => c.n <= P.strokes.length); rebuild(); P.onChange?.('undo'); return true; };
  P.redo = () => { stkDone(); if (!P.redoStack.length) return false; const st = P.redoStack.pop(); P.strokes.push(st); drawStroke(paintCtx, st); P.onChange?.('redo'); return true; };
  P.clear = () => { stkDone(); P.base = snapshotEmpty(); P.strokes = []; P.redoStack = []; P.checkpoints = []; paintCtx.clearRect(0, 0, W, H); P.onChange?.('clear'); };
  function snapshotEmpty() { return null; }
  P.canUndo = () => P.strokes.length > 0; P.canRedo = () => P.redoStack.length > 0;

  /* ---------- 손가락 ----------
   * 붓은 그리는 동안 엔진(live)이 그린다. 엔진 화면(종이색 + 그 전 그림 + 붓끝)을 미리보기 층에 옮기고, 그동안 칠 판은 가린다
   * (선 안에만이면 그 칸만 덮고 칠 판은 그대로 둔다). 손을 떼면 엔진 붓 층을 칠 판으로 받는다. */
  let cur = null, pid = null, seed = (Math.random() * 2 ** 31) | 0, eng = null, pv = 0, tapAt = null, stk = null;
  const toLocal = e => { const r = lineCv.getBoundingClientRect(); return { x: (e.clientX - r.left) / r.width * W, y: (e.clientY - r.top) / r.height * H }; };
  host.addEventListener('pointerdown', e => {
    if (pid !== null) return; stkDone(); pid = e.pointerId; host.setPointerCapture?.(e.pointerId); const p = toLocal(e); const T = P.tool;
    tapAt = { id: e.pointerId, n: P.strokes.length };   // 두 번째 손가락이 바로 닿으면 이 톡으로 생긴 채우기·스티커를 무른다
    if (T.sticker) { const base = stickerEdit ? snapshot() : null, i0 = P.strokes.length;
      commit({ media: 'sticker', sticker: T.sticker, size: stickerBase(P, T.sticker), pts: [p], rot: (Math.random() - .5) * .5, seed: seed++ }); pid = null;
      // 대칭 붓처럼 복사본이 같이 붙으면(획이 둘 이상 늘면) 하나만 옮길 수 없으니 고치기 상자를 띄우지 않는다
      if (stickerEdit && P.strokes.length === i0 + 1) { stk = { i: i0, base }; stkShow(); } return; }
    if (T.pick) { pid = null; const x = Math.max(0, Math.min(W - 1, p.x | 0)), y = Math.max(0, Math.min(H - 1, p.y | 0));   // 고학년 「색 집기」
      let d = paintCtx.getImageData(x, y, 1, 1).data; if (d[3] < 40) d = bgCtx.getImageData(x, y, 1, 1).data;
      P.onPick?.('#' + [d[0], d[1], d[2]].map(n => n.toString(16).padStart(2, '0')).join('')); return; }
    if (T.fill) { const L = labelAt(p.x, p.y); if (L && L !== P.outside || L && P.allowOutside) commit({ media: 'fill', color: T.color, region: L, pts: [p], seed: seed++ }); pid = null; return; }
    const k = SIZE_MAP[T.size] || 'mid';
    // 확대해 칠할 때 화면에 보이는 굵기가 같도록 배율로 나눈다(XR Canvas brushSize). 획을 만드는 이때 정해 두므로 나중에 배율이 바뀌어도 그린 획은 그대로
    const zk = view.z > 1.001 ? view.z : 1;
    cur = { media: T.media, color: T.color, size: T.size, k, n: Math.max(1.5, XR_SIZES[k] * (P.scaleBrush || 1) / zk), w: Math.max(1.5, SIZES[T.size] * (P.scaleBrush || 1) / zk),
      eraser: T.eraser, clip: T.clip, region: T.clip ? labelAt(p.x, p.y) : 0, pts: [p], seed: seed++ };
    eng = liveBegin(W, H, brushSt(cur), paintCv, bg);
    if (!(cur.clip && cur.region)) paintCv.style.opacity = '0';
    preview();
  });
  host.addEventListener('pointermove', e => {
    if (e.pointerId !== pid || !cur) return;
    let evs = e.getCoalescedEvents ? e.getCoalescedEvents() : []; if (!evs.length) evs = [e];
    for (const ev of evs) { const p = toLocal(ev), l = cur.pts[cur.pts.length - 1]; if (Math.hypot(p.x - l.x, p.y - l.y) > 1.5) { cur.pts.push(p); liveMove(eng, p, W, H); } }
    if (!pv) pv = requestAnimationFrame(preview);
  });
  const end = e => {
    if (e.pointerId !== pid) return; pid = null; if (!cur) return;
    const out = liveEnd(eng), st = cur; cur = null; eng = null;
    liveCtx.clearRect(0, 0, W, H); paintCv.style.opacity = ''; commit(st, out);
  };
  host.addEventListener('pointerup', end); host.addEventListener('pointercancel', end);
  function preview() {
    pv = 0; if (!cur || !eng) return;
    liveCtx.save(); liveCtx.globalCompositeOperation = 'copy'; liveCtx.drawImage(eng.view, 0, 0);
    if (cur.clip && cur.region) { liveCtx.globalCompositeOperation = 'destination-in'; liveCtx.drawImage(regionMask(cur.region), 0, 0); }
    liveCtx.restore();
  }

  /* ---------- 두 손가락 확대 — XR Canvas v4.4(2026-08-27)와 같은 방법 (12/13 밤 대표님) ----------
   * 한 손가락은 칠하기, 두 손가락은 확대·이동(1~5배). 확대 중에만 종이 위 가운데에 배율과 「원래대로」 단추가 뜬다.
   * 네 장의 캔버스에 같은 transform 만 건다 — toLocal() 이 getBoundingClientRect() 로 환산하므로 칠하는 좌표 계산은 그대로 맞는다.
   * 두 번째 손가락이 닿는 순간 그리던 획은 버린다(확대하려다 선이 그어지는 사고를 막음). 첫 손가락 톡으로 생긴 채우기·스티커도 무른다. */
  const view = { z: 1, x: 0, y: 0 }, ZMAX = 5, cvs = [bgCv, paintCv, liveCv, lineCv];
  let chip = null;
  if (zoom) {
    cvs.forEach(c => { c.style.transformOrigin = '0 0'; });
    chip = document.createElement('div'); chip.className = 'pp-zoom'; chip.innerHTML = '<span>100%</span><button type="button">원래대로</button>'; host.appendChild(chip);
    chip.addEventListener('pointerdown', e => e.stopPropagation());
    chip.querySelector('button').onclick = () => { view.z = 1; applyView(); };
  }
  const hostScale = () => { const r = host.getBoundingClientRect(); return { r, s: r.width / (host.offsetWidth || 1) }; };   // 무대(fitStage) 배율
  function applyView() {
    const w = host.offsetWidth, h = host.offsetHeight;
    if (view.z <= 1.001) { view.z = 1; view.x = 0; view.y = 0; }
    view.x = Math.min(0, Math.max(w - w * view.z, view.x)); view.y = Math.min(0, Math.max(h - h * view.z, view.y));   // 그림이 칸 밖으로 빠져나가지 않게
    const t = view.z === 1 ? '' : `translate(${view.x}px,${view.y}px) scale(${view.z})`;
    cvs.forEach(c => { c.style.transform = t; });
    if (chip) { chip.classList.toggle('on', view.z > 1.001); chip.firstChild.textContent = Math.round(view.z * 100) + '%'; }
    if (stk) stkShow(); P.onZoom?.(view.z);
  }
  P.resetZoom = () => { view.z = 1; applyView(); }; P.zoomLevel = () => view.z;
  const ptrs = new Map(); let gest = null;
  host.addEventListener('pointerdown', e => {
    if (!zoom || e.target.closest?.('.pp-zoom,.pp-stk')) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 2 && !gest) {
      if (cur) { cur = null; eng = null; liveCtx.clearRect(0, 0, W, H); paintCv.style.opacity = ''; }   // 그리던 획 버림
      if (tapAt && ptrs.has(tapAt.id) && P.strokes.length > tapAt.n) { stk = null; stkBox && stkBox.classList.remove('on');   // 첫 손가락 톡으로 생긴 것 무름
        P.strokes.length = tapAt.n; P.checkpoints = P.checkpoints.filter(c => c.n <= P.strokes.length); rebuild(); P.onChange?.('undo'); }
      pid = null; tapAt = null;
      const [a, b] = [...ptrs.values()], { r, s } = hostScale();
      gest = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, z: view.z, mx: ((a.x + b.x) / 2 - r.left) / s, my: ((a.y + b.y) / 2 - r.top) / s, px: view.x, py: view.y };
    }
    if (gest) e.stopImmediatePropagation();
  }, true);
  host.addEventListener('pointermove', e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (!gest) return; e.stopImmediatePropagation();
    const [a, b] = [...ptrs.values()]; if (!a || !b) return;
    const { r, s } = hostScale(), mx = ((a.x + b.x) / 2 - r.left) / s, my = ((a.y + b.y) / 2 - r.top) / s;
    const nz = Math.min(ZMAX, Math.max(1, gest.z * Math.hypot(a.x - b.x, a.y - b.y) / gest.d));
    view.x = mx - (gest.mx - gest.px) / gest.z * nz; view.y = my - (gest.my - gest.py) / gest.z * nz; view.z = nz;   // 두 손가락 가운데 아래 그림 자리가 그대로 머물게
    applyView();
  }, true);
  const lift = e => { ptrs.delete(e.pointerId); if (gest && ptrs.size < 2) { gest = null; e.stopImmediatePropagation(); } };
  host.addEventListener('pointerup', lift, true); host.addEventListener('pointercancel', lift, true);
  if (zoom && typeof ResizeObserver === 'function') new ResizeObserver(() => applyView()).observe(host);

  /* ---------- 스티커 고치기 — XR Canvas(2026-10-06)와 같은 방법 ----------
   * 방금 붙인 스티커 둘레에 점선 상자가 뜬다. 상자를 끌면 옮겨지고, 오른쪽 아래 손잡이를 돌리면 크기와 각도가 함께 바뀐다(처음 크기의 0.4~4배).
   * 왼쪽 위 ✕ 는 지우기. 그림 다른 곳을 누르거나 되돌리기·다른 도구를 고르면 확정. */
  let stkBox = null;
  if (stickerEdit) {
    stkBox = document.createElement('div'); stkBox.className = 'pp-stk';
    stkBox.innerHTML = '<button type="button" class="pp-stk-del" aria-label="스티커 지우기">✕</button><div class="pp-stk-rot" aria-label="크기·회전"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg></div>';
    host.appendChild(stkBox);
    let drag = null;
    const center = () => { const st = P.strokes[stk.i], { r, s } = hostScale(), k = host.offsetWidth / W * view.z * s;
      return { x: r.left + (view.x * s) + st.pts[0].x * k, y: r.top + (view.y * s) + st.pts[0].y * k, k }; };
    stkBox.addEventListener('pointerdown', e => {
      if (!stk) return; e.stopPropagation(); e.preventDefault(); try { stkBox.setPointerCapture(e.pointerId); } catch { /* 옛 웹뷰 */ }
      const st = P.strokes[stk.i], c = center();
      if (e.target.closest('.pp-stk-del')) { P.strokes.splice(stk.i, 1); P.checkpoints = P.checkpoints.filter(cp => cp.n <= P.strokes.length);
        paintCtx.save(); paintCtx.globalCompositeOperation = 'copy'; paintCtx.drawImage(stk.base, 0, 0); paintCtx.restore();
        stk = null; stkBox.classList.remove('on'); P.onChange?.('undo'); return; }
      drag = e.target.closest('.pp-stk-rot')
        ? { m: 'rot', a0: Math.atan2(e.clientY - c.y, e.clientX - c.x), d0: Math.hypot(e.clientX - c.x, e.clientY - c.y), rot0: st.rot || 0, size0: st.size }
        : { m: 'move', x0: e.clientX, y0: e.clientY, p0: { ...st.pts[0] } };
    });
    stkBox.addEventListener('pointermove', e => {
      if (!drag || !stk) return; const st = P.strokes[stk.i], c = center();
      if (drag.m === 'move') st.pts[0] = { x: Math.max(0, Math.min(W, drag.p0.x + (e.clientX - drag.x0) / c.k)), y: Math.max(0, Math.min(H, drag.p0.y + (e.clientY - drag.y0) / c.k)) };
      else { const base = stickerBase(P, st.sticker), d = Math.hypot(e.clientX - c.x, e.clientY - c.y);
        st.rot = drag.rot0 + (Math.atan2(e.clientY - c.y, e.clientX - c.x) - drag.a0);
        st.size = Math.max(base * .4, Math.min(base * 4, drag.size0 * d / Math.max(10, drag.d0))); }
      paintCtx.save(); paintCtx.globalCompositeOperation = 'copy'; paintCtx.drawImage(stk.base, 0, 0); paintCtx.restore();
      drawStroke(paintCtx, st); stkShow();
    });
    const up = () => { if (drag && stk) P.onChange?.('sticker', P.strokes[stk.i]); drag = null; };
    stkBox.addEventListener('pointerup', up); stkBox.addEventListener('pointercancel', up);
  }
  function stkShow() {
    if (!stk || !stkBox) return; const st = P.strokes[stk.i]; if (!st) { stk = null; stkBox.classList.remove('on'); return; }
    const k = host.offsetWidth / W * view.z, x = view.x + st.pts[0].x * k, y = view.y + st.pts[0].y * k, w = Math.max(70, st.size * k * 1.35);
    Object.assign(stkBox.style, { width: w + 'px', height: w + 'px', left: (x - w / 2) + 'px', top: (y - w / 2) + 'px', transform: `rotate(${st.rot || 0}rad)` });
    stkBox.classList.add('on');
  }
  function stkDone() { if (!stk) return; stk = null; stkBox?.classList.remove('on'); }
  P.stkDone = stkDone;

  /** 칠 + 밑그림을 한 장으로(텍스처·저장용) */
  P.compose = ({ withBg = true, size } = {}) => {
    const c = document.createElement('canvas'); c.width = size || W; c.height = size ? Math.round(size * H / W) : H; const x = c.getContext('2d');
    if (withBg) x.drawImage(bgCv, 0, 0, c.width, c.height); x.drawImage(paintCv, 0, 0, c.width, c.height); x.drawImage(lineCv, 0, 0, c.width, c.height); return c;
  };
  /** 칠해진 비율(칸 안만 셈) — 기록용 '그림 계량' */
  P.coverage = () => {
    const d = paintCtx.getImageData(0, 0, W, H).data, lab = P.labels; let inside = 0, painted = 0;
    for (let p = 0; p < W * H; p += 7) { const L = lab ? Math.abs(lab[p]) : 1; if (L && L !== P.outside) { inside++; if (d[p * 4 + 3] > 40) painted++; } }
    return inside ? painted / inside : 0;
  };
  /** 흰 종이(칸 없음)에서 칠해진 비율 — 판 전체를 센다 */
  P.paintedRatio = (step = 16) => paintedRatio(paintCtx.getImageData(0, 0, W, H).data, step);
  P.colorsUsed = () => [...new Set(P.strokes.filter(s => s.color && !s.eraser).map(s => s.color))];
  P.setLineArt = setLineArt; P.labelAt = labelAt; P.drawStroke = drawStroke; P.bg = bg;
  setLineArt(lineArt, lineImage);
  if (/[?&]padtest\b/.test(location.search)) globalThis.__ssokPad = P;   // tools/test_xrbrush.mjs 용
  return P;
}
