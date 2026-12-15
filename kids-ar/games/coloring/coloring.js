// 색칠하기 — 오늘의 도안(맞춤) · 주제 골라 칠하기(키트 연계) · 3D 장난감 칠하기 · AR 꾸미기 → 작품 카드
import { boot, getProfile, saveRecord, records, sfx, say, toast, shout, confetti, wait, idleWatch, goHome, skyFx } from '../../kit/kit.js';
import * as JO from '../../kit/josa.js';
import { mountPaint } from '../../kit/paint-ui.js';
import { $, screens, levelBadge, storyPages, registerStamps, giveStamps, prevBest, fillResult } from '../../kit/game.js';
import { challengeCards, artCards, checkArtChallenge, starCount } from '../../kit/levelkit.js';
import { THREE, makeRenderer, autoResize, lights } from '../../kit/three-kit.js';
import { ART, ART_IDS, THEMES, drawArt } from './art.js';
import { CSPEC, pickToday, checkMission } from './rules.js';
import { TOYS, prepareToy } from './toy3d.js';
import { templatesReady } from './templates.js';
import { AR_OBJECTS, AR_IDS, arLineArt, loadMotif, glbUrl } from './ar.js';

const ID = 'coloring';
const Q = new URLSearchParams(location.search), AUTO = Q.has('auto');
boot();
skyFx($('#scr-title'));
const show = n => { screens(['title', 'mode', 'pick', 'paint', 'view', 'ar', 'result'])(n); $('#gl').classList.toggle('on', n === 'view'); };
const LV = levelBadge($('#lvBadge'), v => { level = v; setTodayCard(); });
let level = LV.get();
const STAMPS = {
  first: ['🖍️', '첫 색칠'], animal: ['🐾', '동물 그림'], ride: ['🚗', '탈것 그림'], nature: ['🌳', '자연 그림'], culture: ['🏯', '우리 문화 그림'],
  toy: ['🧸', '3D 장난감'], ar: ['🪄', 'AR 꾸미기'], mission2: ['🌈', '다섯 가지 색'], mission3: ['🖼️', '빈칸 없이 가득'],
};
registerStamps(ID, STAMPS);
const W = 1024, H = 896;

// 새 도안 그림이 다 열린 뒤에 그린다(늦어도 4초 뒤엔 코드 도안으로)
await Promise.race([templatesReady, wait(4000)]);
/* 처음 화면 장식: 도안 몇 장이 줄지어 지나간다 */
const decoTiles = ['fish', 'car', 'flower', 'hanok', 'rabbit', 'boat', 'pouch', 'tree'].map((id, i) => {
  const c = document.createElement('canvas'); c.width = 250; c.height = 219; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.beginPath(); g.roundRect(0, 0, 250, 219, 18); g.fill(); g.save(); g.beginPath(); g.roundRect(0, 0, 250, 219, 18); g.clip();
  const t = document.createElement('canvas'); t.width = 1000; t.height = 875; drawArt(t.getContext('2d'), 1000, 875, id, 2, { lw: 10 });
  // 살짝 칠한 모습
  g.globalAlpha = .45; g.fillStyle = ['#ffd43c', '#ff8fa3', '#8be3ff', '#7ee0a3'][i % 4]; g.fillRect(0, 0, 250, 219); g.globalAlpha = 1; g.drawImage(t, 0, 0, 250, 219); g.restore(); return c;
});

/* ================= 흐름 ================= */
let challenge = null;   // 고학년이 고른 배색 과제(단계차별화 설계서 4장)
let state = 'title', mode = 'today', art = null, toy = null, toyId = null, arId = null, ui = null, t0 = 0, stats = null, artImg = null, padRef = null;
// 새싹 단계의 '오늘의 도안'에는 작은 칸이 많은 그림(기차·한옥)을 내지 않는다 — 직접 고르기에서는 다 고를 수 있음
const DETAILED = ['train', 'hanok'];
const todayPool = () => level === 1 ? ART_IDS.filter(id => !DETAILED.includes(id)) : ART_IDS;
function recentDesigns() { return records(ID).map(r => r.design).filter(Boolean); }
function setTodayCard() { const id = pickToday(todayPool(), recentDesigns()); $('#todayEm').textContent = ART[id].em; $('#todayTag').textContent = `오늘은 「${ART[id].name}」`;
  const m = CSPEC.levels[level].mission; $('#todayDesc').textContent = m ? `오늘의 도전: ${m.text}` : '지난번에 안 칠한 그림 중에서 골라 줘요'; }
