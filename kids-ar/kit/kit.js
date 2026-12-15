// 상상온 어린이 체험교실 — 모든 프로그램이 함께 쓰는 틀
// 화면 맞춤 · 아이 단계 · 기록(기기 안에만) · 도장 · 소리(코드 합성) · 목소리 · 알림 · 무입력 · 관리자
// 원칙: 기록은 이 기기 localStorage 에 둔다(바깥 인터넷 전송 없음). 비교는 같은 아이의 지난 기록과만.
//       예외 하나: 교실 서버(강사 노트북)가 /play/ 로 내준 화면이면 그 노트북으로만 모은다(hubsync.js, 설계서 v0.2 9절 2번).
//       또 하나(현장 구성 2차): 선생님이 선생님 화면 설정에 「교실 서버 주소」를 넣으면 기록 묶음과 작품을 그 서버로만 보낸다(hubsync.js·artsend.js).
import { forgivingTap } from './tap.js';
import { dayKey, whoKey, readUsage, writeUsage, addUsage, usedSec, leftSec, prune, minText, KEEP_DAYS, WARN_BEFORE_SEC } from './usage.js';
import { mountSgoUI } from './ui-upgrade/adapter/sgo-ui-adapter.js';
// 12/12 UI 개선 디자인(평평한 아이콘·글자 제목·차분한 단추) — 모든 화면에 입힌다. 옛 모습 비교는 주소 끝에 ?ui=classic
if (!/[?&]ui=classic\b/.test(location.search)) mountSgoUI({ assetBase: new URL('./ui-upgrade/', import.meta.url), mode: 'kids' }).catch(e => console.warn('UI 개선 입히기 실패', e));

export const LEVELS = {
  1: { key: 'sprout', name: '새싹', age: '만 4~6세', icon: '🌱', color: '#7ee0a3' },
  2: { key: 'low',    name: '저학년', age: '7~9세', icon: '🌿', color: '#ffd43c' },
  3: { key: 'high',   name: '고학년', age: '10~12세', icon: '🌳', color: '#ff9fb3' },
};

const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* 저장 못 해도 놀이는 계속 */ } },
};

/* ================= 화면 맞춤 ================= */
let _scale = 1, _stage = null;
export function fitStage(el = document.getElementById('stage')) {
  _stage = el;
  const fit = () => {
    const W = innerWidth, H = innerHeight, aspect = W / H;
    _scale = aspect >= 1.6 ? H / 800 : W / 1280;
    el.style.width = (W / _scale) + 'px';
    el.style.height = (H / _scale) + 'px';
    el.style.transform = `scale(${_scale})`;
    document.documentElement.style.setProperty('--stage-w', (W / _scale) + 'px');
  };
  fit(); addEventListener('resize', fit);
  return el;
}
export const stageScale = () => _scale;
export const stageSize = () => ({ w: innerWidth / _scale, h: innerHeight / _scale });

/* ================= 설정·아이 단계 ================= */
// dayLimitMin: 번호별 하루 놀이 시간(분). 0 = 정하지 않음(기본). 값은 선생님 화면에서만 고른다.
// detail: 자세히 보기(설명·흐름 칩·이야기·단계 단추를 다시 보이기). 기본은 간단히 보기(2026-12-09 대표 지시 — 화면이 복잡해 보임)
const DEFAULT_SETTINGS = { sound: true, music: true, voice: true, volume: 0.8, idleSec: 90, mode: 'exhibit', dayLimitMin: 0, detail: false, demo: false };
export const settings = Object.assign({}, DEFAULT_SETTINGS, LS.get('ssok.settings', {}));
export function saveSettings() { LS.set('ssok.settings', settings); }

export function getProfile() {
  const q = new URLSearchParams(location.search);
  const p = LS.get('ssok.profile', { level: 2, child: null });
  if (q.get('level')) p.level = Math.min(3, Math.max(1, +q.get('level') || 2));
  if (q.has('child')) p.child = q.get('child') || null;
  return p;
}
export function setProfile(p) { LS.set('ssok.profile', p); }

