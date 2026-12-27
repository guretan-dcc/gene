// 紙の束の形。開き具合と束の厚みから、束の中の点の位置を決める
//
// 表紙の座標系(x は綴じ目側の角から外側へ、y は表紙の内側の面から上へ)で作る。閉じているときは、紙はまっすぐで小口は表紙に垂直。
// 開くと、次の形になる。
//  - 一番下の紙は、表紙の角から小さな弧を描いて表紙に着き、そこから先は平らに載る。表紙に着くまでの長さは
//    dims.hollowLength × pageW(0 なら弧はなく、底は平ら)
//  - ほかの紙は、一番下の紙から法線の向きに、下からの高さぶん離して重ねる(平行な紙)。束の厚みはどこでもそろう
//  - どの紙も、綴じ目の面(表紙の角から、一番上の紙の根元まで)の、高さの割合の所から出て、丸く曲がって平行な紙につながる。
//    出る向きは、面に直角の向きに dims.hollowAngle をかけた角度。寝かせるほど、根元の近くが薄くなる
//  - 紙の長さは pageW を超えない。小口は紙の端がそろう、まっすぐな斜めの面。位置は紙の下からの高さだけで決まるので、
//    束の厚み(ページ数)が変わって根元の位置が少し動いても、めくって残る紙の小口は動かない(そのぶん紙は pageW よりわずかに短い)

export const STACK_SEGMENTS = 32; // 紙面と束の、長さ方向の分割数(位置は segmentU)

const SHEET_ROWS = 4;            // 形を作る紙: 束の厚みを等分した高さ(束のメッシュの段と同じ。間の紙は直線で混ぜる)
const EDGE_STEPS = 3;            // 小口の位置を調べる紙の高さ: 0、minT、そこから maxT までを等分
const SHEET_SAMPLES = 128;       // 1枚の紙の形を覚える点の数(根元からの長さで等分)
const EDGE_SAMPLES = 8;          // 小口の位置を決めるときに調べる束の厚みの数(の分割数)
const INTEGRATION_STEP = 0.004;  // 曲線を積分する刻み(長さ)
const ROOT_SAMPLES = 64;         // 根元の丸みを作る点の数
const MAX_ROOT_ANGLE = 85 * Math.PI / 180;
const BOTTOM_ANGLE = 0.19;       // 一番下の紙が角を出る角度(綴じ目の面に直角の向きに対する比)
const BOTTOM_FADE = 0.3;         // 弧の長さがこれより短いと、弧の角度も小さくする(0 で急に形が変わらないように)
const ARC_SHORT = 0.65;          // 弧の長さがこれ以下なら、BOTTOM_UP は左の値のまま
const ARC_LONG = 0.9;            // 弧の長さがこれのとき右の値。間は直線で混ぜ、これより長いときはそのまま延ばす
const BOTTOM_UP = [0.28, 0.45];  // 弧のうち、上がって水平になるまでの長さの割合(残りで表紙へ下りる)