setTodayCard();
$('#btnHome').onclick = () => goHome('#pick');
$('#btnStart').onclick = () => { sfx.click(); goMode(); };
$('#btnModeBack').onclick = () => { sfx.click(); goTitle(); };
$('#btnStory').onclick = () => storyPages([
  ['🖍️ 색칠하기', '선 안을 색으로 채우면 그림이 살아나요. 칸을 톡 누르면 한 번에 채워지고, 붓으로 쓱쓱 칠할 수도 있어요.'],
  ['🎨 어울리는 색', '오른쪽 위 「이 그림에 어울리는 색」을 먼저 써 보세요. 물은 파랑, 풀은 초록처럼 우리가 아는 색도 좋고, 상상한 색도 좋아요.'],
  ['🧸 3D로 보기', '장난감 앞모습을 칠하면 진짜 장난감 모양에 내 그림이 입혀져요. 손가락으로 밀어서 빙글 돌려 볼 수 있어요.'],
]);
function goTitle() { state = 'title'; show('title'); sfx.music(true); setTodayCard(); }
let selMode = null;
function goMode() { state = 'mode'; show('mode'); selMode = null; $('#btnGo').disabled = true; document.querySelectorAll('.mcard').forEach(c => c.classList.remove('sel')); setTodayCard(); say('어떻게 놀까요?'); }
document.querySelectorAll('.mcard').forEach(c => c.onclick = () => { sfx.pop(); selMode = c.dataset.mode; document.querySelectorAll('.mcard').forEach(x => x.classList.toggle('sel', x === c)); $('#btnGo').disabled = false; say(c.querySelector('.name').textContent); });
$('#btnGo').onclick = () => { sfx.click(); start(selMode); };
function start(m) { mode = m; if (m === 'today') openPaint(pickToday(todayPool(), recentDesigns())); else goPick(); }

