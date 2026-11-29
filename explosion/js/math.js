// 乱数・イージング・跳ね返り(時間を巻き戻しても同じ結果になる)

export function createRng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function easeOutQuart(t) { const u = 1 - Math.max(0, Math.min(1, t)); return 1 - u * u * u * u; }
export function easeOutCubic(t) { const u = 1 - Math.max(0, Math.min(1, t)); return 1 - u * u * u; }
export function easeInQuad(t) { const u = Math.max(0, Math.min(1, t)); return u * u; }
export function easeOutBack(t) {
  const u = Math.max(0, Math.min(1, t));
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(u - 1, 3) + c1 * Math.pow(u - 1, 2);
}
export function evalExpandScaleFactor(normT) {
  const t = Math.max(0, Math.min(1, normT));
  const base = easeOutQuart(t);
  const punch = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.022 * Math.min(1, t * 2.5);
  return Math.max(0.05, base + punch);
}
export function evalBounceY(y0, vy0, g, restitution, floorY, t) {
  if (t <= 0) return Math.max(floorY, y0);
  const a = 0.5 * g;
  const b = vy0;
  const c = y0 - floorY;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return Math.max(floorY, y0 + vy0 * t + a * t * t);
  const t1 = (-b - Math.sqrt(disc)) / (2 * a);
  if (t <= t1) return y0 + vy0 * t + a * t * t;
  let rem = t - t1;
  let vBounce = Math.abs(vy0 + g * t1) * restitution;
  for (let i = 0; i < 5 && vBounce > 0.35; i++) {
    const tFlight = (2 * vBounce) / Math.abs(g);
    if (rem <= tFlight) return floorY + vBounce * rem + 0.5 * g * rem * rem;
    rem -= tFlight;
    vBounce *= restitution;
  }
  return floorY;
}

export const clamp01 = t => Math.max(0, Math.min(1, t));
