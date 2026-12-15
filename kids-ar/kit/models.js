// 3D 모델 불러오기 — web/assets/models/<묶음>/<이름>.glb (목록: assets/models/index.json)
//   animals/  KidsArt_Animals_50 (LOD1, 뼈대 + 'Hello' 동작 포함)
//   kids/     KidsArt_Props_100 · KidsArt_3D_Objects (어린이 소품·미술 도구, *_coloring 은 칠하기용 UV)
//   folk/     3D Asset/old item 의 전통 소품을 줄여서 GLB 로 바꾼 것(구슬·딱지·윷·떡시루·투호·탈 …)
// 실패하면 null 을 돌려준다 → 놀이는 늘 코드로 만든 모양으로 대신 돌아가야 한다.
import { THREE, outline as addOutline } from './three-kit.js';
import { GLTFLoader } from '../vendor/three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from '../vendor/three/addons/utils/SkeletonUtils.js';

const loader = new GLTFLoader();
const raw = new Map();
export const MODEL_BASE = new URL('../assets/models/', import.meta.url).href;
let _index = null;
export async function modelIndex() {
  if (_index) return _index;
  try { _index = await (await fetch(MODEL_BASE + 'index.json')).json(); } catch { _index = { models: [] }; }
  return _index;
}

/**
 * loadModel('animals/rabbit', { height: .8 })
 * opts: height | width | size(가장 긴 변) — 그 크기로 맞춤, ground(true) — 바닥을 y=0 에, center(true) — x·z 가운데,
 *       toonOutline(0) — 외곽선 두께(0 이면 안 붙임), shadow
 * 돌려주는 것: { root(Group), clips, mixer(동작이 있으면), play(name), update(dt) } 또는 null
 */
export async function loadModel(id, opts = {}) {
  const url = MODEL_BASE + id + '.glb';
  try {
    if (!raw.has(url)) raw.set(url, loader.loadAsync(url));
    const gltf = await raw.get(url);
    const scene = SkeletonUtils.clone(gltf.scene);
    const root = new THREE.Group(); root.add(scene);
    // 크기 맞추기
    const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3());
    let k = 1;
    if (opts.height) k = opts.height / (size.y || 1);
    else if (opts.width) k = opts.width / (size.x || 1);
    else if (opts.size) k = opts.size / (Math.max(size.x, size.y, size.z) || 1);
    scene.scale.setScalar(k);
    const b2 = new THREE.Box3().setFromObject(scene), c = b2.getCenter(new THREE.Vector3());
    if (opts.center !== false) { scene.position.x -= c.x; scene.position.z -= c.z; }
    if (opts.ground !== false) scene.position.y -= b2.min.y;
    scene.traverse(o => {
      if (!o.isMesh) return;
      o.frustumCulled = !o.isSkinnedMesh;
      if (o.material) { o.material = o.material.clone(); if (o.material.map) o.material.map.anisotropy = 4; }
      if (opts.toonOutline && !o.isSkinnedMesh) addOutline(o, opts.toonOutline / k);
    });
    const M = { root, clips: gltf.animations || [], mixer: null, size: b2.getSize(new THREE.Vector3()) };
    if (M.clips.length) {
      M.mixer = new THREE.AnimationMixer(scene);
      M.play = (name, { loop = true, fade = .2 } = {}) => {
        const clip = M.clips.find(c => c.name === name) || M.clips[0];
        const a = M.mixer.clipAction(clip); a.reset(); a.setLoop(loop ? THREE.LoopRepeat : THREE.LoopOnce, Infinity); a.clampWhenFinished = !loop; a.fadeIn(fade).play(); return a;
      };
    } else M.play = () => null;
    M.update = dt => M.mixer?.update(dt);
    return M;
  } catch (e) { console.warn('모델을 못 불러옴', id, e?.message || e); return null; }
}

/** 모델 재질에 같은 색을 곱해 칠하기(동물 색 바꾸기 등) */
export function tint(model, color) { model?.root.traverse(o => { if (o.isMesh && o.material?.color) o.material.color.multiply(new THREE.Color(color)); }); }

/** 칠하기용 모델(*_coloring)의 지도(map)를 캔버스로 바꾼다 */
export function setCanvasMap(model, canvas) {
  const tex = new THREE.CanvasTexture(canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false;
  model?.root.traverse(o => { if (o.isMesh) { o.material.map = tex; o.material.needsUpdate = true; } });
  return tex;
}
