// 紙の束の形。開き具合と束の厚みから、束の中の点の位置を決める
//
// 表紙の座標系(x は綴じ目側の角から外側へ、y は表紙の内側の面から上へ)で作る。閉じているときは、紙はまっすぐで小口は表紙に垂直。
// 開くと、次の形になる。
//  - どの紙も、綴じ目の面(表紙の角から、一番上の紙の根元まで)から立ち上がって出る。立ち上がりの向きは、面に直角の向きに
//    dims.hollowAngle をかけた角度(1 ならどこも同じ厚み。下げるほど綴じ目の近くが細くなる)
//  - 一番下の紙は、弧を描いて表紙に着き、そこから先は平らに載る。着くまでの長さは dims.hollowLength × pageW
//    (短すぎて厚い束が折り返すときは、折り返さない長さまで延ばす)
//  - ほかの紙は、一番下の紙から法線の向きに束の厚みぶん離れて、同じ形をたどる。だから厚みがそろう
//    (根元の近くだけ、綴じ目の面の上の根元につなぐ)
//  - 紙の長さは pageW で、開いても閉じても超えない。小口は紙の端がそろう斜めの面になる
//    (上の紙ほど根元が奥にあり、弧の外側を通るので、内側で終わる)
//  - 紙の小口の位置は、束の下からの高さだけで決まる。束の厚み(ページ数)が変わると根元の位置が少し動くが、
//    めくっても残りの紙の小口は動かない。根元までの道のりが短くなる分だけ、紙は pageW よりわずかに短くなる

export const STACK_SEGMENTS = 32; // 紙面と束の、長さ方向の分割数(位置は segmentU)

const SHEET_STEPS = 3;           // 形を作る紙の高さ: 0、minT、そこから maxT までを等分(間の紙は直線で混ぜる)
const SHEET_SAMPLES = 128;       // 1枚の紙の形を覚える点の数(根元からの長さで等分)
const EDGE_SAMPLES = 8;          // 小口の位置を決めるときに調べる束の厚みの数(の分割数)
const INTEGRATION_STEP = 0.004;  // 曲線を積分する刻み(長さ)
const DIP_RATIO = 8 / 45;        // 一番下の紙が表紙に着く前に下を向く角度(根元の角度に対する比)
const MAX_ROOT_ANGLE = 85 * Math.PI / 180;
const BLEND_RATIO = 0.25;        // 根元をつなぐ長さの下限(pageW に対する割合)
const BACK_MARGIN = 1.2;         // 戻りの弧の半径は、一番厚い束の何倍以上にするか

// 長さ方向を n 分割したときの i 番目の位置(根元 0 〜 小口 1)。弧のある根元の側を細かくする
export function segmentU(i, n) {
  const t = i / n;
  return t < 0.5 ? t * 0.7 : 0.35 + (t - 0.5) * 1.3;
}

// 同じ入力で何度も呼ばれるので、結果を覚えておく(めくり中は、束の厚みだけが毎フレーム変わる)
const memoized = new Map();
function memo(key, make) {
  let value = memoized.get(key);
  if (value === undefined) {
    if (memoized.size > 600) memoized.clear();
    value = make();
    memoized.set(key, value);
  }
  return value;
}

// 束の形に効く寸法をまとめた文字列(覚えておく結果の見分けに使う)
function dimsKey(dims) {
  return [
    dims.pageW, dims.halfT, dims.minT, dims.maxT, dims.gutter, dims.seamY, dims.fan, dims.restFold,
    dims.hollowLength, dims.hollowAngle
  ].join('|');
}

/**
 * 開き具合 open(0 閉じる 〜 1 開き切る)のときの、背表紙の面と表紙のなす角(ラジアン)。
 * 閉じていると 90 度で、開き切っても dims.restFold だけ残る(完全に平らには開かない)。
 */
export function foldAngle(dims, open) {
  const rest = dims.restFold || 0;
  return rest + (1 - open) * (Math.PI * 0.5 - rest);
}

function foldInfo(dims, open) {
  const fold = foldAngle(dims, open);
  const sinF = Math.sin(fold);
  // bend: 綴じ目の盛り上がりの進み具合(閉じていると 0、平らに開くと 1)
  return { sinF, cosF: Math.cos(fold), bend: 1 - sinF };
}

// 一番上の紙の根元の、背表紙の面に沿った距離。左右の束の厚みの和が背表紙の幅なので、左右の和は常に背表紙の幅になる
// dims.fan で、開き切ったときの綴じ目の位置が決まる。0 は束の厚みなり(厚い側が内側に入り、綴じ目は薄い側へずれる)、1 は常に中央
function topBase(dims, open, stackT) {
  const { cosF } = foldInfo(dims, open);
  return (1 - cosF * dims.fan) * stackT + cosF * dims.fan * dims.gutter;
}

