// 綴じ目(左右の紙面・左右の束・めくる紙の根元が出会うところ)を一体に見せる、画面用のメッシュ
//  - PageSurfaces: 左右の紙面と、めくる紙(表・裏・側面)を1つのメッシュにまとめたもの。
//    めくる紙は、根元まで元の厚みのまま(細くしない)。左の紙面の根元は紙の表の面の根元の角、右の紙面の根元は裏の面の根元の角と、
//    同じ位置の頂点になる。だから合わせ目に隙間ができない。
//    紙が束に載る前後は、根元を束の一番上の紙1枚ぶんの位置へ寄せて、束の紙の1枚に見えるようにする(束の中へもぐらせない)。
//  - めくり始め・終わりに見た目が飛ばないように、めくり 0% と 100% のめくる紙は、めくる前・めくった後の束の
//    一番上の1枚とぴったり同じ形にし、残る束はその1枚を抜き出しただけの形にする。
//    残った束の紙の並びは、紙が空中にある間に、その厚みの束のいつもの形へ少しずつ組み替える
//  - PageStacks: 左右の束を1つのメッシュにまとめたもの。一番上の紙の根元は、左右の紙面の根元と同じ位置の頂点にする。
//    束の綴じ目の面は下の方を背の上に折る(stack.js の bendSeamFace)ので、開き切った本では束が厚みを残して真ん中で出会う。
//    めくる紙を抜き出した束も、段を紙が載っているときと同じ高さに置いて折る(折れ目と縞がずれない)。
//    束に載っている紙の下の面の根元も、同じように折った面の上に置く。だから、めくり 0% と 100% では、
//    束の面が、めくる前・めくった後の束と同じ形と縞になる。
//    紙が浮いている間は、左右の束の面の間に、めくる紙の根元が背まで下りる細いくさび(紙の側面の色)を置く。
//    開き閉じの途中に綴じ目の下にできる空洞は口を開けたまま(ふさがない)にして、端から端まで見通せないよう、
//    空洞の真ん中に仕切りを1枚置く
// 画面にだけ出す。書き出し(GLB)は、左右別々の紙面・束と、めくる紙(シェイプキー付き)をそのまま書き出す(export/models.js)
import { foldAngle, stackProfile, stackPoint, seamRoots, valleyPoint, faceBendWeight, seamFacePoint, bendSeamFace } from './stack.js';
import { PAGE_SURFACE_LIFT, TURN_EDGE_V } from './geometry.js';
import { leafShapeOffset } from './curves.js';
import { smooth01 } from './dimensions.js';

// 根元の頂点とみなす u の上限(u = 0 が根元)
const ROOT_U = 1e-6;
// 束の一番上・一番下の紙の頂点とみなす v の下限・上限
const TOP_V = 1 - 1e-6;
const BOTTOM_V = 1e-6;
// 左右の根元の間にすき間があくとき、根元を真ん中へ寄せる範囲(根元からの長さの割合)
const PULL_U = 0.1;
// 紙を抜き出した束を、その厚みの束のいつもの形へ組み替える、めくりの進み p の範囲(右は組み替え、左は逆に、紙が入る形へ)
const RIGHT_SETTLE = [0.15, 0.65];
const LEFT_SETTLE = [0.35, 0.85];
// めくる紙を、抜き出した1枚の形にぴったり重ねる直しが消えるまでの、めくりの進み
const SEAT_RANGE = 0.3;
// BoxGeometry の面の順(+X, -X, +Y, -Y, +Z, -Z)のうち、上面と底面(紙の色)
const TOP_BOTTOM_FACES = new Set([2, 3]);
// 画面の束は、上端を紙面(PAGE_SURFACE_LIFT だけ浮いている)の高さまで持ち上げる。
// 紙面と束の間に隙間があると、低い角度から小口を見たとき、薄い紙が束の上に乗っているように見えてしまう。
// 上面は、紙面と重なって点滅しないように、紙面のすぐ下(0.0005)に置く。
// 側面の上の縁は紙面とぴったり同じ高さにする。0.0005 でも空いていると、そこから上面の明るい色がのぞいて、点線に見える
const STACK_TOP_RAISE = PAGE_SURFACE_LIFT - 0.0005;
// 現在の持ち上げ量。OBJ の書き出しの間だけ 0 にして、束の高さを書き出し用のまま(これまでどおり)にする(export/models.js)
export const seamOptions = { stackTopRaise: STACK_TOP_RAISE, defaultStackTopRaise: STACK_TOP_RAISE };
// 束の材質の番号: [左の側面(縞), 左の上面と底面, 右の側面(縞), 右の上面と底面, 仕切り, 根元のくさび]
const BAFFLE_MATERIAL = 4;
const WEDGE_MATERIAL = 5;
// 根元のくさびは、天地の端ごとに四角形1枚: 左の面の上から2段目、右の面の同じ段、紙の裏の面の根元、表の面の根元
const WEDGE_POINTS = 4;