/* ---------- 고르기 ---------- */
let theme = 'animal', aSel = null;
function goPick() {
  state = 'pick'; show('pick'); aSel = null; $('#btnPickGo').disabled = true;
  const toyMode = mode === 'toy';
  $('#agrid').classList.toggle('ar', mode === 'ar');
  if (mode === 'ar') return goPickAr();
  $('#pickTitle').textContent = toyMode ? '어떤 장난감을 칠할까요?' : '무엇을 칠할까요?';
  $('#pickHint').textContent = toyMode ? '앞모습을 칠하면 3D 장난감에 입혀져요' : level === 1 ? '선이 굵은 그림이에요 · 주제를 고르고 그림을 톡!' : level === 2 ? '주제를 고르고 그림을 톡!' : '작은 칸까지 · 배경까지 칠해 봐요';
  $('#tabs').innerHTML = toyMode ? '' : Object.entries(THEMES).map(([k, t]) => `<button class="btn ${k === theme ? 'on' : ''}" data-t="${k}">${t.em} ${t.name}</button>`).join('');
  $('#tabs').querySelectorAll('button').forEach(b => b.onclick = () => { sfx.click(); theme = b.dataset.t; goPick(); say(THEMES[theme].name); });
  if (toyMode) {
    $('#agrid').innerHTML = Object.entries(TOYS).map(([k, t]) => `<div class="acard card" data-a="${k}"><span class="em3">${t.em}</span><div class="nm">${t.name}</div><div class="ds">칠하면 3D 로 빙글</div></div>`).join('');
  } else {
    const ids = ART_IDS.filter(id => ART[id].theme === theme), today = pickToday(todayPool(), recentDesigns());
    $('#agrid').innerHTML = ids.map(id => `<div class="acard card" data-a="${id}">${id === today ? '<span class="ribbon">오늘의 도안</span>' : ''}<canvas width="500" height="438"></canvas><div class="nm">${ART[id].em} ${ART[id].name}</div></div>`).join('')
      + `<div class="acard card" style="cursor:default;background:${THEMES[theme].color}"><span class="em3">${THEMES[theme].em}</span><div class="nm">${THEMES[theme].name}</div><div class="ds">그림 ${ids.length}장</div></div>`;
    document.querySelectorAll('.acard canvas').forEach(cv => { const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, 500, 438); drawArt(g, 500, 438, cv.parentElement.dataset.a, level); });
  }
  document.querySelectorAll('.acard[data-a]').forEach(c => c.onclick = () => { sfx.pop(); aSel = c.dataset.a; document.querySelectorAll('.acard').forEach(x => x.classList.toggle('sel', x === c)); $('#btnPickGo').disabled = false; say((ART[aSel] || TOYS[aSel]).name); });
}
/** AR 꾸미기: 물건 고르기(카드에 펼친 도안을 보여 준다) */
async function goPickAr() {
  $('#pickTitle').textContent = '무엇을 꾸밀까요?';
  $('#pickHint').textContent = '펼친 도안을 칠하면 3D 물건이 되고, 휴대폰에서는 AR로 내 방에 놓여요';
  $('#tabs').innerHTML = '';
  await Promise.all(AR_IDS.map(loadMotif));
  if (state !== 'pick' || mode !== 'ar') return;
  $('#agrid').innerHTML = AR_IDS.map(k => { const O = AR_OBJECTS[k];
    return `<div class="acard card" data-a="${k}"><canvas width="${O.W / 2}" height="${O.H / 2}" style="aspect-ratio:${O.W}/${O.H}"></canvas><div class="nm">${O.em} ${O.name}</div><div class="ds">${O.desc}</div></div>`; }).join('');
  document.querySelectorAll('.acard canvas').forEach(cv => { const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); arLineArt(cv.parentElement.dataset.a, 2)(g, cv.width, cv.height); });
  document.querySelectorAll('.acard[data-a]').forEach(c => c.onclick = () => { sfx.pop(); aSel = c.dataset.a; document.querySelectorAll('.acard').forEach(x => x.classList.toggle('sel', x === c)); $('#btnPickGo').disabled = false; say(AR_OBJECTS[aSel].name); });
}
$('#btnPickBack').onclick = () => { sfx.click(); goMode(); };
$('#btnPickGo').onclick = () => { sfx.click(); mode === 'toy' ? openToy(aSel) : mode === 'ar' ? openAr(aSel) : openPaint(aSel); };