/* ================= 단계 결(2026-12-11 단계차별화 설계서 3절) =================
 * 새싹은 해 보기, 저학년은 도전하기, 고학년은 설계·탐구하기. <html data-lv> 로 화면 결을 바꾸고,
 * 놀이 한 판의 과정 값(고쳐 그리기·고른 과제·별 미션·작가 노트)은 noteSession 으로 모아 기록에 붙인다. */
export const lv = () => getProfile().level;
/** 단계별 문장: lvText({1:'짠!', 2:'완성!', 3:'완성했습니다'}) — 없는 단계는 저학년 문장 */
export const lvText = map => map[lv()] ?? map[2];
export function applyLevel(level = lv()) { document.documentElement.dataset.lv = level; }
const _sess = {};
/** 이번 판 과정 값을 모아 두면 다음 saveRecord 에 함께 남는다 */
export function noteSession(o) { Object.assign(_sess, o); }

/* ================= 기록 ================= */
const REC_KEY = 'ssok.records.v1';
export function saveRecord(programId, data) {
  const prof = getProfile();
  const all = LS.get(REC_KEY, []);
  const rec = { id: programId, at: Date.now(), level: prof.level, child: prof.child, ..._sess, ...data };
  for (const k in _sess) delete _sess[k];
  // 한 단계 올려 보기(재설계서 v0.2 2-3): 아이가 골라서 이번 한 판만 위 단계로 했을 때 표시만 남긴다
  if (new URLSearchParams(location.search).get('up') === '1') rec.up = 1;
  // 둘러보기(체험판, 선생님 설정): 기록을 남기지 않는다
  if (settings.demo) return rec;
  all.push(rec);
  while (all.length > 3000) all.shift();
  LS.set(REC_KEY, all);
  return rec;
}
export function records(programId, { child = getProfile().child, level } = {}) {
  return LS.get(REC_KEY, []).filter(r => r.id === programId && r.child === child && (level == null || r.level === level));
}
export function allRecords() { return LS.get(REC_KEY, []); }
/** 이 아이의 이 놀이 마지막 기록에 값 더하기(결과 화면에서 쓴 작가 노트 등) */
export function amendLast(programId, patch) {
  if (settings.demo) return null;   // 둘러보기는 기록을 남기지 않으니 예전 기록을 고치지도 않는다
  const all = LS.get(REC_KEY, []), who = getProfile().child;
  for (let i = all.length - 1; i >= 0; i--) if (all[i].id === programId && all[i].child === who) { Object.assign(all[i], patch); LS.set(REC_KEY, all); return all[i]; }
  return null;
}

/* 도장 — 같은 아이(번호 없으면 이 기기) 기준으로 처음 받을 때만 새 도장 */
export function awardStamp(programId, stampId) {
  if (settings.demo) return false;
  const who = getProfile().child || '_';
  const all = LS.get('ssok.stamps.v1', {});
  const key = `${who}|${programId}`;
  all[key] = all[key] || [];
  if (all[key].includes(stampId)) return false;
  all[key].push(stampId); LS.set('ssok.stamps.v1', all);
  return true;
}
export function stampsOf(programId) {
  const who = getProfile().child || '_';
  return LS.get('ssok.stamps.v1', {})[`${who}|${programId}`] || [];
}

