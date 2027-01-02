// 紙の束の形。開き具合と束の厚みから、束の中の点の位置を決める
//
// 表紙の座標系(x は綴じ目側の角から外側へ、y は表紙の内側の面から上へ)で作る。閉じているときは、紙はまっすぐで小口は表紙に垂直。
// 開くと、次の形になる。
//  - 一番下の紙は、表紙の角を綴じ目の立ち上がりの向きに出て、紙の束が自分の重さでたわむ形で表紙に落ち着く
//    (綴じ目の近くが一番高く、そこからゆるく下りて表紙に着き、先は平らに載る。形は bottomHeading)。
//    表紙に着くまでの長さは dims.hollowLength × pageW(0 なら底は平ら)。
//    この長さと立ち上がりの角度は、中央の厚みの束の値で、束の厚みに比例して変わる(厚い束は大きく盛り上がり、薄い束は寝る)
//  - ほかの紙は、一番下の紙から法線の向きに、下からの高さぶん離して重ねる(平行な紙)。束の厚みはどこでもそろう
//  - どの紙も、綴じ目の面(表紙の角から、一番上の紙の根元まで)の、高さの割合の所から出て、平行な紙につながる。
//    出る向きは、中央の厚みの束の紙が、厚みを保ったまま面からまっすぐ出られる向き(綴じ目の高さ dims.seamY で決まる)。
//    左右の厚みが違うとき、薄い側は平行な紙への接線の所に、厚い側は急な向きに出て一つの曲がりで少し先につなぐ
//  - 開き切った本では、綴じ目の面の下の方は背の上に載る(bendSeamFace)。束は厚みを残したまま真ん中で出会い、
//    谷の一点に向かって細くならない
//  - 紙の長さは pageW を超えない。小口は紙の端がそろう、まっすぐな斜めの面。位置は紙の下からの高さだけで決まるので、
//    束の厚み(ページ数)が変わって根元の位置が少し動いても、めくって残る紙の小口は動かない(そのぶん紙は pageW よりわずかに短い)

export const STACK_SEGMENTS = 32; // 紙面と束の、長さ方向の分割数(位置は segmentU)

const SHEET_ROWS = 4;            // 形を作る紙: 束の厚みを等分した高さ(束のメッシュの段と同じ。間の紙は直線で混ぜる)
const EDGE_STEPS = 3;            // 小口の位置を調べる紙の高さ: 0、minT、そこから maxT までを等分
const SHEET_SAMPLES = 128;       // 1枚の紙の形を覚える点の数(根元からの長さで等分)
const EDGE_SAMPLES = 8;          // 小口の位置を決めるときに調べる束の厚みの数(の分割数)
const INTEGRATION_STEP = 0.004;  // 曲線を積分する刻み(長さ)
const ROOT_SAMPLES = 64;         // 根元の曲線(綴じ目の面から平行な紙まで)を作る点の数
const MAX_ROOT_ANGLE = 85 * Math.PI / 180;
const THICK_REACH = 2.5;           // 厚い側の根元の曲がりを、中央より厚いぶんの何倍の長さだけ先まで伸ばすか
const JOIN_GAP = 0.01;             // 綴じ目の面と紙の向きの食い違いがこれより小さいと、つなぐ所のずらしを小さくする(閉じると 0)
const SHORT_ARC = 0.35;          // 弧の長さ(紙の長さに対する割合)がこれより短いと、立ち上がりの向きを小さくする
const FACE_REACH = 0.2;          // 綴じ目の面を折るとき、根元からこの割合の長さまでの点を、離れるほど少なく動かす
const FACE_SNAP = 12;            // 折った綴じ目の面へ紙を寄せ切る速さ(折る割合が 1/12 で寄せ切る)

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

// 厚みを保ったまま、綴じ目の面(原点から root)からまっすぐ出られる向き(面の上の長さ × sin(面との角度) = 束の厚み)
function straightAngle(root, stackT) {
  const angle = Math.atan2(root.y, root.x) - Math.PI + Math.asin(Math.min(1, stackT / Math.max(Math.hypot(root.x, root.y), 1e-6)));
  return Math.max(0, Math.min(MAX_ROOT_ANGLE, angle));
}

