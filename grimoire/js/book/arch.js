// 長さの変わらない紙の、曲がり方の計算

/**
 * 長さ length の紙を、根元の向き th0 から曲げていく。向きは根元で th0 + amp、小口で th0 - amp(中ほどが盛り上がる弧)。
 * 小口の端が根元より rise だけ高くなる th0 を、二分法で求めて返す。
 */
export function solveArchSlope(length, rise, amp, n = 10) {
  const ds = length / n;
  const riseAt = th0 => {
    let y = 0;
    for (let i = 0; i < n; i++) y += Math.sin(th0 + amp * (1 - 2 * (i + 0.5) / n)) * ds;
    return y;
  };
  // th0 が大きいほど高くなる(向きが 90 度を超えない範囲)
  let lo = -1.2;
  let hi = 1.2;
  for (let k = 0; k < 40; k++) {
    const mid = (lo + hi) * 0.5;
    if (riseAt(mid) < rise) lo = mid; else hi = mid;
  }
  return (lo + hi) * 0.5;
}
