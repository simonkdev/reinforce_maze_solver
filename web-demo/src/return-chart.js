import { animate } from 'animejs/animation';
import { epochBoundary, revealedSamples, returnDomain } from './return-chart-model.js';

const FIRST_X = 37, LAST_X = 269, FIRST_Y = 18, LAST_Y = 106;
const REFRESH_MS = 105;
const attribute = (element, key, value) => element.setAttribute(key, value.toFixed(2));
const number = (value) => Number(value.toFixed(1)).toString();

export function createReturnChart(root) {
  const line = root.querySelector('[data-return-line]');
  const point = root.querySelector('[data-return-point]');
  const summary = root.querySelector('[data-return-summary]');
  const empty = root.querySelector('[data-return-empty]');
  const description = root.querySelector('desc');
  const first = root.querySelector('[data-return-first]');
  const last = root.querySelector('[data-return-last]');
  const axis = root.querySelector('[data-return-axis]');
  const yLabels = [...root.querySelectorAll('[data-return-y]')];
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let animation, timer, samples, state, domain, completed;

  function draw() {
    const x = (epoch) => FIRST_X + (epoch - 1) / (state.end - 1) * (LAST_X - FIRST_X);
    const y = (value) => LAST_Y - (value - state.low) / (state.high - state.low) * (LAST_Y - FIRST_Y);
    const visible = revealedSamples(samples, state.visible);
    line.setAttribute('d', visible.map(({ epoch, value }, i) => `${i ? 'L' : 'M'}${x(epoch).toFixed(2)},${y(value).toFixed(2)}`).join(' '));
    const tail = visible.at(-1);
    point.toggleAttribute('hidden', !tail);
    if (tail) { attribute(point, 'cx', x(tail.epoch)); attribute(point, 'cy', y(tail.value)); }
    const active = samples.length > 0;
    yLabels.forEach((element, index) => {
      element.textContent = active ? number(state.high - (state.high - state.low) * index / 2) : '';
    });
    first.textContent = active ? '1' : '';
    last.textContent = active && (!completed || samples.length > 1) ? String(Math.round(state.end)) : '';
    axis.textContent = active ? 'Epoch' : '';
  }

  function flush() {
    clearTimeout(timer);
    timer = undefined;
    const tail = samples.at(-1);
    if (!tail) return;
    const initial = domain === undefined;
    domain = returnDomain(samples, domain);
    const target = { ...domain, end: epochBoundary(tail.epoch, completed), visible: tail.epoch };
    animation?.cancel();
    animation = undefined;

    empty.hidden = true;
    summary.hidden = false;
    summary.textContent = `Epoch ${tail.epoch} · ${tail.value.toFixed(2)}`;
    description.textContent = `Average return per epoch. Epoch ${tail.epoch}: ${tail.value.toFixed(2)}.`;
    if (initial || reduced.matches) {
      Object.assign(state, target);
      draw();
    } else {
      animation = animate(state, {
        ...target, duration: 205, ease: 'outQuad',
        onUpdate: draw,
        onComplete: draw,
      });
    }
  }

  function reset() {
    animation?.cancel();
    clearTimeout(timer);
    timer = animation = domain = undefined;
    samples = [];
    state = { low: -1, high: 1, end: 5, visible: 0 };
    completed = false;
    empty.hidden = false;
    summary.hidden = true;
    description.textContent = 'No training data yet.';
    draw();
  }

  function collect({ epoch, avg_return: value }) {
    if (!Number.isInteger(epoch) || !Number.isFinite(value)) return;
    const point = { epoch: epoch + 1, value };
    const previous = samples.at(-1);
    if (point.epoch < (previous?.epoch ?? 0)) return;
    if (point.epoch === previous?.epoch) samples[samples.length - 1] = point;
    else samples.push(point);
  }

  function record(row) {
    collect(row);
    if (!domain) flush();
    else if (timer === undefined) timer = setTimeout(flush, REFRESH_MS);
  }

  function finish(history) {
    if (history) {
      samples = [];
      for (const row of history) collect(row);
    }
    completed = true;
    flush();
  }

  reduced.addEventListener('change', ({ matches }) => { if (matches) flush(); });
  reset();
  return { record, finish, reset };
}
