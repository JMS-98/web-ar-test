// 단계별 공용 장치(2026-12-11 「단계차별화_설계서_v0.1」 3-5)
// 🌱 새싹 = 해 보기 · 🌿 저학년 = 별 세 개 미션 · 🌳 고학년 = 스스로 고른 과제 + 내 기록 견주기 + 작가 노트
// 원칙: 점수·등급·또래 비교 없음. 견주기는 같은 아이(번호가 있을 때)·같은 단계의 지난 기록과만.
import { lv, getProfile, records, modal, sfx, toast, noteSession, amendLast } from './kit.js';

const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** 고학년 제목은 차분하게(그림 문자·느낌표를 뺀다) */
export function calmTitle(t) {
  if (lv() !== 3) return t;
  return String(t).replace(/\p{Extended_Pictographic}️?/gu, '').replace(/[!~]+/g, '').replace(/\s{2,}/g, ' ').trim();
}

/** 저학년 별 미션 줄: missions = [[글, 했나], …] → 받은 별 수 */
export function starCount(missions) { return (missions || []).filter(m => m[1]).length; }

/**
 * 고학년 과제 카드: 놀이를 시작할 때 조건 하나를 스스로 고른다(안 골라도 된다).
 * cards = [{ key, em, name, desc }] → 고른 카드 또는 null. 고른 것은 이번 판 기록에 남는다.
 */
export async function challengeCards(id, cards, { title = '오늘의 과제를 골라 보세요', body = '고른 조건으로 만들어 보고, 끝나면 어땠는지 작가 노트에 적어요' } = {}) {
  if (lv() !== 3 || !cards?.length) return null;
  const v = await modal({ title, body, buttons: [
    ...cards.map(c => ({ label: `${c.em || '🎯'} ${esc(c.name)}<br><small style="font-size:16px;color:#5b6b66">${esc(c.desc || '')}</small>`, value: c.key })),
    { label: '과제 없이<br><small style="font-size:16px;color:#5b6b66">자유롭게</small>', value: '-' }] });
  const card = cards.find(c => c.key === v) || null;
  noteSession({ challenge: card ? card.key : null, challengeName: card ? card.name : null });
  return card;
}

/** 결과 카드에 단계별 줄을 붙인다(fillResult 가 부른다) */
export function levelExtras({ id, missions, trend, note }) {
  const tiles = document.getElementById('rTiles'); if (!tiles) return;
  let row = document.getElementById('rLv');
  if (!row) { row = document.createElement('div'); row.id = 'rLv'; row.className = 'lvrow'; tiles.after(row); }
  row.innerHTML = ''; row.hidden = true;
  const L = lv();
  if (L === 2 && missions?.length) {
    // 미션판(재설계서 v0.2 3-2): 다음에 지도에서 '지난번 못 딴 별'을 보여 주려고 미션 글과 딴 별을 기록에 붙인다
    amendLast(id, { missions: missions.map(([t, ok]) => [String(t).slice(0, 40), !!ok]), stars: starCount(missions) });
    row.innerHTML = `<div class="lv-stars">${missions.map(([t, ok]) => `<span class="${ok ? 'ok' : ''}">${ok ? '★' : '☆'} ${esc(t)}</span>`).join('')}</div>`;
    row.hidden = false;
  }
  if (L === 3) {
    const parts = [];
    const tr = trend && trendHTML(id, trend); if (tr) parts.push(tr);
    if (note) parts.push(`<button class="btn mid lv-note" id="btnNote">✍️ 작가 노트</button>`);
    if (parts.length) { row.innerHTML = parts.join(''); row.hidden = false; }
    const nb = row.querySelector('#btnNote'); if (nb) nb.onclick = () => artistNote(id, nb);
  }
}

/** 고학년: 지난 기록(같은 아이·같은 단계, 최근 6번)을 작은 막대로. 번호 없는 기기 기록은 여러 아이가 섞이므로 보이지 않는다 */
/* low: 작을수록 가까운 값(색 거리 등)은 막대를 거꾸로 — 작은 값이 높게 */
function trendHTML(id, { label, pick, unit = '', low = false }) {
  if (!getProfile().child) return '';
  const vals = records(id, { level: 3 }).map(r => +pick(r)).filter(v => Number.isFinite(v)).slice(-6);
  if (vals.length < 2) return '';
  const mx = Math.max(...vals, 1), mn = Math.min(...vals);
  const hOf = v => low ? Math.round(8 + (mx - v) / ((mx - mn) || 1) * 32) : Math.max(8, Math.round(v / mx * 40));
  return `<div class="lv-trend"><b>내 기록 · ${esc(label)}</b><div class="bars">${vals.map((v, i) =>
    `<i class="${i === vals.length - 1 ? 'now' : ''}" style="height:${hOf(v)}px" title="${v}${unit}"></i>`).join('')}</div><span>${vals[vals.length - 1]}${esc(unit)}</span></div>`;
}