/**
 * 左右の綴じ目(一番上の紙の根元)の、背表紙の座標系での位置。
 *   x, y: 真ん中(めくる紙の根元を差し込む谷)   dx: 左右の根元のすき間の半分(めくる紙が空中にある間だけ 0 より大きい)
 */
function seamPull(dims, open, leftT, rightT) {
  const roots = seamRoots(dims, open, leftT, rightT);
  return { x: (roots.left + roots.right) * 0.5, y: roots.y, dx: (roots.right - roots.left) * 0.5 };
}

const NO_SHIFT = Object.freeze({ x: 0, y: 0 });

// 束の厚みの輪郭 profile の束の、下から v の割合の紙の、根元から u の点(背表紙の座標系)。y には up を足す
function spinePoint(dims, open, dir, profile, u, v, up) {
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const s = dir * Math.sin(fold);
  const p = stackPoint(profile, dir, u, v);
  return [dir * dims.gutter + p.x * cos - (p.y + up) * s, p.x * s + (p.y + up) * cos];
}

// 束の厚みが leftT / rightT で静止しているときの、綴じ目の点 [x, y]。左右の一番上の紙の根元の中点
function restSeamPoint(dims, open, leftT, rightT, lift) {
  const a = spinePoint(dims, open, -1, stackProfile(dims, open, leftT), 0, 1, lift);
  const b = spinePoint(dims, open, 1, stackProfile(dims, open, rightT), 0, 1, lift);
  return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
}

// profile の束の一番上の紙の根元を、点 meet へ寄せる量
function rootPull(dims, open, dir, profile, meet) {
  const root = spinePoint(dims, open, dir, profile, 0, 1, PAGE_SURFACE_LIFT);
  return { x: meet[0] - root[0], y: meet[1] - root[1] };
}

/**
 * 束の片側の形(placeInSpine に渡す)。[{ profile, cut, pull, k }] を k(和は 1)の割合で混ぜる。
 *   profile  形を決める束の厚みの輪郭(stack.js の stackProfile)
 *   cut      下から何割の高さまでを残すか(1 ならそのまま)
 *   pull     profile の一番上の紙の根元を、綴じ目へ寄せる量(寄せないときは 0)
 * めくっていないときは、厚み stackT の束そのもの。めくっている間は、めくる紙を抜き出した束の形と、
 * 残りの厚みの束のいつもの形を、めくりの進みに合わせて混ぜる(右はめくり始め、左はめくり終わりが抜き出した形)。
 */
function sideShape(dims, open, dir, stackT, turnState) {
  const part = (thickness, cut, meet, k) => {
    const profile = stackProfile(dims, open, thickness);
    return { profile, cut, pull: meet ? rootPull(dims, open, dir, profile, meet) : NO_SHIFT, k };
  };
  if (!turnState || turnState.turnBase === null) return [part(stackT, 1, null, 1)];
  const h = dims.pageThick;
  const leftBase = turnState.leftT;
  const rightBase = dims.t - leftBase; // めくる前の右の束の厚み
  const p = turnState.turnP;
  const whole = dir > 0 ? rightBase : leftBase + h; // 抜き出す前の束の厚み
  const rest = dir > 0 ? rightBase - h : leftBase;  // 抜き出した残りの厚み
  const sliced = dir > 0 ? 1 - smooth01(RIGHT_SETTLE[0], RIGHT_SETTLE[1], p) : smooth01(LEFT_SETTLE[0], LEFT_SETTLE[1], p);
  const parts = [];
  if (sliced > 0) {
    const meet = dir > 0
      ? restSeamPoint(dims, open, leftBase, rightBase, PAGE_SURFACE_LIFT)
      : restSeamPoint(dims, open, leftBase + h, rightBase - h, PAGE_SURFACE_LIFT);
    parts.push(part(whole, rest / whole, meet, sliced));
  }
  if (sliced < 1) parts.push(part(rest, 1, null, 1 - sliced));
  return parts;
}

// 紙が載っている束の綴じ目の面(下の方を背の上に折った面。stack.js の bendSeamFace)の、下から share の高さの点。
// dir は束の側(右 1、左 -1)、peak はその束の谷の点
function bentRoot(dims, open, dir, peak, share) {
  return seamFacePoint([dir * dims.gutter, 0], peak, [peak[0], 0], faceBendWeight(dims, open), share);
}

