/**
 * Test hook. A test sets `window.__freeze = true` before the page loads (Playwright add_init_script) to
 * stop camera auto-rotation and to pin the animation clock, so two renders of the same state are
 * pixel-identical and "does this beat change the picture?" can be asked with a screenshot diff.
 */
export const frozen = (): boolean => !!(window as unknown as { __freeze?: boolean }).__freeze;
export const FROZEN_NOW = 5000;
