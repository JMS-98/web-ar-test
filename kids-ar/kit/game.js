// 놀이 화면 공통 동작 — 화면 바꾸기·단계 배지·이야기 창·결과 카드·화면 좌표 변환
import { LEVELS, getProfile, setProfile, sfx, say, modal, records, awardStamp, applyLevel, settings } from './kit.js';
import { levelExtras, calmTitle } from './levelkit.js';
import { STAMP_BOOK } from './stampbook.js';
import { HANDSON, handsonHTML } from './handson.js';
import { keepArt } from './artbox.js';

export const $ = s => document.querySelector(s);
export function screens(names) { return n => names.forEach(s => $('#scr-' + s)?.classList.toggle('on', s === n)); }

/** 단계 배지 버튼: 누르면 세 단계 중 고르기 */
export function levelBadge(btn, onChange) {
  let level = getProfile().level;
  const draw = () => { const L = LEVELS[level]; btn.innerHTML = `${L.icon} ${L.name}`; };
  btn.onclick = async () => {
    sfx.click();
    const v = await modal({ title: '누가 놀까요?', body: '나이에 맞는 단계를 골라 주세요', buttons: [1, 2, 3].map(l => ({ label: `${LEVELS[l].icon} ${LEVELS[l].name}<br><small style="font-size:16px;color:#6b7d8a">${LEVELS[l].age}</small>`, cls: l === level ? 'cta' : '', value: l })) });
    if (v) { level = v; const p = getProfile(); p.level = v; setProfile(p); applyLevel(v); draw(); onChange?.(v); }
  };
  draw(); return { get: () => level };
}

/** 이야기 창 여러 장 */
export async function storyPages(pages) {
  sfx.click();
  for (let i = 0; i < pages.length; i++) {
    say(pages[i][1]);
    const last = i === pages.length - 1;
    const v = await modal({ title: pages[i][0], body: pages[i][1], buttons: last ? [{ label: '알았어요!', cls: 'cta', value: 'x' }] : [{ label: '그만', value: 'x' }, { label: '다음 ▶', cls: 'cta', value: 'n' }] });
    if (v === 'x') break;
  }
  try { speechSynthesis.cancel(); } catch { }
}

/** 놀이가 자기 도장 목록을 등록(런처 도장판용 목록은 stampbook.js 에 따로 옮겨 적는다) */
export function registerStamps(id, map) { STAMP_BOOK[id] = { ...(STAMP_BOOK[id] || {}), ...map }; }

/** 도장 받기: conds = { stampId: 조건 } → 새로 받은 것만 */
export function giveStamps(id, conds) { return Object.entries(conds).filter(([k, c]) => c && awardStamp(id, k)).map(([k]) => k); }

/** 같은 아이·같은 단계의 지난 기록 중 가장 좋은 값(비교는 자기 기록과만) */
export function prevBest(id, level, pick, filter = () => true) {
  const prev = records(id, { level }).filter(filter);
  return { n: prev.length, best: prev.reduce((m, r) => Math.max(m, pick(r) || 0), 0) };
}

/**
 * 결과 카드 채우기. 결과 그림(img)은 작품함(artbox.js)에도 자동으로 넣는다.
 * art: false 면 넣지 않음 · { img, cutout, kind, tag } 면 그것을 넣음 · 배열이면 여러 장(바다 물고기처럼)
 */
export function fillResult({ id, title, msg, tiles, got, img, art, missions, trend, note }) {
  keepResult(id, img, art);
  $('#rTitle').textContent = calmTitle(title); $('#rMsg').textContent = msg;
  if (img != null && $('#rImg')) $('#rImg').src = img;
  $('#rTiles').innerHTML = tiles.map(([v, k, c]) => `<div class="tile ${c || ''}"><div class="v">${v}</div><div class="k">${k}</div></div>`).join('');
  $('#rTiles').dataset.n = tiles.length;
  levelExtras({ id, missions, trend, note: note ?? (img != null && art !== false) });
  const B = STAMP_BOOK[id];
  $('#rStamps').innerHTML = got.length ? got.map((s, i) => `<div class="stamp new" style="animation-delay:${i * .25}s,${.5 + i * .25}s">${B[s][0]}<span class="name">${B[s][1]}</span></div>`).join('')
    : '<div class="none">이번에는 새 도장이 없어요. 다음 도장에 도전해 봐요!</div>';
  if (got.length) setTimeout(() => sfx.coin(), 300);
  handsonButton(id);
}

/** 결과 그림을 작품함에(실패해도 결과 카드는 그대로) */
export function keepResult(id, img, art) {
  if (art === false || settings.demo) return;   // 둘러보기(체험판)는 작품함에 넣지 않는다
  const list = Array.isArray(art) ? art : [art && typeof art === 'object' ? art : {}];
  for (const a of list) { const src = a.img || (list.length === 1 ? img : null); if (src) keepArt({ program: id, img: src, cutout: a.cutout, kind: a.kind, tag: a.tag }); }
}

/** 미술·만들기 결과 그림 아래 「✋ 종이로 해 보기」(그림 칸과 같은 너비) — 누르면 준비물·순서·안전 창 */
function handsonButton(id) {
  const H = HANDSON[id], k = $('#rImg')?.closest('.kimg'); if (!H || !k) return;
  let box = k.parentElement;
  if (!box.classList.contains('rleft')) { box = document.createElement('div'); box.className = 'rleft'; k.replaceWith(box); box.appendChild(k); }
  let b = box.querySelector('.hs-btn');
  if (!b) { b = document.createElement('button'); b.className = 'btn mid hs-btn'; b.id = 'btnHandson'; b.innerHTML = '✋ 종이로 해 보기'; box.appendChild(b); }
  b.onclick = () => { sfx.pop(); say(H.link); modal({ title: `${H.em} 종이로 해 보기 · ${H.name}`, html: handsonHTML(id), buttons: [{ label: '알겠어요', cls: 'cta', value: true }] }); };
}

/** 화면(px) → 무대 좌표 */
export function toStageXY(x, y) { const k = innerWidth / parseFloat($('#stage').style.width); return { x: x / k, y: y / k }; }
export function popText(parent, text, px, py, cls = '') {
  const s = toStageXY(px, py); const el = document.createElement('div'); el.className = 'pop3 ' + cls; el.textContent = text;
  // 높이 뜨거나 가장자리에서 터져도 글이 화면 밖으로 나가지 않게(글은 위로 떠오르며 사라지므로 위쪽 여유를 둔다)
  const W = parseFloat($('#stage').style.width) || 1280;
  el.style.left = Math.min(W - 90, Math.max(90, s.x)) + 'px'; el.style.top = Math.max(150, s.y) + 'px'; parent.appendChild(el); setTimeout(() => el.remove(), 850);
}