/**
 * めくる紙を束の一番上の1枚とみなすときの、根元の角(表の面側 front と裏の面側 back)。
 * 右の束の側では、表の角がめくる前の綴じ目、裏の角が右の束(紙を抜き出した束)の根元。
 * 左の束の側では、表の角が左の束の根元、裏の角がめくった後の綴じ目。roots は左右の束の根元の位置。
 * 紙の下になる面の根元は、紙が載っている束の面の、紙1枚ぶん下の所。
 */
function layerCorners(dims, open, turnState, roots, lift) {
  const { onLeft, leftT, rightT } = turnState.leafLayer;
  const seam = restSeamPoint(dims, open, leftT, rightT, lift);
  const share = 1 - dims.pageThick / (onLeft ? leftT : rightT);
  const under = bentRoot(dims, open, onLeft ? -1 : 1, seam, share);
  return onLeft ? { front: under, back: seam } : { front: seam, back: under };
}

/**
 * めくる紙が束に載っているとき(p=0 は右の束、p=1 は左の束)に、抜き出した1枚の形にぴったり重ねるための直し。
 * weight はその直しを掛ける割合(載っているときは 1、SEAT_RANGE ぶん離れると 0)。
 */
function leafSeats(dims, open, turnState) {
  const h = dims.pageThick;
  const leftBase = turnState.leftT;
  const rightBase = dims.t - leftBase;
  const p = turnState.turnP;
  const seat = (dir, thickness, cut, leftT, rightT, weight) => {
    const profile = stackProfile(dims, open, thickness);
    const meet = restSeamPoint(dims, open, leftT, rightT, PAGE_SURFACE_LIFT);
    const pull = rootPull(dims, open, dir, profile, meet);
    // 下の面の根元を、折った面の上へ下ろす量
    const base = spinePoint(dims, open, dir, profile, 0, cut, PAGE_SURFACE_LIFT);
    const natural = [base[0] + pull.x * cut, base[1] + pull.y * cut];
    const under = bentRoot(dims, open, dir, meet, cut);
    return {
      dir,
      profile,
      cut, // 束の厚みの中で、紙の下の面がある高さの割合
      pull,
      drop: { x: under[0] - natural[0], y: under[1] - natural[1] },
      topFace: dir > 0 ? 0 : 1, // 上になる面(右の束では表、左の束では裏)
      valley: valleyPoint(dims, open, leftT, rightT),
      offset: leafShapeOffset(dims, open, leftT, rightT, dir > 0 ? 0 : 1),
      weight
    };
  };
  const seats = [];
  const atRight = 1 - smooth01(0, SEAT_RANGE, p);
  const atLeft = smooth01(1 - SEAT_RANGE, 1, p);
  if (atRight > 0) seats.push(seat(1, rightBase, (rightBase - h) / rightBase, leftBase, rightBase, atRight));
  if (atLeft > 0) seats.push(seat(-1, leftBase + h, leftBase / (leftBase + h), leftBase + h, rightBase - h, atLeft));
  return seats;
}

// めくる紙の側面の縞の上下を、束の縞と同じ向きにする(右の束の側では表の面が上、左の束の側では裏の面が上)
function setEdgeRows(geo, part, frontUp) {
  if (part.frontUp === frontUp) return;
  part.frontUp = frontUp;
  const uv = geo.attributes.uv;
  const { face } = part.mesh.geometry.userData.turn;
  for (let i = 0; i < part.count; i++) uv.setY(part.offset + i, (face[i] === 0) === frontUp ? TURN_EDGE_V : 0);
  uv.needsUpdate = true;
}

/**
 * 表紙の座標系の束の頂点(u, v)を、背表紙の座標系(本の骨組み spineRig の中)に直して pos に書く。
 * 表紙の回転と中心の位置は pose.js の updateBookPose と同じ(左の表紙は -fold、右は +fold だけ回る)。
 * 束の形 shape は sideShape の返す値。
 *
 * めくる紙が空中にある間は、左右の根元を、めくる紙の根元の角に合わせて動かす(shift: 根元の動かす量)。
 * 動かすのは根元の近くだけ。動かす量は、根元(u = 0)で最大、u = PULL_U で 0、
 * 束の中では下の紙ほど小さく、一番下の紙は動かさない。紙面と束の一番上の紙は同じだけ動かすので、浮かせた高さは変わらない。
 *
 * raise: 上ほど大きく持ち上げる量(一番下は動かさない)。
 * rim: 側面の上の縁の頂点の印(添字は offset を足した番号)。持ち上げる間は、raise ではなく紙面の高さまで持ち上げる。
 */