// 一番上の紙の根元(綴じ目)を表紙の座標に直したもの。seam は綴じ目で持ち上がる高さ
function sheetBase(dims, open, stackT) {
  const { sinF, cosF, bend } = foldInfo(dims, open);
  const sTop = topBase(dims, open, stackT);
  const seam = bend * dims.seamY;
  return { x: -sTop * cosF + seam * sinF, y: sTop * sinF + seam * cosF };
}

// 一番下の紙の弧。根元で b0 の向きに出て、半径 radius で下向き dip まで回り、半径 back で水平に戻って表紙に着く。
// b0 は束の厚みによらず(中央の厚みの綴じ目の面で決める)、閉じていると 0 になる
function bottomArc(dims, open) {
  const half = sheetBase(dims, open, dims.halfT);
  const square = Math.atan2(half.y, half.x) - Math.PI * 0.5; // 綴じ目の面に直角の向き
  const b0 = Math.min(MAX_ROOT_ANGLE, Math.max(0, square) * dims.hollowAngle);
  const reach = dims.hollowLength * dims.pageW; // 表紙に着くまでの長さ(横方向)
  if (!(b0 > 1e-4 && reach > 1e-3)) return { b0: 0, dip: 0, radius: 0, back: 0 };
  const dip = b0 * DIP_RATIO;
  const ratio = (Math.cos(dip) - Math.cos(b0)) / (1 - Math.cos(dip)); // 表紙にぴったり着く back / radius
  const spread = Math.sin(b0) + Math.sin(dip) * (1 + ratio);          // 横方向の長さ / radius
  // 弧が短すぎると、束の厚みぶん内側を通る紙が折り返すので、戻りの弧の半径は一番厚い束より大きくする
  const radius = Math.max(reach / spread, dims.maxT * BACK_MARGIN / ratio);
  return { b0, dip, radius, back: ratio * radius };
}

// 一番下の紙の、根元からの長さ s の所の向き
function bottomHeading(arc, s) {
  const { b0, dip, radius, back } = arc;
  if (!(b0 > 0)) return 0;
  const s1 = radius * (b0 + dip);
  if (s < s1) return b0 - s / radius;
  const s2 = s1 + back * dip;
  return s < s2 ? -dip + (s - s1) / back : 0;
}

// 一番下の紙を積分して、各点の法線も覚える。内側を通る紙でも長さが足りるよう、少し先まで作る。
// heights は形を作る紙の下からの高さ、edges はその紙の小口の位置(刻みの番号。小数)
function bottomCurve(dims, open) {
  const arc = bottomArc(dims, open);
  const count = Math.ceil((dims.pageW + 0.25) / INTEGRATION_STEP) + 1;
  const curve = {
    arc, count, x: new Float64Array(count), y: new Float64Array(count), heading: new Float64Array(count),
    nx: new Float64Array(count), ny: new Float64Array(count)
  };
  for (let i = 0; i < count; i++) {
    const s = i * INTEGRATION_STEP;
    const th = bottomHeading(arc, s);
    curve.heading[i] = th;
    curve.nx[i] = -Math.sin(th);
    curve.ny[i] = Math.cos(th);
    if (i + 1 < count) {
      const mid = bottomHeading(arc, s + INTEGRATION_STEP * 0.5);
      curve.x[i + 1] = curve.x[i] + Math.cos(mid) * INTEGRATION_STEP;
      curve.y[i + 1] = curve.y[i] + Math.sin(mid) * INTEGRATION_STEP;
    }
  }
  const span = dims.maxT - dims.minT;
  curve.heights = [0, dims.minT];
  for (let k = 1; span > 1e-9 && k <= SHEET_STEPS; k++) curve.heights.push(dims.minT + span * k / SHEET_STEPS);
  // 小口の位置は、どの束の厚みでも紙が pageW を超えない位置にする(その紙が入る束の厚みを振って調べる)
  const line = new Float64Array(count * 2);
  curve.edges = curve.heights.map(height => {
    const thinnest = Math.max(height, dims.minT);
    let edge = count - 1;
    for (let k = 0; k <= EDGE_SAMPLES; k++) {
      const stackT = thinnest + (dims.maxT - thinnest) * k / EDGE_SAMPLES;
      sheetLine(curve, rootGap(dims, open, arc, stackT), height, line);
      edge = Math.min(edge, indexAtLength(line, dims.pageW));
    }
    return edge;
  });
  return curve;
}