/* ================= 소리(전부 코드 합성 — 외부 음원 없음) ================= */
class Sound {
  constructor() { this.ctx = null; this.master = null; this.musicGain = null; this._bgm = null; this._buf = {}; }
  unlock() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain(); this.master.gain.value = settings.volume; this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain(); this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain(); this.musicGain.gain.value = 0.22; this.musicGain.connect(this.master);
  }
  get ok() { return !!this.ctx && settings.sound; }
  _env(g, t, a, d, peak = 1) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  tone(freq, { type = 'sine', dur = .18, vol = .4, at = 0, slide = 0, attack = .005 } = {}) {
    if (!this.ok) return; const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq * slide), t + dur);
    this._env(g, t, attack, dur, vol); o.connect(g); g.connect(this.sfxGain); o.start(t); o.stop(t + attack + dur + .05);
  }
  noise({ dur = .12, vol = .3, at = 0, freq = 1800, q = 1, type = 'bandpass' } = {}) {
    if (!this.ok) return; const c = this.ctx, t = c.currentTime + at;
    const len = Math.ceil(c.sampleRate * dur), b = c.createBuffer(1, len, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const s = c.createBufferSource(); s.buffer = b; const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = vol; s.connect(f); f.connect(g); g.connect(this.sfxGain); s.start(t);
  }
  /* 가야금 비슷한 뜯는 소리 — Karplus-Strong 으로 한 번 만들어 두고 다시 씀 */
  pluckBuf(freq) {
    const k = Math.round(freq); if (this._buf[k]) return this._buf[k];
    const c = this.ctx, sr = c.sampleRate, len = Math.floor(sr * 1.6), b = c.createBuffer(1, len, sr), d = b.getChannelData(0);
    const N = Math.max(2, Math.round(sr / freq)), ring = new Float32Array(N);
    for (let i = 0; i < N; i++) ring[i] = Math.random() * 2 - 1;
    let p = 0;
    for (let i = 0; i < len; i++) { const nx = (p + 1) % N; const v = (ring[p] + ring[nx]) * 0.4985; d[i] = ring[p]; ring[p] = v; p = nx; }
    return (this._buf[k] = b);
  }
  pluck(freq, { vol = .5, at = 0, dest } = {}) {
    if (!this.ctx) return; if (dest !== this.musicGain && !settings.sound) return;
    const c = this.ctx, s = c.createBufferSource(); s.buffer = this.pluckBuf(freq);
    const g = c.createGain(); g.gain.value = vol; const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 3200;
    s.connect(f); f.connect(g); g.connect(dest || this.sfxGain); s.start(c.currentTime + at);
  }
  // 자주 쓰는 소리
  click() { this.tone(880, { type: 'triangle', dur: .06, vol: .25 }); }
  pop() { this.tone(520, { type: 'sine', dur: .12, vol: .35, slide: 1.9 }); }
  good() { this.tone(660, { type: 'triangle', dur: .1, vol: .3 }); this.tone(990, { type: 'triangle', dur: .14, vol: .3, at: .07 }); }
  great() { [784, 988, 1175, 1568].forEach((f, i) => this.tone(f, { type: 'triangle', dur: .14, vol: .26, at: i * .05 })); }
  soft() { this.tone(330, { type: 'sine', dur: .25, vol: .28, slide: .7 }); }
  whoosh() { this.noise({ dur: .3, vol: .18, freq: 900, q: .7 }); }
  coin() { this.tone(1318, { type: 'square', dur: .06, vol: .12 }); this.tone(1760, { type: 'square', dur: .18, vol: .12, at: .06 }); }
  fanfare() { const n = [523, 659, 784, 1047, 784, 1047]; n.forEach((f, i) => { this.tone(f, { type: 'triangle', dur: i === 5 ? .5 : .14, vol: .3, at: i * .12 }); this.pluck(f / 2, { vol: .3, at: i * .12 }); }); this.noise({ dur: .9, vol: .06, freq: 4000, at: .6 }); }
  cheer() { for (let i = 0; i < 14; i++) this.noise({ dur: .05, vol: .12, freq: 1200 + Math.random() * 1800, q: 3, at: i * .06 + Math.random() * .03 }); }
  /* 배경음 — 궁상각치우 다섯 소리로 느긋하게 도는 가락(가야금풍) */
  music(on = true) {
    if (!this.ctx) return; clearInterval(this._bgm); this._bgm = null;
    if (!on || !settings.music) return;
    const scale = [261.6, 293.7, 329.6, 392.0, 440.0, 523.3, 587.3];
    const phrase = [[0, 2, 3, 2], [4, 3, 2, 0], [1, 2, 4, 5], [4, 2, 3, -1], [5, 4, 3, 2], [3, 4, 2, 0], [1, 0, 1, 2], [3, 2, 0, -1]];
    let bar = 0, beat = 0;
    const step = () => {
      const n = phrase[bar % phrase.length][beat];
      if (n >= 0) this.pluck(scale[n], { vol: .55, dest: this.musicGain });
      if (beat === 0) this.pluck(scale[[0, 3, 1, 3][bar % 4]] / 2, { vol: .5, dest: this.musicGain });
      if (++beat >= 4) { beat = 0; bar++; }
    };
    this._bgm = setInterval(step, 420);
  }
}
export const sfx = new Sound();
addEventListener('pointerdown', () => sfx.unlock(), { capture: true });

