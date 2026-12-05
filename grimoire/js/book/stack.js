// 紙の束の形。開き具合と束の厚みから、束の中の点の位置を決める
import { PAGE_ARCH_AMP } from '../config.js';
import { solveArchSlope } from './arch.js';

export const STACK_SEGMENTS = 10;

// 小口の位置を決めるときに調べる束の厚みの数(minT〜maxT を等分する。中央の厚み halfT を含む)
const THICKNESS_SAMPLES = 8;

// 同じ入力で何度も呼ばれるので、結果を覚えておく(めくり中は、束の厚みだけが毎フレーム変わる)
const memoized = new Map();
function memo(key, make) {
  let value = memoized.get(key);
  if (value === undefined) {
    if (memoized.size > 600) memoized.clear();
    value = make();
    memoized.set(key, value);
  }
  return value;
}

// 束の形に効く寸法をまとめた文字列(覚えておく結果の見分けに使う)
function dimsKey(dims) {
  return [dims.pageW, dims.minT, dims.maxT, dims.gutter, dims.seamY, dims.fan, dims.edgeSlant].join('|');
}

function foldInfo(open) {
  const fold = (1 - open) * Math.PI * 0.5;
  const sinF = Math.sin(fold);
  // bend: 紙の反りと綴じ目の盛り上がりの進み具合(閉じていると 0、開き切ると 1)
  return { sinF, cosF: Math.cos(fold), bend: 1 - sinF };
}

// 小口の傾き。閉じていると 0 で、開き切ったところで dims.edgeSlant になる。
// cosF で増やすので、開き切る間際には増え方がほぼ 0 になり、小口が開き切る直前に外へ戻らない
function foreEdgeSlant(dims, open) {
  return dims.edgeSlant * foldInfo(open).cosF;
}

// 一番上の紙の根元の、背表紙の面に沿った距離。左右の束の厚みの和が背表紙の幅なので、左右の和は常に背表紙の幅になる
// dims.fan で、開き切ったときの綴じ目の位置が決まる。0 は束の厚みなり(厚い側が内側に入り、綴じ目は薄い側へずれる)、1 は常に中央
// 綴じ目のずれは cosF(背表紙の面の向きの横方向の成分)で進める。開く途中で薄い側の紙が長くなったりしない
function topBase(dims, open, stackT) {
  const { cosF } = foldInfo(open);
  return (1 - cosF * dims.fan) * stackT + cosF * dims.fan * dims.gutter;
}

// 一番上の紙の根元(綴じ目)を表紙の座標に直したもの。seam は綴じ目で持ち上がる高さ
function sheetBase(dims, open, stackT) {
  const { sinF, cosF, bend } = foldInfo(open);
  const sTop = topBase(dims, open, stackT);
  const seam = bend * dims.seamY;
  return { x: -sTop * cosF + seam * sinF, y: sTop * sinF + seam * cosF };
}

/**
 * 長さ length の紙を、根元から積分して作る。向きは根元で th0 + amp、端で th0 - amp(中ほどが盛り上がる弧)。
 * th0 は、端の高さがちょうど endY になるように決める。だから紙の長さは必ず length になる。
 */
function buildSheet(length, base, endY, amp) {
  const n = STACK_SEGMENTS;
  const ds = length / n;
  const th0 = solveArchSlope(length, endY - base.y, amp, n);
  const pts = new Array(n + 1);
  let x = base.x;
  let y = base.y;
  pts[0] = { x, y };
  for (let i = 0; i < n; i++) {
    const th = th0 + amp * (1 - 2 * (i + 0.5) / n);
    x += Math.cos(th) * ds;
    y += Math.sin(th) * ds;
    pts[i + 1] = { x, y };
  }
  return { th0, pts };
}

// 紙が pageW いっぱいに伸びたときの、小口の下端の位置(束の厚み stackT のとき)
function fullReach(dims, open, stackT) {
  const { bend } = foldInfo(open);
  const alpha = foreEdgeSlant(dims, open);
  const sheet = buildSheet(dims.pageW, sheetBase(dims, open, stackT), stackT * Math.cos(alpha), PAGE_ARCH_AMP * bend);
  return sheet.pts[STACK_SEGMENTS].x + stackT * Math.sin(alpha);
}

