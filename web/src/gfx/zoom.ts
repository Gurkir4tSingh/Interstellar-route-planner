/**
 * Zoom state lives on each zoomable thing (a demo panel, a presentation scene), not on the shared
 * orbit camera: wheel/pinch over one panel zooms that panel only. F resets every one of them.
 */
export interface ZoomTarget { zoom: number }

export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 8;
export const clampZoom = (z: number) => Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, z));

const providers = new Set<() => ZoomTarget[]>();

/** a stage or scene registers a function returning its current zoom targets */
export function registerZoomTargets(fn: () => ZoomTarget[]) { providers.add(fn); }

export const allZoomTargets = (): ZoomTarget[] => [...providers].flatMap((p) => p());

/** F: back to the fitted view everywhere */
export function fitAllZooms() { for (const t of allZoomTargets()) t.zoom = 1; }

// for tests (web/server/tests/test_ui_wheel.py)
(window as unknown as { __zoom: () => number[] }).__zoom = () => allZoomTargets().map((t) => t.zoom);
