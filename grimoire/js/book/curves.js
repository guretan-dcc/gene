// 長さが変わらないページの曲線
import { TURN_STAGE_COUNT } from '../config.js';
import { getStackSlope } from './dimensions.js';
import { archAmp } from './stack.js';

// 根元のしなり(dims.turnBend = 1 のとき)。めくっている間、紙の根元の近くだけ、向きの回り方が遅れて、
// 谷から束の面に沿って寝たまま、なだらかに立ち上がる(板が谷で蝶番のように回って見えない)。
//   ROOT_BEND_ANGLE   根元の向きの遅れの最大(ラジアン。めくりの真ん中で最大)
//   ROOT_BEND_LENGTH  しなりが続く長さ(紙の長さに対する割合。ここから先は、しなりの影響を受けない)
// めくり始め(p=0)とめくり終わり(p=1)では 0 なので、そのときは束の一番上の紙とぴったり重なる
const ROOT_BEND_ANGLE = 0.55;
const ROOT_BEND_LENGTH = 0.30;

/**
 * Integrates a constant-arc-length turning page curve at progress p in [0, 1].
 * At p=0 it matches the right open page arch exactly; at p=1 it mirrors onto the left arch.
 */
export function sampleTurnPageCurve(segX, p, dims) {
  const slopeMid = getStackSlope(dims.halfT, dims);
  // 紙の反りは、束の一番上の紙(開き切ったとき)と同じ大きさにする
  const amp = archAmp(dims, 1);
  const ds = dims.pageW / segX;
  const pts = new Array(segX + 1);
  let x = 0;
  let y = 0;

  // 根元のしなり(寝かせる量)。sin(pπ) の 1.5 乗で、めくり始め・終わりはゆっくり立ち上げる(根元が束の紙面よりもぐらない)
  const bendAmp = (dims.turnBend || 0) * ROOT_BEND_ANGLE * Math.pow(Math.sin(p * Math.PI), 1.5);

  const evalTheta = s => {
    const t0 = slopeMid + amp * (1 - 2 * s);
    const t1 = (Math.PI - slopeMid) - amp * (1 - 2 * s);
    const curlWave = Math.sin(p * Math.PI) * 0.30 * (2 * s - 1);
    const rest = 1 - Math.min(1, s / ROOT_BEND_LENGTH);
    return t0 * (1 - p) + t1 * p + curlWave - bendAmp * rest * rest;
  };

  pts[0] = { x, y, theta: evalTheta(0) };
  for (let i = 0; i < segX; i++) {
    const sMid = (i + 0.5) / segX;
    const thetaMid = evalTheta(sMid);
    x += Math.cos(thetaMid) * ds;
    y += Math.sin(thetaMid) * ds;
    pts[i + 1] = { x, y, theta: evalTheta((i + 1) / segX) };
  }
  return pts;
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
  const f = clamped * (pts.length - 1);
  const i0 = Math.min(pts.length - 1, Math.floor(f));
  const i1 = Math.min(pts.length - 1, i0 + 1);
  const frac = f - i0;
  return {
    x: pts[i0].x * (1 - frac) + pts[i1].x * frac,
    y: pts[i0].y * (1 - frac) + pts[i1].y * frac,
    theta: pts[i0].theta * (1 - frac) + pts[i1].theta * frac
  };
}