/* ================= 목소리(기기 음성 합성, 없으면 조용히 넘어감) ================= */
let _voice = null;
function pickVoice() {
  if (!('speechSynthesis' in window)) return null;
  const vs = speechSynthesis.getVoices().filter(v => /ko/i.test(v.lang));
  return vs.find(v => /female|여|Heami|SunHi|Yuna/i.test(v.name)) || vs[0] || null;
}
if ('speechSynthesis' in window) speechSynthesis.onvoiceschanged = () => { _voice = pickVoice(); };
// 단계별 목소리: 새싹은 천천히 높게, 고학년은 조금 빠르고 차분하게(어른 말씨에 가깝게)
const VOICE = { 1: [1.0, 1.3], 2: [1.05, 1.25], 3: [1.08, 1.05] };
export function say(text, { interrupt = true, rate, pitch } = {}) {
  if (!settings.voice || !('speechSynthesis' in window)) return;
  try {
    if (interrupt) speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'ko-KR'; const [r0, p0] = VOICE[lv()] || VOICE[2]; u.rate = rate ?? r0; u.pitch = pitch ?? p0;
    _voice = _voice || pickVoice(); if (_voice) u.voice = _voice;
    speechSynthesis.speak(u);
  } catch { /* 음성 없음 */ }
}
const ONES = ['', '하나', '둘', '셋', '넷', '다섯', '여섯', '일곱', '여덟', '아홉'];
const ONES_C = ['', '한', '두', '세', '네', '다섯', '여섯', '일곱', '여덟', '아홉'];
const TENS = ['', '열', '스물', '서른', '마흔', '쉰', '예순', '일흔', '여든', '아흔'];
/** 고유어 수 세기: 1→하나, 12→열둘, 20→스물. counter=true 면 '한 번'처럼 쓰는 꼴(한·두·세·네) */
export function koCount(n, counter = false) {
  if (n <= 0 || n >= 100) return String(n);
  const t = Math.floor(n / 10), o = n % 10;
  if (counter && o === 0 && t === 2) return '스무';
  return TENS[t] + (counter ? ONES_C[o] : ONES[o]);
}

/* ================= 화면 알림 ================= */
function stageEl() { return _stage || document.getElementById('stage'); }
let _toastT = 0;
export function toast(msg, ms = 1800) {
  let t = document.getElementById('toast');
  if (!t) { t = document.createElement('div'); t.id = 'toast'; stageEl().appendChild(t); }
  t.textContent = msg; t.classList.remove('on'); void t.offsetWidth; t.classList.add('on');
  clearTimeout(_toastT); _toastT = setTimeout(() => t.classList.remove('on'), ms);
}
export function shout(text, { ms = 900, color = '#fff', size = 120, top = '40%' } = {}) {
  const el = document.createElement('div'); el.className = 'shout'; el.textContent = text;
  if (lv() === 3) size = Math.round(size * .7);   // 고학년은 외침을 작게
  el.style.color = color; el.style.fontSize = size + 'px'; el.style.top = top;
  stageEl().appendChild(el);
  setTimeout(() => { el.style.transition = 'opacity .25s, transform .25s'; el.style.opacity = '0'; el.style.transform = 'translate(-50%,-70%)'; }, ms);
  setTimeout(() => el.remove(), ms + 300);
}
export async function countdown(words = ['셋', '둘', '하나', '시작!']) {
  for (let i = 0; i < words.length; i++) {
    const last = i === words.length - 1;
    shout(words[i], { ms: last ? 600 : 650, color: last ? '#ffd43c' : '#fff', size: last ? 140 : 160 });
    last ? sfx.great() : sfx.tone(660, { type: 'triangle', dur: .12, vol: .3 });
    await wait(last ? 500 : 750);
  }
}
export const wait = ms => new Promise(r => setTimeout(r, ms));

