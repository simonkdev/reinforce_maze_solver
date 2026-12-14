import { animate } from 'animejs/animation';

const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
const paintAnimations = new Map();
const MAX_PAINT_ANIMATIONS = 24;
const PAINT_HIGHLIGHT = '--paint-highlight';
const ROUTE_OPACITY = '--route-opacity';
const ROUTE_SCALE = '--route-scale';
let activeRoute;

function finishPaint(cell, cancel = false) {
  if (cancel) paintAnimations.get(cell)?.cancel();
  paintAnimations.delete(cell);
  cell.style.removeProperty(PAINT_HIGHLIGHT);
}

export function paintFeedback(cell) {
  if (reducedMotion.matches) return;
  if (paintAnimations.has(cell)) finishPaint(cell, true);
  if (paintAnimations.size >= MAX_PAINT_ANIMATIONS) {
    finishPaint(paintAnimations.keys().next().value, true);
  }
  const animation = animate(cell, {
    [PAINT_HIGHLIGHT]: { from: 0.55, to: 0 },
    duration: 150,
    ease: 'outQuad',
    onComplete: () => finishPaint(cell),
  });
  paintAnimations.set(cell, animation);
}

function finishRoute(route, cancel) {
  if (cancel) route.animation.cancel();
  for (const cell of route.cells) {
    cell.style.removeProperty(ROUTE_OPACITY);
    cell.style.removeProperty(ROUTE_SCALE);
  }
  if (activeRoute === route) activeRoute = undefined;
}

export function clearRouteMotion() {
  if (activeRoute) finishRoute(activeRoute, true);
}

export function revealRoute(cells) {
  clearRouteMotion();
  if (reducedMotion.matches || cells.length === 0) return;
  const route = { cells, animation: undefined };
  // Give short solutions a visible sequence without slowing down long ones.
  const interval = Math.min(37, 350 / Math.max(1, cells.length - 1));
  for (const cell of cells) {
    cell.style.setProperty(ROUTE_OPACITY, '0.14');
    cell.style.setProperty(ROUTE_SCALE, '0.82');
  }
  route.animation = animate(cells, {
    [ROUTE_OPACITY]: 1,
    [ROUTE_SCALE]: 1,
    delay: (_cell, index) => index * interval,
    duration: 175,
    ease: 'outQuad',
    onComplete: () => finishRoute(route, false),
  });
  activeRoute = route;
}

export function clearBoardMotion() {
  clearRouteMotion();
  for (const cell of paintAnimations.keys()) finishPaint(cell, true);
}

reducedMotion.addEventListener('change', ({ matches }) => {
  if (matches) clearBoardMotion();
});
