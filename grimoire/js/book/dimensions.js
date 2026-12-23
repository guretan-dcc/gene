// 本の寸法と左右の厚み
import { STACK_MIN_FRAC } from '../config.js';
import { stackProfile } from './stack.js';
import { state } from '../state.js';

// 1枚めくるときの、左右の束の厚みの変わり方(p は 0 = 紙が右の束に載っている 〜 1 = 左の束に載っている)。
//   0(紙が右の束から離れた瞬間)  右の束は、すぐに紙1枚ぶん薄くなる(少しずつ薄くはしない)。
//   1(紙が左の束に降りた瞬間)    左の束は、そのときに紙1枚ぶん厚くなる(降りる間は少しずつ厚くしない)。
//                              逆向きにめくるときは、同じ瞬間に、左の束が薄くなり、右の束が厚くなる。
//   その間(0 < p < 1)             左右の束の厚みは動かない(紙1枚ぶんが空中にある)
//   めくる紙の姿勢(位置・傾き・長さ)だけは、紙が離れる間(0 〜 TURN_LIFT_END)と降りる間(TURN_LAND_START 〜 1)に、
//   束の厚みとは別に、なめらかに切り替える(leafLeftT / leafRightT)
//   めくる紙の根元は、空中(TURN_ROOT_OPEN 〜 1 - TURN_ROOT_OPEN)では紙そのものの根元にして、束に載る 0 と 1 に近づくほど、
//   束の一番上の紙1枚ぶんの位置(leafLayer)へ寄せる(点まで細って、束の中へもぐって見えないように)。混ぜる割合が rootWeight。
//   ちょうど 0 と 1 では、静止しているときと同じく、綴じ目は1点
export const TURN_LIFT_END = 0.22;
export const TURN_LAND_START = 0.78;
export const TURN_ROOT_OPEN = 0.22;

export function smooth01(from, to, x) {
  const k = Math.max(0, Math.min(1, (x - from) / (to - from)));
  return k * k * (3 - 2 * k);
}

export function getBookDims() {
  let w = 2.05;
  let h = 2.75;
  if (state.proportion === 'tall') {
    w = 1.85;
    h = 3.05;
  } else if (state.proportion === 'square') {
    w = 2.35;
    h = 2.40;
  } else if (state.proportion === 'wide') {
    w = 2.55;
    h = 2.10;
  }
  const t = state.thickness;
  const halfT = t * 0.5;
  // 左右の束は、紙の枚数で数える。最初の見開きでは左の束に base 枚、右の束に base + (めくれる回数) 枚あり、
  // 1回めくるごとに紙1枚が右の束から左の束へ移る。束の厚みは常に「紙1枚の厚み × 枚数」で、左右の和は常に t(本の厚み)。
  // 最後の見開きでは、左右の枚数がちょうど入れ替わる(本全体は flips + 2 * base 枚)。
  // state.pageThick は紙1枚の厚みの目安で、t がちょうど整数枚になる厚みに丸める(0 なら、ごく薄い紙で左右は常に同じ厚み)。
  // どちらかの束が薄くなりすぎないよう、一番薄い束も STACK_MIN_FRAC · t 以上になる枚数までにする
  const flips = Math.max(1, state.spreads.length - 1);
  const wantThick = Number.isFinite(state.pageThick) ? Math.max(0, state.pageThick) : 0.03;
  let pageThick = 0;
  let baseLeaves = 0;
  if (wantThick > 1e-6) {
    const fewest = Math.ceil(STACK_MIN_FRAC * flips / (1 - 2 * STACK_MIN_FRAC) - 1e-9);
    baseLeaves = Math.max(fewest, Math.round((t / wantThick - flips) / 2));
    pageThick = t / (flips + 2 * baseLeaves);
  }
  const minT = halfT - pageThick * flips * 0.5;
  const maxT = halfT + pageThick * flips * 0.5;
  // 綴じ目の盛り上がりの高さ。ページの厚みには依らない(本の中心の高さが変わらない)
  const seamY = t * STACK_MIN_FRAC * 0.78;
  const coverThick = 0.085;
  const spineFullW = t + coverThick * 2;
  // 背表紙の面(綴じ目の中心)から、表紙の内側の縁までの距離。背表紙と一緒に回るので、開閉で変わらない
  const gutter = halfT;
  // ページの長さ(根元から小口まで)。開いても閉じても変わらない。閉じたときの余白は天地(h - pageH)の片側と同じ
  const pageW = w - 0.09;
  const closedPageW = pageW;
  const pageH = h - 0.18;
  const fan = Math.max(0, Math.min(1, Number.isFinite(state.pageFan) ? state.pageFan : 0.5));
  // 開き切ったときの小口の傾き(垂直から何ラジアンか)。閉じているときは垂直で、開くにつれてここまで傾く
  const slantDeg = Math.max(0, Math.min(45, Number.isFinite(state.edgeSlant) ? state.edgeSlant : 12));
  const edgeSlant = slantDeg * Math.PI / 180;
  // 開き切ったときに残る、表紙どうしの傾き(度。0 は完全に平らに開く)。背表紙の面から見ると、左右の表紙が半分ずつ持ち上がる
  const tiltDeg = Math.max(0, Math.min(40, Number.isFinite(state.openTilt) ? state.openTilt : 12));
  const restFold = tiltDeg * 0.5 * Math.PI / 180;
  // 底面の綴じ目側にできる弧(空洞)の長さと立ち上がりの角度。どちらも 0 なら弧は付かない
  const hollowLength = Math.max(0, Math.min(0.9, Number.isFinite(state.hollowLength) ? state.hollowLength : 0.65));
  const hollowAngle = Math.max(0, Math.min(1.5, Number.isFinite(state.hollowAngle) ? state.hollowAngle : 0.65));
  // めくる紙の根元のしなり(0 は板のまま回る 〜 1 は根元が束の面に沿って寝てから立ち上がる。形は book/curves.js)
  const turnBend = Math.max(0, Math.min(1, Number.isFinite(state.turnBend) ? state.turnBend : 0.6));
  const pageCount = pageThick > 0 ? flips + 2 * baseLeaves : 0;
  return { w, h, t, halfT, minT, maxT, seamY, coverThick, spineFullW, gutter, closedPageW, pageW, pageH, fan, edgeSlant, restFold, hollowLength, hollowAngle, turnBend, pageThick, baseLeaves, pageCount };
}

