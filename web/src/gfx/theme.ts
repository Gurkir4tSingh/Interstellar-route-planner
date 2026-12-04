/**
 * Canvas-side theme. The ONLY colour in the UI is the accent token (CSS `--accent`, see base.css).
 * It is used for exactly three things: the found route line, the ship while it flies that route,
 * and the "ROUTE FOUND" stamp. Change or remove it in one place: the --accent line in base.css
 * (set it to #fff for a pure black-and-white look).
 */
let accentCache: string | null = null;
let scaleCache = 0;

export function accent(): string {
  if (accentCache === null) {
    accentCache = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#fff';
  }
  return accentCache;
}

/** root font size relative to the 1920x1080 design (20px). Type, HUD and markers scale with it. */
export function uiScale(): number {
  if (!scaleCache) scaleCache = (parseFloat(getComputedStyle(document.documentElement).fontSize) || 20) / 20;
  return scaleCache;
}

export function refreshTheme() { accentCache = null; scaleCache = 0; }
window.addEventListener('resize', () => { scaleCache = 0; });
