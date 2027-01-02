// ページの束の外側の端の位置と、見出しタブの配置
import { stackEdgePoint } from './stack.js';

export const TAB_SIZE = { w: 0.2, h: 0.02, d: 0.24 };
// タブの根元は、紙の端からこれだけ内側へ差し込む
export const TAB_INSET = 0.04;
export const TAB_COLORS = ['#c9974c', '#b85a52', '#52879e', '#5a8f6f', '#7b5b94', '#8c6142'];

// 見出しタブを付ける見開き番号。section の指定がなければ等間隔にする
export function getTabSpreads(spreads) {
  const marked = spreads.map((s, i) => (s.section ? i : -1)).filter(i => i >= 0);
  if (marked.length) return marked;
  const count = Math.min(4, spreads.length);
  return Array.from({ length: count }, (_, i) => Math.floor(i * spreads.length / count));
}

// 紙 base(見開き base と base + 1 の間の紙)をめくっているとき、その紙に付いているタブの番号(なければ -1)。
// 見出しタブは、その見開きの左のページになる紙(見開き target - 1 と target の間の紙)の小口に付く
export function getTurningTab(tabSpreads, base) {
  return tabSpreads.indexOf(base + 1);
}

// タブが付いている紙の、束の底から数えた高さと、その束の紙の枚数の比(0 底 〜 1 一番上)。
// 束は紙の枚数で数える。底に dims.baseLeaves 枚があり、その上に、見開き番号の順に紙が重なる。
// 左の束は、一番下が底の紙で、上へ 紙0、紙1 … の順。右の束は、一番下が最後の紙で、上へ番号の小さい順(一番上が次にめくる紙)。
// 紙が増えても減っても、その紙の高さ(下から何枚目か)は変わらない。だから、比に束の厚みをかけた高さは、めくっても動かない。
// 紙の厚みが 0 のときは、束に紙の枚数がないので、めくっても動かない高さにする
function tabHeightRatio(dims, target, left, flips, stack) {
  if (!(dims.pageThick > 0)) {
    const ratio = left ? (target - 0.5) / flips : (flips - target + 0.5) / flips;
    return Math.max(0, Math.min(1, ratio));
  }
  const base = dims.baseLeaves;
  const pages = left ? base + stack.leftCount : base + flips - stack.rightCount;
  const height = left ? base + target - 0.5 : base + flips - target + 0.5;
  return Math.max(0, Math.min(1, height / Math.max(1e-6, pages)));
}

// 読み終えた見出しは左の束、これからの見出しは右の束の、その紙の高さに付く。
// stack は getStackThicknesses の結果(束の厚み leftT / rightT と、束が見開き何枚ぶんかの leftCount / rightCount、左右の境目 sideCount)。
// 束の厚みと枚数をそのまま使うので、めくっている最中も、タブは実際の束の端に付く。
// (空中にあるめくる紙のタブは、ここでは決めない。紙といっしょに動かす: book/tab-ride.js)
export function getTabPlacement(dims, open, tabIndex, tabSpreads, spreadCount, stack) {
  const target = tabSpreads[tabIndex];
  const left = target <= stack.sideCount + 0.5;
  const flips = Math.max(1, spreadCount - 1);
  // 束の形は厚みでわずかに変わるので、いちばん厚い束の、同じ高さの所に置く(こうすると、めくってもタブは動かない)
  const height = (left ? stack.leftT : stack.rightT) * tabHeightRatio(dims, target, left, flips, stack);
  const edge = stackEdgePoint(dims, open, dims.maxT, height / dims.maxT);
  const n = tabSpreads.length;
  return {
    left,
    x: (left ? -1 : 1) * (edge.x + TAB_SIZE.w / 2 - TAB_INSET),
    y: Math.max(TAB_SIZE.h / 2, edge.y),
    z: dims.pageH * (n > 1 ? -0.34 + tabIndex * 0.68 / (n - 1) : 0)
  };
}
