// 紙の束の形。開き具合と束の厚みから、束の中の点の位置を決める
import { PAGE_ARCH_AMP } from '../config.js';
import { solveArchSlope } from './arch.js';

export const STACK_SEGMENTS = 10;

// 小口の位置を決めるときに調べる束の厚みの数(minT〜maxT を等分する。中央の厚み halfT を含む)
const THICKNESS_SAMPLES = 8;

// 一番下の紙(底面)の綴じ目側にできる、表紙との間の小さな弧(空洞)。
// 底面は綴じ目の角で、束の一番上の紙の根元の角度に dims.hollowAngle をかけた角度で立ち上がり、
// 小さな弧を描いて表紙に水平に着く。紙の角度に合わせるので、紙が寝ているほど浅く、閉じると無くなる。
// 弧が続く長さは、綴じ目から小口までの距離の dims.hollowLength 倍。
// 底面の長さが pageW を超えない・上の紙を突き抜けないよう、形を縦横同じ割合で縮める(fitHollow)
const HOLLOW_APEX_RATIO = 0.42; // 空洞が一番高くなる位置(空洞の長さに対する割合)
const HOLLOW_CLEARANCE = 0.6;  // 底面の高さは、その場所の束の高さのこの割合まで
const HOLLOW_MAX_ANGLE = 40 * Math.PI / 180; // 紙の根元の角度の上限(これを超える分は立ち上がりに使わない)
const NO_HOLLOW = Object.freeze({ slope: 0, apex: 0, end: 0 });
const BOTTOM_SAMPLES = 240;    // 底面の長さを測る折れ線の分割数
const CLEARANCE_SAMPLES = 120; // 底面が上の紙を突き抜けないか調べる分割数

// 空洞の高さ(表紙の座標)。x=0 で傾き slope のまま立ち上がり(放物線)、x=apex で一番高くなり(slope*apex/2)、
// そこからなめらかに下がって x=end で水平に表紙へ着く
function hollowHeight(x, hollow) {
  const { slope, apex, end } = hollow;
  if (x <= 0 || x >= end || apex <= 0) return 0;
  const peak = slope * apex * 0.5;
  if (x <= apex) {
    const k = 1 - x / apex;
    return peak * (1 - k * k);
  }
  return peak * 0.5 * (1 + Math.cos(Math.PI * (x - apex) / (end - apex)));
}

// 一番上の紙(折れ線 pts)の、根元(0)〜小口(1)の位置 u での点
function topAt(pts, u) {
  const n = pts.length - 1;
  const f = Math.max(0, Math.min(1, u)) * n;
  const i0 = Math.min(n - 1, Math.floor(f));
  const k = f - i0;
  const a = pts[i0];
  const b = pts[i0 + 1];
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

// 底面(根元から小口の位置 edgeX まで)の長さ
function bottomLength(edgeX, hollow) {
  let length = 0;
  let px = 0;
  let py = 0;
  for (let i = 1; i <= BOTTOM_SAMPLES; i++) {
    const x = (i / BOTTOM_SAMPLES) * edgeX;
    const y = hollowHeight(x, hollow);
    length += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  return length;
}

// 底面が、同じ位置の束の一番上の紙より十分に下にある(突き抜けない)
function underTop(pts, edgeX, hollow) {
  for (let i = 1; i <= CLEARANCE_SAMPLES; i++) {
    const u = i / CLEARANCE_SAMPLES;
    if (hollowHeight(u * edgeX, hollow) > HOLLOW_CLEARANCE * topAt(pts, u).y) return false;
  }
  return true;
}

// 立ち上がりの傾き slope を保ったまま、底面の長さが limit を超えず上の紙を突き抜けない中で、一番大きい空洞を返す。
// 縦横を同じ割合 size で縮めるので、小さくしても立ち上がりの角度は変わらない
function fitHollow(pts, edgeX, slope, apex, end, limit) {
  const make = size => ({ slope, apex: size * apex, end: size * end });
  const fits = hollow => bottomLength(edgeX, hollow) <= limit && underTop(pts, edgeX, hollow);
  if (slope <= 1e-6 || fits(make(1))) return make(1);
  let lo = 0;
  let hi = 1;
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) * 0.5;
    if (fits(make(mid))) lo = mid; else hi = mid;
  }
  return make(lo);
}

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
  return [
    dims.pageW, dims.minT, dims.maxT, dims.gutter, dims.seamY, dims.fan, dims.edgeSlant, dims.restFold,
    dims.hollowLength, dims.hollowAngle
  ].join('|');
}

