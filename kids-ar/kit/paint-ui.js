// 공용 색칠 화면 — XR Canvas 색칠 화면과 같은 배치로 그림판을 띄운다.
// mountPaint(section, { title, cta, onDone, lineArt, suggested, stickers, level, aspect })
import { createPaint } from './paint.js';
import { sfx, say, toast, modal, noteSession } from './kit.js';

export const BASIC24 = ['#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#8e24aa', '#ff8a80', '#ffcc80', '#fff59d', '#a5d6a7', '#90caf9', '#ce93d8',
  '#b71c1c', '#8d5524', '#c49a3a', '#1b5e20', '#1a237e', '#ec407a', '#000000', '#616161', '#bdbdbd', '#ffffff', '#ffd3b6', '#e0b080'];
export const STICKERS = ['🌸', '🌻', '🍁', '❄️', '⭐', '🌙', '☀️', '🌈', '🦋', '🐝', '🐞', '🐦', '🐟', '🍀', '☁️', '💧', '🔥', '🎈', '❤️', '💎', '🐯', '🐉', '🌊', '🏔️'];
const sizeSvg = w => `<svg viewBox="0 0 52 22"><path d="M4 14 C 14 4, 24 20, 34 10 S 46 8, 48 10" fill="none" stroke="#9aa7b0" stroke-width="${w}" stroke-linecap="round"/></svg>`;