/**
 * 左右の束の厚み。
 * めくっていないときは、見開き spreadVisual での厚み。左が「最初の厚み + 紙1枚 × 見開き番号」で、右は t からそれを引いた厚み。
 * 1枚めくっている最中(turn = { base, p }。base は めくる紙の下の小さいほうの見開き番号、p は 0 右 〜 1 左)は、
 * 紙が離れた瞬間に右の束が、降りた瞬間に左の束が、紙1枚ぶんだけ変わる(逆向きなら反対)。
 * 空中にある間は左右の和が t より紙1枚ぶん少なく、根元の間にあくすき間は、谷に差し込まれた紙の根元(book/geometry.js)がふさぐ。
 *
 * 戻り値:
 *   ratio       最初の見開きを 0、最後の見開きを 1 とした、左の束の厚みの割合(書き出しのシェイプキーに使う)
 *   leftCount   左の束が、見開き何枚ぶんの紙でできているか(めくっている最中は、紙が降りた瞬間に1つ増える)
 *   rightCount  右の束の、同じ数え方(右の束は 見開き番号が rightCount 以降の紙。紙が離れた瞬間に1つ増える)
 *   leafLeftT / leafRightT  めくる紙の姿勢(位置・傾き・長さ)を決めるための左右の束の厚み。紙が降りる・離れる間になめらかに変わる(束の形には leftT / rightT を使う)
 *   sideCount   見出しタブを左右のどちらの束に付けるかの境目(その見開き番号以下は左)。めくっている最中は、紙が離れるまでは右、降りたあとは左
 *               (空中にある間のめくる紙のタブは、紙といっしょに動かす。book/tab-ride.js)
 *   turnBase    めくっている紙の番号(めくっていないときは null)
 */
