// 회차 틀 — 콘텐츠·운영 재설계서 v0.2(2026-12-11) 2절. 놀이 30종을 「8회 기본 과정」으로 엮는다.
// 한 회차: 맞이(출석 도장) → 오늘의 체험 1 → 오늘의 체험 2 → 자유 놀이 → 함께 보기(큰 화면).
// 체험을 마쳤는지는 놀이 기록(saveRecord)으로만 본다 — 놀이 30종 코드는 손대지 않는다.
// 판정 없음: 회차를 마치면 마을에 장소가 하나 생길 뿐(점수·순위·비교 없음). 자유 놀이는 잠그지 않는다.
//
// 저장(모두 'ssok.' 로 시작 → 백업·교실 서버 묶음에 함께 실림)
//   ssok.class.v1  : 선생님이 정하는 반 설정 { mode:'course'|'free'|'oneday', today:0(아이마다 다음 회)|1~8, mins:60|30, swaps:{회:[놀이1,놀이2]},
//                    run:회차 시작 시각(0 = 시작 안 함), shareAt:「함께 보기 열기」 누른 시각, at }
//   ssok.course.v1 : 아이별 진행 { [번호|'_']: { done:{회:날짜}, attend:{날짜:회} } }

export const CLASS_KEY = 'ssok.class.v1';
export const COURSE_KEY = 'ssok.course.v1';
export const COURSE_N = 8;

/** 8회 기본 과정(재설계서 2-1 표). a·b = 오늘의 체험 1·2(놀이 id), place = 회차를 마치면 마을에 생기는 장소, rel = 자유 놀이에서 오늘 주제와 이어지는 놀이 */
export const COURSE = [
  { n: 1, theme: '색과 만나요', a: 'coloring', b: 'bubble', place: '색 우물', kit: '색 섞기 물감 카드', rel: ['sticker', 'plane', 'onmalgeum'],
    hello: { 1: '오늘은 알록달록 색을 만나요!', 2: '오늘은 색을 칠하고, 비눗방울로 색을 섞어 봐요.', 3: '오늘은 색을 골라 칠하고, 색 섞기를 실험해 봅니다.' } },
  { n: 2, theme: '선과 거울', a: 'symmetry', b: 'decal', place: '거울 연못', kit: '데칼 종이', rel: ['onmalgeum', 'kite', 'sticker'],
    hello: { 1: '오늘은 거울처럼 똑같이 그려요!', 2: '오늘은 반쪽을 보고 나머지를 그리고, 접어서 찍어 봐요.', 3: '오늘은 대칭을 설계하고, 접어 찍은 무늬를 살펴봅니다.' } },
  { n: 3, theme: '모양과 무늬', a: 'mandala', b: 'tangram', place: '무늬 담장', kit: '칠교 판', rel: ['sticker', 'paengi', 'yut'],
    hello: { 1: '오늘은 예쁜 무늬를 칠해요!', 2: '오늘은 무늬를 칠하고, 일곱 조각으로 모양을 만들어 봐요.', 3: '오늘은 무늬의 규칙을 찾고, 조각으로 모양을 설계합니다.' } },
  { n: 4, theme: '빛과 바람', a: 'lightwin', b: 'pinwheel', place: '바람 언덕', kit: '바람개비 꾸러미', rel: ['kite', 'plane', 'paengi'],
    hello: { 1: '오늘은 빛이랑 바람이랑 놀아요!', 2: '오늘은 창에 색 빛을 넣고, 바람개비를 돌려 봐요.', 3: '오늘은 빛이 비치는 길과 바람개비 색 섞임을 살펴봅니다.' } },
  { n: 5, theme: '우리 전통', a: 'mask', b: 'songpyeon', place: '탈 마당', kit: '클레이', rel: ['jegi', 'yut', 'paengi', 'biseok'],
    hello: { 1: '오늘은 탈도 쓰고 송편도 빚어요!', 2: '오늘은 우리 탈을 꾸미고, 송편을 빚어 봐요.', 3: '오늘은 탈의 색과 표정을 정하고, 손님 주문대로 송편을 빚습니다.' } },
  { n: 6, theme: '바다 이야기', a: 'sea', b: 'fishing', place: '바닷가', kit: '', rel: ['ten', 'marbles', 'plane'],
    hello: { 1: '오늘은 바다 친구를 만나요!', 2: '오늘은 우리 바다를 만들고, 강가에서 물고기를 낚아 봐요.', 3: '오늘은 바다 생물을 탐구하고, 물고기 도감을 채워 봅니다.' } },
  { n: 7, theme: '명화와 나', a: 'masterpiece', b: 'fourcut', place: '작은 미술관', kit: '액자 카드', rel: ['onmalgeum', 'sticker', 'symmetry'],
    hello: { 1: '오늘은 내 그림이 명화가 돼요!', 2: '오늘은 낙서를 명화로 바꾸고, 명화 속 주인공이 되어 봐요.', 3: '오늘은 화가의 붓 터치를 골라 보고, 명화 장면을 연출합니다.' } },
  { n: 8, theme: '함께 무대', a: 'xrcanvas', b: 'sketchstage', place: '마을 광장', kit: '포스터', rel: ['onmalgeum', 'masterpiece', 'sea'],
    hello: { 1: '오늘은 우리 그림이 큰 무대에 올라가요!', 2: '오늘은 탑을 칠하고, 내 그림 친구를 무대에 올려 봐요.', 3: '오늘은 탑의 색을 계획하고, 내 그림 친구로 무대를 꾸밉니다.' } },
];