// 開き具合と束の厚みで決まる、紙が綴じ目の面から出る向き depart と、一番下の紙の弧。閉じているとどれも 0。
// depart は束の厚みによらず、中央の厚みの綴じ目の面で決める。弧の立ち上がりの角度と、表紙に着くまでの長さは
// 束の厚みに比例させる(厚い束は大きく盛り上がり、薄い束は寝る。中央の厚み dims.halfT で 1 倍)
function pageArc(dims, open, stackT) {
  const half = sheetBase(dims, open, dims.halfT);
  const depart = straightAngle(half, dims.halfT);
  const size = stackT / dims.halfT;
  const reach = Math.min(dims.pageW, dims.hollowLength * dims.pageW * size); // 表紙に着くまでの長さ
  const fade = Math.min(1, dims.hollowLength / SHORT_ARC) ** 2;
  const arc = { depart, angle: reach > 1e-3 ? Math.min(MAX_ROOT_ANGLE, depart * fade * size) : 0, reach, dip: 1 };
  if (arc.angle > 0) arc.dip = landingDip(arc);
  return arc;
}

// 0〜1 を等分した中点での f の平均
function mean(f) {
  let sum = 0;
  for (let i = 0; i < 64; i++) sum += f((i + 0.5) / 64);
  return sum / 64;
}

// 一番下の紙の、根元からの長さ s の所の向き。
// 一番下の紙は、紙の束が綴じ目から出て表紙に落ち着くときの、重さでたわむ帯の形にする。
// 表紙に着くまでの長さを 1 として、x の所の向きは angle × (1 − x)² (1 − 4x)。
// 根元は立ち上がりの向きで出て、1/4 の所で水平(山の頂上)になり、そのあとゆるく下りて、
// 表紙に着く所で向きも曲がりも 0 になる(折れ目ができない)
function bottomHeading({ angle, reach, dip }, s) {
  if (!(s < reach)) return 0;
  const x = s / reach;
  const heading = angle * (1 - x) * (1 - x) * (1 - 4 * x);
  return heading < 0 ? heading * dip : heading;
}

// ちょうど表紙に着くように、下りる側の向きを直す倍率(向きが大きいと、上りと下りで高さがわずかに合わなくなる)
function landingDip(arc) {
  let low = 0.5;
  let high = 2;
  for (let i = 0; i < 40; i++) {
    const dip = (low + high) / 2;
    if (mean(t => Math.sin(bottomHeading({ ...arc, dip }, t * arc.reach))) > 0) low = dip;
    else high = dip;
  }
  return (low + high) / 2;
}