/* ---------- 칠하기 ---------- */
function openPaint(id, lineArt = null) {
  art = id; state = 'paint'; show('paint'); t0 = performance.now(); stats = null;
  const O = arId ? AR_OBJECTS[arId] : null;
  const A = O ? O : toyId ? { name: TOYS[toyId].name, em: TOYS[toyId].em, colors: ['#e53935', '#ffd43c', '#56b7f0', '#7ee0a3', '#ff8fa3', '#8d5524'] } : ART[id];
  const m = CSPEC.levels[level].mission;
  ui = mountPaint($('#scr-paint'), {
    title: A.name, icon: A.em, cta: toyId || arId ? '3D로 보기 ▶' : '다 했어요 ▶', level, width: O ? O.W : W, height: O ? O.H : H,
    lineArt: lineArt || ((g, w, h) => drawArt(g, w, h, id, level)), suggested: A.colors,
    tip: level === 1 ? '칸을 톡! 누르면 색이 채워져요' : arId ? `펼친 ${JO.eul(O.name)} 칠하면 3D ${O.name}에 그대로 입혀져요` : toyId ? '앞모습을 칠하면 3D 장난감에 그대로 입혀져요' : m ? `오늘의 도전 — ${m.text}` : '칸을 톡 누르면 채우기, 붓으로 쓱쓱 칠해도 좋아요',
    onHome: () => (mode === 'today' ? goMode() : goPick()),
    onDone: pad => onPaintDone(pad),
  });
  padRef = ui.pad;
  // 처음 하는 아이 안내(단계마다 한 번)
  let tut = {}; try { tut = JSON.parse(localStorage.getItem('ssok.coloring.tut')) || {}; } catch { }
  if (!tut[level]) {
    const h = document.createElement('div'); h.className = 'helper on'; h.style.left = '560px'; h.style.top = '420px';
    h.innerHTML = `<div style="font-size:84px" class="hand tap">👆</div><div class="bubble">${level === 1 ? '칸을 톡!' : '색을 고르고 칸을 톡!'}</div>`;
    $('#scr-paint').appendChild(h);
    const orig = ui.pad.onChange; ui.pad.onChange = (k, st) => { orig(k, st); if (k === 'stroke' && h.isConnected) { h.remove(); tut[level] = 1; try { localStorage.setItem('ssok.coloring.tut', JSON.stringify(tut)); } catch { } } };
  }
  say(arId ? `${JO.eul(A.name)} 꾸며 봐요` : toyId ? `${A.name} 앞모습을 칠해 봐요` : `${JO.eul(A.name)} 칠해 봐요`);
  challenge = null;
  if (level === 3 && !toyId && !arId && !AUTO) challengeCards(ID, artCards(records(ID, { level: 3 }).length)).then(c => {
    challenge = c; if (c) { const t = $('#scr-paint .tip'); t.textContent = `과제 — ${c.name} · ${c.desc}`; } });
}
function fillAt(x, y, color) {
  const pad = ui.pad, L = pad.labelAt(x, y); if (!L || L === pad.outside) return false;
  const st = { media: 'fill', color, region: L, pts: [{ x, y }], seed: (Math.random() * 1e9) | 0 };
  pad.strokes.push(st); pad.redoStack.length = 0; pad.drawStroke(pad.paintCv.getContext('2d'), st); pad.onChange?.('stroke', st); return true;
}
async function openToy(id) {
  toast('장난감 모양을 불러오고 있어요…', 2500);
  toy = await prepareToy(id, W, H, [0, 10, 7, 5][level]);
  if (!toy) { toast('장난감을 못 불러왔어요. 그림 도안으로 칠해요', 2200); toyId = null; mode = 'pick'; goPick(); return; }
  toyId = id; openPaint('toy_' + id, toy.lineArt);
}
async function openAr(id) {
  if (!AR_OBJECTS[id]) id = AR_IDS[0];
  await loadMotif(id); toyId = null; arId = id; mode = 'ar';
  openPaint('ar_' + id, arLineArt(id, level));
}

function onPaintDone(pad) {
  if (pad.coverage() < .08 && level >= 2) { toast('조금만 더 칠해 볼까요? 🎨'); return; }
  const sec = Math.round((performance.now() - t0) / 1000), colors = pad.colorsUsed().length, coverage = Math.round(pad.coverage() * 100);
  stats = { colors, coverage, sec, strokes: pad.strokes.length, fills: pad.strokes.filter(s => s.media === 'fill').length, mission: checkMission(level, { colors, coverage }), challengeOk: challenge ? checkArtChallenge(challenge.key, pad.colorsUsed()) : null };
  const c = pad.compose({ size: 800 }); artImg = c.toDataURL('image/jpeg', .9);
  if (arId) openArView(pad); else if (toyId) openView(pad); else finish();
}