// 下からの高さ height の紙の小口の位置。形を作る高さの間は直線で補う
// (束の厚みが違っても同じ高さの紙は同じ位置になる。直線で補う分は内側になるので、pageW は超えない)
function edgeAt(curve, height) {
  const { heights, edges } = curve;
  const i = segmentAt(heights, height);
  return edges[i] + (edges[i + 1] - edges[i]) * (height - heights[i]) / (heights[i + 1] - heights[i]);
}

// 小さい順の heights の、height を含む区間の番号
function segmentAt(heights, height) {
  let i = 0;
  while (i < heights.length - 2 && heights[i + 1] < height) i++;
  return i;
}

// 束の厚みが stackT のときの、綴じ目の面の上の根元と、一番下の紙を法線の向きに stackT ずらした根元との差。
// この差は、根元から blend の長さでなくしてつなぐ
function rootGap(dims, open, arc, stackT) {
  const base = sheetBase(dims, open, stackT);
  const x = base.x + stackT * Math.sin(arc.b0);
  const y = base.y - stackT * Math.cos(arc.b0);
  return { x, y, stackT, blend: Math.max(dims.pageW * BLEND_RATIO, 3 * Math.hypot(x, y)) };
}

// 下から height の高さの紙の折れ線を line(x, y の順に並べる)に作る。根元は綴じ目の面の上の height / stackT の位置
function sheetLine(curve, gap, height, line) {
  const v = height / Math.max(gap.stackT, 1e-6);
  for (let i = 0; i < curve.count; i++) {
    // この紙の根元からの長さ。一番下の紙の長さで測ると、弧の抜けた所で紙が折れて段になる
    const along = i * INTEGRATION_STEP + height * (curve.arc.b0 - curve.heading[i]);
    const t = Math.min(1, along / gap.blend);
    const w = (1 - t) * (1 - t) * (1 + 2 * t); // 根元の差を残す割合(根元で 1、blend の先で 0。両端で傾きが 0)
    line[i * 2] = curve.x[i] + height * curve.nx[i] + v * gap.x * w;
    line[i * 2 + 1] = curve.y[i] + height * curve.ny[i] + v * gap.y * w;
  }
}

const stepLength = (line, i) => Math.hypot(line[i * 2 + 2] - line[i * 2], line[i * 2 + 3] - line[i * 2 + 1]);

// 根元から長さ length の所の、刻みの番号(小数)
function indexAtLength(line, length) {
  const last = line.length / 2 - 1;
  let done = 0;
  for (let i = 0; i < last; i++) {
    const step = stepLength(line, i);
    if (done + step >= length) return i + (step > 0 ? (length - done) / step : 0);
    done += step;
  }
  return last;
}

// 根元から刻みの番号 index(小数)までの長さ
function lengthToIndex(line, index) {
  const whole = Math.min(line.length / 2 - 2, Math.floor(index));
  let length = 0;
  for (let i = 0; i < whole; i++) length += stepLength(line, i);
  return length + stepLength(line, whole) * (index - whole);
}

// 折れ線 line の根元から長さ length までを、長さで等分した点にする
function resample(line, length) {
  const x = new Float64Array(SHEET_SAMPLES + 1);
  const y = new Float64Array(SHEET_SAMPLES + 1);
  const last = line.length / 2 - 1;
  let j = 0;
  let done = 0; // j 番目の点までの長さ
  let step = stepLength(line, 0);
  for (let k = 0; k <= SHEET_SAMPLES; k++) {
    const target = length * k / SHEET_SAMPLES;
    while (j < last - 1 && done + step < target) {
      done += step;
      j++;
      step = stepLength(line, j);
    }
    const t = step > 0 ? (target - done) / step : 0;
    x[k] = line[j * 2] + (line[j * 2 + 2] - line[j * 2]) * t;
    y[k] = line[j * 2 + 1] + (line[j * 2 + 3] - line[j * 2 + 1]) * t;
  }
  return { x, y };
}

function makeProfile(dims, open, stackT) {
  const curve = memo(`c|${dimsKey(dims)}|${open}`, () => bottomCurve(dims, open));
  const gap = rootGap(dims, open, curve.arc, stackT);
  const line = new Float64Array(curve.count * 2);
  // 束より低い紙と、束の一番上の紙
  const heights = curve.heights.filter(height => height < stackT - 1e-9);
  heights.push(stackT);
  const sheets = heights.map(height => {
    sheetLine(curve, gap, height, line);
    return resample(line, lengthToIndex(line, edgeAt(curve, height)));
  });
  return { sheets, heights, stackT, endX: sheets[0].x[SHEET_SAMPLES] };
}

/**
 * 開き具合 open(0 閉じる 〜 1 開き切る)と束の厚み stackT での、束の形(表紙の座標系。綴じ目側の角が原点、紙は外側へ伸びる)。
 * endX は小口の下端の位置。
 */