// 長さ方向を n 分割したときの i 番目の位置(根元 0 〜 小口 1)。丸く曲がる根元の側を細かくする(分割の半分を根元の 17% に使う)
export function segmentU(i, n) {
  const t = i / n;
  return t < 0.5 ? t * 0.34 : 0.17 + (t - 0.5) * 1.66;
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

// 開き具合で決まる、紙が綴じ目の面から出る向き depart と、一番下の紙の弧。
// 束の厚みによらず(中央の厚みの綴じ目の面で決める)、閉じているとどちらも 0
function pageArc(dims, open) {
  const half = sheetBase(dims, open, dims.halfT);
  const square = Math.max(0, Math.atan2(half.y, half.x) - Math.PI * 0.5); // 綴じ目の面に直角の向き
  const depart = Math.min(MAX_ROOT_ANGLE, square * dims.hollowAngle);
  const reach = dims.hollowLength * dims.pageW; // 表紙に着くまでの長さ
  const fade = Math.min(1, dims.hollowLength / BOTTOM_FADE);
  const angle = reach > 1e-3 ? Math.min(depart, square * BOTTOM_ANGLE * fade) : 0;
  const long = Math.max(0, (dims.hollowLength - ARC_SHORT) / (ARC_LONG - ARC_SHORT));
  const up = reach * (BOTTOM_UP[0] + (BOTTOM_UP[1] - BOTTOM_UP[0]) * long);
  const down = reach - up;
  return { depart, angle, up, down, dip: angle > 0 ? landingDip(angle, up, down) : 0 };
}

// 0〜1 を等分した中点での f の平均
function mean(f) {
  let sum = 0;
  for (let i = 0; i < 64; i++) sum += f((i + 0.5) / 64);
  return sum / 64;
}

// 一番下の紙が下を向く角度。up の間に上がった高さを、残りの down の間にちょうど下りて表紙に着く
function landingDip(angle, up, down) {
  const height = up * mean(t => Math.sin(angle * (1 - t) ** 2));
  let low = 0;
  let high = Math.PI / 2;
  for (let i = 0; i < 40; i++) {
    const dip = (low + high) / 2;
    if (down * mean(t => Math.sin(dip * Math.sin(Math.PI * t) ** 2)) < height) low = dip;
    else high = dip;
  }
  return (low + high) / 2;
}

// 一番下の紙の、根元からの長さ s の所の向き。angle で出て、up の先で水平になり、down の間だけ下を向いて表紙に着く
function bottomHeading({ angle, up, down, dip }, s) {
  if (!(angle > 0)) return 0;
  if (s < up) return angle * (1 - s / up) ** 2;
  return s < up + down ? -dip * Math.sin(Math.PI * (s - up) / down) ** 2 : 0;
}

// 開き具合で決まるもの: 一番下の紙(x, y は位置、nx, ny は上向きの法線。根元からの長さ INTEGRATION_STEP ごと)、
// 紙が綴じ目の面から出る向き depart と平行な紙につながる向き join、小口の位置
function openShape(dims, open) {
  const arc = pageArc(dims, open);
  const count = Math.ceil((dims.pageW + 0.25) / INTEGRATION_STEP) + 1;
  const curve = {
    count, x: new Float64Array(count), y: new Float64Array(count),
    nx: new Float64Array(count), ny: new Float64Array(count),
    depart: arc.depart, join: arc.angle
  };
  for (let i = 0; i < count; i++) {
    const th = bottomHeading(arc, i * INTEGRATION_STEP);
    curve.nx[i] = -Math.sin(th);
    curve.ny[i] = Math.cos(th);
    if (i + 1 === count) break;
    const mid = bottomHeading(arc, (i + 0.5) * INTEGRATION_STEP);
    curve.x[i + 1] = curve.x[i] + Math.cos(mid) * INTEGRATION_STEP;
    curve.y[i + 1] = curve.y[i] + Math.sin(mid) * INTEGRATION_STEP;
  }
  const span = dims.maxT - dims.minT;
  curve.heights = [0, dims.minT];
  for (let k = 1; span > 1e-9 && k <= EDGE_STEPS; k++) curve.heights.push(dims.minT + span * k / EDGE_STEPS);

  // 小口の位置。高さごとに、どの束の厚みでも紙が pageW を超えない x を調べてから、
  // 小口がまっすぐな斜めの面になるように、高さに比例させる(どの高さでもその x を超えない)
  const line = new Float64Array((ROOT_SAMPLES + count) * 2);
  const limits = curve.heights.map(height => {
    const thinnest = Math.max(height, dims.minT);
    let limit = Infinity;
    for (let k = 0; k <= EDGE_SAMPLES; k++) {
      const stackT = thinnest + (dims.maxT - thinnest) * k / EDGE_SAMPLES;
      sheetLine(curve, sheetBase(dims, open, stackT), stackT, height, line);
      limit = Math.min(limit, xAtLength(line, dims.pageW));
    }
    return limit;
  });
  const top = curve.heights.length - 1;
  curve.edgeSlope = (limits[0] - limits[top]) / curve.heights[top]; // 高さ 1 あたり、小口が内側へ寄る長さ
  curve.edgeX = Math.min(...limits.map((limit, i) => limit + curve.edgeSlope * curve.heights[i]));
  return curve;
}

// 小さい順の heights の、height を含む区間の番号
function segmentAt(heights, height) {
  let i = 0;
  while (i < heights.length - 2 && heights[i + 1] < height) i++;
  return i;
}

// 下から height の高さの紙の折れ線を line(x, y の順に並べる)に作る。root は一番上の紙の根元。
// 綴じ目の面の上の、高さの割合の所から depart の向きに出て、丸く曲がって、一番下の紙から height 離れた平行な紙につながる
function sheetLine(curve, root, stackT, height, line) {
  const v = height / Math.max(stackT, 1e-6);
  // 根元の丸み(3次ベジェ)。a は綴じ目の面の上の根元、b は平行な紙の始まり(角から法線の向きに height)
  const ax = v * root.x;
  const ay = v * root.y;
  const bx = height * curve.nx[0];
  const by = height * curve.ny[0];
  const handle = Math.max(
    4 / 3 * Math.tan(Math.abs(curve.depart - curve.join) / 4) * (Math.hypot(ax, ay) + height) / 2, // 円弧に近い曲がり
    Math.hypot(bx - ax, by - ay) / 3
  );
  const cx = ax + handle * Math.cos(curve.depart);
  const cy = ay + handle * Math.sin(curve.depart);
  const dx = bx - handle * Math.cos(curve.join);
  const dy = by - handle * Math.sin(curve.join);
  for (let i = 0; i < ROOT_SAMPLES; i++) {
    const t = i / ROOT_SAMPLES;
    const m = 1 - t;
    line[i * 2] = m * m * m * ax + 3 * m * m * t * cx + 3 * m * t * t * dx + t * t * t * bx;
    line[i * 2 + 1] = m * m * m * ay + 3 * m * m * t * cy + 3 * m * t * t * dy + t * t * t * by;
  }
  for (let i = 0; i < curve.count; i++) {
    const j = (ROOT_SAMPLES + i) * 2;
    line[j] = curve.x[i] + height * curve.nx[i];
    line[j + 1] = curve.y[i] + height * curve.ny[i];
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

// 根元から長さ length の所の x
function xAtLength(line, length) {
  const index = indexAtLength(line, length);
  const i = Math.min(line.length / 2 - 2, Math.floor(index));
  return line[i * 2] + (line[i * 2 + 2] - line[i * 2]) * (index - i);
}

// 横の位置が x の所の、刻みの番号(小数)。紙の x は根元から先へ増えていく
function indexAtX(line, x) {
  let low = 0;
  let high = line.length / 2 - 1;
  while (high - low > 1) {
    const mid = (low + high) >> 1;
    if (line[mid * 2] < x) low = mid;
    else high = mid;
  }
  const a = line[low * 2];
  const b = line[high * 2];
  return low + (b > a ? Math.max(0, Math.min(1, (x - a) / (b - a))) : 0);
}

// 根元から刻みの番号 index(小数)までの長さ
function lengthToIndex(line, index) {
  const whole = Math.min(line.length / 2 - 2, Math.floor(index));
  let length = 0;
  for (let i = 0; i < whole; i++) length += stepLength(line, i);
  return length + stepLength(line, whole) * (index - whole);
}

// 折れ線 line の根元から長さ length までを等分した点の、刻みの番号(小数)
function evenIndices(line, length) {
  const indices = new Float64Array(SHEET_SAMPLES + 1);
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
    indices[k] = j + (step > 0 ? (target - done) / step : 0);
  }
  return indices;
}

// values(等間隔の点の値)の、番号 index(小数)の所の値。stride と offset は、値が並んでいる間隔と始まり
function valueAt(values, index, stride = 1, offset = 0) {
  const i = Math.min(Math.floor((values.length - 1 - offset) / stride) - 1, Math.floor(index));
  const a = values[i * stride + offset];
  return a + (values[(i + 1) * stride + offset] - a) * (index - i);
}

function makeProfile(dims, open, stackT) {
  const curve = memo(`c|${dimsKey(dims)}|${open}`, () => openShape(dims, open));
  const root = sheetBase(dims, open, stackT);
  const line = new Float64Array((ROOT_SAMPLES + curve.count) * 2);
  const heights = Array.from({ length: SHEET_ROWS + 1 }, (_, k) => stackT * k / SHEET_ROWS);

  // それぞれの紙の終わり(平行な部分の、曲線の刻みの番号)。小口の面までで、調べた高さの間でも pageW を超えない
  const ends = heights.map(height => {
    sheetLine(curve, root, stackT, height, line);
    const end = Math.min(indexAtX(line, curve.edgeX - curve.edgeSlope * height), indexAtLength(line, dims.pageW));
    return end - ROOT_SAMPLES;
  });

  // 長さ方向の位置は一番上の紙の長さで決めて、ほかの紙は対応する点をとる: 根元の丸みでは相似形の同じ所、
  // 平行な部分では同じ法線の上(小口に向かって、それぞれの紙の終わりへずらす)。点がそろうので、側面の縞が折れない
  const topEnd = ends[SHEET_ROWS];
  sheetLine(curve, root, stackT, stackT, line);
  const indices = evenIndices(line, lengthToIndex(line, ROOT_SAMPLES + topEnd));
  const sheets = heights.map((height, row) => {
    const x = new Float64Array(SHEET_SAMPLES + 1);
    const y = new Float64Array(SHEET_SAMPLES + 1);
    indices.forEach((index, k) => {
      const s = index - ROOT_SAMPLES;
      if (s <= 0) {
        const scale = row / SHEET_ROWS;
        x[k] = scale * valueAt(line, index, 2, 0);
        y[k] = scale * valueAt(line, index, 2, 1);
      } else {
        const at = s + (ends[row] - topEnd) * s / topEnd;
        x[k] = valueAt(curve.x, at) + height * valueAt(curve.nx, at);
        y[k] = valueAt(curve.y, at) + height * valueAt(curve.ny, at);
      }
    });
    return { x, y };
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
 *   u: 紙の根元(0)〜小口(1)。一番上の紙では根元からの長さの割合で、ほかの紙はそれに対応する点
 *   v: 束の一番下(0)〜一番上(1)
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
