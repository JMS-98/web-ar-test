// 3D 장난감 칠하기 — kids/*_coloring 모델의 앞모습으로 밑그림을 만들고, 칠한 그림을 앞에서 비춰 입힌다.
// 모델에 들어 있는 UV 는 부분끼리 겹쳐 있어서 쓰지 않고, 앞에서 본 자리(정면 투영)로 UV 를 새로 만든다.
// 그래서 밑그림 선과 3D 에 입혀지는 자리가 꼭 맞는다.
// 옆면·뒷면(12/13 밤 대표님 — 「좌우 뒷면은 앞면을 기준으로 채워지게」): 앞에서 안 보이는 삼각형은 꼭짓점마다
// 「같은 부분의 앞면 안쪽(선에서 떨어진 곳) 중 가장 가까운 자리」의 색을 가져온다. 그래서 옆면은 바로 앞 테두리 안쪽 색이
// 그대로 이어지고(예전엔 테두리 선이 길게 늘어나 까맣게 보였다), 뒷면은 앞에서 칠한 그림이 그 자리에 그대로 비친다.
// 앞에서 하나도 안 보이는 부분은 가장 가까운 다른 부분의 앞면 색을 쓴다.
import { THREE } from '../../kit/three-kit.js';
import { loadModel } from '../../kit/models.js';

export const TOYS = {
  house: { model: 'kids/toy_house_coloring', name: '장난감 집', em: '🏠' },
  tree: { model: 'kids/friendly_tree_coloring', name: '웃는 나무', em: '🌳' },
  boat: { model: 'kids/paper_boat_coloring', name: '종이배', em: '⛵' },
  rainbow: { model: 'kids/clay_rainbow_coloring', name: '찰흙 무지개', em: '🌈' },
};