/* ---------- 3D 보기 ---------- */
let R = null, scene = null, camera = null, turn = null, yaw = .5, yawV = .6, drag = null;
function ensure3D() {
  if (R) return;
  R = makeRenderer($('#gl')); scene = new THREE.Scene(); scene.background = new THREE.Color(0xbfe7ff);
  camera = new THREE.PerspectiveCamera(40, innerWidth / innerHeight, .05, 50); autoResize(R, camera); lights(scene);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(1.7, 48), new THREE.MeshLambertMaterial({ color: 0xffe9a8 })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
  turn = new THREE.Group(); scene.add(turn);
}
function openView(pad) {
  ensure3D(); state = 'view'; show('view');
  // 입힐 그림: 칠한 것 + 흐린 선(진한 선을 그대로 쓰면 옆면에 선 색이 길게 늘어나 까맣게 보인다)
  const tex = document.createElement('canvas'); tex.width = W; tex.height = H; const tg = tex.getContext('2d');
  tg.fillStyle = '#fffbf4'; tg.fillRect(0, 0, W, H); tg.drawImage(pad.paintCv, 0, 0); tg.globalAlpha = .3; tg.drawImage(pad.lineCv, 0, 0); toy.apply(tex);
  turn.clear(); turn.add(toy.model.root); toy.model.root.position.set(0, 0, 0);
  camera.position.set(0, 1.3, 4.2); camera.lookAt(0, .9, 0); yaw = .5; yawV = .6;
  sfx.whoosh(); say('내 그림이 장난감에 입혀졌어요!');
}
const vt = $('#viewTouch');
vt.addEventListener('pointerdown', e => { drag = { x: e.clientX, y0: yaw }; try { vt.setPointerCapture(e.pointerId); } catch { } yawV = 0; });
vt.addEventListener('pointermove', e => { if (drag) yaw = drag.y0 + (e.clientX - drag.x) / 160; });
['pointerup', 'pointercancel'].forEach(t => vt.addEventListener(t, () => { if (drag) { drag = null; yawV = .4; } }));
$('#btnViewBack').onclick = () => { sfx.click(); state = 'paint'; show('paint'); };
$('#btnViewGo').onclick = () => { sfx.click(); R.render(scene, camera); const shot = $('#gl').toDataURL('image/jpeg', .9); artImg = shot; finish(); };

/* ---------- AR 꾸미기: 3D 보기 · AR ---------- */
// model-viewer 는 처음 쓸 때만 불러온다(1MB). 인터넷 없이 돌도록 vendor 에 넣어 둔 것을 쓴다.
let mvReady = null, mv = null, arReady = false;
function ensureMV() {
  if (!mvReady) mvReady = import('../../vendor/model-viewer/model-viewer.min.js').then(() => {
    mv = document.createElement('model-viewer');
    for (const [k, v] of Object.entries({ id: 'mv', 'camera-controls': '', 'touch-action': 'pan-y', 'auto-rotate': '', 'rotation-per-second': '24deg', 'shadow-intensity': '1',
      exposure: '1.05', 'environment-image': 'neutral', ar: '', 'ar-modes': 'webxr quick-look', 'ar-scale': 'auto', 'interaction-prompt': 'none', alt: '내가 꾸민 3D 물건' })) mv.setAttribute(k, v);
    mv.innerHTML = '<button slot="ar-button" class="btn cta mid" id="btnAR">📱 AR로 보기</button>';
    $('#mvWrap').appendChild(mv); return mv;
  });
  return mvReady;
}
async function openArView(pad) {
  state = 'ar'; show('ar'); arReady = false; const O = AR_OBJECTS[arId];
  $('#arTxt').textContent = `${O.name}에 입히는 중…`;
  // 입힐 그림 = 흰 종이 + 칠한 것 + 선(UV 가 펼침 도안과 꼭 맞아서 선을 흐리게 할 필요가 없다)
  const tex = pad.compose();
  try {
    await ensureMV();
    if (mv.getAttribute('src') !== glbUrl(arId)) {
      mv.setAttribute('camera-orbit', O.orbit); mv.setAttribute('src', glbUrl(arId));
      await new Promise((res, rej) => { const ok = () => { off(); res(); }, bad = e => { off(); rej(e); }, off = () => { mv.removeEventListener('load', ok); mv.removeEventListener('error', bad); };
        mv.addEventListener('load', ok); mv.addEventListener('error', bad); });
    }
    const mat = mv.model.materials.find(m => m.name === 'canvas') || mv.model.materials[0];
    mat.pbrMetallicRoughness.baseColorTexture.setTexture(await mv.createTexture(tex.toDataURL('image/png')));
    await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); arReady = true;
    $('#arTxt').textContent = mv.canActivateAR ? '손가락으로 돌려 보고, 「AR로 보기」로 내 방에 놓아 봐요' : '손가락으로 밀어서 빙글 돌려 봐요';
    $('#arNote').hidden = mv.canActivateAR;
    sfx.whoosh(); say(`내 그림이 ${JO.iga(O.name)} 됐어요!`);
  } catch (e) {
    console.warn('[ar]', e); $('#arTxt').textContent = '3D 물건을 못 불러왔어요. 작품 카드로 넘어가요'; await wait(1600); artImg = tex.toDataURL('image/jpeg', .9); finish();
  }
}
$('#btnArBack').onclick = () => { sfx.click(); state = 'paint'; show('paint'); };
/** 작품 카드 그림: 3D 화면을 찍어 연한 바탕 위에 얹는다(투명 바탕을 JPEG 로 바로 저장하면 검게 나온다).
 *  toDataURL 은 쓰지 않는다 — 느린 기기에서 model-viewer 가 화면을 줄여 그리면 그림이 왼쪽 위 구석에 작게 찍힌다. toBlob 은 그린 부분만 준다. */