export function getStackThicknesses(dims, turn = null) {
  const maxIdx = Math.max(1, state.spreads.length - 1);
  const h = dims.pageThick;
  let leftT;
  let rightT;
  let leafLeftT; // めくる紙の姿勢を決めるための左右の束の厚み(紙が降りる・離れる間になめらかに変わる。束の形には使わない)
  let leafRightT;
  let leftCount;
  let rightCount;
  let sideCount;
  let turnBase = null;
  let rootWeight = 0; // めくる紙の根元の混ぜ方(0: 束の一番上の1枚の位置(leafLayer) 〜 1: めくる紙そのものの根元)
  let leafLayer = null; // めくる紙を束の一番上の1枚とみなすときの、左右の束の厚み(紙を含む)。めくり 0% と 100% では null
  if (turn) {
    const base = Math.max(0, Math.min(maxIdx - 1, Math.round(turn.base)));
    const lift = smooth01(0, TURN_LIFT_END, turn.p);
    const land = smooth01(TURN_LAND_START, 1, turn.p);
    // 紙が右の束から離れた瞬間に、右の束は紙1枚ぶん薄くなり、紙が左の束に降りた瞬間に、左の束は紙1枚ぶん厚くなる
    // (めくる紙が束から外れる・束に加わるので、少しずつではなく一度に)
    const released = turn.p > 0 ? 1 : 0;
    const landed = turn.p >= 1 - 1e-9 ? 1 : 0;
    const leftBase = dims.minT + h * base;
    leftT = leftBase + h * landed;
    rightT = dims.t - leftBase - h * released;
    leafLeftT = leftBase + h * land;
    leafRightT = dims.t - leftBase - h * lift;
    leftCount = base + landed;
    rightCount = base + released;
    // めくる紙のタブは、紙が右の束に載っている間は右、左の束に降りたあとは左(空中では紙といっしょに動く)
    sideCount = base + landed;
    turnBase = base;
    rootWeight = smooth01(0, TURN_ROOT_OPEN, turn.p) * smooth01(0, TURN_ROOT_OPEN, 1 - turn.p);
    if (turn.p > 0 && !landed) {
      const onLeft = turn.p >= 0.5;
      const layerLeftT = onLeft ? leftBase + h : leftBase;
      leafLayer = { onLeft, leftT: layerLeftT, rightT: dims.t - layerLeftT };
    }
  } else {
    const visual = Math.max(0, Math.min(maxIdx, state.spreadVisual));
    leftT = dims.minT + (dims.maxT - dims.minT) * (visual / maxIdx);
    rightT = dims.t - leftT;
    leafLeftT = leftT;
    leafRightT = rightT;
    leftCount = state.spreadVisual;
    rightCount = state.spreadVisual;
    sideCount = state.spreadVisual;
  }
  const span = dims.maxT - dims.minT;
  const ratio = span > 1e-9 ? Math.max(0, Math.min(1, (leftT - dims.minT) / span)) : Math.max(0, Math.min(1, state.spreadVisual / maxIdx));
  return { ratio, leftT, rightT, leafLeftT, leafRightT, rootWeight, leafLayer, seamY: dims.seamY, leftCount, rightCount, sideCount, turnBase };
}

/**
 * めくる紙(グループ)の姿勢のうち、開き具合によらないもの: 回転(傾き)と拡大(長さ)。
 * 開き切ったとき、p=0 では右の束の一番上の紙の根元の傾き、p=1 では左の束の一番上の紙の根元の傾きに合わせ、
 * 紙の長さは左右の束の一番上の紙の長さに合わせる(形はそのまま拡縮するだけなので、どちらの端でも束の紙とぴったり重なる)。
 * 束の厚みは紙が離れた瞬間・降りた瞬間に一度に変わるが、紙の姿勢は、離れる間・降りる間になめらかに切り替える(leafLeftT / leafRightT)。
 * 紙の位置(谷)も同じ厚みで決める(animation/pose.js)。
 */
export function getLeafPose(dims, turn) {
  const p = Math.max(0, Math.min(1, turn.p));
  const { leafLeftT, leafRightT } = getStackThicknesses(dims, { base: turn.base, p });
  const slopeMid = getStackSlope(dims.halfT, dims);
  const slopeRight = getStackSlope(leafRightT, dims);
  const slopeLeft = getStackSlope(leafLeftT, dims);
  const lengthRight = getStackLength(leafRightT, dims);
  const lengthLeft = getStackLength(leafLeftT, dims);
  return {
    rotation: (slopeRight - slopeMid) * (1 - p) - (slopeLeft - slopeMid) * p,
    scale: ((1 - p) * lengthRight + p * lengthLeft) / dims.pageW
  };
}

// 開き切ったとき、束の厚み stackT の一番上の紙の根元の向き(束の形と同じ計算)。
// 表紙の座標での向きに、背表紙の面と表紙のなす角を足して、背表紙の座標(めくる紙と同じ座標)に直す
export function getStackSlope(stackT, dims) {
  return stackProfile(dims, 1, stackT).th0 + dims.restFold;
}

// 開き切ったとき、束の厚み stackT の一番上の紙の長さ(束の形と同じ計算)。
// 小口の位置を厚みによらず動かさないので、綴じ目がずれて根元が小口に近づく薄い側ほど短い(pageW 以下)
export function getStackLength(stackT, dims) {
  return stackProfile(dims, 1, stackT).length;
}