/** 회차 순서(맞이 → 체험 1 → 체험 2 → 자유 놀이 → 함께 보기). 30분 회차는 체험 2·자유 놀이를 뺀다 */
export const STEP_NAME = { hello: '맞이', a: '오늘의 체험 1', b: '오늘의 체험 2', free: '자유 놀이', share: '함께 보기' };
/** 회차 시간표(분) — 재설계서 2-2. 30분 회차는 체험 하나 */
export const ORDER = { 60: [['hello', 5], ['a', 20], ['b', 15], ['free', 10], ['share', 10]], 30: [['hello', 5], ['a', 20], ['share', 5]] };
/** 원데이 체험(행사·도서관·전시): 번호 없이 대표 체험 5종 */
export const ONEDAY = ['xrcanvas', 'sketchstage', 'onmalgeum', 'masterpiece', 'fourcut'];

/**
 * 선생님이 「회차 시작」을 누른 뒤 지금 순서와 남은 분. 시작 안 했거나, 다른 날이거나, 끝나고 30분 넘게 지났으면 null.
 * 순서는 안내일 뿐 — 아이 화면을 막거나 넘기지 않는다.
 */
export function runStep(cls, now = Date.now()) {
  if (!cls || cls.mode !== 'course' || !cls.run || dayStart(cls.run) !== dayStart(now)) return null;
  const order = ORDER[cls.mins] || ORDER[60], total = order.reduce((a, [, m]) => a + m, 0);
  const min = (now - cls.run) / 60000;
  if (min < 0 || min > total + 30) return null;
  let t = 0;
  for (let i = 0; i < order.length; i++) {
    const [k, m] = order[i];
    if (min < t + m) return { i, k, name: STEP_NAME[k], left: Math.ceil(t + m - min), total, end: false };
    t += m;
  }
  return { i: order.length - 1, k: 'share', name: STEP_NAME.share, left: 0, total, end: true };
}

const DEF_CLASS = { mode: 'course', today: 0, mins: 60, swaps: {}, run: 0, shareAt: 0, at: 0 };
const read = (store, k, d) => { try { const v = JSON.parse(store.getItem(k) || 'null'); return v && typeof v === 'object' ? v : d; } catch { return d; } };

/** 반 설정 정리(서버에서 받은 값도 이것을 거친다). ids = 쓸 수 있는 놀이 id 목록 */
export function cleanClass(o, ids = null) {
  const c = { ...DEF_CLASS, swaps: {} };
  if (!o || typeof o !== 'object') return c;
  if (o.mode === 'free' || o.mode === 'course' || o.mode === 'oneday') c.mode = o.mode;
  const t = +o.today; if (Number.isInteger(t) && t >= 0 && t <= COURSE_N) c.today = t;
  if (+o.mins === 30) c.mins = 30;
  if (o.swaps && typeof o.swaps === 'object') for (const [k, v] of Object.entries(o.swaps)) {
    const n = +k; if (!Number.isInteger(n) || n < 1 || n > COURSE_N || !Array.isArray(v) || v.length !== 2) continue;
    if (v.every(x => typeof x === 'string' && /^[a-z0-9]{2,20}$/.test(x) && (!ids || ids.includes(x)))) c.swaps[n] = [v[0], v[1]];
  }
  for (const k of ['run', 'shareAt']) { const v = +o[k]; if (Number.isFinite(v) && v > 0) c[k] = v; }
  const at = +o.at; if (Number.isFinite(at) && at > 0) c.at = at;
  return c;
}
export const readClass = (store = globalThis.localStorage) => cleanClass(read(store, CLASS_KEY, null));
export function writeClass(store, o) { const c = cleanClass({ ...o, at: o.at || Date.now() }); store.setItem(CLASS_KEY, JSON.stringify(c)); return c; }

/** 선생님이 바꾼 놀이를 반영한 8회 목록 */
export function courseList(cls = DEF_CLASS) {
  return COURSE.map(c => { const s = cls.swaps?.[c.n]; return s ? { ...c, a: s[0], b: s[1], swapped: true } : { ...c }; });
}

/* ---------- 아이별 진행 ---------- */
export const whoKey = child => (child == null || child === '' ? '_' : String(child));
export function readCourse(store = globalThis.localStorage) { return read(store, COURSE_KEY, {}); }
export function progressOf(all, child) {
  const p = all[whoKey(child)] || {};
  return { done: { ...(p.done || {}) }, attend: { ...(p.attend || {}) } };
}
function writeProgress(store, child, p) {
  const all = readCourse(store); all[whoKey(child)] = p; store.setItem(COURSE_KEY, JSON.stringify(all)); return p;
}
/** 오늘 출석 도장 — 이미 찍었으면 false */
export function attend(store, child, day, n) {
  const p = progressOf(readCourse(store), child);
  if (p.attend[day]) return false;
  p.attend[day] = n; writeProgress(store, child, p); return true;
}
/** 회차 마침 — 처음이면 true(마을에 장소가 생김) */
export function finish(store, child, n, day) {
  const p = progressOf(readCourse(store), child);
  if (p.done[n]) return false;
  p.done[n] = day; writeProgress(store, child, p); return true;
}