function placeInSpine(pos, offset, stack, dir, dims, open, shape, shift, raise = 0, rim = null) {
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const s = dir * Math.sin(fold);
  const pivotX = dir * dims.gutter; // 表紙の軸(背表紙の端)
  for (let i = 0; i < stack.u.length; i++) {
    const u = stack.u[i];
    const v = stack.v[i];
    const up = raise && rim && rim[offset + i] ? PAGE_SURFACE_LIFT : raise * v;
    const near = u < PULL_U ? 1 - u / PULL_U : 0;
    let x = shift.x * v * near;
    let y = shift.y * v * near;
    for (const part of shape) {
      const height = v * part.cut;
      const p = stackPoint(part.profile, dir, u, height);
      const py = p.y + stack.lift + up;
      x += (pivotX + p.x * cos - py * s + part.pull.x * height * near) * part.k;
      y += (p.x * s + py * cos + part.pull.y * height * near) * part.k;
    }
    const k = (offset + i) * 3;
    pos[k] = x;
    pos[k + 1] = y;
    pos[k + 2] = stack.z[i];
  }
}

/**
 * 左右の紙面(userData.stack を持つ PlaneGeometry 由来のジオメトリ)と、めくる紙(leaf: 表・裏・側面のメッシュとその親のグループ)を、
 * 1つのジオメトリにまとめる。頂点は 左(0 〜)・右・めくる紙の表・裏・側面 の順。group で材質を分ける(左 = 0、右 = 1、表 = 2、裏 = 3、側面 = 4)。
 * 頂点の位置は updatePageSurfaceGeometry が、背表紙の座標系(本の骨組み spineRig の中)で毎回作る。
 * めくる紙は、画面には出さない元のメッシュ(シェイプキー付き。書き出し用)と同じ形を、CPU で作って入れる。
 */
export function buildPageSurfaceGeometry(leftGeo, rightGeo, leaf) {
  const left = leftGeo.userData.stack;
  const right = rightGeo.userData.stack;
  const sources = [leftGeo, rightGeo];
  if (leaf) sources.push(leaf.front.geometry, leaf.back.geometry, leaf.edge.geometry);
  const counts = sources.map(source => source.attributes.position.count);
  const offsets = [];
  let total = 0;
  counts.forEach(count => { offsets.push(total); total += count; });
  const [nL, nR] = counts;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
  const uv = new Float32Array(total * 2);
  sources.forEach((source, n) => uv.set(source.attributes.uv.array, offsets[n] * 2));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  const index = [];
  sources.forEach((source, n) => {
    const array = source.index.array;
    geo.addGroup(index.length, array.length, n);
    for (let i = 0; i < array.length; i++) index.push(array[i] + offsets[n]);
  });
  geo.setIndex(index);

  // 綴じ目の頂点(根元)を、天地の位置(z)が同じもの同士で左右の組にする
  const roots = [];
  for (let i = 0; i < nL; i++) {
    if (left.u[i] > ROOT_U) continue;
    for (let j = 0; j < nR; j++) {
      if (right.u[j] <= ROOT_U && Math.abs(right.z[j] - left.z[i]) < 1e-6) roots.push([i, nL + j]);
    }
  }
  let leafData = null;
  if (leaf) {
    const parts = [leaf.front, leaf.back, leaf.edge].map((mesh, n) => {
      const source = mesh.geometry;
      const { u: turnU, face } = source.userData.turn;
      const base = source.attributes.position.array;
      // 根元の頂点と、それが表(0)・裏(1)のどちらの面の側か(表・裏のメッシュは、そのメッシュ全体が表または裏)
      const rootVertices = [];
      for (let i = 0; i < turnU.length; i++) {
        if (turnU[i] <= ROOT_U) rootVertices.push({ i, face: face ? face[i] : n });
      }
      return {
        mesh,
        offset: offsets[2 + n],
        count: counts[2 + n],
        base,
        targets: source.morphAttributes.position.map(attribute => attribute.array),
        rootVertices
      };
    });
    leafData = { group: leaf.group, parts, lengths: geo.groups.slice(2).map(group => group.count) };
  }

  geo.userData.seam = { left, right, nL, roots, leaf: leafData };
  // OBJ 書き出しで、左右の紙面とめくる紙を、これまでどおり別々のオブジェクト名で書くための名前(材質の番号 = 左 0 / 右 1 / 表 2 / 裏 3 / 側面 4)
  geo.userData.groupNames = ['LeftPageUI', 'RightPageUI', 'TurningPageFront', 'TurningPageBack', 'TurningPageEdge'].slice(0, sources.length);
  return geo;
}

/**
 * 紙面の頂点を、今の形に更新する。形は左右の束の一番上の紙(book/stack.js)と同じで、
 * 表紙の座標系ではなく背表紙の座標系に直して並べる。
 * めくる紙が出ているときは、めくる紙を元の厚みのまま置き、左の紙面の根元を表の面の根元の角、右の紙面の根元を裏の面の根元の角と
 * 同じ位置の頂点にする(根元の近くだけ動かす)。めくる紙が出ていないときは、左右の根元を真ん中の同じ位置にそろえる。
 * turnState(getStackThicknesses の返す値)の rootWeight が 1 より小さいとき(紙が束に載る前後)は、
 * めくる紙の表と裏の根元を、束の一番上の1枚ぶんの位置(layerCorners)へ寄せる。
 * 返す値は、束(updatePageStackGeometry)が根元をそろえるための { left, right: 左右の紙面の根元の位置 [x, y], corners: めくる紙の根元の角(なければ null) }
 */