/** 확인 창. buttons: [{label, cls, value}] → 누른 value 를 돌려줌 */
export function modal({ title = '', body = '', html = '', buttons = [{ label: '확인', cls: 'cta', value: true }] } = {}) {
  return new Promise(res => {
    const back = document.createElement('div'); back.className = 'modal-back on';
    const m = document.createElement('div'); m.className = 'modal';
    m.innerHTML = `${title ? `<h2>${title}</h2>` : ''}${body ? `<p>${body}</p>` : ''}${html}<div class="row"></div>`;
    const row = m.querySelector('.row');
    buttons.forEach(b => {
      const el = document.createElement('button'); el.className = `btn mid ${b.cls || ''}`; el.innerHTML = b.label;
      el.onclick = () => { sfx.click(); back.remove(); res(b.value); }; row.appendChild(el);
    });
    back.appendChild(m); stageEl().appendChild(back);
  });
}

/* 꽃가루 — 무대 위 캔버스 한 장 */
export function confetti(ms = 2600, { count = 140 } = {}) {
  if (lv() === 3) count = Math.round(count / 3);   // 고학년은 꽃가루를 줄인다(설계서 D3)
  const st = stageEl(), { w, h } = stageSize();
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  Object.assign(cv.style, { position: 'absolute', left: 0, top: 0, width: w + 'px', height: h + 'px', zIndex: 70, pointerEvents: 'none' });
  st.appendChild(cv); const g = cv.getContext('2d');
  const cols = ['#ffd43c', '#ff8fa3', '#7ee0a3', '#56B7F0', '#a98bff', '#ff9130', '#ffffff'];
  const P = Array.from({ length: count }, () => ({ x: w / 2 + (Math.random() - .5) * 200, y: h * .45, vx: (Math.random() - .5) * 18, vy: -Math.random() * 20 - 6,
    r: Math.random() * Math.PI, vr: (Math.random() - .5) * .4, s: 10 + Math.random() * 12, c: cols[Math.random() * cols.length | 0], shape: Math.random() < .3 ? 1 : 0 }));
  const t0 = performance.now();
  (function fr(t) {
    const k = (t - t0) / ms; g.clearRect(0, 0, w, h);
    P.forEach(p => { p.vy += .55; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
      g.save(); g.globalAlpha = Math.max(0, 1 - Math.max(0, k - .7) / .3); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c;
      if (p.shape) { g.beginPath(); g.arc(0, 0, p.s / 2, 0, 7); g.fill(); } else g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); g.restore(); });
    if (k < 1) requestAnimationFrame(fr); else cv.remove();
  })(t0);
}

/* 하늘 장식(구름·반짝이)을 화면에 넣는다 */
export function skyFx(parent) {
  const d = document.createElement('div'); d.className = 'skyfx';
  d.innerHTML = `<div class="cloud c1"></div><div class="cloud c2"></div><div class="cloud c3"></div>
    <span class="tw" style="left:12%;top:20%;font-size:18px;animation-duration:2.6s">✦</span>
    <span class="tw" style="left:84%;top:14%;font-size:14px;animation-duration:3.4s;animation-delay:.8s">✦</span>
    <span class="tw" style="left:73%;top:58%;font-size:16px;animation-duration:2.9s;animation-delay:1.5s">✦</span>
    <span class="tw" style="left:22%;top:66%;font-size:13px;animation-duration:3.8s;animation-delay:.4s">✦</span>`;
  parent.prepend(d); return d;
}

