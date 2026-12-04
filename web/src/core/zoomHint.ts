/**
 * The one-time hint "CTRL + SCROLL TO ZOOM". Shown on the first plain wheel over a zoomable visual on a
 * page where the plain wheel scrolls (the presentation, and the demo's narrow stacked layout). It
 * appears near the cursor for 1.5 s, once per session. Camera.bind announces such wheels as a
 * 'plainwheel' event on window.
 */
export function initZoomHint(el: HTMLElement) {
  let shown = false;
  try { shown = sessionStorage.getItem('zoomHintShown') === '1'; } catch { /* storage blocked: in-memory flag only */ }
  window.addEventListener('plainwheel', (e) => {
    if (shown) return;
    shown = true;
    try { sessionStorage.setItem('zoomHintShown', '1'); } catch { /* ignore */ }
    const { x, y } = (e as CustomEvent<{ x: number; y: number }>).detail;
    el.style.left = `${Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, x - 90))}px`;
    el.style.top = `${Math.max(8, Math.min(innerHeight - 60, y - 50))}px`;
    el.classList.add('show');
    window.setTimeout(() => el.classList.remove('show'), 1500);
  });
}