// 開き具合と束の厚みで決まる、一番下の紙(x, y は位置、nx, ny は上向きの法線。根元からの長さ INTEGRATION_STEP ごと)と、
// 紙が綴じ目の面から出る向き depart、平行な紙につながる向き join
// (rounded: 一番下の紙に立ち上がりがあるとき。根元は sheetLine のやり方で平行な紙につなぐ)
function bottomCurve(dims, open, stackT) {
  return memo(`c|${dimsKey(dims)}|${open}|${stackT}`, () => {
    const arc = pageArc(dims, open, stackT);
    const count = Math.ceil((dims.pageW + 0.25) / INTEGRATION_STEP) + 1;
    const curve = {
      count, x: new Float64Array(count), y: new Float64Array(count),
      nx: new Float64Array(count), ny: new Float64Array(count),
      depart: arc.depart, join: arc.angle, rounded: arc.angle > 0, halfT: dims.halfT, roundSteps: arc.reach * 0.25 / INTEGRATION_STEP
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
    return curve;
  });
}

// 小口の位置(一番下の紙の x と、高さ 1 あたり内側へ寄る長さ slope)。高さごとに、どの束の厚みでも紙が pageW を
// 超えない x を調べてから、小口がまっすぐな斜めの面になるように、高さに比例させる(どの高さでもその x を超えない)。
// 束の厚みによらないので、めくって束の厚みが変わっても、残る紙の小口は動かない
function foreEdge(dims, open) {
  return memo(`e|${dimsKey(dims)}|${open}`, () => {
    const span = dims.maxT - dims.minT;
    const heights = [0, dims.minT];
    for (let k = 1; span > 1e-9 && k <= EDGE_STEPS; k++) heights.push(dims.minT + span * k / EDGE_STEPS);
    const thicks = Array.from({ length: EDGE_SAMPLES + 1 }, (_, k) => dims.minT + span * k / EDGE_SAMPLES);
    const line = new Float64Array((ROOT_SAMPLES + bottomCurve(dims, open, dims.halfT).count) * 2);
    const limits = heights.map(height => {
      let limit = Infinity;
      for (const stackT of [Math.max(height, dims.minT), ...thicks.filter(t => t > height)]) {
        sheetLine(bottomCurve(dims, open, stackT), sheetBase(dims, open, stackT), stackT, height, line);
        limit = Math.min(limit, xAtLength(line, dims.pageW));
      }
      return limit;
    });
    const top = heights.length - 1;
    const slope = (limits[0] - limits[top]) / heights[top];
    return { slope, x: Math.min(...limits.map((limit, i) => limit + slope * heights[i])) };
  });
}

// 小さい順の heights の、height を含む区間の番号
function segmentAt(heights, height) {
  let i = 0;
  while (i < heights.length - 2 && heights[i + 1] < height) i++;
  return i;
}

// 紙の根元 (ax, ay) から、下から height の高さの平行な紙へまっすぐ向かうと、紙の向きより下を向く(つないだ先で上へ折れ返る)
// ときは、根元から平行な紙に引いた接線の接点を返す(曲線の刻みの番号)。綴じ目の面が束の厚みより長い、薄い側の束で起きる。
// 接点は立ち上がりの範囲(山の頂上まで)で探し、そこまでになければ頂上にする
function tangentStart(curve, ax, ay, height) {
  const last = Math.min(curve.count - 1, Math.ceil(curve.roundSteps));
  let before = 0;
  for (let i = 0; i <= last; i++) {
    // 根元から見た方向が紙の向きより上なら正、下なら負
    const side = (curve.x[i] + height * curve.nx[i] - ax) * curve.nx[i] + (curve.y[i] + height * curve.ny[i] - ay) * curve.ny[i];
    if (side >= -1e-6) return i === 0 ? 0 : i - 1 + before / (before - side);
    before = side;
  }
  return last;
}

// 下から height の高さの紙が、平行な紙につながる所(曲線の刻みの番号)。薄い側は接点まで、厚い側は急な向きに出るぶん先へ送る。
// どの高さの紙も同じ割合でずらし、閉じるにつれて 0 になる
function joinStart(curve, root, stackT, height) {
  const v = height / Math.max(stackT, 1e-6);
  const gap = Math.hypot(stackT * curve.nx[0] - root.x, stackT * curve.ny[0] - root.y);
  const thick = v * THICK_REACH * Math.max(0, stackT - curve.halfT) / INTEGRATION_STEP;
  return (tangentStart(curve, v * root.x, v * root.y, height) || thick) * Math.min(1, gap / JOIN_GAP);
}

// 曲線の刻みの番号 index(小数)の所の向き
function headingAt(curve, index) {
  return Math.atan2(-valueAt(curve.nx, index), valueAt(curve.ny, index));
}

// 下から height の高さの紙の折れ線を line(x, y の順に並べる)に作る。root は一番上の紙の根元。
// 綴じ目の面の上の、高さの割合の所から出て、一番下の紙から height 離れた平行な紙につながる。
// 返り値は、平行な紙の始まり(曲線の刻みの番号)
function sheetLine(curve, root, stackT, height, line) {
  const v = height / Math.max(stackT, 1e-6);
  // 根元の曲線(3次ベジェ)。a は綴じ目の面の上の根元、b は平行な紙につながる点。
  // 立ち上がりがあるとき:
  //  - 中央の厚みでは、面からまっすぐ出て、そのまま平行な紙の始まりにつながる
  //  - 薄い側では、根元から平行な紙へ引いた接線の接点につなぐ
  //  - 厚い側では、急な向き(面に沿わない向き)に出るので、つなぐ所を先へ送って一つの曲がりにする
  const ax = v * root.x;
  const ay = v * root.y;
  const start = curve.rounded && height > 0 ? joinStart(curve, root, stackT, height) : 0;
  const bx = valueAt(curve.x, start) + height * valueAt(curve.nx, start);
  const by = valueAt(curve.y, start) + height * valueAt(curve.ny, start);
  const chord = Math.hypot(bx - ax, by - ay);
  let from = curve.depart;
  let to = curve.join;
  let handle = Math.max(
    4 / 3 * Math.tan(Math.abs(curve.depart - curve.join) / 4) * (Math.hypot(ax, ay) + height) / 2, // 円弧に近い曲がり
    chord / 3
  );
  if (curve.rounded) {
    const direct = Math.atan2(by - ay, bx - ax);
    const heading = headingAt(curve, start);
    to = heading;
    from = direct > heading ? Math.max(direct, straightAngle(root, stackT)) : direct;
    handle = chord / (3 * Math.cos((from - to) / 4) ** 2); // 円弧に近い曲がり
  }
  const cx = ax + handle * Math.cos(from);
  const cy = ay + handle * Math.sin(from);
  // まっすぐ向かうときは、b の手前で根元より後ろ(綴じ目の向こう側)へ回り込まない長さにする
  const back = curve.rounded && Math.cos(to) > 0.01 ? Math.min(handle, Math.max(0, bx - ax) / Math.cos(to)) : handle;
  const dx = bx - back * Math.cos(to);
  const dy = by - back * Math.sin(to);
  for (let i = 0; i < ROOT_SAMPLES; i++) {
    const t = i / ROOT_SAMPLES;
    const m = 1 - t;
    line[i * 2] = m * m * m * ax + 3 * m * m * t * cx + 3 * m * t * t * dx + t * t * t * bx;
    line[i * 2 + 1] = m * m * m * ay + 3 * m * m * t * cy + 3 * m * t * t * dy + t * t * t * by;
  }
  for (let i = 0; i < curve.count; i++) {
    const at = Math.min(curve.count - 1, start + i);
    const j = (ROOT_SAMPLES + i) * 2;
    line[j] = valueAt(curve.x, at) + height * valueAt(curve.nx, at);
    line[j + 1] = valueAt(curve.y, at) + height * valueAt(curve.ny, at);
  }
  return start;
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
  const curve = bottomCurve(dims, open, stackT);
  const edge = foreEdge(dims, open);
  const root = sheetBase(dims, open, stackT);
  const heights = Array.from({ length: SHEET_ROWS + 1 }, (_, k) => stackT * k / SHEET_ROWS);

  // それぞれの紙の折れ線と、平行な部分の始まりと終わり(曲線の刻みの番号)。
  // 終わりは小口の面までで、調べた高さの間でも pageW を超えない
  const rows = heights.map(height => {
    const line = new Float64Array((ROOT_SAMPLES + curve.count) * 2);
    const start = sheetLine(curve, root, stackT, height, line);
    const end = Math.min(indexAtX(line, edge.x - edge.slope * height), indexAtLength(line, dims.pageW));
    return { line, start, end: start + end - ROOT_SAMPLES };
  });

  // 長さ方向の位置は一番上の紙の長さで決めて、ほかの紙は対応する点をとる。
  // 一番上の紙の根元の曲線の区間は、同じ所までの区間(自分の根元の曲線と、平行な紙の残り)を同じ割合で分け、
  // その先は、平行な部分の終わりまでを同じ割合で分ける(同じ法線の上に近く、点がそろうので、側面の縞が折れない)
  const top = rows[SHEET_ROWS];
  const run = top.end - top.start;
  const total = lengthToIndex(top.line, ROOT_SAMPLES + run);
  const rootLength = lengthToIndex(top.line, ROOT_SAMPLES);
  const indices = evenIndices(top.line, total);
  const sheets = heights.map((height, row) => {
    const { line, start, end } = rows[row];
    const own = lengthToIndex(line, ROOT_SAMPLES + Math.max(0, top.start - start));
    const x = new Float64Array(SHEET_SAMPLES + 1);
    const y = new Float64Array(SHEET_SAMPLES + 1);
    indices.forEach((index, k) => {
      const s = index - ROOT_SAMPLES;
      if (s <= 0) {
        const along = rootLength > 0 ? Math.min(1, total * k / SHEET_SAMPLES / rootLength) : 0;
        const at = indexAtLength(line, along * own);
        x[k] = valueAt(line, at, 2, 0);
        y[k] = valueAt(line, at, 2, 1);
      } else {
        const at = top.start + s * (end - top.start) / run;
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

// 綴じ目の面を折る割合。閉じていると 0(面はまっすぐ)、開き切ると 1
export function faceBendWeight(dims, open) {
  const { bend } = foldInfo(dims, open);
  const t = Math.min(1, bend / (1 - Math.sin(dims.restFold || 0)));
  return t * t * (3 - 2 * t);
}

// 綴じ目の面の折れ点(谷の真下の、背の上の点)を表紙の座標で表したもの(x は綴じ目側の角から外側を正)
export function faceCenter(dims, open, stackT) {
  const { sinF, cosF } = foldInfo(dims, open);
  const s = topBase(dims, open, stackT);
  return { x: -s * cosF, y: s * sinF };
}

/**
 * 折った綴じ目の面の上の点 [x, y]。面は「角 → 折れ点 → 谷」の2本の線で、height は下からの高さの割合(0.5 が折れ点)。
 * 折れ点は、谷から center へ weight の割合だけ下りた点(weight が 1 のとき「角 → center → 谷」)。
 * 左右の面はいつも谷から折れ点まで重なるので、開く途中でも、間に細い切れ込みが残らない。
 * 開き始めだけは、まっすぐな面の上の位置から寄せていく(weight が 0 のときは元のまま)
 */
export function seamFacePoint(corner, peak, center, weight, height) {
  const snap = Math.min(1, weight * FACE_SNAP);
  const fold = [peak[0] + (center[0] - peak[0]) * weight, peak[1] + (center[1] - peak[1]) * weight];
  const [from, to, t] = height <= 0.5 ? [corner, fold, height * 2] : [fold, peak, height * 2 - 1];
  return [0, 1].map(i => {
    const straight = corner[i] + (peak[i] - corner[i]) * height;
    return straight + (from[i] + (to[i] - from[i]) * t - straight) * snap;
  });
}

/**
 * 束の綴じ目の面を「表紙の角 → 折れ点 center → 谷」に折る。面がまっすぐなままだと、下の紙ほど谷から離れた所で
 * 終わるので、端から見ると束が谷の一点に向かって細くなり、厚みが消えて見える。折ると、束は厚みを残して真ん中で出会う。
 * pos は頂点の位置(x, y, z の並び。offset はその中の始まりの頂点番号)、u, v は各頂点の束の中の位置、
 * center は pos と同じ座標系の [x, y]、weight は折る割合(faceBendWeight)。
 * 根元の下半分の段は角から折れ点まで、上半分の段は折れ点から谷までに並べ直し(seamFacePoint)、
 * 根元の近くはそれに合わせて動かす。
 * 一番上と一番下の紙は動かない。
 * めくる紙を抜き出した束は、share に「残った紙の高さ ÷ 紙が載っているときの高さ」、peak に谷の点 [x, y] を渡すと、
 * 各段が、紙が載っているときと同じ所へ来る(省くと share は 1、peak は一番上の紙の根元)
 */
export function bendSeamFace(pos, offset, u, v, center, weight, share = 1, peak = null) {
  if (!(weight > 0)) return;
  // 根元の、段(v)ごとの今の位置
  const roots = new Map();
  for (let i = 0; i < u.length; i++) {
    if (u[i] <= 1e-6) roots.set(v[i], [pos[(offset + i) * 3], pos[(offset + i) * 3 + 1]]);
  }
  const corner = roots.get(0);
  const top = peak || roots.get(1);
  const moves = new Map();
  roots.forEach((point, level) => {
    if (level >= 1 - 1e-6) { moves.set(level, [0, 0]); return; }
    const [x, y] = seamFacePoint(corner, top, center, weight, level * share);
    moves.set(level, [x - point[0], y - point[1]]);
  });
  for (let i = 0; i < u.length; i++) {
    if (u[i] >= FACE_REACH) continue;
    const move = moves.get(v[i]);
    const near = (1 - u[i] / FACE_REACH) ** 2;
    pos[(offset + i) * 3] += move[0] * near;
    pos[(offset + i) * 3 + 1] += move[1] * near;
  }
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
  const center = faceCenter(dims, open, stackT);
  bendSeamFace(pos.array, 0, u, v, [dir * center.x, center.y + lift], faceBendWeight(dims, open));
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
    const center = faceCenter(dims, open, stackT);
    bendSeamFace(arr, 0, u, v, [dir * center.x, center.y + lift], faceBendWeight(dims, open));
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