/** 오늘 할 회차: 선생님이 정했으면 그 회, 오늘 이미 출석했으면 그 회(마친 뒤에도 그날은 그대로), 아니면 아직 안 마친 가장 앞 회. 다 마쳤으면 0 */
export function todayNo(cls, prog, day = '') {
  if (cls.mode !== 'course') return 0;
  if (cls.today) return cls.today;
  const att = +(day && prog.attend[day]); if (att >= 1 && att <= COURSE_N) return att;
  for (let n = 1; n <= COURSE_N; n++) if (!prog.done[n]) return n;
  return 0;
}

/** 하루의 시작(그날 0시) */
export const dayStart = (ts = Date.now()) => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };

/**
 * 회차 순서와 지금 할 차례. recs = 이 아이의 기록(아무 날이나), now = 지금
 * 체험은 「오늘 그 놀이 기록이 하나라도 있으면」 마친 것으로 본다(잘했는지는 보지 않는다).
 */
export function stepsOf(entry, { recs = [], attended = false, mins = 60, now = Date.now() } = {}) {
  const t0 = dayStart(now);
  const played = id => recs.some(r => r.id === id && r.at >= t0);
  const steps = [{ k: 'hello', done: !!attended }, { k: 'a', id: entry.a, done: played(entry.a) }];
  if (mins !== 30) steps.push({ k: 'b', id: entry.b, done: played(entry.b) });
  const core = steps.filter(s => s.k === 'a' || s.k === 'b');
  const allDone = core.every(s => s.done);
  if (mins !== 30) steps.push({ k: 'free', done: false });
  steps.push({ k: 'share', done: false });
  // 지금 차례: 맞이 → 안 한 체험(앞에서부터) → 다 했으면 자유 놀이(없으면 함께 보기)
  const cur = !attended ? 'hello' : (core.find(s => !s.done)?.k || (mins !== 30 ? 'free' : 'share'));
  return { steps, cur, allDone };
}

/** 자유 체험 날·과정을 다 마친 날의 「오늘 해 볼 만한 것」 두 가지: 이 아이가 적게 해 본 놀이부터(같은 날엔 같은 답) */
export function suggest(programs, recs, now = Date.now()) {
  const cnt = id => recs.filter(r => r.id === id).length;
  const seed = Math.floor(dayStart(now) / 864e5);
  const list = programs.filter(p => p.ready).map((p, i) => ({ p, k: cnt(p.id) * 100 + ((i * 7 + seed) % 30) }));
  list.sort((x, y) => x.k - y.k);
  return list.slice(0, 2).map(x => x.p.id);
}

/** 아이 아이콘(사내 동물 30종): 번호 n → a((n-1)%30+1). 번호가 없으면 null */
export const ANIMALS = ['토끼', '고양이', '강아지', '판다', '레서판다', '곰', '코알라', '여우', '사자', '호랑이', '코끼리', '기린', '얼룩말', '하마', '원숭이',
  '사슴', '고슴도치', '양', '돼지', '말', '오리', '닭', '펭귄', '부엉이', '앵무새', '거북', '개구리', '돌고래', '고래', '문어'];
export function animalOf(child) {
  const n = parseInt(child, 10); if (!Number.isInteger(n) || n < 1) return null;
  const i = (n - 1) % 30;
  return { i: i + 1, name: ANIMALS[i], src: `a${String(i + 1).padStart(2, '0')}.webp` };
}

/* ---------- 과정 마침 보고서(사실만: 진행한 날·참여·마친 인원·작품 수) ---------- */
/**
 * all = 모든 아이 진행(readCourse), arts = 작품 목록[{program, child, day}], cls = 반 설정
 * 회차별로 「그 회차로 출석한 날」에 「그 회차 놀이」로 만든 작품만 센다.
 */
export function courseReport(all, arts = [], cls = DEF_CLASS, kidsOnly = null) {
  const list = courseList(cls);
  const whos = Object.keys(all).filter(w => w !== '_' && (!kidsOnly || kidsOnly.includes(w)));
  return list.map(c => {
    const days = new Set(), came = new Set(), done = new Set();
    for (const w of whos) {
      const p = progressOf(all, w);
      for (const [d, n] of Object.entries(p.attend)) if (+n === c.n) { days.add(d); came.add(w); }
      if (p.done[c.n]) done.add(w);
    }
    const works = arts.filter(a => (a.program === c.a || a.program === c.b) && days.has(a.day) && (!kidsOnly || kidsOnly.includes(String(a.child)))).length;
    return { n: c.n, theme: c.theme, a: c.a, b: c.b, days: [...days].sort(), came: came.size, done: done.size, works };
  });
}