export function mountPaint(sec, { title = '색칠하기', icon = '🎨', cta = '다 했어요', onDone, onHome, lineArt, lineImage, width = 1024, height = 1024,
  suggested = [], stickers = STICKERS, level = 2, tip = '한 손가락으로 칠해요 · 두 손가락으로 벌리면 크게 봐요 · 칸을 톡 누르면 채우기', bg = '#ffffff', zoom = true, stickerEdit = true } = {}) {
  // 단계별 도구(2026-12-11 단계차별화 설계서 3-4): data-lv 가 붙은 단추는 그 단계부터 보인다
  sec.classList.add('pscreen'); if (level === 1) sec.classList.add('simple'); sec.dataset.plv = level;
  sec.innerHTML = `
  <div class="topbar"><div class="title"><button class="home" data-a="home">⌂</button>${icon} ${title}</div>
    <div class="tip">${tip}</div>
    <button class="btn ur" data-a="undo" aria-label="되돌리기">↶</button><button class="btn ur" data-a="redo" aria-label="다시 하기">↷</button>
    <button class="btn cta mid" data-a="done" style="min-height:58px;font-size:26px;padding:6px 34px">${cta}</button></div>
  <div class="lp">
    <div class="pgroup g2"><h4>그림 도구</h4>
      <button class="lp-btn" data-m="crayon"><span class="ic">🖍️</span>크레파스</button>
      <button class="lp-btn" data-lv="2" data-m="water"><span class="ic">🖌️</span>수채화 붓</button>
      <button class="lp-btn" data-m="rainbow"><span class="ic">🌈</span>무지개 붓</button>
      <button class="lp-btn" data-m="neon"><span class="ic">💡</span>네온 붓</button>
      <button class="lp-btn" data-m="glitter"><span class="ic">✨</span>반짝이 붓</button>
      <button class="lp-btn" data-lv="3" data-m="pencil"><span class="ic">✏️</span>연필</button>
      <button class="lp-btn" data-lv="3" data-m="oil"><span class="ic">🎨</span>유화 붓</button></div>
    <div class="pgroup gs"><h4>붓 크기</h4>
      ${[['fine', '세필', 2, 3], ['small', '작은 붓', 4, 3], ['mid', '중간 붓', 7, 2], ['wide', '넓은 붓', 10, 0], ['xl', '아주 넓은 붓', 14, 0]].map(([k, n, w, l]) =>
        `<button class="lp-btn" ${l ? `data-lv="${l}"` : ''} data-s="${k}">${sizeSvg(w)}${n}</button>`).join('')}</div>
    <div class="pgroup g2"><h4>편리한 도구</h4>
      <button class="lp-btn" data-t="eraser"><span class="ic">🧽</span>지우개</button>
      <button class="lp-btn" data-t="fill"><span class="ic">🪣</span>채우기</button>
      <button class="lp-btn" data-lv="2" data-t="clip"><span class="ic">⭕</span>선 안에만</button>
      <button class="lp-btn" data-lv="3" data-t="mix"><span class="ic">🎚️</span>색 만들기</button>
      <button class="lp-btn" data-lv="3" data-t="pick"><span class="ic">💧</span>색 집기</button></div>
  </div>
  <div class="pwrap"><div class="paper-host"></div></div>
  <div class="rp">
    <!-- 오른쪽 색 칸(12/13 오후): 붓 엔진 인계(F:\dev\붓엔진_인계_20261210 참고_그림판앱_app.js)·XR Canvas 색칠 화면과 같은 구성 —
         현재 색상 · 어울리는 색 · 기본 색 6열×4줄 · 최근 사용(실제로 칠한 색만 5개) · 더 많은 색(색 상자 + 색상 막대 + R·G·B, 손을 떼면 바로 적용) -->
    <div class="xc-card xc-main"><div class="xc-cur"><i></i>현재 색상</div>
      ${suggested.length ? `<div class="xc-t">이 그림에 어울리는 색</div><div class="xpal sug" style="--n:${Math.max(6, suggested.length)}">${suggested.map(c => `<button data-c="${c}" style="background:${c}" aria-label="색 ${c}"></button>`).join('')}</div>` : ''}
      <div class="xc-t">기본 색</div><div class="xpal basic">${BASIC24.map(c => `<button data-c="${c}" style="background:${c}" aria-label="색 ${c}"></button>`).join('')}</div>
      <div class="xc-t">최근 사용</div><div class="xrecent"></div></div>
    <div class="xc-card xc-pick"><div class="xc-t">더 많은 색 <small>톡 하면 바로 적용</small></div>
      <div class="pick-body"><div class="sb"><i class="sbc"></i></div><div class="hue"><i class="huec"></i></div>
        <div class="rgb">${['R', 'G', 'B'].map((n, k) => `<label>${n}<input data-ch="${k}" inputmode="numeric" aria-label="${n}" /></label>`).join('')}</div></div></div>
  </div>
  <div class="stbar"><div class="lb">스티커 꾸미기<small>옆으로 밀어 더 보기</small></div>
    <div class="stlist">${stickers.map(s => `<button data-st="${s}">${s}</button>`).join('')}</div></div>`;
  const q = s => sec.querySelector(s), qa = s => sec.querySelectorAll(s);
  // 안내 글이 한 줄에 다 안 들어가면 두 줄로 작게(화면이 보일 때 크기가 생기므로 크기 바뀔 때마다 다시 잰다)
  const tipEl = q('.tip');
  const fitTip = () => { tipEl.classList.remove('two'); if (tipEl.clientWidth > 0 && tipEl.scrollWidth > tipEl.clientWidth + 1) tipEl.classList.add('two'); };
  if (typeof ResizeObserver === 'function') new ResizeObserver(fitTip).observe(tipEl); else requestAnimationFrame(fitTip);
  // 종이 크기: 가운데 칸에 맞춰 비율 유지
  const host = q('.paper-host');
  const fit = () => { const box = q('.pwrap').getBoundingClientRect(), sc = box.width / q('.pwrap').offsetWidth || 1;
    const bw = q('.pwrap').offsetWidth - 16, bh = q('.pwrap').offsetHeight - 16, k = Math.min(bw / width, bh / height);
    host.style.width = width * k + 'px'; host.style.height = height * k + 'px'; };
  // 두 손가락 확대·스티커 고치기 상자(12/13 밤 대표님 — XR Canvas 와 같은 방법). 놀이가 zoom:false · stickerEdit:false 로 끌 수 있다
  const pad = createPaint(host, { width, height, lineArt, lineImage, bg, zoom, stickerEdit });
  // 종이 밖(도구·색·스티커 단추)을 누르면 스티커 고치기를 끝낸다
  sec.addEventListener('pointerdown', e => { if (!e.target.closest('.paper-host')) pad.stkDone?.(); }, true);
  fit(); requestAnimationFrame(fit); addEventListener("resize", fit);
  const recent = [];   // 최근 사용: 실제로 칠한 색만(고르기만 한 색은 안 올림), 최대 5개 — 인계 그림판과 같다
  let hsb = { h: 0, s: 1, b: 1 };
  function refresh() {
    const T = pad.tool;
    qa('[data-m]').forEach(b => b.classList.toggle('on', !T.eraser && !T.fill && !T.sticker && b.dataset.m === T.media));
    qa('[data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === T.size));
    q('[data-t="eraser"]').classList.toggle('on', T.eraser); q('[data-t="fill"]').classList.toggle('on', T.fill); q('[data-t="clip"]').classList.toggle('on', T.clip); q('[data-t="pick"]').classList.toggle('on', !!T.pick);
    qa('.xpal button, .xrecent button').forEach(b => b.classList.toggle('on', b.dataset.c === T.color && !T.eraser));
    qa('[data-st]').forEach(b => b.classList.toggle('on', b.dataset.st === T.sticker));
    q('.xc-cur i').style.background = T.color;
    q('[data-a="undo"]').disabled = !pad.canUndo(); q('[data-a="redo"]').disabled = !pad.canRedo();
  }
  function pickColor(c) { sfx.pluck(330 + BASIC24.indexOf(c) * 20, { vol: .35 }); pad.tool.color = c; pad.tool.eraser = false; pad.tool.sticker = null;
    // 고르개에서 고른 색이면 손잡이를 그대로 둔다(빨강 끝 359.9° 가 0° 로 튀지 않게)
    if (hsbHex(hsb) !== c.toLowerCase()) hsb = rgbToHsb(...hexRgb(c));
    paintSB(); refresh(); }
  function pushRecent(c) {
    if (!c || recent[0] === c) return; const i = recent.indexOf(c); if (i >= 0) recent.splice(i, 1); recent.unshift(c); recent.length = Math.min(recent.length, 5);
    const r = q('.xrecent'); r.innerHTML = recent.map(x => `<button data-c="${x}" style="background:${x}" aria-label="색 ${x}"></button>`).join('');
    r.querySelectorAll('button').forEach(b => b.onclick = () => pickColor(b.dataset.c)); refresh();
  }
  // 더 많은 색: 색 상자(진하기·밝기)와 색상 막대는 끄는 동안 미리 보이고, 손을 떼면 바로 적용 · R·G·B 칸은 고치면 적용
  const sbEl = q('.xc-pick .sb'), hueEl = q('.xc-pick .hue');
  function paintSB() {
    const [r, g, b] = hsbToRgb(hsb.h, 1, 1);
    sbEl.style.background = `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, rgb(${r | 0},${g | 0},${b | 0}))`;
    q('.sbc').style.left = (hsb.s * 100) + '%'; q('.sbc').style.top = ((1 - hsb.b) * 100) + '%'; q('.huec').style.left = (hsb.h / 360 * 100) + '%';
    const rgb = hsbToRgb(hsb.h, hsb.s, hsb.b).map(v => v | 0); qa('.xc-pick .rgb input').forEach(el => { el.value = rgb[+el.dataset.ch]; });
  }
  const applyPicked = () => { stats.mixed++; pickColor(hsbHex(hsb)); };
  [[sbEl, e => { const r = sbEl.getBoundingClientRect(); hsb.s = clamp01((e.clientX - r.left) / r.width); hsb.b = 1 - clamp01((e.clientY - r.top) / r.height); paintSB(); }],
   [hueEl, e => { const r = hueEl.getBoundingClientRect(); hsb.h = Math.min(359.9, clamp01((e.clientX - r.left) / r.width) * 360); paintSB(); }]].forEach(([el, fn]) => {
    let dn = false;
    el.addEventListener('pointerdown', e => { dn = true; try { el.setPointerCapture(e.pointerId); } catch { /* 옛 웹뷰 */ } fn(e); });
    el.addEventListener('pointermove', e => { if (dn) fn(e); });
    const up = () => { if (!dn) return; dn = false; applyPicked(); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  });
  qa('.xc-pick .rgb input').forEach(el => el.addEventListener('change', () => {
    const v = [...qa('.xc-pick .rgb input')].map(x => Math.min(255, Math.max(0, +x.value || 0))); hsb = rgbToHsb(...v); paintSB(); applyPicked();
  }));
  // 「더 많은 색」은 늘 펴 둔다(12/13 밤 대표님 — 눌러서 열지 않게). 색 상자가 남은 높이만큼 줄었다 늘었다 한다
  // 과정 값(고학년 분석 렌즈용): 되돌린 횟수·쓴 붓·만든 색 — 「다 했어요」 때 이번 판 기록에 붙인다
  const stats = { edits: 0, brushes: new Set(['crayon']), mixed: 0, picked: 0 };
  qa('[data-m]').forEach(b => b.onclick = () => { sfx.click(); stats.brushes.add(b.dataset.m); Object.assign(pad.tool, { media: b.dataset.m, eraser: false, fill: false, sticker: null, pick: false }); refresh(); });
  q('[data-t="mix"]').onclick = async () => { sfx.click(); const c = await mixColor(pad.tool.color); if (c) { stats.mixed++; pickColor(c); } };
  q('[data-t="pick"]').onclick = () => { sfx.click(); Object.assign(pad.tool, { pick: !pad.tool.pick, fill: false, sticker: null }); if (pad.tool.pick) toast('색을 가져올 곳을 톡 눌러요'); refresh(); };
  pad.onPick = c => { stats.picked++; pad.tool.pick = false; pickColor(c); toast('그 색을 집었어요'); };
  qa('[data-s]').forEach(b => b.onclick = () => { sfx.click(); pad.tool.size = b.dataset.s; pad.tool.fill = false; pad.tool.sticker = null; refresh(); });
  q('[data-t="eraser"]').onclick = () => { sfx.click(); Object.assign(pad.tool, { eraser: !pad.tool.eraser, fill: false, sticker: null }); refresh(); };
  q('[data-t="fill"]').onclick = () => { sfx.click(); Object.assign(pad.tool, { fill: !pad.tool.fill, eraser: false, sticker: null }); if (pad.tool.fill) toast('칠할 칸을 톡 눌러요'); refresh(); };
  q('[data-t="clip"]').onclick = () => { sfx.click(); pad.tool.clip = !pad.tool.clip; toast(pad.tool.clip ? '선 밖으로 안 나가요' : '선 밖에도 칠할 수 있어요'); refresh(); };
  qa('.xpal button').forEach(b => b.onclick = () => pickColor(b.dataset.c));
  qa('[data-st]').forEach(b => b.onclick = () => { sfx.pop(); pad.tool.sticker = pad.tool.sticker === b.dataset.st ? null : b.dataset.st; pad.tool.fill = false; pad.tool.eraser = false; if (pad.tool.sticker) toast('붙일 곳을 톡!'); refresh(); });
  q('[data-a="undo"]').onclick = () => { sfx.click(); if (pad.undo()) stats.edits++; refresh(); };
  q('[data-a="redo"]').onclick = () => { sfx.click(); pad.redo(); refresh(); };
  q('[data-a="done"]').onclick = () => { sfx.great(); noteSession({ edits: stats.edits, brushes: [...stats.brushes], mixed: stats.mixed, picked: stats.picked }); onDone?.(pad); };
  q('[data-a="home"]').onclick = () => { sfx.click(); onHome?.(); };
  pad.onChange = (k, st) => { if (k === 'stroke') { if (st.media === 'fill') sfx.pop(); else if (st.media === 'sticker') sfx.coin();
    if (!st.eraser && st.media !== 'sticker' && st.media !== 'rainbow') pushRecent(st.color); }   // 무지개는 고른 색을 안 쓴다
    refresh(); };
  // 단계별 처음 도구: 새싹은 넓은 크레파스 + 채우기를 먼저
  Object.assign(pad.tool, level === 1 ? { media: 'crayon', size: 'xl', fill: true, color: suggested[0] || '#e53935' } : { media: 'crayon', size: 'mid', color: suggested[0] || '#e53935' });
  hsb = rgbToHsb(...hexRgb(pad.tool.color)); paintSB(); refresh();
  // 왼쪽 도구 칸이 넘치면(만다라·대칭처럼 도구 묶음이 하나 더 붙으면) 촘촘하게 — 아래 지우개·채우기가 가려져 밀어야만 보이던 것(12/12 터치 점검)
  const lpEl = q('.lp');
  // 넘치면 .tight(사이·높이 줄임), 그래도 넘치면 .tight2(도구 묶음도 세 칸 한 줄) — 고학년은 도구가 많아 마지막 단추가 칸 밖으로 숨었다
  const over = () => lpEl.scrollHeight > lpEl.clientHeight + 2;
  const fitLp = () => { if (!lpEl.clientHeight) return; lpEl.classList.remove('tight', 'tight2'); if (over()) lpEl.classList.add('tight'); if (over()) lpEl.classList.add('tight2'); };
  try { new ResizeObserver(fitLp).observe(lpEl); new MutationObserver(fitLp).observe(lpEl, { childList: true, subtree: true }); } catch { /* 옛 웹뷰 */ }
  addEventListener('sgo-ui-ready', fitLp);   // 12/12 UI 개선 디자인이 늦게 입혀져 단추 크기가 바뀌면 다시 잰다
  return { pad, refresh, fit, stats };
}

/* 더 많은 색(HSB) 계산 — 붓 엔진 인계 그림판과 같은 식 */
const clamp01 = v => Math.max(0, Math.min(1, v));
const hexRgb = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const rgbHex = (r, g, b) => '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
function hsbToRgb(h, s, v) {
  const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c; let r, g, b;
  if (h < 60) [r, g, b] = [c, x, 0]; else if (h < 120) [r, g, b] = [x, c, 0]; else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c]; else if (h < 300) [r, g, b] = [x, 0, c]; else [r, g, b] = [c, 0, x];
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255];
}
function rgbToHsb(r, g, b) {
  r /= 255; g /= 255; b /= 255; const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0;
  if (d) { if (mx === r) h = 60 * (((g - b) / d) % 6); else if (mx === g) h = 60 * ((b - r) / d + 2); else h = 60 * ((r - g) / d + 4); }
  if (h < 0) h += 360; return { h, s: mx ? d / mx : 0, b: mx };
}
const hsbHex = o => rgbHex(...hsbToRgb(o.h, o.s, o.b).map(v => v | 0));