/* ================= 무입력 → 처음으로 ================= */
export function idleWatch(onIdle, sec = settings.idleSec) {
  let t = 0; const reset = () => { clearTimeout(t); t = setTimeout(onIdle, sec * 1000); };
  ['pointerdown', 'keydown'].forEach(e => addEventListener(e, reset, { capture: true }));
  reset(); return { reset, stop: () => clearTimeout(t) };
}

/* ================= 관리자(왼쪽 위 3초 누르기) ================= */
/** 왼쪽 위 모서리 길게 누르기(운영자용). 덮는 칸을 두지 않고 화면 전체에서 지켜본다 —
 *  예전 70×70 투명 칸이 30종의 「🏠 놀이 목록」 단추 가운데를 덮어 아이가 눌러도 반응이 없었다(2026-12-12 터치 점검).
 *  길게 눌러 창이 열리면 손을 뗄 때 아래 단추가 눌리지 않게 그 한 번의 click 은 막는다. */
export function cornerHold(open, { size = 70, ms = 2500 } = {}) {
  // 12/12 새 디자인에서 🏠 단추가 「놀이 목록」 글자로 넓어져, 모서리 70px 밖이어도 🏠 단추 위면 같은 자리로 본다
  if (!document.getElementById('adminHot')) { const h = document.createElement('div'); h.id = 'adminHot'; document.body.appendChild(h); }   // 표시용(누르기를 받지 않음)
  let t = 0, sx = 0, sy = 0, fired = false;
  const cancel = () => { clearTimeout(t); t = 0; };
  addEventListener('pointerdown', e => { if ((e.clientX > size || e.clientY > size) && !e.target?.closest?.('#btnHome')) return; fired = false; sx = e.clientX; sy = e.clientY; cancel(); t = setTimeout(() => { t = 0; fired = true; open(); }, ms); }, true);
  addEventListener('pointermove', e => { if (t && Math.hypot(e.clientX - sx, e.clientY - sy) > 24) cancel(); }, true);
  ['pointerup', 'pointercancel'].forEach(k => addEventListener(k, cancel, true));
  addEventListener('click', e => { if (fired) { fired = false; e.stopPropagation(); e.preventDefault(); } }, true);
}
export function adminHotspot(extra = []) {
  cornerHold(() => openAdmin());
  async function openAdmin() {
    const row = (k, label) => `<label style="display:flex;justify-content:space-between;align-items:center;gap:30px;font-size:22px;padding:8px 0">
      ${label}<input type="checkbox" data-k="${k}" ${settings[k] ? 'checked' : ''} style="width:34px;height:34px"></label>`;
    const html = `<div style="text-align:left;margin-top:8px">${row('sound', '효과음')}${row('music', '배경 가락')}${row('voice', '목소리 안내')}${row('detail', '자세히 보기(설명·이야기·단계 단추)')}
      <label style="display:flex;justify-content:space-between;align-items:center;font-size:22px;padding:8px 0">손 놓으면 처음으로(초)
      <input type="number" data-n="idleSec" value="${settings.idleSec}" min="30" max="600" style="width:110px;font-size:22px;padding:4px 8px"></label>
      ${extra.map(e => `<div style="font-size:18px;color:#6b7d8a;padding-top:6px">${e}</div>`).join('')}</div>`;
    const v = await modal({ title: '운영 설정', html, buttons: [{ label: '👩‍🏫 선생님 화면', value: 'teacher' }, { label: '닫기', cls: 'cta', value: 'close' }] });
    // 선생님 화면은 잠금 번호 뒤에 있다(아이에게는 이 창 자체가 보이지 않음 — 왼쪽 위 2.5초 누르기)
    if (v === 'teacher') location.href = new URL('../teacher/index.html', import.meta.url).href;
  }
  // 바꾸는 즉시 저장(창이 닫힌 뒤에는 입력 칸이 사라지므로)
  document.addEventListener('change', e => {
    const k = e.target?.dataset?.k, n = e.target?.dataset?.n;
    if (k) { settings[k] = e.target.checked; saveSettings(); if (k === 'music') sfx.music(settings.music); if (k === 'detail') applyDetail(); }
    if (n) { settings[n] = +e.target.value || settings[n]; saveSettings(); }
  });
}

