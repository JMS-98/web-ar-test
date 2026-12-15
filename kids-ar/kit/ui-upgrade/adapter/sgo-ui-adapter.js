// 상상온 UI 개선(2026-12-12 디자인 꾸러미 SangsangonKids_UI_Upgrade_20261212 적용본)
// 기존 ID·onclick·canvas·놀이 상태는 그대로 두고 겉모습만 입힌다. kit.js 가 모든 화면에서 부른다.
// 바꾼 점: 아이콘 경로를 모듈로 바로 불러옴(받아 오기 없음) · 화면 변화 관찰을 한 장면(프레임)에 한 번으로 묶음.
import PATHS from '../icons/paths.js';
export async function mountSgoUI({assetBase=new URL('../',import.meta.url),mode='kids'}={}){
 const root=document.documentElement;root.classList.add('sgo-ui');root.dataset.sgoMode=mode==='senior'?'senior':'kids';
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('styles/sgo-ui.css',assetBase);css.onload=()=>dispatchEvent(new Event('sgo-ui-ready'));document.head.append(css);
 const paths=PATHS;
 const ids={btnHome:['home','놀이 목록'],btnRHome:['home','다른 놀이'],btnModeBack:['back','처음으로'],btnPickBack:['back','놀이 고르기'],btnBackTitle:['back','처음으로'],btnGalBack:['back','놀이 고르기'],btnFreeBack:['back','뒤로'],btnMzBack:['back','놀이 고르기'],btnMixBack:['back','놀이 고르기'],btnDecoBack:['back','놀이 고르기'],btnPause:['pause','잠깐 쉬기'],btnStart:['play','시작하기'],btnGo:['next','놀러 가기'],btnPickGo:['next','시작하기'],btnWhoHome:['home','처음으로'],btnWhoGo:['next','놀이 고르기'],btnMapHome:['home','처음으로'],btnPickHome:['back','마을 지도'],btnWorks:['album','내 작품'],btnMapWorks:['album','내 작품'],btnStamps:['star','내 도장'],btnMapStamps:['star','내 도장'],btnStampsBack:['back','마을 지도'],btnWorksBack:['back','마을 지도'],wvClose:['close','닫기'],wvPrev:['back','앞 작품'],wvNext:['next','다음 작품'],btnRAgain:['retry','다시 하기'],btnRot:['rotate','돌리기'],btnFlip:['flip','뒤집기'],btnStory:['book','놀이 이야기'],btnHint:['help','힌트']};
 const clean=s=>s.replace(/[\p{Extended_Pictographic}\uFE0F\u200D←→↶↷◀▶↻⇋⌂✔]/gu,'').replace(/\s+/g,' ').trim();
 const icon=n=>{const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('aria-hidden','true');s.classList.add('sgo-icon');const p=document.createElementNS(s.namespaceURI,'path');p.setAttribute('d',paths[n]||paths.help);s.append(p);return s};
 function decorate(){
  document.querySelectorAll('button:not(.sgo-control)').forEach(b=>{
   let def=ids[b.id],m=b.dataset.m,t=b.dataset.t,a=b.dataset.a;
   if(a)def=({home:['home','처음으로'],undo:['undo','되돌리기'],redo:['redo','다시 하기'],done:['check','다 했어요']})[a];
   if(b.matches('.tab'))def=[({all:'star',xr:'camera',board:'board',folk:'kite',art:'palette',think:'shapes'})[t]||'palette',clean(b.textContent)];
   if(m&&b.closest('.pscreen'))def=[({crayon:'crayon',water:'brush',rainbow:'rainbow',neon:'bulb',glitter:'star',pencil:'crayon',oil:'palette'})[m]||'brush',clean(b.textContent)];if(t&&b.closest('.pscreen'))def=[t==='eraser'?'eraser':t==='fill'?'fill':'palette',clean(b.textContent)];
   if(!def){const im=b.querySelector('img.i');const name=im?.getAttribute('src')?.split('/').pop()?.split('.')[0];if(paths[name])def=[name,clean(b.textContent)||b.getAttribute('aria-label')||name];}
   if(!def){const cls=[...b.classList].find(c=>c.startsWith('ic-'));if(cls&&paths[cls.slice(3)])def=[cls.slice(3),b.getAttribute('aria-label')||clean(b.textContent)||'도움'];}
   if(!def)return;
   // Preserve non-icon descendants and handlers. Only replace decorative icon nodes and bare label text.
   const old=clean(b.textContent),label=old||b.getAttribute('aria-label')||def[1];
   b.classList.add('sgo-control');b.dataset.sgoIcon=def[0];b.setAttribute('aria-label',label);
   for(const n of [...b.childNodes]){if(n.nodeType===3)n.textContent='';else if(n.nodeType===1){if(n.matches('img,span.ico,span.ic,span.k'))n.classList.add('sgo-hidden');else n.dataset.sgoRetained='true';}}
   b.prepend(icon(def[0]));
   const retained=[...b.children].filter(e=>e.dataset.sgoRetained&&!e.classList.contains('sgo-hidden')&&e.textContent.trim());
   if(!retained.length){const s=document.createElement('span');s.className='sgo-label';s.textContent=label;b.append(s);}
  });
  document.querySelectorAll('img.logoword.v2t:not(.sgo-hide-raster-title)').forEach(im=>{const h=document.createElement('h1');h.className='sgo-game-title';h.textContent=im.alt||document.title.split('·')[0];im.classList.add('sgo-hide-raster-title');im.after(h)});
  document.querySelectorAll('.sw button[data-c]').forEach(b=>{b.setAttribute('aria-label','색상 '+b.dataset.c);b.setAttribute('aria-pressed',String(b.classList.contains('on')));b.style.setProperty('--sgo-check',parseInt(b.dataset.c.slice(1,3),16)>185?'#213C3B':'white')});
  document.querySelectorAll('.sw.basic:not([data-sgo-palette])').forEach(sw=>{sw.dataset.sgoPalette='true';const primary=[0,1,2,3,4,5,18,21];[...sw.children].forEach((b,i)=>{if(!primary.includes(i))b.classList.add('sgo-extra-color')});const toggle=document.createElement('button');toggle.className='btn sgo-more-colors';toggle.type='button';toggle.textContent='색 더 보기';toggle.setAttribute('aria-expanded','false');toggle.onclick=()=>{const open=sw.classList.toggle('sgo-expanded');toggle.textContent=open?'기본 색만 보기':'색 더 보기';toggle.setAttribute('aria-expanded',String(open))};sw.after(toggle)});
  const b=document.querySelector('#scr-start .title-card .brand:not(.sgo-hide-raster-title)');if(b){b.classList.add('sgo-hide-raster-title');const t=document.createElement('div');t.className='sgo-brand-title';t.textContent='상상온';b.after(t);const sub=document.querySelector('.title-card .brand-sub');if(sub){sub.classList.add('sgo-hide-raster-title');const s=document.createElement('div');s.className='sgo-brand-sub';s.textContent='어린이 체험교실';sub.after(s)}}
 }
 // Use matrix m11/m12, with an explicit fallback when no stage transform exists.
 function measure(){const st=document.querySelector('#stage');let v=1;if(st){try{const m=new DOMMatrixReadOnly(getComputedStyle(st).transform);v=Math.hypot(m.a,m.b)||1}catch{}}root.style.setProperty('--sgo-scale',String(v))}
 decorate();measure();dispatchEvent(new Event('sgo-ui-ready'));
 const OPTS={childList:true,subtree:true,attributes:true,attributeFilter:['class']};let queued=false;
 const observer=new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;observer.disconnect();try{decorate()}finally{observer.observe(document.body,OPTS)}})});
 observer.observe(document.body,OPTS);addEventListener('resize',measure);
 return ()=>{observer.disconnect();removeEventListener('resize',measure);css.remove();root.classList.remove('sgo-ui');location.reload()};
}