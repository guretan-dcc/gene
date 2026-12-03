// 紙の束の形。開き具合と束の厚みから、束の中の点の位置を決める
import { sampleOpenPageCurve, evalCurveAt } from './curves.js';

export const STACK_SEGMENTS = 10;

/**
 * 表紙の座標系(綴じ目側の角が原点、紙は dir の向きに伸びる。左が -1、右が +1)での束の中の1点。
 *   u: 紙の根元(0)〜小口(1)   v: 束の一番下(0)〜一番上(1)
 *   open: 開き具合(0 閉じる 〜 1 開く)   stackT: 束の厚み
 *   curve: sampleOpenPageCurve の結果
 *
 * - 紙の長さは開いても閉じても同じで、伸びない
 * - 一番上の紙の根元は背表紙の面に沿って動く。閉じていると表紙に垂直で(束の厚み)、
 *   開くにつれて弧を描いて綴じ目へ寄る。左右で同じ点に来るので、どの開き具合でも隙間ができない
 * - 一番下の紙の根元は表紙の面の上を滑る(表紙から浮かない)
 * - dims.fan で、開いたときの根元の寄せ方を決める。0 は背表紙の面に並ぶだけ(小口が斜めになり、
 *   一番下の紙は閉じたときと同じ余白)、1 は全部の紙が綴じ目の1点から扇のように出る(小口は垂直で、全体が中央寄り)
 */
export function stackPoint(dims, dir, open, stackT, curve, u, v) {
  const fold = (1 - open) * Math.PI * 0.5;
  const sinF = Math.sin(fold);
  const cosF = Math.cos(fold);
  // 開いた状態に近づく割合。小口の高さが束の厚みから大きくずれないように、折れ角の sin で決める
  const bend = 1 - sinF;
  const pt = evalCurveAt(curve, u);
  // 一番上の紙の根元(背表紙の面に沿った、綴じ目の角からの距離)と、一番下の紙の根元(表紙の面に沿った距離)
  const sTop = topBase(dims, open, stackT);
  const slide = bend * dims.fan * dims.gutter;
  const flatX = u * dims.pageW;
  // 開いたとき一番上の紙が綴じ目で持ち上がる高さ(背表紙の面に垂直な向き)
  const seam = bend * dims.seamY * v;
  const bodyX = flatX + bend * v * (pt.x - flatX);
  const bodyY = bend * v * (pt.y - dims.seamY);
  return {
    x: dir * (-((1 - v) * slide + v * sTop * cosF) + seam * sinF + bodyX),
    y: v * sTop * sinF + seam * cosF + bodyY
  };
}

// 一番上の紙の根元の、背表紙の面に沿った距離。左右の束の厚みの和が背表紙の幅なので、左右の和は常に背表紙の幅になる
function topBase(dims, open, stackT) {
  const bend = 1 - Math.sin((1 - open) * Math.PI * 0.5);
  return (1 - bend * dims.fan) * stackT + bend * dims.fan * dims.gutter;
}

// 綴じ目(左右の束の一番上の紙が出会う点)の、背表紙の面に沿った位置(本の中心が 0)と高さ
export function valleyPoint(dims, open, leftT) {
  const bend = 1 - Math.sin((1 - open) * Math.PI * 0.5);
  return { x: -dims.gutter + topBase(dims, open, leftT), y: bend * dims.seamY };
}

// 小口の点(外側を正とした距離と高さ)
export function stackEdgePoint(dims, open, stackT, v) {
  const curve = sampleOpenPageCurve(STACK_SEGMENTS, stackT, dims);
  return stackPoint(dims, 1, open, stackT, curve, 1, v);
}

/**
 * 束のメッシュ(geometry.userData.stack に u, v, 元の z を持つもの)の頂点を、今の形に更新する。
 */
export function applyStackShape(geo, dims, dir, open, stackT) {
  const { u, v, z, lift } = geo.userData.stack;
  const curve = sampleOpenPageCurve(STACK_SEGMENTS, stackT, dims);
  const pos = geo.attributes.position;
  for (let i = 0; i < u.length; i++) {
    const p = stackPoint(dims, dir, open, stackT, curve, u[i], v[i]);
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
    const curve = sampleOpenPageCurve(STACK_SEGMENTS, stackT, dims);
    const arr = new Float32Array(u.length * 3);
    for (let i = 0; i < u.length; i++) {
      const p = stackPoint(dims, dir, open, stackT, curve, u[i], v[i]);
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
