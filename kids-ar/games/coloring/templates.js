// 새 도안 12장(12/12 재제작 꾸러미 C01~C12) — 그림 파일을 그림판 종이 칸에 꽉 맞춰 그린다.
// 그림 파일은 tools/prep_templates.py 가 만든 '검은 선 + 투명 바탕' PNG(여백을 잘라 낸 것).
// 그림이 안 열리면 drawTemplate 이 false 를 돌려주고, art.js 의 코드 도안으로 그린다.
// ※ 이 그림들은 생성형 이미지 도구로 새로 그린 것이다(코드 도안과 달리 'AI 없음'이라고 쓰면 안 됨).

export const TEMPLATE_IDS = ['fish', 'turtle', 'rabbit', 'car', 'train', 'boat', 'flower', 'tree', 'rainbow', 'hanok', 'pouch', 'fan'];
const imgs = {};
// (node 시험처럼 Image 가 없는 곳에서는 그림 없이 바로 끝남)
export const templatesReady = typeof Image === 'undefined' ? Promise.resolve() : Promise.all(TEMPLATE_IDS.map(id => new Promise(res => {
  const im = new Image();
  im.onload = () => { imgs[id] = im; res(); };
  im.onerror = () => res();
  im.src = new URL(`./templates/${id}.png`, import.meta.url).href;
})));
export const hasTemplate = id => !!imgs[id];

/** 종이 칸 = 테두리(1000×875 공간의 8,8 ~ 992,867) 안쪽에서 여백만큼 들인 곳. 그림은 비율을 지켜 가장 크게, 가운데에. */
export function fitBox(iw, ih, W, H, margin = 34) {
  const kx = W / 1000, ky = H / 875, bx = margin * kx, by = margin * ky, bw = W - 2 * bx, bh = H - 2 * by;
  const s = Math.min(bw / iw, bh / ih), w = iw * s, h = ih * s;
  return { x: bx + (bw - w) / 2, y: by + (bh - h) / 2, w, h };
}

/** 단계별 선 굵게: 새싹은 선을 굵혀 아주 작은 칸이 메워지게(큰 칸 위주), 고학년은 원래 굵기 */
const THICK = [0, 2.6, 1.3, 0];

export function drawTemplate(g, W, H, id, lv, { lw = [0, 12, 8, 6][lv], frame = true } = {}) {
  const im = imgs[id]; if (!im) return false;
  g.save();
  if (frame) { g.save(); g.scale(W / 1000, H / 875); g.strokeStyle = '#33302b'; g.lineWidth = lw; g.beginPath(); g.roundRect(8, 8, 984, 859, 26); g.stroke(); g.restore(); }
  const b = fitBox(im.naturalWidth, im.naturalHeight, W, H), r = THICK[lv] * W / 1024;
  g.imageSmoothingQuality = 'high';
  if (r > .3) for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; g.drawImage(im, b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, b.w, b.h); }
  g.drawImage(im, b.x, b.y, b.w, b.h);
  g.restore();
  return true;
}
