// 本の寸法と左右の厚み
import { STACK_MIN_FRAC } from '../config.js';
import { stackProfile } from './stack.js';
import { state } from '../state.js';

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
  // 左右の束の厚みは、最初の見開きで minT、最後の見開きで maxT(左右の和は常に t)。
  // 厚みの変化の幅 thicknessRange が 1 なら STACK_MIN_FRAC 〜 (1 - STACK_MIN_FRAC)、小さいほど t/2 に近づき、
  // 0 なら常に左右同じ。めくるたびに厚みが加わる量(と綴じ目のずれ)は、この幅を見開きの数で割ったもの
  const range = Math.max(0, Math.min(1, Number.isFinite(state.thicknessRange) ? state.thicknessRange : 0.3));
  const minFrac = 0.5 - (0.5 - STACK_MIN_FRAC) * range;
  const minT = t * minFrac;
  const maxT = t * (1 - minFrac);
  // 綴じ目の盛り上がりの高さ。厚みの変化の幅には依らない(本の中心の高さが変わらない)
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
  return { w, h, t, halfT, minT, maxT, seamY, coverThick, spineFullW, gutter, closedPageW, pageW, pageH, fan, edgeSlant, restFold, hollowLength, hollowAngle };
}

/**
 * Computes normalized thickness ratio (0 = first spread, 1 = last spread)
 * and exact left/right stack thicknesses.
 */
export function getStackThicknesses(dims) {
  const maxIdx = Math.max(1, state.spreads.length - 1);
  const ratio = Math.max(0, Math.min(1, state.spreadVisual / maxIdx));
  const leftT = dims.minT + (dims.maxT - dims.minT) * ratio;
  const rightT = dims.t - leftT;
  return { ratio, leftT, rightT, seamY: dims.seamY };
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
