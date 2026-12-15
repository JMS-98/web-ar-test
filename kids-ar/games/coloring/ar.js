// AR 꾸미기 — 펼침 도안을 칠하면 3D 물건(연등·달항아리·부채)에 입혀지고, 휴대폰에서는 AR로 내 공간에 놓인다.
//
// 도안 넣기(제미나이 등으로 만든 그림):
//   ar/motifs/<물건 키>.png 로 저장만 하면 된다(lantern.png · jar.png · fan.png). 흰 바탕 + 검은 선 그대로 OK.
//   열 때 흰 바탕을 투명으로 바꾸고(밝기 245↑ 종이 · 95↓ 선, prep_templates.py 와 같은 문턱) 여백을 잘라 낸다.
//   연등·달항아리는 '무늬 한 칸'을 가로로 여러 번 되풀이해 한 바퀴를 만든다 → 이음매가 생기지 않는다.
//   부채는 그림 한 장을 부채꼴 안에 맞춰 넣고 부채 테두리 밖은 잘라 낸다.
//   그림 파일이 없거나 못 열면 코드로 그린 기본 무늬를 쓴다(그때는 '생성형 이미지 아님').
//
// 3D 는 ar/*.glb, 재질 이름 'canvas' 에 칠한 그림을 입힌다(model-viewer 내장본, 인터넷 없이 돎).
// AR 은 https 주소의 휴대폰 브라우저에서만 켜진다(안드로이드 크롬 WebXR · 아이폰 Quick Look). 태블릿 앱(웹뷰)에서는 3D 돌려 보기만.

const HERE = new URL('./ar/', import.meta.url).href;

/** 부채 모양(tools/make_ar_models.py 의 make_fan 과 같은 값이어야 3D 와 맞는다) */
export const FAN = { R: 0.30, r0: 0.065, half: 75 * Math.PI / 180 };
const FAN_XMAX = FAN.R * Math.sin(FAN.half), FAN_YMIN = FAN.r0 * Math.cos(FAN.half), FAN_YMAX = FAN.R;

export const AR_OBJECTS = {
  lantern: { name: '연등', em: '🏮', glb: 'lantern.glb', W: 1024, H: 512, kind: 'wrap', repeat: 6, bands: [40, 120, 392, 472], cell: [120, 392],
    colors: ['#e86f9a', '#d4452b', '#e9b949', '#1f5c4f', '#f7b8c9', '#f4d9a0'], orbit: '0deg 78deg 2.1m', desc: '빙 둘러 한 바퀴' },
  jar: { name: '달항아리', em: '🏺', glb: 'jar.glb', W: 1024, H: 512, kind: 'wrap', repeat: 4, bands: [34, 470], cell: [70, 450],
    colors: ['#1e4f9a', '#56b7f0', '#7ee0a3', '#e53935', '#ffd43c', '#8d5524'], orbit: '0deg 75deg 1.6m', desc: '항아리 몸통 한 바퀴' },
  fan: { name: '부채', em: '🪭', glb: 'fan.glb', W: 1024, H: Math.round(1024 * (FAN_YMAX - FAN_YMIN) / (2 * FAN_XMAX)), kind: 'fan',
    colors: ['#e53935', '#ffd43c', '#56b7f0', '#7ee0a3', '#ff8fa3', '#3b2a20'], orbit: '0deg 85deg 1.3m', desc: '부채 앞면' },
};
export const AR_IDS = Object.keys(AR_OBJECTS);
export const glbUrl = id => HERE + AR_OBJECTS[id].glb;

/* ---------- 도안 그림 불러오기 ---------- */
const motifs = {};        // id → { cv: 선만 남긴 캔버스, ai: true(그림 파일) }
/** ar/motifs/<id>.png 를 열어 선만 남긴다. 없으면 null(코드 무늬를 씀) */
export function loadMotif(id) {
  if (id in motifs) return Promise.resolve(motifs[id]);
  if (typeof Image === 'undefined') return Promise.resolve(motifs[id] = null);
  return new Promise(res => {
    const im = new Image();
    im.onload = () => res(motifs[id] = { cv: toLines(im), ai: true });
    im.onerror = () => res(motifs[id] = null);
    im.src = `${HERE}motifs/${id}.png?v=${Date.now() % 1e7}`;
  });
}
export const motifInfo = id => motifs[id] || null;

