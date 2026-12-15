// 미끄러진 톡도 눌림으로 — forgivingTap()
//  브라우저는 손가락이 약 15px 넘게 움직이면 「밀기」로 보고 click 을 버린다(pointercancel).
//  어린이는 톡 할 때 손가락이 자주 미끄러져 「한 번에 안 눌리는」 단추가 된다(2026-12-12 터치 점검: 16px 부터 무시됨).
//  그래서 브라우저가 버린 톡 가운데 ① 같은 단추 위에서 시작·끝 ② 움직임 slop 안 ③ 짧게 ④ 실제로 화면·목록이 밀리지 않은 것만
//  그 단추를 한 번 눌러 준다. 브라우저가 click 을 줄 톡(취소 안 된 톡)은 건드리지 않으니 두 번 눌림은 없다.
//  그림 칸(canvas·.paper)·끌기 조각은 빼고, 두 손가락이면 하지 않는다.
const TAP = 'button, a[href], [role=button], label, .card, .mcard, .acard, .place, [data-mode], [onclick]';
const SKIP = 'canvas, .paper, [draggable=true], [data-drag], input[type=range]';

export function forgivingTap({ slop = 40, ms = 900 } = {}) {
  if (window.__forgivingTap) return; window.__forgivingTap = true;
  let s = null;
  const scrollers = el => {
    const a = [[null, scrollX, scrollY]];
    for (let x = el; x && x !== document.documentElement; x = x.parentElement) if (x.scrollHeight > x.clientHeight + 1 || x.scrollWidth > x.clientWidth + 1) a.push([x, x.scrollLeft, x.scrollTop]);
    return a;
  };
  const moved = sc => sc.some(([el, l, t]) => el ? (Math.abs(el.scrollLeft - l) > 2 || Math.abs(el.scrollTop - t) > 2) : (Math.abs(scrollX - l) > 2 || Math.abs(scrollY - t) > 2));
  addEventListener('touchstart', e => {
    s = null;
    if (e.touches.length !== 1) return;
    const b = e.target?.closest?.(TAP);
    if (!b || b.disabled || b.closest('[disabled]') || e.target.closest(SKIP)) return;
    const t = e.touches[0];
    s = { b, x: t.clientX, y: t.clientY, at: performance.now(), sc: scrollers(b), canceled: false };
  }, { capture: true, passive: true });
  addEventListener('pointercancel', e => { if (s && e.pointerType === 'touch') s.canceled = true; }, true);
  addEventListener('touchend', e => {
    const c = s; s = null;
    if (!c || !c.canceled || e.touches.length) return;   // 브라우저가 click 을 줄 톡은 그대로
    const t = e.changedTouches[0];
    if (Math.hypot(t.clientX - c.x, t.clientY - c.y) > slop || performance.now() - c.at > ms) return;
    const h = document.elementFromPoint(t.clientX, t.clientY);
    if (!h || !c.b.contains(h)) return;
    setTimeout(() => {   // 밀기로 목록이 실제로 움직였으면 아이가 넘기려던 것
      if (moved(c.sc) || !c.b.isConnected || c.b.disabled) return;
      c.b.click();
    }, 60);
  }, { capture: true, passive: true });
}
