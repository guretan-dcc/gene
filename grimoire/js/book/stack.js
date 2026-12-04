// 紙の束の形。開き具合と束の厚みから、束の中の点の位置を決める
import { PAGE_ARCH_AMP } from '../config.js';
import { solveArchSlope } from './arch.js';

export const STACK_SEGMENTS = 10;

/**
 * 開き具合 open と束の厚み stackT での、束の形(表紙の座標系。綴じ目側の角が原点、紙は外側へ伸びる)。
 *
 * - 小口(端の面)は、閉じていると表紙に垂直。開くにつれて、大きさを変えずに(厚みの長さのまま、
 *   板のように)上が綴じ目の側へ傾いていく。傾きは開き切ったときに dims.edgeSlant(垂直から何ラジアンか)
 * - 紙の長さは開いても閉じても pageW のまま。伸びない(開くと、小口は表紙の端から綴じ目の側へ入る)
 * - 一番上の紙の根元(綴じ目)は背表紙の面に沿って動く。閉じていると表紙に垂直で(束の厚み)、
 *   開くにつれて弧を描いて綴じ目へ寄る。左右で同じ点に来るので、どの開き具合でも隙間ができない
 * - 一番下の紙は表紙の上に載ったまま、根元は表紙の角(背表紙の面の端)にある。浮かない
 * - dims.fan で、開いたときの綴じ目の位置を決める。0 は束の厚みなり(厚い側が内側に入る)、1 は中央
 *
 * 一番上の紙は、長さ pageW の曲線を根元から積分して作る。根元の向きは、小口の上端がちょうど
 * 小口の高さに来るように決める。だから紙の長さは必ず pageW になる。
 */
export function stackProfile(dims, open, stackT) {
  const fold = (1 - open) * Math.PI * 0.5;
  const sinF = Math.sin(fold);
  const cosF = Math.cos(fold);
  // 開いた状態に近づく割合
  const bend = 1 - sinF;

  // 一番上の紙の根元(綴じ目): 背表紙の面に沿った位置を表紙の座標に直したもの。seam は綴じ目で持ち上がる高さ
  const sTop = topBase(dims, open, stackT);
  const seam = bend * dims.seamY;
  const baseX = -sTop * cosF + seam * sinF;
  const baseY = sTop * sinF + seam * cosF;

  // 紙の向き: 根元の向き th0 に、弧(中ほどが盛り上がる)を重ねる
  const n = STACK_SEGMENTS;
  const ds = dims.pageW / n;
  const amp = PAGE_ARCH_AMP * bend;
  // 小口の傾き alpha のとき、小口の上端の高さは stackT·cos(alpha)。th0 はそこに合わせる
  const build = alpha => {
    const th0 = solveArchSlope(dims.pageW, stackT * Math.cos(alpha) - baseY, amp, n);
    const pts = new Array(n + 1);
    let x = baseX;
    let y = baseY;
    pts[0] = { x, y };
    for (let i = 0; i < n; i++) {
      const th = th0 + amp * (1 - 2 * (i + 0.5) / n);
      x += Math.cos(th) * ds;
      y += Math.sin(th) * ds;
      pts[i + 1] = { x, y };
    }
    return { th0, pts };
  };
  let alpha = dims.edgeSlant * bend;
  let r = build(alpha);
  // 一番下の紙(小口の下端 = 上端 + 傾きの分だけ外側)も pageW を超えないように、傾きが大きすぎるときは減らす
  for (let k = 0; k < 6; k++) {
    const room = dims.pageW - r.pts[n].x;
    if (stackT * Math.sin(alpha) <= room + 1e-9) break;
    alpha = Math.asin(Math.max(0, Math.min(1, room / stackT)));
    r = build(alpha);
  }
  return {
    pts: r.pts,
    th0: r.th0,
    alpha,
    stackT,
    endX: r.pts[n].x + stackT * Math.sin(alpha)
  };
}

/**
 * 表紙の座標系での束の中の1点。紙は dir の向きに伸びる(左が -1、右が +1)。
 *   u: 紙の根元(0)〜小口(1)   v: 束の一番下(0)〜一番上(1)
 */
export function stackPoint(profile, dir, u, v) {
  const n = profile.pts.length - 1;
  const f = Math.max(0, Math.min(1, u)) * n;
  const i0 = Math.min(n - 1, Math.floor(f));
  const k = f - i0;
  const a = profile.pts[i0];
  const b = profile.pts[i0 + 1];
  const topX = a.x + (b.x - a.x) * k;
  const topY = a.y + (b.y - a.y) * k;
  // 一番下の紙は表紙の上に平らに載り、小口の下端は上端より傾きの分だけ外側に来る。間の紙は上下の紙の間を等分する
  const bottomX = u * profile.endX;
  return {
    x: dir * ((1 - v) * bottomX + v * topX),
    y: v * topY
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
