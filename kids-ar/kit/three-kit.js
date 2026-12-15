// 상상온 어린이 체험교실 — 전통놀이 3D 공용 도구
// 만화풍(툰 음영 + 진한 외곽선)으로 XR Canvas 의 굵은 외곽선 그림체와 맞춘다.
// 모델은 전부 코드로 만든다(외부 3D 파일 없이 태블릿에서 가볍게).
import * as THREE from '../vendor/three/three.module.min.js';
export { THREE };

export const PAL = {
  sky: 0x56b7f0, skyLow: 0xd8f1ff, ink: 0x33302b, skin: 0xffdcc2, cheek: 0xff9fae,
  hair: 0x3b2a20, sand: 0xf0d6a2, grass: 0x8fd16a, grassDeep: 0x5fb24c,
  wall: 0xf3e6cf, stone: 0xc9bca6, roof: 0x5b6b7c, wood: 0x9b6a43, leaf: 0x6cc35a, persimmon: 0xff8a2a,
  saekdong: [0xff5d5d, 0xffd43c, 0x6fd06f, 0x56b7f0, 0xb07cf0, 0xff8fc0], // 색동
};

/* ---------- 렌더러 ---------- */
export function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
  r.setSize(innerWidth, innerHeight, false);
  r.toneMapping = THREE.NoToneMapping;
  return r;
}
export function autoResize(renderer, camera) {
  const f = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', f); f(); return f;
}