/**
 * 開き具合 open(0 閉じる 〜 1 開き切る)のときの、背表紙の面と表紙のなす角(ラジアン)。
 * 閉じていると 90 度で、開き切っても dims.restFold だけ残る(完全に平らには開かない)。
 */
export function foldAngle(dims, open) {
  const rest = dims.restFold || 0;
  return rest + (1 - open) * (Math.PI * 0.5 - rest);
}

function foldInfo(dims, open) {
  const fold = foldAngle(dims, open);
  const sinF = Math.sin(fold);
  // bend: 紙の反りと綴じ目の盛り上がりの進み具合(閉じていると 0、平らに開くと 1)
  return { sinF, cosF: Math.cos(fold), bend: 1 - sinF };
}

// 紙の反りの大きさ(ラジアン)。開き具合に合わせて 0 から増える
export function archAmp(dims, open) {
  return PAGE_ARCH_AMP * foldInfo(dims, open).bend;
}

// 小口の傾き。閉じていると 0 で、開き切ったところで dims.edgeSlant になる。
// cosF で増やすので、開き切る間際には増え方がほぼ 0 になり、小口が開き切る直前に外へ戻らない
function foreEdgeSlant(dims, open) {
  return dims.edgeSlant * foldInfo(dims, open).cosF;
}

// 一番上の紙の根元の、背表紙の面に沿った距離。左右の束の厚みの和が背表紙の幅なので、左右の和は常に背表紙の幅になる
// dims.fan で、開き切ったときの綴じ目の位置が決まる。0 は束の厚みなり(厚い側が内側に入り、綴じ目は薄い側へずれる)、1 は常に中央
// 綴じ目のずれは cosF(背表紙の面の向きの横方向の成分)で進める。開く途中で薄い側の紙が長くなったりしない
function topBase(dims, open, stackT) {
  const { cosF } = foldInfo(dims, open);
  return (1 - cosF * dims.fan) * stackT + cosF * dims.fan * dims.gutter;
}

