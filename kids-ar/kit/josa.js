// josa.js — 받침에 맞는 조사 고르기(공용, 화면을 모르는 순수 계산 · 노드 시험 가능)
//
//   josa('토끼', '을를')        → '토끼를'      josa('곰', '이', '가') → '곰이'
//   josa('말', '으로')          → '말로'(ㄹ 받침은 '로')     josa('졸', '은/는') → '졸은'
//   eul('물고기') '물고기를' · eun · iga · gwa · ro · yeyo('고래') '고래예요' · irang · aya
//   숫자: 기본은 한자어 읽기(일·이·삼·십·백) — josa(2, '을를') → '2를'(이) · josa(10, '으로') → '10으로'(십)
//         고유어 읽기(하나·둘·셋·열·스물, 1~99)는 { native: true } — josa(2, '을를', { native: true }) → '2을'(둘)
//         josa(10, '으로', { native: true }) → '10로'(열) · 100 이상은 고유어로 읽지 않으므로 한자어로 판단한다.
//         koCount() 로 고유어를 읽어 주는 글과 붙일 때는 native 를 켠다.
//   jong(글) → 끝 글자의 종성 번호(0 = 받침 없음, 8 = ㄹ, -1 = 한글·숫자가 아니라 모름 — 모르면 받침 없는 쪽 조사를 쓴다)
//
// 끝에 붙은 띄어쓰기·문장부호·괄호·이모지는 건너뛰고 그 앞 글자로 판단한다('토끼!' → 토끼).

const HANGUL0 = 0xac00, HANGUL_N = 11172;
const J = { none: 0, g: 1, n: 4, l: 8, lb: 11, m: 16, b: 17, s: 19, ng: 21 };

/* 한자어 읽기: 일 이 삼 사 오 육 칠 팔 구 */
const SINO = [J.ng /*영*/, J.l /*일*/, J.none /*이*/, J.m /*삼*/, J.none /*사*/, J.none /*오*/, J.g /*육*/, J.l /*칠*/, J.l /*팔*/, J.none /*구*/];
/* 고유어 읽기: 하나 둘 셋 넷 다섯 여섯 일곱 여덟 아홉 */
const NATIVE = [J.ng /*영*/, J.none, J.l, J.s, J.s, J.s, J.s, J.b, J.lb, J.b];
/* 고유어 십 단위: 열 스물 서른 마흔 쉰 예순 일흔 여든 아흔 */
const NATIVE_TENS = [0, J.l, J.l, J.n, J.n, J.n, J.n, J.n, J.n, J.n];

/** 끝에 0 이 z 개인 수의 마지막 읽기(십·백·천·만·억·조·경) */
function zerosJong(z) {
  if (z === 1) return J.b;          // 십
  if (z === 2) return J.g;          // 백
  if (z === 3) return J.n;          // 천
  if (z <= 7) return J.n;           // 만(십만·백만·천만)
  if (z <= 11) return J.g;          // 억
  if (z <= 15) return J.none;       // 조
  return J.ng;                      // 경
}

/** 아라비아 숫자 글(정수부만 본다)의 끝 받침 */
function numberJong(digits, native) {
  const s = digits.replace(/^0+(?=\d)/, '');
  if (/^0+$/.test(s)) return J.ng;  // 영
  const last = +s[s.length - 1];
  if (native) {
    const n = +s;
    if (n >= 1 && n < 100) return last ? NATIVE[last] : NATIVE_TENS[Math.floor(n / 10)];
    // 100 이상은 고유어로 읽지 않는다(백·천…) → 한자어로
  }
  if (last) return SINO[last];
  return zerosJong(s.length - s.replace(/0+$/, '').length);
}

/** 끝 글자의 종성 번호. 0 받침 없음 · 8 ㄹ · -1 모름 */
export function jong(word, { native = false } = {}) {
  const w = String(word ?? '').replace(/[\s.,!?~…'"’”)\]}>」』‍️]+$/u, '').replace(/\p{Extended_Pictographic}+$/u, '').trimEnd();
  if (!w) return -1;
  const num = w.match(/(\d+)(?:\.\d+)?$/);
  if (num) {
    const dec = w.match(/\.(\d+)$/);
    if (dec && num[0].includes('.')) return SINO[+dec[1].at(-1)] ?? -1; // 소수 끝자리는 한자어(삼 점 오)
    return numberJong(num[1], native);
  }
  const c = w.charCodeAt(w.length - 1) - HANGUL0;
  if (c < 0 || c >= HANGUL_N) return -1;
  return c % 28;
}

/** 받침이 있는가(모르면 false) */
export const hasBatchim = (word, o) => jong(word, o) > 0;

const PAIRS = { 을: ['을', '를'], 를: ['을', '를'], 이: ['이', '가'], 가: ['이', '가'], 은: ['은', '는'], 는: ['은', '는'],
  과: ['과', '와'], 와: ['과', '와'], 아: ['아', '야'], 야: ['아', '야'], 이랑: ['이랑', '랑'], 랑: ['이랑', '랑'],
  이에요: ['이에요', '예요'], 예요: ['이에요', '예요'], 이야: ['이야', '야'], 이나: ['이나', '나'], 나: ['이나', '나'],
  이며: ['이며', '며'], 이라고: ['이라고', '라고'], 라고: ['이라고', '라고'] };

/** 조사 하나만 돌려준다: josaOf('곰', '을를') → '을' */
export function josaOf(word, a, b, o) {
  if (b && typeof b === 'object') { o = b; b = undefined; }
  if (a === '으로' || a === '로' || a === '(으)로') { const j = jong(word, o); return j > 0 && j !== J.l ? '으로' : '로'; }
  let pair;
  if (b != null) pair = [a, b];
  else if (a.includes('/')) pair = a.split('/');
  else if (PAIRS[a]) pair = PAIRS[a];
  else if (a.length === 2) pair = [a[0], a[1]];
  else throw new Error(`조사 짝을 모르겠어요: ${a}`);
  return jong(word, o) > 0 ? pair[0] : pair[1];
}

/** 낱말 + 조사: josa('졸', '을를') → '졸을' · josa('마', '이', '가') → '마가' · josa(3, '으로') → '3으로' */
export function josa(word, a, b, o) { return `${word}${josaOf(word, a, b, o)}`; }

export const eul = (w, o) => josa(w, '을', '를', o);
export const eun = (w, o) => josa(w, '은', '는', o);
export const iga = (w, o) => josa(w, '이', '가', o);
export const gwa = (w, o) => josa(w, '과', '와', o);
export const ro = (w, o) => josa(w, '으로', null, o);
export const yeyo = (w, o) => josa(w, '이에요', '예요', o);
export const irang = (w, o) => josa(w, '이랑', '랑', o);
export const aya = (w, o) => josa(w, '아', '야', o);
