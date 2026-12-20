// One unit is one quarter of the original block width.
export function offset(score, ms) {
  const duration = Math.max(580, 2100 - score * 55);
  return 5 * (1 - 2 * Math.abs(((ms / duration) % 2) - 1));
}
export function points(x, y) {
  const d = Math.hypot(x, y);
  return d <= 0.1 ? 100 : d <= 0.35 ? 75 : d <= 0.65 ? 50 : d <= 1 ? 25 : 0;
}

// One board radius per second, with a miss zone beyond either edge.
export function arrowHeight(ms) {
  return Math.abs((Math.max(0, ms) % 4800) - 2400) / 1000 - 1.2;
}

export function gate(seed, step) {
  return Math.sin(seed + step * 73.91) > 0 ? 1 : -1;
}
export function gateTime(step) {
  return Math.max(1050, 3200 - 120 * step);
}