/** 흰 종이 그림 → 검은 선 + 투명 바탕, 여백 잘라 냄 (긴 변 1200px 까지만) */
export function toLines(im, WHITE = 245, BLACK = 95) {
  const s = Math.min(1, 1200 / Math.max(im.naturalWidth, im.naturalHeight));
  const w = Math.round(im.naturalWidth * s), h = Math.round(im.naturalHeight * s);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(im, 0, 0, w, h);
  const D = g.getImageData(0, 0, w, h), d = D.data; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let i = 0, p = 0; i < d.length; i += 4, p++) {
    const lum = .299 * d[i] + .587 * d[i + 1] + .114 * d[i + 2];
    const a = Math.max(0, Math.min(1, (WHITE - lum) / (WHITE - BLACK))) * d[i + 3] / 255;
    d[i] = d[i + 1] = d[i + 2] = 0; d[i + 3] = Math.round(a * 255);
    if (a > .15) { const x = p % w, y = (p / w) | 0; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  g.putImageData(D, 0, 0);
  if (x1 < 0) return c;
  const pad = 4; x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const o = document.createElement('canvas'); o.width = x1 - x0 + 1; o.height = y1 - y0 + 1; o.getContext('2d').drawImage(c, -x0, -y0);
  return o;
}

/* ---------- 밑그림 그리기 ---------- */
const INK = '#33302b';
/** 단계별 선 굵기(새싹은 굵게 — 작은 칸이 메워져 큰 칸 위주가 된다) */
const LW = [0, 10, 7, 5], THICK = [0, 2.6, 1.3, 0];

/** 그림을 상자 안에 비율 지켜 가장 크게, 가운데에. 새싹은 살짝 굵게(여러 번 겹쳐 그리기) */
function drawFit(g, img, x, y, w, h, lv) {
  const s = Math.min(w / img.width, h / img.height), dw = img.width * s, dh = img.height * s, dx = x + (w - dw) / 2, dy = y + (h - dh) / 2;
  const r = THICK[lv] * (g.canvas.width / 1024);
  g.imageSmoothingQuality = 'high';
  if (r > .3) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.drawImage(img, dx + Math.cos(a) * r, dy + Math.sin(a) * r, dw, dh); }
  g.drawImage(img, dx, dy, dw, dh);
}

/** lineArt(g,W,H) 함수를 돌려준다 — 그림판(mountPaint)에 그대로 넘긴다 */
export function arLineArt(id, lv = 2) {
  const O = AR_OBJECTS[id], m = motifs[id];
  return (g, W, H) => {
    g.save(); g.scale(W / O.W, H / O.H);
    g.strokeStyle = INK; g.lineJoin = g.lineCap = 'round'; g.lineWidth = LW[lv];
    if (O.kind === 'wrap') {
      // 위·아래 가장자리 선(그림판 모서리를 벽으로 만들어 '바깥 칸'이 없게 — 빙 둘러 이어지는 띠라 바깥이 없다)
      for (const y of [LW[lv] / 2, O.H - LW[lv] / 2]) { g.beginPath(); g.moveTo(0, y); g.lineTo(O.W, y); g.stroke(); }
      for (const y of O.bands) { g.beginPath(); g.moveTo(0, y); g.lineTo(O.W, y); g.stroke(); }
      const cw = O.W / O.repeat, [cy0, cy1] = O.cell, mg = 14;
      for (let k = 0; k < O.repeat; k++) {
        const x = k * cw;
        if (m) drawFit(g, m.cv, x + mg, cy0 + mg, cw - 2 * mg, cy1 - cy0 - 2 * mg, lv);
        else (id === 'lantern' ? lotusCell : cloudCell)(g, x, cy0, cw, cy1 - cy0, lv);
      }
      if (id === 'lantern' && !m) lanternBands(g, O, lv);
    } else {
      // 부채: 부채꼴 안에만 그림, 테두리로 칸을 닫는다
      const F = fanPx(O);
      g.save(); fanPath(g, F); g.clip();
      if (m) { const bw = 2 * F.R * Math.sin(FAN.half) * .78, bh = (F.R - F.r0) * .92; drawFit(g, m.cv, F.cx - bw / 2, F.cy - F.R + (F.R - F.r0) * .04, bw, bh, lv); }
      else fanScene(g, F, lv);
      g.restore();
      // 부채 밖(그림판 모서리·사북 쪽)은 연한 판으로 덮어 칠할 수 없게 한다 — 3D 에 입혀지지 않는 곳이라
      g.save(); g.fillStyle = '#e8edf1'; g.beginPath(); g.rect(0, 0, O.W, O.H); fanPath(g, F, false); g.fill('evenodd'); g.restore();
      g.lineWidth = LW[lv] + 1; fanPath(g, F); g.stroke();
    }
    g.restore();
  };
}

