// めくっている紙に付いている見出しタブを、紙といっしょに動かす
//
// タブは、紙が右の束に載っている間は右の束の小口に、左の束に降りたあとは左の束の小口に付く(book/edge.js)。
// 紙が空中にある間は、めくる紙の小口(紙の真ん中の点)に付けて、紙の向きに合わせて動かす。右から左へ瞬間移動はしない。
//
// 束に付いているときの姿勢と、紙の小口に付けたときの姿勢は、少しずれている(紙の高さと向きが、タブの付け方と少し違う。
// 谷の位置は、紙が離れた瞬間・降りた瞬間に、束の厚みが変わるので一度に動く)。
// そのずれは、紙が離れた直後の姿勢を始まり、降りる直前の姿勢を終わりとして、空中の真ん中に向かってなめらかに消す。
// だから、めくり始め・めくり終わりでタブは飛ばず、真ん中では紙の小口にぴったり付く。
// 位置は背表紙の座標系(本の骨組み spineRig の中)で返す
import { foldAngle, valleyPoint } from './stack.js';
import { getStackThicknesses, getLeafPose, smooth01 } from './dimensions.js';
import { getTabPlacement, TAB_SIZE, TAB_INSET } from './edge.js';
import { turnStageWeights } from './curves.js';

// 紙が束から離れた直後・降りる直前の姿勢を求めるための、端からのわずかな進み。
// (p が 0 より大きければ右の束は紙1枚ぶん薄く、1 より小さければ左の束はまだ厚くなっていない)
const END_P = 1e-6;

// めくる紙の小口(u が最大)の頂点と、その隣(u が1つ手前)の頂点の番号。天地の位置(z)が同じものを選ぶ。最初に1回だけ調べる
function tipIndices(geo) {
  const turn = geo.userData.turn;
  if (turn.tip) return turn.tip;
  const { u } = turn;
  const base = geo.attributes.position.array;
  let tip = 0;
  for (let i = 1; i < u.length; i++) if (u[i] > u[tip]) tip = i;
  let prev = -1;
  for (let i = 0; i < u.length; i++) {
    if (u[i] >= u[tip] - 1e-9 || Math.abs(base[i * 3 + 2] - base[tip * 3 + 2]) > 1e-9) continue;
    if (prev < 0 || u[i] > u[prev]) prev = i;
  }
  turn.tip = { tip, prev };
  return turn.tip;
}

// めくる紙の座標系での、頂点 i の位置(基準の形と、シェイプキーの重みから。book/seam.js の placeTurningLeaf と同じ混ぜ方)
function blendXY(geo, i, weights) {
  const base = geo.attributes.position.array;
  const targets = geo.morphAttributes.position;
  const bx = base[i * 3];
  const by = base[i * 3 + 1];
  let x = bx;
  let y = by;
  for (let m = 0; m < targets.length; m++) {
    const w = weights[m];
    if (!w) continue;
    const array = targets[m].array;
    x += (array[i * 3] - bx) * w;
    y += (array[i * 3 + 1] - by) * w;
  }
  return [x, y];
}

// めくる紙の座標系での、紙の小口(表の面と裏の面の真ん中の点)と、そこでの紙の向き
function leafTip(leaf, p) {
  const weights = turnStageWeights(p);
  const { tip, prev } = tipIndices(leaf.front);
  const middle = i => {
    const front = blendXY(leaf.front, i, weights);
    const back = blendXY(leaf.back, i, weights);
    return [(front[0] + back[0]) * 0.5, (front[1] + back[1]) * 0.5];
  };
  const a = middle(prev);
  const b = middle(tip);
  return { x: b[0], y: b[1], angle: Math.atan2(b[1] - a[1], b[0] - a[0]) };
}

// めくる紙のグループの位置・回転・拡大(pose.js が決めるものと同じ)で、背表紙の座標系に直した、紙に付けたときのタブの姿勢。
// タブの中心は、紙の小口から、紙の向きへ、タブの半分(根元の差し込みを引いた長さ)だけ出した所(タブの大きさは拡縮しない)
function onLeaf(dims, open, leaf, turn) {
  // 紙の置き方は pose.js と同じ(位置も、なめらかに変わる厚みで決める)
  const { leafLeftT, leafRightT } = getStackThicknesses(dims, turn);
  const valley = valleyPoint(dims, open, leafLeftT, leafRightT);
  const { rotation, scale } = getLeafPose(dims, turn);
  const tip = leafTip(leaf, turn.p);
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const angle = rotation + tip.angle;
  const reach = TAB_SIZE.w * 0.5 - TAB_INSET;
  return {
    x: valley.x + scale * (tip.x * cos - tip.y * sin) + Math.cos(angle) * reach,
    y: valley.y + scale * (tip.x * sin + tip.y * cos) + Math.sin(angle) * reach,
    angle
  };
}

// 束に付いているときのタブ(表紙の軸の座標系の at)の姿勢を、背表紙の座標系に直したもの。
// 表紙の軸の位置と回転は pose.js の updateBookPose と同じ(左の表紙は -fold、右は +fold だけ回る)
function onStack(dims, open, at) {
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const sin = Math.sin(fold);
  if (at.left) return { x: -dims.gutter + at.x * cos + at.y * sin, y: -at.x * sin + at.y * cos, angle: -fold };
  return { x: dims.gutter + at.x * cos - at.y * sin, y: at.x * sin + at.y * cos, angle: fold };
}

// タブは板なので、向きは 180 度回っても同じ。向きの差は -90 〜 90 度に収める
function wrapHalfTurn(angle) {
  return angle - Math.PI * Math.round(angle / Math.PI);
}

/**
 * めくる紙(turn = { base, p }。0 < p < 1)に付いている見出しタブ(tabIndex 番目)の、背表紙の座標系での姿勢 { x, y, z, angle }。
 * leaf は、めくる紙の表と裏のジオメトリ { front, back }(シェイプキー付き)。
 */
export function getRidingTabPose(dims, open, tabIndex, tabSpreads, spreadCount, turn, leaf) {
  const p = Math.max(0, Math.min(1, turn.p));
  const { turnBase: base } = getStackThicknesses(dims, turn);

  // 紙が右の束に載っているとき(p=0)と左の束に載っているとき(p=1)の、束に付いたタブの姿勢と、そのとき紙に付けたタブの姿勢との差
  const placement = start => getTabPlacement(dims, open, tabIndex, tabSpreads, spreadCount, getStackThicknesses(dims, { base, p: start ? 0 : 1 }));
  const gapAt = (start) => {
    const at = placement(start);
    const rest = onStack(dims, open, at);
    const edgeP = start ? END_P : 1 - END_P;
    const raw = onLeaf(dims, open, leaf, { base, p: edgeP });
    return { z: at.z, x: rest.x - raw.x, y: rest.y - raw.y, angle: wrapHalfTurn(rest.angle - raw.angle) };
  };
  const start = gapAt(true);
  const end = gapAt(false);
  const w0 = 1 - smooth01(0, 0.5, p);
  const w1 = smooth01(0.5, 1, p);

  const now = onLeaf(dims, open, leaf, { base, p });
  return {
    x: now.x + start.x * w0 + end.x * w1,
    y: now.y + start.y * w0 + end.y * w1,
    z: start.z,
    angle: now.angle + start.angle * w0 + end.angle * w1
  };
}