/* 고학년 「색 만들기」: 색상·진하기·밝기 세 막대로 아무 색이나(웹뷰엔 색 고르기 창이 없어 직접 만든다) */
const hex2 = n => Math.round(n).toString(16).padStart(2, '0');
function hsl2hex(h, s, l) {
  s /= 100; l /= 100; const k = n => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = n => 255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1)));
  return '#' + hex2(f(0)) + hex2(f(8)) + hex2(f(4));
}
function hex2hsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return [0, 80, 50];
  const v = parseInt(m[1], 16), r = (v >> 16 & 255) / 255, g = (v >> 8 & 255) / 255, b = (v & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round((h * 60 + 360) % 360), d ? Math.round(d / (1 - Math.abs(2 * l - 1)) * 100) : 0, Math.round(l * 100)];
}
async function mixColor(start) {
  const [h0, s0, l0] = hex2hsl(start);
  const p = modal({ title: '🎚️ 색 만들기', body: '막대를 밀어 나만의 색을 만들어요',
    html: `<div class="mix"><div class="mix-pv" id="mxPv"></div><div class="mix-rows">
      <label>색상<input type="range" id="mxH" min="0" max="359" value="${h0}"></label>
      <label>진하기<input type="range" id="mxS" min="0" max="100" value="${s0}"></label>
      <label>밝기<input type="range" id="mxL" min="8" max="92" value="${l0}"></label></div></div>`,
    buttons: [{ label: '그만', value: false }, { label: '이 색으로', cls: 'cta', value: true }] });
  const H = document.getElementById('mxH'), S = document.getElementById('mxS'), L = document.getElementById('mxL'), pv = document.getElementById('mxPv');
  const cur = () => hsl2hex(+H.value, +S.value, +L.value);
  const draw = () => { pv.style.background = cur(); H.style.background = `linear-gradient(90deg,${[0, 60, 120, 180, 240, 300, 359].map(x => hsl2hex(x, +S.value, +L.value)).join(',')})`;
    S.style.background = `linear-gradient(90deg,${hsl2hex(+H.value, 0, +L.value)},${hsl2hex(+H.value, 100, +L.value)})`;
    L.style.background = `linear-gradient(90deg,#111,${hsl2hex(+H.value, +S.value, 50)},#fff)`; };
  [H, S, L].forEach(el => el.oninput = draw); draw();
  return (await p) ? cur() : null;
}