// 一番上の紙の根元(綴じ目)を表紙の座標に直したもの。seam は綴じ目で持ち上がる高さ
function sheetBase(dims, open, stackT) {
  const { sinF, cosF, bend } = foldInfo(dims, open);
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
  const alpha = foreEdgeSlant(dims, open);
  const sheet = buildSheet(dims.pageW, sheetBase(dims, open, stackT), stackT * Math.cos(alpha), archAmp(dims, open));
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
 * 開き具合 open(0 閉じる 〜 1 開き切る)と束の厚み stackT での、束の形(表紙の座標系。綴じ目側の角が原点、紙は外側へ伸びる)。
 * 開き切っても完全には平らにならず、背表紙の面と表紙が dims.restFold だけ曲がったまま止まる(foldAngle)。
 *
 * - 小口(端の面)は、閉じていると表紙に垂直。開くにつれて、大きさを変えずに(厚みの長さのまま、
 *   板のように)上が綴じ目の側へ傾いていく。傾きは開き切ったときに dims.edgeSlant(垂直から何ラジアンか)
 * - 小口の位置は、束の厚み(ページ数)によらず、開き具合だけで決まる(foreEdgeX)。めくっても動かない
 * - 紙の長さは、開いても閉じても pageW を超えない。綴じ目が薄い側へずれると、薄い束は紙の根元が
 *   小口に近づくので、小口の位置を変えない代わりに、その分だけ紙が短くなる
 * - 一番上の紙の根元(綴じ目)は背表紙の面に沿って動く。閉じていると表紙に垂直で(束の厚み)、
 *   開くにつれて弧を描いて綴じ目へ寄る。左右で同じ点に来るので、どの開き具合でも隙間ができない
 * - 一番下の紙は、根元は表紙の角(背表紙の面の端)にあり、小口の近くでは表紙に平らに載る。綴じ目の近くだけは
 *   一番上の紙の根元に近い角度で立ち上がる小さな弧で表紙から持ち上がる(空洞。長さと角度は dims.hollowLength / hollowAngle)。
 *   弧は紙の長さの一部しか吸収しないが、底面の長さが pageW を超えない範囲に抑える(fitHollow)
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
  const alpha = foreEdgeSlant(dims, open);
  const amp = archAmp(dims, open);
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
  // 空洞: 綴じ目の角で、一番上の紙の根元の角度(に dims.hollowAngle をかけた角度)で立ち上がる。底面は pageW を超えない
  const angle = Math.atan2(sheet.pts[1].y - sheet.pts[0].y, sheet.pts[1].x - sheet.pts[0].x);
  const slope = Math.tan(Math.max(0, Math.min(HOLLOW_MAX_ANGLE, angle)) * dims.hollowAngle);
  const hollowEnd = edgeX * dims.hollowLength;
  const hollow = !(slope >= 1e-6 && hollowEnd >= 1e-6)
    ? NO_HOLLOW
    : fitHollow(sheet.pts, edgeX, slope, hollowEnd * HOLLOW_APEX_RATIO, hollowEnd, dims.pageW - 5e-4);
  return { pts: sheet.pts, th0: sheet.th0, alpha, stackT, length, endX: edgeX, hollow };
}

/**
 * 表紙の座標系での束の中の1点。紙は dir の向きに伸びる(左が -1、右が +1)。
 *   u: 紙の根元(0)〜小口(1)   v: 束の一番下(0)〜一番上(1)
 */
export function stackPoint(profile, dir, u, v) {
  const top = topAt(profile.pts, u);
  // 一番下の紙は小口の近くでは表紙に平らに載り、小口の下端は上端より傾きの分だけ外側に来る。
  // 綴じ目の近くだけ、一番上の紙と同じ角度で立ち上がる弧で表紙から持ち上がる。間の紙は上下の紙の間を等分する
  const bottomX = Math.max(0, Math.min(1, u)) * profile.endX;
  const bottomY = hollowHeight(bottomX, profile.hollow);
  return {
    x: dir * ((1 - v) * bottomX + v * top.x),
    y: (1 - v) * bottomY + v * top.y
  };
}

// 綴じ目(左右の束の一番上の紙が出会う点)の、背表紙の面に沿った位置(本の中心が 0)と高さ。
// 左右の束の厚みの和が t(背表紙の幅)のときは、左右の根元は同じ点で出会う(rightT を省くと、その場合の点)。
// めくる紙が空中にある間は、和が紙1枚ぶん少なくて根元の間にすき間があくので、その真ん中を返す(紙はそこに立つ)
export function valleyPoint(dims, open, leftT, rightT = dims.t - leftT) {
  const { bend } = foldInfo(dims, open);
  const left = -dims.gutter + topBase(dims, open, leftT);
  const right = dims.gutter - topBase(dims, open, rightT);
  return { x: (left + right) * 0.5, y: bend * dims.seamY };
}

// 左右の束の一番上の紙の根元の間のすき間(右の根元 - 左の根元)。厚みの和が t なら 0。
// めくる紙が空中にある間は和が紙1枚ぶん少なく、(1 - cosF * fan) * 紙1枚の厚み までのすき間があく
export function rootGap(dims, open, leftT, rightT) {
  return (dims.gutter - topBase(dims, open, rightT)) - (-dims.gutter + topBase(dims, open, leftT));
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
