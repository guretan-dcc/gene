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
 * - 紙の根元は背表紙の面に並ぶ。閉じていると表紙に垂直で、開くと表紙の面に沿って綴じ目の側へ回る
 * - 一番上の紙の根元は、左右とも綴じ目の同じ点に来る(左右の束の厚みの和が背表紙の幅なので隙間ができない)
 * - 上の紙ほど根元が綴じ目に近いので、小口は上ほど内側に斜めになる
 */
export function stackPoint(dims, dir, open, stackT, curve, u, v) {
  const fold = (1 - open) * Math.PI * 0.5;
  const sinF = Math.sin(fold);
  const cosF = Math.cos(fold);
  // 紙が曲線に近づく割合。小口の高さが開き具合によらず束の厚みと同じになるように、折れ角の sin で決める
  const bend = 1 - sinF;
  const pt = evalCurveAt(curve, u);
  const flatX = u * dims.pageW;
  // 開いたとき一番上の紙が綴じ目で持ち上がる高さ(背表紙の面に垂直な向き)
  const seam = bend * dims.seamY * v;
  const bodyX = flatX + bend * v * (pt.x - flatX);
  const bodyY = bend * v * (pt.y - dims.seamY);
  return {
    x: dir * (-v * stackT * cosF + seam * sinF + bodyX),
    y: v * stackT * sinF + seam * cosF + bodyY
  };
}

// 綴じ目(左右の束の一番上の紙が出会う点)の、背表紙の面からの高さ
export function seamHeight(dims, open) {
  return dims.seamY * Math.sin(open * Math.PI * 0.5);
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