export function stackProfile(dims, open, stackT) {
  return memo(`p|${dimsKey(dims)}|${open}|${stackT}`, () => makeProfile(dims, open, stackT));
}

/**
 * 表紙の座標系での束の中の1点。紙は dir の向きに伸びる(左が -1、右が +1)。
 *   u: 紙の根元(0)〜小口(1)の、根元からの長さの割合   v: 束の一番下(0)〜一番上(1)
 */
export function stackPoint(profile, dir, u, v) {
  const f = Math.max(0, Math.min(1, u)) * SHEET_SAMPLES;
  const i = Math.min(SHEET_SAMPLES - 1, Math.floor(f));
  const k = f - i;
  const { sheets, heights } = profile;
  const height = Math.max(0, Math.min(1, v)) * profile.stackT;
  const j = segmentAt(heights, height);
  const m = (height - heights[j]) / (heights[j + 1] - heights[j]);
  const a = sheets[j];
  const b = sheets[j + 1];
  const x = (a.x[i] + (a.x[i + 1] - a.x[i]) * k) * (1 - m) + (b.x[i] + (b.x[i + 1] - b.x[i]) * k) * m;
  const y = (a.y[i] + (a.y[i + 1] - a.y[i]) * k) * (1 - m) + (b.y[i] + (b.y[i + 1] - b.y[i]) * k) * m;
  return { x: dir * x, y };
}

// 左右の束の一番上の紙の根元(綴じ目)の、背表紙の面に沿った位置(本の中心が 0)と高さ。
// 左右の束の厚みの和が t(背表紙の幅)のときは、左右の根元は同じ点で出会う(rightT を省くと、その場合の点)。
// めくる紙が空中にある間は、和が紙1枚ぶん少なくて根元の間に (1 - cosF * fan) * 紙1枚の厚み までのすき間があく(left < right)
export function seamRoots(dims, open, leftT, rightT = dims.t - leftT) {
  const { bend } = foldInfo(dims, open);
  return {
    left: -dims.gutter + topBase(dims, open, leftT),
    right: dims.gutter - topBase(dims, open, rightT),
    y: bend * dims.seamY
  };
}

// 綴じ目(左右の束の一番上の紙が出会う点)。すき間があいている間は、その真ん中を返す
// (めくる紙の根元はそこに差し込まれて、すき間をふさぐ)
export function valleyPoint(dims, open, leftT, rightT = dims.t - leftT) {
  const { left, right, y } = seamRoots(dims, open, leftT, rightT);
  return { x: (left + right) * 0.5, y };
}

// 小口の点(外側を正とした距離と高さ)
export function stackEdgePoint(dims, open, stackT, v) {
  return stackPoint(stackProfile(dims, open, stackT), 1, 1, v);
}

/**
 * 束のメッシュ(geometry.userData.stack に u, v, 元の z を持つもの)の頂点を、今の形に更新する。
 */
export function applyStackShape(geo, dims, dir, open, stackT) {
  const { u, v, z, lift } = geo.userData.stack;
  const profile = stackProfile(dims, open, stackT);
  const pos = geo.attributes.position;
  for (let i = 0; i < u.length; i++) {
    const p = stackPoint(profile, dir, u[i], v[i]);
    pos.array[i * 3] = p.x;
    pos.array[i * 3 + 1] = p.y + lift;
    pos.array[i * 3 + 2] = z[i];
  }
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  if (geo.computeBoundingSphere) geo.computeBoundingSphere();
}

/**
 * 書き出し用に、束を「閉じた薄い形 + シェイプキー」で表す。
 * 開き具合の端(0 と 1)では、画面と同じ形になる。
 */
export function buildStackKeys(geo, dims, dir) {
  const { u, v, z, lift } = geo.userData.stack;
  const make = (open, stackT) => {
    const profile = stackProfile(dims, open, stackT);
    const arr = new Float32Array(u.length * 3);
    for (let i = 0; i < u.length; i++) {
      const p = stackPoint(profile, dir, u[i], v[i]);
      arr[i * 3] = p.x;
      arr[i * 3 + 1] = p.y + lift;
      arr[i * 3 + 2] = z[i];
    }
    return arr;
  };
  return {
    basis: make(0, dims.minT),
    keys: [
      { name: 'Closed_Thick', positions: make(0, dims.maxT) },
      { name: 'Open_Thin', positions: make(1, dims.minT) },
      { name: 'Open_Thick', positions: make(1, dims.maxT) }
    ]
  };
}

// シェイプキーの重み。厚みの割合 r(0 薄い 〜 1 厚い)と開き具合から
export function stackKeyWeights(open, r) {
  return [(1 - open) * r, open * (1 - r), open * r];
}