/** prepareToy(id, W, H) → { model, lineArt(ctx,W,H), apply(canvas) } 또는 null(모델이 없을 때) */
export async function prepareToy(id, W = 1024, H = 896, lw = 7) {
  const M = await loadModel(TOYS[id].model, { size: 2 });
  if (!M) return null;
  M.root.updateMatrixWorld(true);
  const meshes = []; M.root.traverse(o => { if (o.isMesh) meshes.push(o); });
  const box = new THREE.Box3().setFromObject(M.root), c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3());
  const aspect = W / H; let hh = s.y / 2 * 1.1, hw = s.x / 2 * 1.1; if (hw / hh > aspect) hh = hw / aspect; else hw = hh * aspect;
  const cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, .01, 100); cam.position.set(c.x, c.y, box.max.z + 5); cam.lookAt(c.x, c.y, c.z);

  // 앞모습 두 장: 부분 번호(색) · 면 방향(법선) → 경계에 선을 긋는다
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const r = new THREE.WebGLRenderer({ canvas: cv, antialias: false, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(W, H, false); r.setClearColor(0x000000, 0);
  const scene = new THREE.Scene(); scene.add(M.root);
  const orig = meshes.map(m => m.material);
  const grab = () => { r.render(scene, cam); const t = document.createElement('canvas'); t.width = W; t.height = H; const g = t.getContext('2d'); g.drawImage(cv, 0, 0); return g.getImageData(0, 0, W, H).data; };
  meshes.forEach((m, i) => { m.material = new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL(i / meshes.length, 1, .5) }); });
  const ids = grab();
  meshes.forEach(m => { m.material = new THREE.MeshNormalMaterial(); });
  const nrm = grab();
  meshes.forEach((m, i) => { m.material.dispose(); m.material = orig[i]; });
  scene.remove(M.root); r.dispose();

  const edge = new Uint8Array(W * H);
  const idAt = p => ids[p * 4 + 3] < 128 ? -1 : (ids[p * 4] << 16) | (ids[p * 4 + 1] << 8) | ids[p * 4 + 2];
  const ndiff = (a, b) => Math.abs(nrm[a * 4] - nrm[b * 4]) + Math.abs(nrm[a * 4 + 1] - nrm[b * 4 + 1]) + Math.abs(nrm[a * 4 + 2] - nrm[b * 4 + 2]);
  for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
    const p = y * W + x, a = idAt(p);
    for (const q of [p + 1, p + W]) { const b = idAt(q); if (a !== b || (a >= 0 && ndiff(p, q) > 150)) { edge[p] = 1; break; } }
  }
  const line = document.createElement('canvas'); line.width = W; line.height = H; const lg = line.getContext('2d'); lg.fillStyle = '#33302b';
  const h = lw / 2;
  for (let p = 0; p < W * H; p++) if (edge[p]) lg.fillRect(p % W - h, ((p / W) | 0) - h, lw, lw);

  // 선에서 떨어진 거리(작은 칸 4px 단위) — 앞면 「안쪽」 자리를 고르는 데 쓴다
  const G = 4, gw = Math.ceil(W / G), gh = Math.ceil(H / G), GN = gw * gh;
  const gCode = new Int32Array(GN).fill(-1), gEdge = new Uint8Array(GN);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const x0 = gx * G, y0 = gy * G; let e = 0;
    for (let y = y0; y < Math.min(H, y0 + G) && !e; y++) for (let x = x0; x < Math.min(W, x0 + G); x++) if (edge[y * W + x]) { e = 1; break; }
    gEdge[gy * gw + gx] = e; gCode[gy * gw + gx] = idAt(Math.min(H - 1, y0 + 2) * W + Math.min(W - 1, x0 + 2));
  }
  const bfs = (seeds) => {   // 여러 씨앗에서 동시에 퍼져 칸마다 가장 가까운 씨앗 번호
    const near = new Int32Array(GN).fill(-1), q = new Int32Array(GN); let qh = 0, qt = 0;
    for (const s0 of seeds) { near[s0] = s0; q[qt++] = s0; }
    while (qh < qt) { const p = q[qh++], x = p % gw;
      for (const n of [x > 0 ? p - 1 : -1, x < gw - 1 ? p + 1 : -1, p - gw, p + gw]) if (n >= 0 && n < GN && near[n] < 0) { near[n] = near[p]; q[qt++] = n; } }
    return near;
  };
  const dEdge = (() => { const seeds = []; for (let i = 0; i < GN; i++) if (gEdge[i]) seeds.push(i); const n = bfs(seeds), d = new Float32Array(GN);
    for (let i = 0; i < GN; i++) d[i] = n[i] < 0 ? 99 : Math.hypot(i % gw - n[i] % gw, ((i / gw) | 0) - ((n[i] / gw) | 0)); return d; })();
  const inset = Math.max(2, (lw / 2 + 6) / G);   // 선 굵기 반 + 6px 안쪽
  const codes = [...new Set(gCode)].filter(k => k >= 0);
  const nearOf = new Map();   // 부분 번호 → (칸 → 그 부분 앞면 안쪽의 가장 가까운 칸)
  for (const k of codes) { let seeds = []; for (let i = 0; i < GN; i++) if (gCode[i] === k && dEdge[i] >= inset) seeds.push(i);
    if (!seeds.length) for (let i = 0; i < GN; i++) if (gCode[i] === k && !gEdge[i]) seeds.push(i);   // 가는 부분은 선만 피함
    if (seeds.length) nearOf.set(k, bfs(seeds)); }
  { const seeds = []; for (let i = 0; i < GN; i++) if (gCode[i] >= 0 && dEdge[i] >= inset) seeds.push(i); nearOf.set(-2, bfs(seeds)); }   // 앞에서 안 보이는 부분용

  const v = new THREE.Vector3(), A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), N = new THREE.Vector3(), NA = new THREE.Vector3();
  const px = w => (w.x - (c.x - hw)) / (2 * hw) * W, py = w => ((c.y + hh) - w.y) / (2 * hh) * H;
  const cell = (x, y) => Math.max(0, Math.min(gh - 1, (y / G) | 0)) * gw + Math.max(0, Math.min(gw - 1, (x / G) | 0));
  const stat = { front: 0, other: 0 };
  meshes.forEach(m => {
    let g = m.geometry.clone(); if (g.index) g = g.toNonIndexed(); m.geometry = g;
    const pos = g.attributes.position, nor = g.attributes.normal, n3 = pos.count / 3, uv = new Float32Array(pos.count * 2);
    const nm = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
    // 삼각형마다 면 방향(z)과 가운데 자리
    const fz = new Float32Array(n3), cx = new Float32Array(n3), cy = new Float32Array(n3), W3 = [];
    for (let t = 0; t < n3; t++) {
      A.fromBufferAttribute(pos, t * 3).applyMatrix4(m.matrixWorld); B.fromBufferAttribute(pos, t * 3 + 1).applyMatrix4(m.matrixWorld); C.fromBufferAttribute(pos, t * 3 + 2).applyMatrix4(m.matrixWorld);
      N.subVectors(C, B).cross(v.subVectors(A, B)).normalize();
      if (nor) { NA.fromBufferAttribute(nor, t * 3).add(v.fromBufferAttribute(nor, t * 3 + 1)).add(v.fromBufferAttribute(nor, t * 3 + 2)).applyMatrix3(nm); if (N.dot(NA) < 0) N.negate(); }
      fz[t] = N.z; cx[t] = (px(A) + px(B) + px(C)) / 3; cy[t] = (py(A) + py(B) + py(C)) / 3; W3.push([A.clone(), B.clone(), C.clone()]);
    }
    // 이 부분의 번호: 앞을 보는 삼각형 가운데 자리에 보이는 번호 중 가장 많은 것
    const vote = new Map();
    for (let t = 0; t < n3; t++) if (fz[t] > .3) { const k = idAt(Math.max(0, Math.min(H - 1, cy[t] | 0)) * W + Math.max(0, Math.min(W - 1, cx[t] | 0))); if (k >= 0) vote.set(k, (vote.get(k) || 0) + 1); }
    let code = -2, best = 0; vote.forEach((n, k) => { if (n > best && nearOf.has(k)) { best = n; code = k; } });
    const near = nearOf.get(code) || nearOf.get(-2);
    for (let t = 0; t < n3; t++) {
      const seen = fz[t] > .3 && idAt(Math.max(0, Math.min(H - 1, cy[t] | 0)) * W + Math.max(0, Math.min(W - 1, cx[t] | 0))) === code;
      seen ? stat.front++ : stat.other++;
      for (let j = 0; j < 3; j++) { const w = W3[t][j]; let x = px(w), y = py(w);
        if (!seen) { const k = near[cell(x, y)]; if (k >= 0) { x = (k % gw) * G + G / 2; y = ((k / gw) | 0) * G + G / 2; } }   // 앞면 안쪽 가장 가까운 자리 색
        uv[(t * 3 + j) * 2] = x / W; uv[(t * 3 + j) * 2 + 1] = y / H; }
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  });
  let tex = null;
  return {
    model: M, meshes, stat,
    lineArt: (g, w, hgt) => g.drawImage(line, 0, 0, w, hgt),
    apply(canvas) {
      tex?.dispose(); tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 4;
      meshes.forEach(m => { m.material.map = tex; m.material.color?.set(0xffffff); m.material.needsUpdate = true; });
    },
  };
}