export function updatePageSurfaceGeometry(geo, dims, open, leftT, rightT, turnState) {
  const { left, right, nL, roots, leaf } = geo.userData.seam;
  const pos = geo.attributes.position.array;
  const shapes = [sideShape(dims, open, -1, leftT, turnState), sideShape(dims, open, 1, rightT, turnState)];
  // まず、根元を動かさない形に並べて、左右の根元の元の位置を知る
  placeInSpine(pos, 0, left, -1, dims, open, shapes[0], NO_SHIFT);
  placeInSpine(pos, nL, right, 1, dims, open, shapes[1], NO_SHIFT);

  let corners = null;
  geo.groups.slice(2).forEach((group, n) => { group.count = leaf && leaf.group.visible ? leaf.lengths[n] : 0; });
  if (leaf && leaf.group.visible) {
    const { leafLeftT, leafRightT, turnP } = turnState;
    const offset = leafShapeOffset(dims, open, leafLeftT, leafRightT, turnP);
    const [a, b] = roots[0];
    const base = { left: [pos[a * 3], pos[a * 3 + 1]], right: [pos[b * 3], pos[b * 3 + 1]] };
    corners = placeTurningLeaf(pos, dims, open, leaf, layerCorners(dims, open, turnState, base, left.lift),
      turnState.rootWeight, offset, leafSeats(dims, open, turnState));
    setEdgeRows(geo, leaf.parts[2], turnP < 0.5);
  }

  let shiftL;
  let shiftR;
  if (roots.length) {
    const [a, b] = roots[0];
    if (corners) {
      shiftL = { x: corners.front[0] - pos[a * 3], y: corners.front[1] - pos[a * 3 + 1] };
      shiftR = { x: corners.back[0] - pos[b * 3], y: corners.back[1] - pos[b * 3 + 1] };
    } else {
      // めくる紙がないときは、左右の根元の間のすき間(あれば)を、真ん中へ寄せて閉じる
      const mid = [(pos[a * 3] + pos[b * 3]) * 0.5, (pos[a * 3 + 1] + pos[b * 3 + 1]) * 0.5];
      shiftL = { x: mid[0] - pos[a * 3], y: mid[1] - pos[a * 3 + 1] };
      shiftR = { x: mid[0] - pos[b * 3], y: mid[1] - pos[b * 3 + 1] };
    }
    placeInSpine(pos, 0, left, -1, dims, open, shapes[0], shiftL);
    placeInSpine(pos, nL, right, 1, dims, open, shapes[1], shiftR);
    // 根元の頂点を、同じ位置の値にそろえる(位置の値が完全に同じになる)
    for (const [i, j] of roots) {
      const front = corners ? corners.front : [pos[i * 3], pos[i * 3 + 1]];
      const back = corners ? corners.back : front;
      pos[i * 3] = front[0];
      pos[i * 3 + 1] = front[1];
      pos[j * 3] = back[0];
      pos[j * 3 + 1] = back[1];
    }
  }

  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
  if (geo.computeBoundingSphere) geo.computeBoundingSphere();
  const rootOf = i => [pos[i * 3], pos[i * 3 + 1]];
  // peak: めくっている間の、束の面を折るときの谷の点(紙の厚みがなめらかに変わる束の、静止しているときの谷)
  const peak = corners ? restSeamPoint(dims, open, turnState.leafLeftT, turnState.leafRightT, left.lift) : null;
  const frontUp = !!corners && turnState.turnP < 0.5; // めくる紙の表の面が上の側にある(右の束の側)
  return { left: roots.length ? rootOf(roots[0][0]) : null, right: roots.length ? rootOf(roots[0][1]) : null, corners, frontUp, peak, shapes };
}

/**
 * めくる紙(表・裏・側面)の頂点を、今の形(シェイプキーの重みと位置から、親のグループの位置まで)で pos に書く。
 * shapeOffset(u) は、束の厚みによる紙の形の差(curves.js の leafShapeOffset)。根元(u = 0)では 0。
 * seats(leafSeats)は、束に載っている形にぴったり重ねる直し。
 * 根元は、weight = 1 ならめくる紙そのものの根元(表と裏が元の厚みだけ離れる)、0 なら target.front / target.back の位置で、
 * 間はその割合で混ぜる。
 * 根元の角(表の面側と裏の面側)の位置を返す。
 * 側面(根元の面を含む)の根元の頂点は、表の面・裏の面の根元と、完全に同じ値にそろえる。
 */