/** 고학년 작가 노트: 제목과 한 줄 설명(쓰지 않아도 된다). 아이 말 그대로 남기고 풀이하지 않는다 */
export async function artistNote(id, btn) {
  sfx.click();
  const p = modal({ title: '✍️ 작가 노트', body: '작품에 제목을 붙이고, 무엇을 생각하며 만들었는지 한 줄로 적어 보세요',
    html: `<div class="an-form"><label>제목<input id="anTitle" maxlength="20" placeholder="예) 바람 부는 저녁"></label>
      <label>한 줄 설명<textarea id="anText" maxlength="80" rows="2" placeholder="예) 노을 색을 따뜻한 색 세 가지로 겹쳐 칠했어요"></textarea></label></div>`,
    buttons: [{ label: '다음에', value: false }, { label: '남기기', cls: 'cta', value: true }] });
  const tEl = document.getElementById('anTitle'), xEl = document.getElementById('anText');
  const ok = await p;
  const title = (tEl?.value || '').trim(), text = (xEl?.value || '').trim();
  if (!ok || (!title && !text)) return null;
  amendLast(id, { note: { title, text } });
  toast('작가 노트를 남겼어요');
  import('./artsend.js').then(m => m.sendNote(id, { title, text })).catch(() => { });   // 교실 서버가 있으면 큰 화면 함께 보기에 노트가 붙는다
  if (btn) btn.innerHTML = `✍️ 「${esc(title || '제목 없음')}」`;
  return { title, text };
}

/* ---------- 고학년 배색 과제(색칠하기·만다라·XR 캔버스 등 그림 놀이 공용) ---------- */
export const ART_CHALLENGES = [
  { key: 'warm', em: '🔥', name: '따뜻한 색으로만', desc: '빨강·주황·노랑 계열만' },
  { key: 'cool', em: '🧊', name: '차가운 색으로만', desc: '파랑·초록·보라 계열만' },
  { key: 'three', em: '3️⃣', name: '세 가지 색으로만', desc: '딱 세 가지 색으로 끝까지' },
  { key: 'comp', em: '☯️', name: '보색 두 쌍', desc: '색상환에서 마주 보는 색 두 쌍을 함께' },
];
/** 지난 판과 겹치지 않게 셋을 고른다(n = 지난 기록 수) */
export const artCards = n => [0, 1, 2].map(i => ART_CHALLENGES[(n + i) % ART_CHALLENGES.length]);
export function hexHsl(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || ''); if (!m) return [0, 0, 0];
  const v = parseInt(m[1], 16), r = (v >> 16 & 255) / 255, g = (v >> 8 & 255) / 255, b = (v & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn; let h = 0;
  if (d) h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [Math.round((h * 60 + 360) % 360), d ? Math.round(d / (1 - Math.abs(2 * l - 1)) * 100) : 0, Math.round(l * 100)];
}
/** 고른 배색 조건대로 칠했나(사실 확인용, 잘하고 못함을 가르지 않는다). 흰색·검정·회색(채도 낮음)은 어느 조건에도 넣어 준다 */
export function checkArtChallenge(key, colors) {
  const hs = colors.map(hexHsl), chroma = hs.filter(([, s, l]) => s >= 20 && l > 8 && l < 94);
  const warm = h => h < 70 || h >= 330, cool = h => h >= 90 && h < 300;
  if (key === 'warm') return chroma.length > 0 && chroma.every(([h]) => warm(h));
  if (key === 'cool') return chroma.length > 0 && chroma.every(([h]) => cool(h));
  if (key === 'three') return colors.length > 0 && colors.length <= 3;
  if (key === 'comp') {
    const pairs = new Set();
    chroma.forEach(([a], i) => chroma.forEach(([b], j) => { if (j > i) { const d = Math.abs(a - b) % 360, dd = Math.min(d, 360 - d); if (dd >= 150) pairs.add(i < j ? `${i}-${j}` : `${j}-${i}`); } }));
    return pairs.size >= 2;
  }
  return null;
}