async function captureAr() {
  const blob = await mv.toBlob({ mimeType: 'image/png', idealAspect: false }), url = URL.createObjectURL(blob);
  const im = new Image(); im.src = url; await im.decode(); URL.revokeObjectURL(url);
  const c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; const g = c.getContext('2d');
  const gr = g.createRadialGradient(c.width / 2, c.height * .4, 10, c.width / 2, c.height * .4, c.width * .7); gr.addColorStop(0, '#fffaf0'); gr.addColorStop(1, '#e8f3ff');
  g.fillStyle = gr; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0); return c.toDataURL('image/jpeg', .9);
}
$('#btnArGo').onclick = async () => { sfx.click(); if (!arReady) return; try { artImg = await captureAr(); } catch (e) { console.warn('[ar] 찍기', e); } finish(); };

/* ---------- 결과 ---------- */
async function finish() {
  state = 'finish'; const s = stats, A = arId ? AR_OBJECTS[arId] : toyId ? TOYS[toyId] : ART[art];
  const pb = prevBest(ID, level, r => r.coverage);
  saveRecord(ID, { mode, design: arId ? 'ar_' + arId : toyId ? 'toy_' + toyId : art, theme: arId ? 'ar' : toyId ? 'toy' : ART[art].theme, colors: s.colors, coverage: s.coverage, sec: s.sec, strokes: s.strokes, fills: s.fills, missionOk: CSPEC.levels[level].mission ? s.mission.ok : null,
    stars: level === 2 ? starCount(lv2Missions(s)) : undefined, challengeOk: s.challengeOk });
  const got = giveStamps(ID, { first: true, [arId ? 'ar' : toyId ? 'toy' : ART[art].theme]: true, mission2: level === 2 && s.mission.ok, mission3: level === 3 && s.mission.ok });
  sfx.fanfare(); confetti(2400); shout('완성!', { size: 120, ms: 1100, color: '#ffd43c' }); say('멋진 그림이 완성됐어요!');
  await wait(AUTO ? 300 : 1300); state = 'result'; show('result');
  const m = CSPEC.levels[level].mission;
  const msg = m && s.mission.ok && mode === 'today' ? `오늘의 도전 성공! ${m.text}` : !pb.n ? '처음 색칠 작품을 남겼어요!' : s.coverage > pb.best + 3 ? `지난번보다 더 빈틈없이 칠했어요! (${pb.best}% → ${s.coverage}%)` : '오늘도 알록달록 멋지게 칠했어요!';
  const msg3 = level === 3 && challenge ? `「${challenge.name}」 과제 — ${s.challengeOk ? '고른 조건대로 칠했어요' : '고른 조건과 다른 색도 섞였어요'}` : msg;
  fillResult({ id: ID, img: artImg, got, title: `${A.name} 완성! 🎉`, msg: msg3,
    missions: level === 2 ? lv2Missions(s) : null, trend: { label: '칠한 곳', pick: r => r.coverage, unit: '%' },
    tiles: [[`${s.colors}<small>가지</small>`, '쓴 색'], [`${s.coverage}<small>%</small>`, '칠한 곳'], [`${s.fills}<small>번</small>`, '톡 채우기', 'blue'],
      [`${Math.floor(s.sec / 60)}<small>분</small> ${s.sec % 60}<small>초</small>`, '걸린 시간', 'blue']] });
  toyId = null; arId = null; idleBack();
}
/** 저학년 별 세 개 미션 */
function lv2Missions(s) { return [['색 다섯 가지', s.colors >= 5], ['거의 다 칠하기', s.coverage >= 80], ['붓으로도 칠하기', s.strokes - s.fills > 0]]; }
$('#btnRAgain').onclick = () => { sfx.click(); mode === 'today' ? goMode() : goPick(); };
$('#btnRMode').onclick = () => { sfx.click(); goMode(); };
$('#btnRHome').onclick = () => goHome('#pick');
let idleT = null; function idleBack() { idleT?.stop(); idleT = idleWatch(() => { if (['result', 'mode', 'pick', 'view', 'ar'].includes(state)) goTitle(); }); }
idleBack();