function placeTurningLeaf(pos, dims, open, leaf, target, weight, shapeOffset, seats) {
  leaf.group.updateMatrix();
  const e = leaf.group.matrix.elements;
  leaf.parts.forEach(({ mesh, offset, count, base, targets }, n) => {
    const weights = mesh.morphTargetInfluences;
    const { u, face } = mesh.geometry.userData.turn;
    for (let i = 0; i < count; i++) {
      const bx = base[i * 3];
      const by = base[i * 3 + 1];
      const bz = base[i * 3 + 2];
      let x = bx;
      let y = by;
      let z = bz;
      for (let m = 0; m < targets.length; m++) {
        const w = weights[m];
        if (!w) continue;
        x += (targets[m][i * 3] - bx) * w;
        y += (targets[m][i * 3 + 1] - by) * w;
        z += (targets[m][i * 3 + 2] - bz) * w;
      }
      const k = (offset + i) * 3;
      const [dx, dy] = shapeOffset(u[i]);
      pos[k] = e[0] * x + e[4] * y + e[8] * z + e[12] + dx;
      pos[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13] + dy;
      pos[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];

      for (const seat of seats) {
        // この頂点の、束に載っているときの位置(目標)と、直す前の位置(p=0 は基準の形、p=1 は最後のシェイプキー)との差
        const side = face ? face[i] : n;
        const height = side === seat.topFace ? 1 : seat.cut;
        const near = u[i] < PULL_U ? 1 - u[i] / PULL_U : 0;
        const at = spinePoint(dims, open, seat.dir, seat.profile, u[i], height, PAGE_SURFACE_LIFT);
        const flat = seat.dir > 0 ? base : targets[targets.length - 1];
        const [ox, oy] = seat.offset(u[i]);
        const fx = flat[i * 3] + seat.valley.x + ox;
        const fy = flat[i * 3 + 1] + seat.valley.y + oy;
        const fz = flat[i * 3 + 2];
        const drop = side === seat.topFace ? NO_SHIFT : seat.drop;
        pos[k] += (at[0] + (seat.pull.x * height + drop.x) * near - fx) * seat.weight;
        pos[k + 1] += (at[1] + (seat.pull.y * height + drop.y) * near - fy) * seat.weight;
        pos[k + 2] += (Math.sign(bz) * dims.pageH * 0.5 - fz) * seat.weight;
      }
    }
  });
  // 根元の角: 表の面の根元(左の紙面の側)と、裏の面の根元(右の紙面の側)
  const corner = (part, to) => {
    const k = (part.offset + part.rootVertices[0].i) * 3;
    return [to[0] + (pos[k] - to[0]) * weight, to[1] + (pos[k + 1] - to[1]) * weight];
  };
  const corners = { front: corner(leaf.parts[0], target.front), back: corner(leaf.parts[1], target.back) };
  leaf.parts.forEach(part => {
    part.rootVertices.forEach(({ i, face }) => {
      const k = (part.offset + i) * 3;
      const c = face ? corners.back : corners.front;
      pos[k] = c[0];
      pos[k + 1] = c[1];
    });
  });
  return corners;
}

/**
 * 左右の束(BoxGeometry 由来で userData.stack を持つもの)を、1つのジオメトリにまとめる。
 * 材質は 5 つ: [左の側面(縞), 左の上面と底面, 右の側面(縞), 右の上面と底面, 仕切り]。
 *
 * 一番上の紙の根元(綴じ目)は、左右の紙面の根元と同じ位置の頂点にする(updatePageStackGeometry)。
 * 綴じ目の下には、左右の束の根元の面と、めくる紙の根元の面に囲まれた空洞があり、天地の端に口が開いている。口はふさがないが、
 * 端から端まで見通せて、向こう側の背景が細い線のように見えることがないよう、空洞の真ん中(天地の中央)に、
 * 空洞の断面と同じ形の仕切りを表裏2枚(中の面は、どちらの向きからでも見えるように)置く。
 */
