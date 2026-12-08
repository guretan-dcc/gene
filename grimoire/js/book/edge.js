// ページの束の外側の端の位置と、見出しタブの配置
import { stackEdgePoint } from './stack.js';

export const TAB_SIZE = { w: 0.2, h: 0.02, d: 0.24 };
export const TAB_COLORS = ['#c9974c', '#b85a52', '#52879e', '#5a8f6f', '#7b5b94', '#8c6142'];

// 見出しタブを付ける見開き番号。section の指定がなければ等間隔にする
export function getTabSpreads(spreads) {
  const marked = spreads.map((s, i) => (s.section ? i : -1)).filter(i => i >= 0);
  if (marked.length) return marked;
  const count = Math.min(4, spreads.length);
  return Array.from({ length: count }, (_, i) => Math.floor(i * spreads.length / count));
}

// 読み終えた見出しは左の束、これからの見出しは右の束の、そのページの高さに付く。
// stack は getStackThicknesses の結果(束の厚み leftT / rightT と、束が見開き何枚ぶんかの leftCount / rightCount、左右の境目 sideCount)。
// 束の厚みと枚数をそのまま使うので、めくっている最中も、タブは実際の束の端に付く
export function getTabPlacement(dims, open, tabIndex, tabSpreads, spreadCount, stack) {
  const target = tabSpreads[tabIndex];
  const left = target <= stack.sideCount + 0.5;
  const v = left
    ? (target + 0.5) / (stack.leftCount + 0.5)
    : 1 - (target - stack.rightCount) / (spreadCount - stack.rightCount);
  const edge = stackEdgePoint(dims, open, left ? stack.leftT : stack.rightT, Math.max(0.08, Math.min(0.96, v)));
  const n = tabSpreads.length;
  return {
    left,
    // 根元の 0.04 は束の中に差し込む
    x: (left ? -1 : 1) * (edge.x + TAB_SIZE.w / 2 - 0.04),
    y: Math.max(TAB_SIZE.h / 2, edge.y),
    z: dims.pageH * (n > 1 ? -0.34 + tabIndex * 0.68 / (n - 1) : 0)
  };
}
