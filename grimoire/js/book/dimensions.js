// 本の寸法と左右の厚み
import { STACK_MIN_FRAC, PAGE_ARCH_AMP } from '../config.js';
import { solveArchSlope } from './arch.js';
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
  const minT = t * STACK_MIN_FRAC;
  const maxT = t * (1 - STACK_MIN_FRAC);
  const seamY = minT * 0.78;
  const coverThick = 0.085;
  const spineFullW = t + coverThick * 2;
  // 背表紙の面(綴じ目の中心)から、表紙の内側の縁までの距離。背表紙と一緒に回るので、開閉で変わらない
  const gutter = halfT;
  // ページの長さ(根元から小口まで)。開いても閉じても変わらない。閉じたときの余白は天地(h - pageH)の片側と同じ
  const pageW = w - 0.09;
  const closedPageW = pageW;
  const pageH = h - 0.18;
  const fan = Math.max(0, Math.min(1, Number.isFinite(state.pageFan) ? state.pageFan : 0.5));
  return { w, h, t, halfT, minT, maxT, seamY, coverThick, spineFullW, gutter, closedPageW, pageW, pageH, fan };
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

// 開いたとき、束の厚み stackT の一番上の紙の根元の向き(小口の上端が束の厚みの高さに来る向き)
export function getStackSlope(stackT, dims) {
  return solveArchSlope(dims.pageW, stackT - dims.seamY, PAGE_ARCH_AMP);
}
