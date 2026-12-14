const EPOCH_STEPS = [5, 10, 20, 40, 60, 80, 100, 120];

export function epochBoundary(lastEpoch, complete = false) {
  return complete ? Math.max(lastEpoch, 2) : EPOCH_STEPS.find((step) => step >= lastEpoch) ?? lastEpoch;
}

export function returnDomain(samples, previous) {
  const values = samples.map(({ value }) => value);
  if (!values.length) return { low: -1, high: 1 };
  const min = Math.min(...values), max = Math.max(...values);
  if (previous && min >= previous.low && max <= previous.high) return previous;
  const margin = Math.max(.5, (max - min) * .12);
  return {
    low: Math.min(previous?.low ?? Infinity, Math.floor(min - margin)),
    high: Math.max(previous?.high ?? -Infinity, Math.ceil(max + margin)),
  };
}

export function revealedSamples(samples, visibleEpoch) {
  if (!samples.length || visibleEpoch < samples[0].epoch) return [];
  const visible = [];
  for (const point of samples) {
    if (point.epoch <= visibleEpoch) { visible.push(point); continue; }
    const previous = visible.at(-1);
    const fraction = (visibleEpoch - previous.epoch) / (point.epoch - previous.epoch);
    if (fraction > 0) visible.push({
      epoch: visibleEpoch,
      value: previous.value + fraction * (point.value - previous.value),
    });
    break;
  }
  return visible;
}
