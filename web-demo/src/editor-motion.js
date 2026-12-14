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
  clearEffect(activeRefresh);
  clearEffect(activeWin);
  activeRefresh = activeWin = undefined;
  clearTrainingTrace();
}

let activeRefresh, activeTrace, activeWin, activeProgress;
const BOARD_GLOW = '--board-glow';
const TRACE_GLOW = '--trace-glow';
const SOLVED_GLOW = '--solved-glow';

function clearEffect(effect, cancel = true) {
  if (!effect) return;
  if (cancel) effect.animation.cancel();
  for (const cell of effect.targets) cell.style.removeProperty(effect.property);
}

export function refreshFeedback(cells) {
  clearEffect(activeRefresh);
  activeRefresh = undefined;
  if (reducedMotion.matches || !cells.length) return;
  const effect = { property: BOARD_GLOW, targets: cells };
  const interval = Math.min(20, 145 / Math.max(1, cells.length - 1));
  effect.animation = animate(cells, {
    [BOARD_GLOW]: { from: 0.32, to: 0 },
    delay: (_cell, index) => index * interval,
    duration: 155,
    ease: 'outQuad',
    onComplete: () => { if (activeRefresh === effect) { clearEffect(effect, false); activeRefresh = undefined; } },
  });
  activeRefresh = effect;
}

export function showTrainingTrace(board, cells) {
  const previous = activeTrace?.cells;
  if (reducedMotion.matches) return;
  if (previous?.size === cells.size && [...cells].every((cell) => previous.has(cell))) return;
  activeTrace?.animation.cancel();
  const drawn = { board, cells };
  for (const cell of previous ?? []) if (!cells.has(cell)) cell.removeAttribute('data-training-trace');
  for (const cell of cells) if (!previous?.has(cell)) cell.setAttribute('data-training-trace', '');
  drawn.animation = animate(board, { [TRACE_GLOW]: { from: 0.21, to: 0.45 }, duration: 105, ease: 'outQuad' });
  activeTrace = drawn;
}

export function clearTrainingTrace() {
  if (!activeTrace) return;
  activeTrace.animation.cancel();
  activeTrace.board.style.removeProperty(TRACE_GLOW);
  for (const cell of activeTrace.cells) cell.removeAttribute('data-training-trace');
  activeTrace = undefined;
}

export function solvedFeedback(status) {
  clearEffect(activeWin);
  activeWin = undefined;
  if (reducedMotion.matches) return;
  const effect = { property: SOLVED_GLOW, targets: [status] };
  effect.animation = animate(status, {
    [SOLVED_GLOW]: { from: 0.24, to: 0 },
    duration: 490,
    ease: 'outQuad',
    onComplete: () => { if (activeWin === effect) { clearEffect(effect, false); activeWin = undefined; } },
  });
  activeWin = effect;
}

export function clearProgressMotion(finish = false) {
  if (!activeProgress) return;
  const { animation, progress, target } = activeProgress;
  activeProgress = undefined;
  animation.cancel();
  if (finish) progress.value = target;
}

export function progressFeedback(progress, target) {
  clearProgressMotion();
  if (reducedMotion.matches) { progress.value = target; return; }
  const state = { value: progress.value };
  const effect = { progress, target };
  effect.animation = animate(state, {
    value: target,
    duration: 122,
    ease: 'outQuad',
    onUpdate: () => { progress.value = state.value; },
    onComplete: () => { if (activeProgress === effect) { progress.value = target; activeProgress = undefined; } },
  });
  activeProgress = effect;
}

reducedMotion.addEventListener('change', ({ matches }) => {
  if (matches) { clearBoardMotion(); clearProgressMotion(true); }
});