/* ================= 화면 시간(번호별 하루 합계 — 기기 안에만) ================= */
// 화면이 보이고, 마지막으로 누른 뒤 무입력 시간 안인 동안만 센다. 상한(dayLimitMin)이 0 이면 세기만 하고 막지 않는다.
// 번호 없이 노는 체험·전시는 누가 누군지 모르므로 '_' 한 묶음으로 세고 막지 않는다.
const USAGE_TICK_MS = 10000;
/** 그 번호의 오늘 남은 초(상한이 없거나 번호가 없으면 Infinity) */
export function dayLeft(child = getProfile().child) {
  if (whoKey(child) === '_') return Infinity;
  return leftSec(usedSec(readUsage(localStorage), dayKey(), whoKey(child)), settings.dayLimitMin);
}
let _usageOn = false;
function usageWatch() {
  if (_usageOn) return; _usageOn = true;
  let last = Date.now(), lastInput = Date.now(), warned = false, ended = false;
  ['pointerdown', 'keydown'].forEach(e => addEventListener(e, () => { lastInput = Date.now(); }, { capture: true, passive: true }));
  const check = () => {
    if (ended) return;
    const left = dayLeft();
    if (left === Infinity) return;
    if (left <= 0) { ended = true; timeUp(); return; }
    if (left <= WARN_BEFORE_SEC && !warned) { warned = true; toast(`오늘 놀이 시간이 ${minText(left)} 남았어요`, 4000); say('오늘 놀이 시간이 조금 남았어요'); }
  };
  const tick = () => {
    const now = Date.now(), dt = (now - last) / 1000; last = now;
    if (document.visibilityState === 'visible' && now - lastInput <= settings.idleSec * 1000) {
      const day = dayKey(now);
      let u = addUsage(readUsage(localStorage), day, whoKey(getProfile().child), Math.min(dt, 30));
      if (Object.keys(u.days).length > KEEP_DAYS) u = prune(u, day);
      writeUsage(localStorage, u);
    }
    check();
  };
  // 화면을 떠날 때 마지막 조각까지 더한다
  addEventListener('pagehide', tick);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') tick(); else last = Date.now(); });
  setInterval(tick, USAGE_TICK_MS);
  check();
}
async function timeUp() {
  sfx.music(false);
  await modal({ title: '🌙 오늘은 여기까지 해요', body: '오늘 정한 놀이 시간을 다 썼어요. 내일 또 만나요!', buttons: [{ label: '처음 화면으로', cls: 'cta', value: 1 }] });
  const p = getProfile(); p.child = null; setProfile(p);
  goHome();
}

/* 간단히 보기 / 자세히 보기 — <html class="detail"> 이 있으면 ui.css 가 숨긴 것을 다시 보인다 */
export function applyDetail() { document.documentElement.classList.toggle('detail', !!settings.detail); }

/* 공통 틀: 무대 맞춤 + 세로 안내 + 관리자 + 화면 시간 */
export function boot({ admin = true, usage = true } = {}) {
  applyDetail(); applyLevel(); forgivingTap();   // 미끄러진 톡도 눌림으로(kit/tap.js)
  const st = fitStage();
  if (!document.getElementById('rotateHint')) {
    const r = document.createElement('div'); r.id = 'rotateHint'; r.innerHTML = '<div style="font-size:90px">📱↻</div>태블릿을 옆으로 돌려 주세요';
    document.body.appendChild(r);
  }
  if (admin) adminHotspot();
  if (usage) usageWatch();
  return st;
}
export function goHome(hash = '') { location.href = new URL('../index.html', import.meta.url).href + hash; }
