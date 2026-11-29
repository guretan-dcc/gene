// プレビューと書き出しで共通に使うベクトル・回転の計算。回転は [x, y, z, w]
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = a => Math.hypot(...a);
export const normalize = a => scale(a, 1 / (length(a) || 1));
export const fromAxisAngle = (unit, angle) => [...scale(unit, Math.sin(angle / 2)), Math.cos(angle / 2)];

export const multiply = ([ax, ay, az, aw], [bx, by, bz, bw]) => [
  aw * bx + ax * bw + ay * bz - az * by,
  aw * by - ax * bz + ay * bw + az * bx,
  aw * bz + ax * by - ay * bx + az * bw,
  aw * bw - ax * bx - ay * by - az * bz
];

export const conjugate = ([x, y, z, w]) => [-x, -y, -z, w];

export function rotate(q, v) {
  const t = scale(cross(q, v), 2);
  return add(add(v, scale(t, q[3])), cross(q, t));
}

const axis = (i, angle) => {
  const q = [0, 0, 0, Math.cos(angle / 2)];
  q[i] = Math.sin(angle / 2);
  return q;
};

// Y → X → Z の順(Three.js の Euler 'YXZ' と同じ)
export const fromEuler = ([x, y, z]) => multiply(multiply(axis(1, y), axis(0, x)), axis(2, z));

export function slerp(a, b, t) {
  let cos = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const to = cos < 0 ? b.map(v => -v) : b;
  cos = Math.min(1, Math.abs(cos));
  const angle = Math.acos(cos);
  if (angle < 1e-4) return to.slice();
  const s = Math.sin(angle);
  return a.map((v, i) => (v * Math.sin((1 - t) * angle) + to[i] * Math.sin(t * angle)) / s);
}

// 3×3の直交基底(列ベクトル)から回転を作る
function fromBasis(x, y, z) {
  const [m00, m10, m20] = x;
  const [m01, m11, m21] = y;
  const [m02, m12, m22] = z;
  const trace = m00 + m11 + m22;
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return [(m21 - m12) / s, (m02 - m20) / s, (m10 - m01) / s, s / 4];
  }
  if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1 + m00 - m11 - m22) * 2;
    return [s / 4, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s];
  }
  if (m11 > m22) {
    const s = Math.sqrt(1 + m11 - m00 - m22) * 2;
    return [(m01 + m10) / s, s / 4, (m12 + m21) / s, (m02 - m20) / s];
  }
  const s = Math.sqrt(1 + m22 - m00 - m11) * 2;
  return [(m02 + m20) / s, (m12 + m21) / s, s / 4, (m10 - m01) / s];
}

// 肩の位置から target に手が届くように、上腕と前腕の回転を求める(2関節IK)。
// pole は肘を向けたい方向。届かないときは腕を伸ばし切る。
// 脚に使うときは direction に -1 を渡す(膝は肘と逆に曲がる)
export function solveArm(shoulder, target, upper, fore, pole, direction = 1) {
  const toTarget = sub(target, shoulder);
  const reach = Math.min(upper + fore - 0.001, Math.max(Math.abs(upper - fore) + 0.02, length(toTarget)));
  const cosElbow = (upper * upper + fore * fore - reach * reach) / (2 * upper * fore);
  const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, cosElbow)));
  const elbow = axis(0, -bend * direction);

  // 曲げた腕(ローカル)と、目標方向(ワールド)の基底を対応させる
  const local = normalize(add([0, -upper, 0], rotate(elbow, [0, -fore, 0])));
  const localBasis = [local, [1, 0, 0], cross(local, [1, 0, 0])];
  const f1 = normalize(toTarget);
  const f3 = scale(normalize(sub(pole, scale(f1, dot(pole, f1)))), -1);
  const f2 = cross(f3, f1);
  const world = fromBasis(f1, f2, f3);
  const inverseLocal = fromBasis(...localBasis);
  const upperRotation = multiply(world, [-inverseLocal[0], -inverseLocal[1], -inverseLocal[2], inverseLocal[3]]);
  return { upper: upperRotation, fore: elbow };
}