/* ================= 자동 시연(?auto=1) ================= */
let autoT = 1, autoN = 0;
function autoPlay(dt) {
  autoT -= dt; if (autoT > 0) return;
  if (state === 'paint' && ui) {
    autoT = .2; autoN++;
    const cols = arId ? AR_OBJECTS[arId].colors : toyId ? ['#e53935', '#ffd43c', '#56b7f0', '#7ee0a3', '#ff8fa3'] : ART[art].colors, pw = ui.pad.W, ph = ui.pad.H;
    for (let k = 0; k < 6; k++) if (fillAt(30 + Math.random() * (pw - 60), 30 + Math.random() * (ph - 60), cols[autoN % cols.length])) break;
    if (autoN > (level === 1 ? 12 : 30)) { autoN = 0; onPaintDone(ui.pad); }
  } else if (state === 'view') { autoT = 2.5; $('#btnViewGo').click(); }
  else if (state === 'ar') { autoT = 3; if (arReady) $('#btnArGo').click(); }
}

/* ================= 그리기 고리 ================= */
let T = 0;
function update(dt) {
  T += dt;
  if (AUTO) autoPlay(dt);
  if (state === 'title') { const cv = $('#decoArt'), g = cv.getContext('2d'); g.clearRect(0, 0, 1180, 240); const off = (T * 40) % 270;
    decoTiles.forEach((t, i) => { const x = i * 270 - off; g.save(); g.translate(x + 125, 130); g.rotate(Math.sin(T + i) * .05); g.drawImage(t, -125, -110); g.restore(); if (x < 0) { g.save(); g.translate(x + 125 + 8 * 270, 130); g.drawImage(t, -125, -110); g.restore(); } }); }
  if (state === 'view' && R) { yaw += yawV * dt; turn.rotation.y = yaw; turn.position.y = Math.sin(T * 1.5) * .03; R.render(scene, camera); }
}
let last = performance.now();
function frame(now) { requestAnimationFrame(frame); update(Math.max(0, Math.min((now - last) / 1000, .05))); last = now; }
requestAnimationFrame(frame); goTitle();
if (Q.get('start')) { const m = Q.get('start'); mode = m; if (m === 'today') start('today'); else if (m === 'ar' && (Q.get('obj') || AUTO)) openAr(Q.get('obj')); else if (m === 'toy' && (Q.get('toy') || AUTO)) openToy(TOYS[Q.get('toy')] ? Q.get('toy') : 'house');
  else if (m === 'pick' && (Q.get('design') || AUTO)) openPaint(ART[Q.get('design')] ? Q.get('design') : 'fish'); else goPick(); }
window.__coloring = {
  get state() { return state; }, get ui() { return ui; }, get stats() { return stats; }, fillAt, openPaint, openToy, openAr, get mv() { return mv; },
  advance(sec) { for (let i = 0; i < Math.round(sec * 60); i++) update(1 / 60); },
  setYaw(a) { yaw = a; yawV = 0; }, get toy() { return toy; },   // 시험용: 3D 보기 각도 고정(앞·옆·뒤 확인)
};