/**
 * 小口(一番下の紙の端)の位置。表紙の座標で、綴じ目側の角からの距離。
 * 開き具合だけで決まり、束の厚み(ページ数)には依らない。つまり、めくっても小口は動かない。
 * 綴じ目が厚い側へ寄るほど紙の根元が奥に入るので、どの厚みでも pageW を超えずに届く位置のうち、
 * 一番手前(厚い束の紙が pageW ちょうどで届く位置)に決める。
 */
export function foreEdgeX(dims, open) {
  return memo(`x|${dimsKey(dims)}|${open}`, () => {
    let x = dims.pageW;
    for (let i = 0; i <= THICKNESS_SAMPLES; i++) {
      const stackT = dims.minT + (dims.maxT - dims.minT) * i / THICKNESS_SAMPLES;
      x = Math.min(x, fullReach(dims, open, stackT));
    }
    return x;
  });
}

/**
 * 開き具合 open と束の厚み stackT での、束の形(表紙の座標系。綴じ目側の角が原点、紙は外側へ伸びる)。
 *
 * - 小口(端の面)は、閉じていると表紙に垂直。開くにつれて、大きさを変えずに(厚みの長さのまま、
 *   板のように)上が綴じ目の側へ傾いていく。傾きは開き切ったときに dims.edgeSlant(垂直から何ラジアンか)
 * - 小口の位置は、束の厚み(ページ数)によらず、開き具合だけで決まる(foreEdgeX)。めくっても動かない
 * - 紙の長さは、開いても閉じても pageW を超えない。綴じ目が薄い側へずれると、薄い束は紙の根元が
 *   小口に近づくので、小口の位置を変えない代わりに、その分だけ紙が短くなる
 * - 一番上の紙の根元(綴じ目)は背表紙の面に沿って動く。閉じていると表紙に垂直で(束の厚み)、
 *   開くにつれて弧を描いて綴じ目へ寄る。左右で同じ点に来るので、どの開き具合でも隙間ができない
 * - 一番下の紙は表紙の上に載ったまま、根元は表紙の角(背表紙の面の端)にある。浮かない
 * - dims.fan で、開いたときの綴じ目の位置を決める。0 は束の厚みなり(薄い側へずれる)、1 は常に中央
 *
 * 一番上の紙は、根元から長さ length の曲線を積分して作る。根元の向きは、小口の上端がちょうど
 * 小口の高さに来るように決め、length は端がちょうど小口の面の上端に届く長さにする。
 * 戻り値の length は一番上の紙の長さ、endX は小口の位置(下端)。
 */
export function stackProfile(dims, open, stackT) {
  return memo(`p|${dimsKey(dims)}|${open}|${stackT}`, () => makeProfile(dims, open, stackT));
}

function makeProfile(dims, open, stackT) {
  const n = STACK_SEGMENTS;
  const { bend } = foldInfo(open);
  const alpha = foreEdgeSlant(dims, open);
  const amp = PAGE_ARCH_AMP * bend;
  const base = sheetBase(dims, open, stackT);
  // 小口の面は、厚みの長さのまま alpha だけ傾く。下端が小口の位置で、上端はそこから内側へ
  const edgeX = foreEdgeX(dims, open);
  const topX = edgeX - stackT * Math.sin(alpha);
  const endY = stackT * Math.cos(alpha);

  const reach = length => buildSheet(length, base, endY, amp).pts[n].x;
  let length = dims.pageW;
  if (reach(length) > topX + 1e-9) {
    // 端が topX にちょうど届く長さを、二分法で求める。まっすぐなときが一番短い
    let hi = dims.pageW;
    let lo = Math.min(hi, Math.hypot(topX - base.x, endY - base.y));
    for (let k = 0; k < 32; k++) {
      const mid = (lo + hi) * 0.5;
      if (reach(mid) < topX) lo = mid; else hi = mid;
    }
    length = (lo + hi) * 0.5;
  }
  const sheet = buildSheet(length, base, endY, amp);
  return { pts: sheet.pts, th0: sheet.th0, alpha, stackT, length, endX: edgeX };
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

// 綴じ目(左右の束の一番上の紙が出会う点)の、背表紙の面に沿った位置(本の中心が 0)と高さ
export function valleyPoint(dims, open, leftT) {
  const { bend } = foldInfo(open);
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
