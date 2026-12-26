// 長さが変わらないページの曲線
import { TURN_STAGE_COUNT } from '../config.js';
import { foldAngle, segmentU, stackPoint, stackProfile } from './stack.js';

// 根元のしなり(dims.turnBend = 1 のとき)。めくっている間、紙の根元の近くだけ、向きの回り方が遅れて、
// 谷から束の面に沿って寝たまま、なだらかに立ち上がる(板が谷で蝶番のように回って見えない)。
//   ROOT_BEND_ANGLE   根元の向きの遅れの最大(ラジアン。めくりの真ん中で最大)
//   ROOT_BEND_LENGTH  しなりが続く長さ(紙の長さに対する割合。ここから先は、しなりの影響を受けない)
// めくり始め(p=0)とめくり終わり(p=1)では 0 なので、そのときは束の一番上の紙とぴったり重なる
const ROOT_BEND_ANGLE = 0.55;
const ROOT_BEND_LENGTH = 0.30;

// 束の厚み stackT のときの右の束の一番上の紙を、根元を原点にした背表紙の座標の向きで返す関数 u → [x, y]。
// 左の束の紙は、これを左右反転した形
function topFromRoot(dims, open, stackT) {
  const profile = stackProfile(dims, open, stackT);
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const sin = Math.sin(fold);
  const root = stackPoint(profile, 1, 0, 1);
  return u => {
    const p = stackPoint(profile, 1, u, 1);
    const x = p.x - root.x;
    const y = p.y - root.y;
    return [x * cos - y * sin, x * sin + y * cos];
  };
}

/**
 * Integrates a constant-arc-length turning page curve at progress p in [0, 1].
 * 基準は、束の厚みが中央で開き切ったときの束の一番上の紙。p=0 は右の束の紙と同じ形と長さ、p=1 はそれを左右反転した形。
 * 返す点の u は、根元(0)〜小口(1)の位置(segmentU で根元の側が細かい)。
 */
export function sampleTurnPageCurve(segX, p, dims) {
  const top = topFromRoot(dims, 1, dims.halfT);
  // 根元のしなり(寝かせる量)。sin(pπ) の 1.5 乗で、めくり始め・終わりはゆっくり立ち上げる(根元が束の紙面よりもぐらない)
  const bendAmp = (dims.turnBend || 0) * ROOT_BEND_ANGLE * Math.pow(Math.sin(p * Math.PI), 1.5);

  const pts = [{ u: 0, x: 0, y: 0 }];
  const thetas = [];
  let prev = top(0);
  for (let i = 0; i < segX; i++) {
    const u0 = segmentU(i, segX);
    const u1 = segmentU(i + 1, segX);
    const next = top(u1);
    const slope = Math.atan2(next[1] - prev[1], next[0] - prev[0]); // 束の紙の、この区間の向き
    const ds = Math.hypot(next[0] - prev[0], next[1] - prev[1]); // 束の紙の、この区間の長さ(束の紙は pageW よりわずかに短い)
    prev = next;
    const sMid = (u0 + u1) * 0.5;
    const curlWave = Math.sin(p * Math.PI) * 0.30 * (2 * sMid - 1);
    const rest = 1 - Math.min(1, sMid / ROOT_BEND_LENGTH);
    // 束の紙は綴じ目から急に立ち上がるので、しなりで右の束の面より寝ないように止める(束へもぐって見える)
    const theta = Math.max(slope, slope * (1 - p) + (Math.PI - slope) * p + curlWave - bendAmp * rest * rest);
    thetas.push(theta);
    pts.push({ u: u1, x: pts[i].x + Math.cos(theta) * ds, y: pts[i].y + Math.sin(theta) * ds });
  }
  // 点の向き(紙の面の法線に使う)は、前後の区間の向きの平均
  pts.forEach((pt, i) => {
    pt.theta = (thetas[Math.max(0, i - 1)] + thetas[Math.min(segX - 1, i)]) * 0.5;
  });
  return pts;
}

/**
 * めくる紙の形(sampleTurnPageCurve)は、束の厚みが中央で開き切ったときの紙が基準。束の厚みや開き具合が違うと
 * 束の一番上の紙の形も少し違うので、その差を足す。返すのは、紙の位置 u でのずれ [x, y](背表紙の座標系)を求める関数。
 * p=0 では右の束の、p=1 では左の束の一番上の紙にぴったり重なる。
 */
export function leafShapeOffset(dims, open, leftT, rightT, p) {
  const base = topFromRoot(dims, 1, dims.halfT);
  const right = topFromRoot(dims, open, rightT);
  const left = topFromRoot(dims, open, leftT);
  return u => {
    const b = base(u);
    const r = right(u);
    const l = left(u);
    return [(1 - p) * (r[0] - b[0]) + p * (b[0] - l[0]), (1 - p) * (r[1] - b[1]) + p * (l[1] - b[1])];
  };
}

/**
 * めくる紙の進み p(0〜1)から、シェイプキー(Turn_17 … Turn_100)の重みを決める。
 * 基準の形(Turn_00)とシェイプキーの間を、隣り合う2つの形の間で混ぜる(画面の紙も、見出しタブの位置も、この重みで決める)。
 * 重みは out(長さ TURN_STAGE_COUNT。省略すると新しく作る)に書いて返す。
 */
export function turnStageWeights(p, out = new Array(TURN_STAGE_COUNT).fill(0)) {
  out.fill(0);
  const clamped = Math.max(0, Math.min(1, p));
  const scaled = clamped * TURN_STAGE_COUNT;
  const seg = Math.min(TURN_STAGE_COUNT - 1, Math.floor(scaled));
  const alpha = scaled - seg;
  // seg === 0 は、基準の形 (Turn_00) から morph[0] (Turn_17) へ。seg > 0 は morph[seg - 1] から morph[seg] へ
  if (seg === 0) {
    out[0] = alpha;
  } else {
    out[seg - 1] = 1 - alpha;
    out[seg] = alpha;
  }
  return out;
}

/**
 * Linearly samples a precomputed curve array at u in [0, 1].
 */
export function evalCurveAt(pts, u) {
  const clamped = Math.max(0, Math.min(1, u));
  let i = 0;
  while (i < pts.length - 2 && pts[i + 1].u < clamped) i++;
  const a = pts[i];
  const b = pts[i + 1];
  const frac = (clamped - a.u) / (b.u - a.u || 1);
  return {
    x: a.x * (1 - frac) + b.x * frac,
    y: a.y * (1 - frac) + b.y * frac,
    theta: a.theta * (1 - frac) + b.theta * frac
  };
}