/** 부채 좌표(그림판 px): 사북(cx,cy)은 그림판 아래 밖에 있다 */
export function fanPx(O = AR_OBJECTS.fan) {
  const k = O.W / (2 * FAN_XMAX);
  return { k, cx: O.W / 2, cy: FAN_YMAX * k, R: FAN.R * k, r0: FAN.r0 * k };
}
function fanPath(g, F, begin = true) {
  const a0 = -Math.PI / 2 - FAN.half, a1 = -Math.PI / 2 + FAN.half;
  if (begin) g.beginPath(); else g.moveTo(F.cx + F.R * Math.cos(a0), F.cy + F.R * Math.sin(a0));
  g.arc(F.cx, F.cy, F.R, a0, a1); g.arc(F.cx, F.cy, F.r0, a1, a0, true); g.closePath();
}

/* ---------- 기본 무늬(코드) — 그림 파일이 없을 때 ---------- */
function petal(g, cx, cy, w, h) { g.beginPath(); g.moveTo(cx, cy + h / 2); g.quadraticCurveTo(cx - w, cy, cx, cy - h / 2); g.quadraticCurveTo(cx + w, cy, cx, cy + h / 2); g.closePath(); g.stroke(); }
/** 연등 한 칸: 큰 연꽃잎 + 가운데 동그라미 (web-ar-test 연등 도안을 따름).
 *  그림판 왼쪽·오른쪽 끝에 걸친 칸을 만들지 않는다 — 끝에 걸치면 연등 뒤 이음매에서 두 칸으로 나뉘어 색이 갈린다. */
function lotusCell(g, x, y, w, h) {
  const cx = x + w / 2, cy = y + h / 2;
  petal(g, cx, cy, w * .55, h * .85); g.beginPath(); g.arc(cx, cy, 22, 0, 7); g.stroke();
}
function lanternBands(g, O, lv) {
  const cw = O.W / O.repeat;
  for (let k = 0; k < O.repeat; k++) for (const s of [-1, 1]) for (const y of [80, 432]) { g.beginPath(); g.arc(k * cw + cw / 2 + s * cw / 4, y, 18, 0, 7); g.stroke(); }
}
/** 달항아리 한 칸: 구름 + 꽃 한 송이 */
function cloudCell(g, x, y, w, h) {
  const cx = x + w / 2, cy = y + h * .42, r = Math.min(w, h) * .14;
  for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.ellipse(cx + Math.cos(a) * r * 1.15, cy + Math.sin(a) * r * 1.15, r * .8, r * .62, a, 0, 7); g.stroke(); }
  g.beginPath(); g.arc(cx, cy, r * .55, 0, 7); g.stroke();
  const by = y + h * .84; g.beginPath();
  g.moveTo(x + w * .14, by); g.bezierCurveTo(x + w * .14, by - h * .1, x + w * .32, by - h * .1, x + w * .34, by - h * .02);
  g.bezierCurveTo(x + w * .4, by - h * .14, x + w * .62, by - h * .14, x + w * .64, by - h * .02);
  g.bezierCurveTo(x + w * .7, by - h * .1, x + w * .86, by - h * .1, x + w * .86, by); g.closePath(); g.stroke();
}
/** 부채 기본 그림: 해 + 산 두 겹 + 물결 */
function fanScene(g, F) {
  const top = F.cy - F.R, span = F.R - F.r0;
  g.beginPath(); g.arc(F.cx + F.R * .32, top + span * .3, span * .14, 0, 7); g.stroke();
  g.beginPath(); g.moveTo(F.cx - F.R, top + span * .78); g.lineTo(F.cx - F.R * .45, top + span * .32); g.lineTo(F.cx - F.R * .1, top + span * .6);
  g.lineTo(F.cx + F.R * .15, top + span * .44); g.lineTo(F.cx + F.R, top + span * .82); g.stroke();
  g.beginPath(); g.moveTo(F.cx - F.R, top + span * .92);
  for (let i = 0; i <= 8; i++) { const x = F.cx - F.R + i * F.R / 4; g.quadraticCurveTo(x - F.R / 8, top + span * (i % 2 ? .84 : 1.0), x, top + span * .92); }
  g.stroke();
}