export function buildPageStackGeometry(leftGeo, rightGeo) {
  const left = leftGeo.userData.stack;
  const right = rightGeo.userData.stack;
  const nL = leftGeo.attributes.position.count;
  const nR = rightGeo.attributes.position.count;

  // 一番上の紙の根元の頂点(面ごとに分かれているので複数ある)と、一番下の紙の根元の頂点(空洞の下の角)、
  // 綴じ目の面の根元の段ごとの頂点(くさびの角)
  const topRoots = [[], []];
  const faceRows = [new Map(), new Map()];
  let bottomLeft = -1;
  let bottomRight = -1;
  [[left, 0], [right, nL]].forEach(([stack, offset], side) => {
    for (let i = 0; i < stack.u.length; i++) {
      if (stack.u[i] > ROOT_U) continue;
      faceRows[side].set(stack.v[i], offset + i);
      if (stack.v[i] >= TOP_V) topRoots[side].push(offset + i);
      else if (stack.v[i] <= BOTTOM_V) {
        if (side === 0 && bottomLeft < 0) bottomLeft = offset + i;
        if (side === 1 && bottomRight < 0) bottomRight = offset + i;
      }
    }
  });
  const hasBaffle = bottomLeft >= 0 && bottomRight >= 0;
  const baffle = nL + nR; // 仕切りの頂点 8 つの先頭(表向き 4 つ + 裏向き 4 つ。どちらも 左下・右下・右上・左上 の順)
  const wedge = nL + nR + (hasBaffle ? 8 : 0); // くさびの頂点の先頭(手前の端の WEDGE_POINTS 個 + 奥の端の同じ数)
  const wedgeZ = Math.max(...left.z);
  const total = wedge + WEDGE_POINTS * 2;
  // くさびの下の角(面の根元の、上から2段目の頂点)
  const shoulders = faceRows.map(map => map.get([...map.keys()].sort((a, b) => b - a)[1]));
  // 側面の頂点(縞の上下が、束の中の高さ v と同じもの)。段の高さを直すとき、縞も一緒に直す
  const follow = [leftGeo, rightGeo].map((block, side) => {
    const v = (side ? right : left).v;
    const blockUv = block.attributes.uv;
    return Array.from(v, (level, i) => Math.abs(blockUv.getY(i) - level) < 1e-6);
  });

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
  const uv = new Float32Array(total * 2);
  uv.set(leftGeo.attributes.uv.array, 0);
  uv.set(rightGeo.attributes.uv.array, nL * 2);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  // 材質ごとの三角形の列(左の側面 / 左の上面と底面 / 右の側面 / 右の上面と底面 / 仕切り / くさび)
  const lists = [[], [], [], [], [], []];
  const rim = new Uint8Array(total); // 側面の上の縁の頂点の印(面ごとに頂点が分かれているので、上面の頂点は含まない)
  [leftGeo, rightGeo].forEach((block, side) => {
    const offset = side ? nL : 0;
    const stack = side ? right : left;
    const index = block.index.array;
    block.groups.forEach(group => {
      const cap = TOP_BOTTOM_FACES.has(group.materialIndex);
      const list = lists[side * 2 + (cap ? 1 : 0)];
      for (let i = group.start; i < group.start + group.count; i++) {
        list.push(index[i] + offset);
        if (!cap && stack.v[index[i]] >= TOP_V) rim[index[i] + offset] = 1;
      }
    });
  });
  if (hasBaffle) {
    // 表向き(+z): 左下 → 右下 → 右上 → 左上。裏向きは、頂点の順を逆にする
    const f = baffle;
    const b = baffle + 4;
    lists[BAFFLE_MATERIAL].push(f, f + 1, f + 2, f, f + 2, f + 3, b, b + 2, b + 1, b, b + 3, b + 2);
  }

  for (let end = 0; end < 2; end++) {
    const o = wedge + end * WEDGE_POINTS;
    // 手前の端は表を手前(+z)へ、奥の端は奥へ向ける
    lists[WEDGE_MATERIAL].push(...[0, 1, 2, 0, 2, 3].map(n => o + (end && n ? WEDGE_POINTS - n : n)));
  }

  const index = [];
  lists.forEach((list, material) => {
    if (list.length) geo.addGroup(index.length, list.length, material);
    list.forEach(i => index.push(i));
  });
  geo.setIndex(index);

  geo.userData.stackSeam = {
    left, right, nL, rim, topRoots, bottomLeft, bottomRight, baffle: hasBaffle ? baffle : -1, shoulders, follow, wedge, wedgeZ
  };
  // OBJ 書き出しで、左右の束を、これまでどおり別々のオブジェクト名で書くための名前(材質の番号ごと)。
  // 仕切りとくさびは画面にだけ置くものなので、名前を付けず、書き出さない
  geo.userData.groupNames = ['LeftPageStack', 'LeftPageStack', 'RightPageStack', 'RightPageStack', null, null];
  return geo;
}

/**
 * 束の頂点を、今の形に更新する。左右の束は背表紙の座標系に直して並べる。
 * 一番上の紙の根元は、左右の紙面の根元と同じ位置の頂点にして(seam: updatePageSurfaceGeometry の返す値)、紙面と束の間に隙間をあけない。
 * 根元の近くの他の頂点は、根元を動かした分を、根元からの距離で減らしながら動かす。
 * 仕切りは、左右の束の一番下の根元(空洞の下の角)と、空洞の上の角(めくる紙の根元の角。ないときは真ん中の谷)を結ぶ四角形。
 */