/* ---------- 툰 재질 + 외곽선 ---------- */
let _grad = null;
function gradientMap() {
  if (_grad) return _grad;
  const d = new Uint8Array([90, 90, 90, 255, 170, 170, 170, 255, 255, 255, 255, 255]);
  _grad = new THREE.DataTexture(d, 3, 1, THREE.RGBAFormat); _grad.magFilter = _grad.minFilter = THREE.NearestFilter; _grad.needsUpdate = true;
  return _grad;
}
const _matCache = new Map();
export function toon(color, opt = {}) {
  const key = color + JSON.stringify(opt);
  if (!opt.unique && _matCache.has(key)) return _matCache.get(key);
  const m = new THREE.MeshToonMaterial({ color, gradientMap: gradientMap(), ...opt.params });
  if (opt.emissive) { m.emissive = new THREE.Color(opt.emissive); m.emissiveIntensity = opt.ei ?? .35; }
  if (!opt.unique) _matCache.set(key, m);
  return m;
}
const _outlineMat = {};
function outlineMaterial(w) {
  if (_outlineMat[w]) return _outlineMat[w];
  const m = new THREE.MeshBasicMaterial({ color: PAL.ink, side: THREE.BackSide });
  m.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed = position + normal * ${w.toFixed(4)};`); };
  return (_outlineMat[w] = m);
}
/** 메시에 바깥선(뒤집은 껍질)을 붙인다 */
export function outline(mesh, w = 0.012) {
  const o = new THREE.Mesh(mesh.geometry, outlineMaterial(w)); o.name = 'outline'; o.renderOrder = -1;
  o.raycast = () => {}; mesh.add(o); return mesh;
}
export function part(geo, color, { ol = 0.012, opt } = {}) {
  const m = new THREE.Mesh(geo, toon(color, opt)); if (ol) outline(m, ol); return m;
}

/* ---------- 조명·하늘 ---------- */
export function lights(scene) {
  scene.add(new THREE.HemisphereLight(0xffffff, 0xbfd9ef, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2); sun.position.set(3, 6, 4); scene.add(sun);
  return sun;
}
export function sky(scene, top = PAL.sky, low = PAL.skyLow) {
  const g = new THREE.SphereGeometry(80, 24, 12);
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false,
    uniforms: { top: { value: new THREE.Color(top) }, low: { value: new THREE.Color(low) } },
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 low; varying float h; void main(){ float k = smoothstep(-.05,.45,h); gl_FragColor = vec4(mix(low, top, k),1.); }' });
  const s = new THREE.Mesh(g, m); s.renderOrder = -10; scene.add(s); return s;
}
export function cloud(scale = 1) {
  const g = new THREE.Group(); const w = toon(0xffffff, { emissive: 0xffffff, ei: .35 });
  [[0, 0, 0, .9], [.8, -.1, 0, .7], [-.8, -.15, 0, .65], [.35, .35, 0, .6], [-.3, .3, .1, .55]].forEach(([x, y, z, r]) => {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), w); m.position.set(x, y, z); m.scale.y = .8; g.add(m);
  });
  g.scale.setScalar(scale); return g;
}

/* ---------- 둥근 그림자 ---------- */
let _blobTex = null;
export function blobShadow(r = .4, opacity = .32) {
  if (!_blobTex) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
    const gr = x.createRadialGradient(32, 32, 2, 32, 32, 32); gr.addColorStop(0, 'rgba(40,40,60,1)'); gr.addColorStop(1, 'rgba(40,40,60,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64); _blobTex = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), new THREE.MeshBasicMaterial({ map: _blobTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = .005; return m;
}

/* ---------- 마당(돌담·기와·감나무·장독·먼 산) ---------- */
export function yard(scene, { width = 14, depth = 9, winter = false } = {}) {
  const root = new THREE.Group(); scene.add(root);
  const C = winter ? { grass: 0xeaf3f8, sand: 0xdfe9f0, leaf: 0xf6fafc } : { grass: PAL.grass, sand: PAL.sand, leaf: PAL.leaf };
  // 땅 — 가운데 모래 마당, 둘레 풀밭(겨울엔 눈밭)
  const grass = new THREE.Mesh(new THREE.CircleGeometry(30, 40), toon(C.grass)); grass.rotation.x = -Math.PI / 2; root.add(grass);
  const sandShape = new THREE.Mesh(new THREE.CircleGeometry(4.2, 48), toon(C.sand)); sandShape.rotation.x = -Math.PI / 2; sandShape.position.y = .002; sandShape.scale.set(1.35, 1, 1); root.add(sandShape);
  // 마당 돌 몇 개
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2 + .3, rr = 4.4 + (i % 3) * .3;
    const st = part(new THREE.DodecahedronGeometry(.12 + (i % 3) * .04, 0), PAL.stone, { ol: .01 });
    st.position.set(Math.cos(a) * rr * 1.3, .05, Math.sin(a) * rr - 1); st.scale.y = .6; root.add(st);
  }
  // 뒤쪽 돌담 + 기와
  const wall = new THREE.Group(); wall.position.set(0, 0, -3.4); root.add(wall);
  const wl = new THREE.Mesh(new THREE.BoxGeometry(width, 1.25, .45), toon(PAL.wall)); wl.position.y = .62; outline(wl, .02); wall.add(wl);
  for (let i = -6; i <= 6; i++) for (let j = 0; j < 2; j++) {
    const s = part(new THREE.SphereGeometry(.11, 8, 6), PAL.stone, { ol: .006 }); s.scale.set(1.5, .75, .4);
    s.position.set(i * 1.05 + (j ? .5 : 0), .28 + j * .42, .24); wall.add(s);
  }
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(.42, .42, width + .4, 4, 1), toon(PAL.roof)); roof.rotation.z = Math.PI / 2; roof.rotation.x = Math.PI / 4;
  roof.scale.set(1, 1, .55); roof.position.y = 1.4; outline(roof, .02); wall.add(roof);
  for (let i = -13; i <= 13; i++) { const t = part(new THREE.CylinderGeometry(.07, .07, .5, 8), 0x46566a, { ol: 0 }); t.rotation.x = Math.PI / 2; t.position.set(i * .52, 1.47, .02); wall.add(t); }
  // 먼 산
  [[-9, -16, 6, 0x9bd3a6], [0, -20, 8, 0x86c7a0], [10, -17, 6.5, 0x9bd3a6], [-17, -22, 7, 0xa9dcc0], [18, -23, 8, 0xa9dcc0]].forEach(([x, z, h, c]) => {
    const m = new THREE.Mesh(new THREE.ConeGeometry(h * 1.15, h, 7), toon(c)); m.position.set(x, h / 2 - .4, z); m.scale.z = .6; root.add(m);
  });
  // 감나무(왼쪽 뒤)
  const tree = new THREE.Group(); tree.position.set(-4.3, 0, -2.2); root.add(tree);
  const trunk = part(new THREE.CylinderGeometry(.16, .26, 2.2, 8), PAL.wood); trunk.position.y = 1.1; trunk.rotation.z = .06; tree.add(trunk);
  [[0, 2.6, 0, 1.25], [.85, 2.25, .1, .9], [-.8, 2.3, -.1, .95], [.2, 3.25, 0, .85]].forEach(([x, y, z, r]) => {
    const l = part(new THREE.IcosahedronGeometry(r, 1), C.leaf, { ol: .02 }); l.position.set(x, y, z); tree.add(l);
  });
  const fruit = [];
  [[.6, 2.0, .7], [-.5, 2.1, .75], [.15, 2.75, .8], [1.2, 2.4, .5], [-1.1, 2.6, .45], [.5, 3.3, .6]].forEach(([x, y, z]) => {
    const p = part(new THREE.SphereGeometry(.13, 12, 10), PAL.persimmon, { ol: .008 }); p.scale.y = .85; p.position.set(x, y, z); tree.add(p); fruit.push(p);
  });
  { const sh = blobShadow(1.6, .25); sh.position.set(-4.3, .006, -2.1); root.add(sh); }
  // 장독대(오른쪽 뒤)
  const jars = new THREE.Group(); jars.position.set(3.9, 0, -2.4); root.add(jars);
  [[0, 0, .42], [.75, .1, .34], [-.65, .15, .3]].forEach(([x, z, r]) => {
    const j = part(new THREE.SphereGeometry(r, 16, 12), 0x6e4632); j.scale.y = .95; j.position.set(x, r * .92, z); jars.add(j);
    const lid = part(new THREE.CylinderGeometry(r * .62, r * .7, r * .18, 16), 0x5a3826, { ol: .008 }); lid.position.set(x, r * 1.86, z); jars.add(lid);
    if (winter) { const sn = part(new THREE.SphereGeometry(r * .66, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), 0xffffff, { ol: .006 }); sn.scale.y = .35; sn.position.set(x, r * 1.95, z); jars.add(sn); }
  });
  const deck = part(new THREE.BoxGeometry(2.3, .16, 1.2), PAL.stone); deck.position.y = .02; jars.add(deck);
  // 구름
  const clouds = [];
  [[-6, 6.5, -14, 1.6], [5, 7.5, -16, 2], [12, 5.5, -13, 1.3], [-13, 7, -18, 1.8]].forEach(([x, y, z, s]) => { const c = cloud(s); c.position.set(x, y, z); root.add(c); clouds.push(c); });
  return {
    root, fruit, clouds, tree,
    update(dt, t) { clouds.forEach((c, i) => { c.position.x += dt * (.18 + i * .05); if (c.position.x > 22) c.position.x = -22; }); tree.rotation.z = Math.sin(t * .7) * .012; },
  };
}

/* ---------- 색동저고리 아이 ---------- */
/** 아이 캐릭터. 다리는 엉덩이·무릎 관절로 접히고 팔은 어깨에서 돈다. 키 약 1.15m(머리가 큰 아이 비율) */
export function makeKid({ jeogori = 0xffe066, pants = 0xff9fb3, ribbon = 0xe8424f, sleeves = PAL.saekdong, hairStyle = 'bob', skin = PAL.skin } = {}) {
  const g = new THREE.Group();
  const body = new THREE.Group(); body.position.y = .52; g.add(body); // 골반 위치
  // 몸통(저고리) — 아래가 넓은 원뿔대
  const torso = part(new THREE.CylinderGeometry(.17, .22, .34, 16), jeogori); torso.position.y = .19; body.add(torso);
  const goreum = part(new THREE.BoxGeometry(.05, .16, .02), ribbon, { ol: .006 }); goreum.position.set(.05, .2, .2); goreum.rotation.z = -.25; body.add(goreum);
  const collar = part(new THREE.TorusGeometry(.14, .025, 6, 18, Math.PI), 0xffffff, { ol: .005 }); collar.position.set(0, .33, .06); collar.rotation.x = -1.1; collar.rotation.z = Math.PI; body.add(collar);
  // 머리
  const head = new THREE.Group(); head.position.y = .62; body.add(head);
  const face = part(new THREE.SphereGeometry(.27, 24, 18), skin, { ol: .014 }); face.scale.set(1, .96, .95); head.add(face);
  const eyeM = toon(PAL.ink);
  [-1, 1].forEach(s => {
    const e = new THREE.Mesh(new THREE.SphereGeometry(.032, 10, 8), eyeM); e.position.set(s * .095, .01, .245); e.scale.set(1, 1.25, .5); head.add(e);
    const hl = new THREE.Mesh(new THREE.SphereGeometry(.011, 6, 6), toon(0xffffff, { emissive: 0xffffff, ei: 1 })); hl.position.set(s * .095 + .01, .03, .262); head.add(hl);
    const ck = new THREE.Mesh(new THREE.CircleGeometry(.045, 14), new THREE.MeshBasicMaterial({ color: PAL.cheek, transparent: true, opacity: .7 }));
    ck.position.set(s * .16, -.06, .228); ck.rotation.y = s * .45; head.add(ck);
  });
  const mouth = new THREE.Mesh(new THREE.TorusGeometry(.035, .009, 6, 12, Math.PI), eyeM); mouth.position.set(0, -.065, .255); mouth.rotation.z = Math.PI; head.add(mouth);
  // 머리카락(앞머리 덮개 + 댕기)
  // 앞머리는 눈썹 위까지만(theta 0~0.36π), 뒷머리는 뒤쪽 반(phi π~2π)만 덮는다
  const hair = part(new THREE.SphereGeometry(.285, 24, 16, 0, Math.PI * 2, 0, Math.PI * .36), PAL.hair, { ol: .012 }); hair.position.y = .015; head.add(hair);
  const back = part(new THREE.SphereGeometry(.284, 18, 12, Math.PI * .92, Math.PI * 1.16, Math.PI * .3, hairStyle === 'bob' ? Math.PI * .45 : Math.PI * .3), PAL.hair, { ol: .01 });
  back.position.set(0, .0, -.012); head.add(back);
  const tail = part(new THREE.CapsuleGeometry(.05, .2, 4, 8), PAL.hair, { ol: .008 }); tail.position.set(0, -.08, -.29); tail.rotation.x = .5; head.add(tail);
  const daenggi = part(new THREE.BoxGeometry(.1, .05, .03), ribbon, { ol: .006 }); daenggi.position.set(0, -.2, -.36); daenggi.rotation.x = .5; head.add(daenggi);
  // 팔(색동 소매)
  const arms = [-1, 1].map(s => {
    const sh = new THREE.Group(); sh.position.set(s * .21, .31, 0); body.add(sh);
    for (let i = 0; i < 4; i++) { const seg = part(new THREE.CylinderGeometry(.062, .066, .06, 10), sleeves[i % sleeves.length], { ol: .006 }); seg.position.y = -.035 - i * .058; sh.add(seg); }
    const hand = part(new THREE.SphereGeometry(.055, 10, 8), skin, { ol: .008 }); hand.position.y = -.28; sh.add(hand);
    sh.rotation.z = s * .35; return sh;
  });
  // 다리(바지 + 대님 + 꽃신)
  const legs = [-1, 1].map(s => {
    const hip = new THREE.Group(); hip.position.set(s * .1, 0, 0); body.add(hip);
    const thigh = part(new THREE.CylinderGeometry(.085, .075, .24, 10), pants); thigh.position.y = -.12; hip.add(thigh);
    const knee = new THREE.Group(); knee.position.y = -.24; hip.add(knee);
    const shin = part(new THREE.CylinderGeometry(.07, .06, .2, 10), pants); shin.position.y = -.1; knee.add(shin);
    const band = part(new THREE.TorusGeometry(.058, .016, 6, 12), ribbon, { ol: 0 }); band.rotation.x = Math.PI / 2; band.position.y = -.19; knee.add(band);
    const foot = part(new THREE.SphereGeometry(.07, 12, 8), 0xffffff, { ol: .01 }); foot.scale.set(.9, .55, 1.6); foot.position.set(0, -.245, .04); knee.add(foot);
    const tip = part(new THREE.SphereGeometry(.03, 8, 6), ribbon, { ol: 0 }); tip.position.set(0, -.225, .14); knee.add(tip);
    return { hip, knee, foot, side: s };
  });
  g.add(blobShadow(.32, .3));
  const kid = {
    group: g, body, head, arms, legs, mouth,
    _kick: null, _mood: 0, _moodT: 0, _hop: 0,
    /** side: -1 = 아이의 오른다리(화면 왼쪽), 1 = 왼다리. power 0~1 */
    kick(side = 1, power = .7) { this._kick = { leg: this.legs.find(l => l.side === side) || this.legs[0], t: 0, dur: .34, power }; },
    cheer(sec = 1.2) { this._mood = 1; this._moodT = sec; this._hop = 0; },
    oops(sec = 1.2) { this._mood = -1; this._moodT = sec; },
    update(dt, t) {
      // 숨쉬기·살짝 흔들기
      body.position.y = .52 + Math.sin(t * 3) * .008;
      head.rotation.z = Math.sin(t * 1.3) * .04; head.rotation.x = 0;
      arms[0].rotation.x = arms[1].rotation.x = Math.sin(t * 2) * .05;
      arms[0].rotation.z = -.35; arms[1].rotation.z = .35;
      legs.forEach(l => { l.hip.rotation.set(0, 0, 0); l.knee.rotation.set(0, 0, 0); });
      if (this.baseY == null) this.baseY = g.position.y; const by = this.baseY;
      g.position.y = by;
      if (this._kick) {
        const k = this._kick; k.t += dt; const u = Math.min(1, k.t / k.dur);
        const a = Math.sin(u * Math.PI); // 0→1→0
        const lift = (.9 + k.power * .6) * a;
        k.leg.hip.rotation.x = -lift * .9; k.leg.hip.rotation.z = -k.leg.side * lift * .5;
        k.leg.knee.rotation.x = lift * 1.1; k.leg.knee.rotation.z = k.leg.side * lift * .2;
        // 반대쪽 팔로 균형
        arms[0].rotation.z = -.35 - a * .9; arms[1].rotation.z = .35 + a * .9;
        body.rotation.z = k.leg.side * a * .12; body.rotation.x = a * .1;
        g.position.y = by + a * .03;
        if (u >= 1) { this._kick = null; body.rotation.set(0, 0, 0); }
      }
      if (this._moodT > 0) {
        this._moodT -= dt;
        if (this._mood > 0) { // 만세 + 깡충
          const h = Math.abs(Math.sin(t * 9)) * .07; g.position.y = Math.max(g.position.y, by + h);
          arms[0].rotation.z = -2.6 + Math.sin(t * 9) * .2; arms[1].rotation.z = 2.6 - Math.sin(t * 9) * .2;
        } else { head.rotation.z = .25; head.rotation.x = .15; arms[0].rotation.z = -.15; arms[1].rotation.z = .15; }
        mouth.rotation.z = this._mood > 0 ? Math.PI : 0;
        mouth.position.y = this._mood > 0 ? -.065 : -.085;
        if (this._moodT <= 0) { mouth.rotation.z = Math.PI; mouth.position.y = -.065; }
      }
    },
  };
  return kid;
}

/* ---------- 까치(응원 친구) ---------- */
export function makeMagpie() {
  const g = new THREE.Group();
  const body = part(new THREE.SphereGeometry(.16, 16, 12), 0x2b3140, { ol: .01 }); body.scale.set(1, .85, 1.3); g.add(body);
  const belly = part(new THREE.SphereGeometry(.12, 14, 10), 0xffffff, { ol: 0 }); belly.position.set(0, -.03, .07); belly.scale.set(1, .8, 1); g.add(belly);
  const head = part(new THREE.SphereGeometry(.1, 14, 10), 0x2b3140, { ol: .01 }); head.position.set(0, .14, .14); g.add(head);
  const beak = part(new THREE.ConeGeometry(.03, .09, 8), 0xffc93c, { ol: .005 }); beak.rotation.x = Math.PI / 2; beak.position.set(0, .13, .25); g.add(beak);
  [-1, 1].forEach(s => { const e = new THREE.Mesh(new THREE.SphereGeometry(.018, 8, 6), toon(0xffffff, { emissive: 0xffffff, ei: 1 })); e.position.set(s * .055, .17, .21); g.add(e); });
  const tail = part(new THREE.BoxGeometry(.08, .03, .3), 0x2f4c8a, { ol: .008 }); tail.position.set(0, .02, -.25); tail.rotation.x = -.5; g.add(tail);
  const wings = [-1, 1].map(s => { const w = part(new THREE.SphereGeometry(.1, 10, 8), 0x2f4c8a, { ol: .008 }); w.scale.set(.35, .8, 1.4); w.position.set(s * .15, .02, -.02); g.add(w); return w; });
  let flap = 0;
  return { group: g, flap(sec = 1) { flap = sec; },
    update(dt, t) { const f = flap > 0 ? Math.sin(t * 30) * .8 : Math.sin(t * 2) * .05; flap -= dt;
      wings[0].rotation.z = -f; wings[1].rotation.z = f; g.position.y = (g.userData.baseY ?? g.position.y) + (flap > 0 ? Math.abs(Math.sin(t * 15)) * .08 : 0);
      head.rotation.y = Math.sin(t * .9) * .4; } };
}

/* ---------- 반짝이 입자 ---------- */
let _starTex = null;
function starTexture() {
  if (_starTex) return _starTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.translate(32, 32); x.fillStyle = '#fff'; x.beginPath();
  for (let i = 0; i < 10; i++) { const r = i % 2 ? 11 : 28, a = i / 10 * Math.PI * 2 - Math.PI / 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); }
  x.closePath(); x.shadowColor = '#fff'; x.shadowBlur = 6; x.fill();
  return (_starTex = new THREE.CanvasTexture(c));
}
export function sparkles(scene, max = 80) {
  const pool = []; const cols = [0xffd43c, 0xff8fa3, 0x7ee0a3, 0x56b7f0, 0xffffff, 0xa98bff];
  for (let i = 0; i < max; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: starTexture(), transparent: true, depthWrite: false })); s.visible = false; scene.add(s);
    pool.push({ s, v: new THREE.Vector3(), life: 0, max: 1 });
  }
  return {
    burst(pos, n = 14, { speed = 2.2, size = .12, color } = {}) {
      for (let i = 0; i < n; i++) {
        const p = pool.find(q => q.life <= 0); if (!p) break;
        p.s.position.copy(pos); p.s.visible = true; p.life = p.max = .5 + Math.random() * .5;
        p.v.set((Math.random() - .5), Math.random() * .9 + .2, (Math.random() - .5) * .6).normalize().multiplyScalar(speed * (.5 + Math.random() * .7));
        p.s.material.color.setHex(color ?? cols[Math.random() * cols.length | 0]); p.size = size * (.6 + Math.random() * .8);
      }
    },
    trail(pos, color) { const p = pool.find(q => q.life <= 0); if (!p) return; p.s.position.copy(pos); p.s.visible = true; p.life = p.max = .45; p.v.set(0, 0, 0); p.s.material.color.setHex(color); p.size = .09; },
    update(dt) {
      pool.forEach(p => { if (p.life <= 0) return; p.life -= dt; p.v.y -= 3 * dt; p.s.position.addScaledVector(p.v, dt);
        const k = p.life / p.max; p.s.scale.setScalar(p.size * (0.4 + k)); p.s.material.opacity = Math.min(1, k * 1.6); p.s.material.rotation += dt * 3;
        if (p.life <= 0) p.s.visible = false; });
    },
  };
}

/** 화면 좌표 → 무대 좌표가 아니라, 3D 점 → 화면(px) 위치 */
export function toScreen(v, camera) {
  const p = v.clone().project(camera);
  return { x: (p.x + 1) / 2 * innerWidth, y: (1 - p.y) / 2 * innerHeight, behind: p.z > 1 };
}

/* ---------- 공용 소품: 별·새·복주머니·언덕 ---------- */
export function makeStar(size = 1, color = 0xffd43c) {
  const sh = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const r = (i % 2 ? .045 : .11) * size, a = i / 10 * Math.PI * 2 + Math.PI / 2; i ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); }
  const m = part(new THREE.ExtrudeGeometry(sh, { depth: .03 * size, bevelEnabled: true, bevelSize: .008 * size, bevelThickness: .008 * size, bevelSegments: 1 }), color, { ol: .008 * size, opt: { emissive: 0xffc400, ei: .5 } });
  m.geometry.center(); const g = new THREE.Group(); g.add(m); return g;
}
export function makeBird(color = 0x2b3140) {
  const g = new THREE.Group();
  const body = part(new THREE.SphereGeometry(.12, 12, 10), color, { ol: .008 }); body.scale.set(1.3, .8, .8); g.add(body);
  const head = part(new THREE.SphereGeometry(.07, 10, 8), color, { ol: .006 }); head.position.set(.14, .04, 0); g.add(head);
  const beak = part(new THREE.ConeGeometry(.025, .07, 6), 0xffc93c, { ol: 0 }); beak.rotation.z = -Math.PI / 2; beak.position.set(.23, .03, 0); g.add(beak);
  const wings = [-1, 1].map(s => { const w = part(new THREE.BoxGeometry(.12, .015, .26), 0xffffff, { ol: .006 }); w.position.set(0, .03, s * .14); g.add(w); return w; });
  g.userData.flap = t => { wings[0].rotation.x = Math.sin(t * 16) * .7; wings[1].rotation.x = -Math.sin(t * 16) * .7; };
  return g;
}
export function makePouch() {
  const g = new THREE.Group();
  const b = part(new THREE.SphereGeometry(.16, 16, 12), 0xe8424f, { ol: .01 }); b.scale.set(1, .9, 1); g.add(b);
  const neck = part(new THREE.CylinderGeometry(.06, .09, .08, 12), 0xe8424f, { ol: .008 }); neck.position.y = .15; g.add(neck);
  const top = part(new THREE.SphereGeometry(.07, 10, 8), 0xe8424f, { ol: .008 }); top.scale.set(1.4, .6, 1.4); top.position.y = .2; g.add(top);
  const cord = part(new THREE.TorusGeometry(.065, .012, 6, 16), 0xffd43c, { ol: 0 }); cord.rotation.x = Math.PI / 2; cord.position.y = .13; g.add(cord);
  const mark = part(new THREE.CircleGeometry(.06, 16), 0xffd43c, { ol: 0 }); mark.position.set(0, 0, .155); g.add(mark);
  return g;
}
export function hill(scene, { color = PAL.grass, r = 14, y = -11.5 } = {}) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 24), toon(color)); m.position.y = y; scene.add(m);
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2, d = 1.2 + Math.random() * 5;
    const f = new THREE.Mesh(new THREE.SphereGeometry(.06, 6, 4), toon([0xffffff, 0xffd43c, 0xff9fb3][i % 3]));
    const x = Math.cos(a) * d, z = Math.sin(a) * d * .6 + 1; const yy = Math.sqrt(Math.max(0, r * r - x * x - z * z)) + y;
    f.position.set(x, yy + .03, z); scene.add(f);
  }
  return m;
}