export function updatePageStackGeometry(geo, dims, open, leftT, rightT, seam) {
  const { left, right, nL, rim, topRoots, bottomLeft, bottomRight, baffle, shoulders, follow, wedge, wedgeZ } = geo.userData.stackSeam;
  const pos = geo.attributes.position.array;
  const pull = seamPull(dims, open, leftT, rightT);
  const corners = seam && seam.corners;
  // 一番上の紙の根元の行き先。seam がないときは、左右とも真ん中の谷
  const target = [seam && seam.left ? seam.left : [pull.x, pull.y], seam && seam.right ? seam.right : [pull.x, pull.y]];

  const raise = seamOptions.stackTopRaise;
  const shapes = seam ? seam.shapes : [sideShape(dims, open, -1, leftT, null), sideShape(dims, open, 1, rightT, null)];
  // 紙を抜き出した束は低くなるので、段(一番上を除く)を、紙が載っているときの束の段と同じ高さに置き直す。
  // share は、残った束の高さ ÷ 紙が載っているときの束の高さ(抜き出していないときは 1)
  const shares = shapes.map(shape => shape.reduce((sum, part) => sum + part.cut * part.k, 0));
  const sheets = [left, right].map((stack, side) => ({
    ...stack, v: stack.v.map(v => (v >= TOP_V ? 1 : Math.min(1, v / shares[side])))
  }));
  const uv = geo.attributes.uv;
  sheets.forEach((sheet, side) => {
    const offset = side ? nL : 0;
    sheet.v.forEach((v, i) => { if (follow[side][i]) uv.setY(offset + i, v); });
  });
  // 動かさない形に並べて、根元の元の位置から、行き先までの動かす量を求める
  placeInSpine(pos, 0, sheets[0], -1, dims, open, shapes[0], NO_SHIFT, raise, rim);
  placeInSpine(pos, nL, sheets[1], 1, dims, open, shapes[1], NO_SHIFT, raise, rim);
  const shift = topRoots.map((list, side) => (list.length
    ? { x: target[side][0] - pos[list[0] * 3], y: target[side][1] - pos[list[0] * 3 + 1] }
    : NO_SHIFT));
  placeInSpine(pos, 0, sheets[0], -1, dims, open, shapes[0], shift[0], raise, rim);
  placeInSpine(pos, nL, sheets[1], 1, dims, open, shapes[1], shift[1], raise, rim);
  topRoots.forEach((list, side) => list.forEach(i => {
    pos[i * 3] = target[side][0];
    pos[i * 3 + 1] = target[side][1];
  }));
  // 綴じ目の面の下の方を背の上に折る。折れ点は綴じ目の谷の真下で、左右で同じ点
  const weight = faceBendWeight(dims, open);
  const peak = (seam && seam.peak) || target[0];
  const center = [peak[0], 0];
  sheets.forEach((sheet, side) => bendSeamFace(pos, side ? nL : 0, sheet.u, sheet.v, center, weight, shares[side], peak));

  // めくる紙の根元が背まで下りるくさび: 左右の面の上から2段目の点から、紙の根元の角まで。
  // 色は紙の側面と同じで、上下(表の面の側と裏の面の側)も合わせる。めくっていないときは点につぶす(空洞はふさがない)
  const points = corners
    ? shoulders.map(i => [pos[i * 3], pos[i * 3 + 1], TURN_EDGE_V / 2]).concat([
      [corners.back[0], corners.back[1], seam.frontUp ? 0 : TURN_EDGE_V],
      [corners.front[0], corners.front[1], seam.frontUp ? TURN_EDGE_V : 0]
    ])
    : Array(WEDGE_POINTS).fill([peak[0], peak[1], 0]);
  for (let end = 0; end < 2; end++) {
    points.forEach(([x, y, v], n) => {
      const i = wedge + end * WEDGE_POINTS + n;
      pos.set([x, y, end ? -wedgeZ : wedgeZ], i * 3);
      uv.setXY(i, 0.5, v);
    });
  }
  uv.needsUpdate = true;

  if (baffle >= 0) {
    const quad = [
      [pos[bottomLeft * 3], pos[bottomLeft * 3 + 1]],
      [pos[bottomRight * 3], pos[bottomRight * 3 + 1]],
      corners ? corners.back : target[1],
      corners ? corners.front : target[0]
    ];
    // 表向きと裏向き(どちらも天地の中央 z = 0)
    for (let n = 0; n < 8; n++) {
      const k = (baffle + n) * 3;
      pos[k] = quad[n % 4][0];
      pos[k + 1] = quad[n % 4][1];
      pos[k + 2] = 0;
    }
  }

  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
  if (geo.computeBoundingSphere) geo.computeBoundingSphere();
}
