// 綴じ目(左右の紙面・左右の束・めくる紙の根元が出会うところ)を一体に見せる、画面用のメッシュ
//  - PageSurfaces: 左右の紙面と、めくる紙(表・裏・側面)を1つのメッシュにまとめたもの。
//    めくる紙は、根元まで元の厚みのまま(細くしない)。左の紙面の根元は紙の表の面の根元の角、右の紙面の根元は裏の面の根元の角と、
//    同じ位置の頂点になる。だから合わせ目に隙間ができない。
//    紙が束に載る前後は、根元を束の一番上の紙1枚ぶんの位置へ寄せて、束の紙の1枚に見えるようにする(束の中へもぐらせない)。
//    めくり 0% と 100% では、表と裏の根元を、静止しているときの綴じ目の1点にまとめる(段差を作らない)
//  - PageStacks: 左右の束を1つのメッシュにまとめたもの。一番上の紙の根元は、左右の紙面の根元と同じ位置の頂点にする。
//    綴じ目の下の空洞は口を開けたまま(ふさがない)にして、端から端まで見通せないよう、空洞の真ん中に仕切りを1枚置く
// 画面にだけ出す。書き出し(GLB)は、左右別々の紙面・束と、めくる紙(シェイプキー付き)をそのまま書き出す(export/models.js)
import { foldAngle, stackProfile, stackPoint, seamRoots } from './stack.js';
import { PAGE_SURFACE_LIFT, turnSlabThickness } from './geometry.js';
import { leafShapeOffset } from './curves.js';

// 根元の頂点とみなす u の上限(u = 0 が根元)
const ROOT_U = 1e-6;
// 束の一番上・一番下の紙の頂点とみなす v の下限・上限
const TOP_V = 1 - 1e-6;
const BOTTOM_V = 1e-6;
// 左右の根元の間にすき間があくとき、根元を真ん中へ寄せる範囲(根元からの長さの割合)
const PULL_U = 0.1;
// BoxGeometry の面の順(+X, -X, +Y, -Y, +Z, -Z)のうち、上面と底面(紙の色)
const TOP_BOTTOM_FACES = new Set([2, 3]);
// 画面の束は、上端を紙面(PAGE_SURFACE_LIFT だけ浮いている)の高さまで持ち上げる。
// 紙面と束の間に隙間があると、低い角度から小口を見たとき、薄い紙が束の上に乗っているように見えてしまう。
// 上面は、紙面と重なって点滅しないように、紙面のすぐ下(0.0005)に置く。
// 側面の上の縁は紙面とぴったり同じ高さにする。0.0005 でも空いていると、そこから上面の明るい色がのぞいて、点線に見える
const STACK_TOP_RAISE = PAGE_SURFACE_LIFT - 0.0005;
// 現在の持ち上げ量。OBJ の書き出しの間だけ 0 にして、束の高さを書き出し用のまま(これまでどおり)にする(export/models.js)
export const seamOptions = { stackTopRaise: STACK_TOP_RAISE, defaultStackTopRaise: STACK_TOP_RAISE };
// 束の材質の番号: [左の側面(縞), 左の上面と底面, 右の側面(縞), 右の上面と底面, 仕切り]
const BAFFLE_MATERIAL = 4;

/**
 * 左右の綴じ目(一番上の紙の根元)の、背表紙の座標系での位置。
 *   x, y: 真ん中(めくる紙の根元を差し込む谷)   dx: 左右の根元のすき間の半分(めくる紙が空中にある間だけ 0 より大きい)
 */
function seamPull(dims, open, leftT, rightT) {
  const roots = seamRoots(dims, open, leftT, rightT);
  return { x: (roots.left + roots.right) * 0.5, y: roots.y, dx: (roots.right - roots.left) * 0.5 };
}

const NO_SHIFT = Object.freeze({ x: 0, y: 0 });

/**
 * 束の根元の縁(一番上の紙の根元から、表紙の角まで)の上の点 [x, y](背表紙の座標系。placeInSpine と同じ計算)。
 * depth は一番上の紙の根元から下りる厚み(0 なら根元そのもの)。lift は紙面の浮き。
 */
function rootLinePoint(dims, open, dir, stackT, depth, lift) {
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const s = dir * Math.sin(fold);
  const p = stackPoint(stackProfile(dims, open, stackT), dir, 0, Math.max(0, 1 - depth / stackT));
  return [dir * dims.gutter + p.x * cos - (p.y + lift) * s, p.x * s + (p.y + lift) * cos];
}

// 束の厚みが leftT / rightT で静止しているときの、綴じ目の点 [x, y]。左右の一番上の紙の根元の中点
function restSeamPoint(dims, open, leftT, rightT, lift) {
  const a = rootLinePoint(dims, open, -1, leftT, 0, lift);
  const b = rootLinePoint(dims, open, 1, rightT, 0, lift);
  return [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5];
}

/**
 * めくる紙を束の一番上の1枚とみなすときの、根元の角(表の面側 front と裏の面側 back)。
 * 右に載っている側では、表の角が綴じ目、裏の角が右の束の根元の縁を紙の厚みだけ下りた所。左に載っている側では逆。
 * turnState.leafLayer がないとき(めくり 0% と 100%)は、どちらも静止しているときの綴じ目の1点。
 */
function layerCorners(dims, open, turnState, lift) {
  const { leafLayer, leafLeftT, leafRightT } = turnState;
  if (!leafLayer) {
    const point = restSeamPoint(dims, open, leafLeftT, leafRightT, lift);
    return { front: point, back: point };
  }
  const { onLeft, leftT, rightT } = leafLayer;
  const top = restSeamPoint(dims, open, leftT, rightT, lift);
  const depth = turnSlabThickness(dims);
  return onLeft
    ? { front: rootLinePoint(dims, open, -1, leftT, depth, lift), back: top }
    : { front: top, back: rootLinePoint(dims, open, 1, rightT, depth, lift) };
}

/**
 * 表紙の座標系の束の頂点(u, v)を、背表紙の座標系(本の骨組み spineRig の中)に直して pos に書く。
 * 表紙の回転と中心の位置は pose.js の updateBookPose と同じ(左の表紙は -fold、右は +fold だけ回る)。
 *
 * めくる紙が空中にある間は、左右の根元を、めくる紙の根元の角に合わせて動かす(shift: 根元の動かす量)。
 * 動かすのは根元の近くだけ。動かす量は、根元(u = 0)で最大、u = PULL_U で 0、
 * 束の中では下の紙ほど小さく、一番下の紙は動かさない。紙面と束の一番上の紙は同じだけ動かすので、浮かせた高さは変わらない。
 *
 * raise: 上ほど大きく持ち上げる量(一番下は動かさない)。
 * rim: 側面の上の縁の頂点の印(添字は offset を足した番号)。持ち上げる間は、raise ではなく紙面の高さまで持ち上げる。
 */
function placeInSpine(pos, offset, stack, dir, dims, open, stackT, shift, raise = 0, rim = null) {
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const s = dir * Math.sin(fold);
  const profile = stackProfile(dims, open, stackT);
  const pivotX = dir * dims.gutter; // 表紙の軸(背表紙の端)
  for (let i = 0; i < stack.u.length; i++) {
    const p = stackPoint(profile, dir, stack.u[i], stack.v[i]);
    const up = raise && rim && rim[offset + i] ? PAGE_SURFACE_LIFT : raise * stack.v[i];
    const y = p.y + stack.lift + up;
    const k = (offset + i) * 3;
    const weight = stack.u[i] < PULL_U ? stack.v[i] * (1 - stack.u[i] / PULL_U) : 0;
    pos[k] = pivotX + p.x * cos - y * s + shift.x * weight;
    pos[k + 1] = p.x * s + y * cos + shift.y * weight;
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
  // まず、動かさない形に並べて、左右の根元の元の位置を知る
  placeInSpine(pos, 0, left, -1, dims, open, leftT, NO_SHIFT);
  placeInSpine(pos, nL, right, 1, dims, open, rightT, NO_SHIFT);

  let corners = null;
  geo.groups.slice(2).forEach((group, n) => { group.count = leaf && leaf.group.visible ? leaf.lengths[n] : 0; });
  if (leaf && leaf.group.visible) {
    const { leafLeftT, leafRightT, turnP } = turnState;
    const offset = leafShapeOffset(dims, open, leafLeftT, leafRightT, turnP);
    corners = placeTurningLeaf(pos, leaf, layerCorners(dims, open, turnState, left.lift), turnState.rootWeight, offset);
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
    placeInSpine(pos, 0, left, -1, dims, open, leftT, shiftL);
    placeInSpine(pos, nL, right, 1, dims, open, rightT, shiftR);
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
  return { left: roots.length ? rootOf(roots[0][0]) : null, right: roots.length ? rootOf(roots[0][1]) : null, corners };
}

/**
 * めくる紙(表・裏・側面)の頂点を、今の形(シェイプキーの重みと位置から、親のグループの位置まで)で pos に書く。
 * shapeOffset(u) は、束の厚みによる紙の形の差(curves.js の leafShapeOffset)。根元(u = 0)では 0。
 * 根元は、weight = 1 ならめくる紙そのものの根元(表と裏が元の厚みだけ離れる)、0 なら target.front / target.back の位置で、
 * 間はその割合で混ぜる。
 * 根元の角(表の面側と裏の面側)の位置を返す。
 * 側面(根元の面を含む)の根元の頂点は、表の面・裏の面の根元と、完全に同じ値にそろえる。
 */
function placeTurningLeaf(pos, leaf, target, weight, shapeOffset) {
  leaf.group.updateMatrix();
  const e = leaf.group.matrix.elements;
  leaf.parts.forEach(({ mesh, offset, count, base, targets }) => {
    const weights = mesh.morphTargetInfluences;
    const { u } = mesh.geometry.userData.turn;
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

  // 一番上の紙の根元の頂点(面ごとに分かれているので複数ある)と、一番下の紙の根元の頂点(空洞の下の角)
  const topRoots = [[], []];
  let bottomLeft = -1;
  let bottomRight = -1;
  [[left, 0], [right, nL]].forEach(([stack, offset], side) => {
    for (let i = 0; i < stack.u.length; i++) {
      if (stack.u[i] > ROOT_U) continue;
      if (stack.v[i] >= TOP_V) topRoots[side].push(offset + i);
      else if (stack.v[i] <= BOTTOM_V) {
        if (side === 0 && bottomLeft < 0) bottomLeft = offset + i;
        if (side === 1 && bottomRight < 0) bottomRight = offset + i;
      }
    }
  });
  const hasBaffle = bottomLeft >= 0 && bottomRight >= 0;
  const baffle = nL + nR; // 仕切りの頂点 8 つの先頭(表向き 4 つ + 裏向き 4 つ。どちらも 左下・右下・右上・左上 の順)
  const total = nL + nR + (hasBaffle ? 8 : 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
  const uv = new Float32Array(total * 2);
  uv.set(leftGeo.attributes.uv.array, 0);
  uv.set(rightGeo.attributes.uv.array, nL * 2);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  // 材質ごとの三角形の列(左の側面 / 左の上面と底面 / 右の側面 / 右の上面と底面 / 仕切り)
  const lists = [[], [], [], [], []];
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

  const index = [];
  lists.forEach((list, material) => {
    if (list.length) geo.addGroup(index.length, list.length, material);
    list.forEach(i => index.push(i));
  });
  geo.setIndex(index);

  geo.userData.stackSeam = { left, right, nL, rim, topRoots, bottomLeft, bottomRight, baffle: hasBaffle ? baffle : -1 };
  // OBJ 書き出しで、左右の束を、これまでどおり別々のオブジェクト名で書くための名前(材質の番号ごと)。
  // 仕切りは画面にだけ置くものなので、名前を付けず、書き出さない
  geo.userData.groupNames = ['LeftPageStack', 'LeftPageStack', 'RightPageStack', 'RightPageStack', null];
  return geo;
}

/**
 * 束の頂点を、今の形に更新する。左右の束は背表紙の座標系に直して並べる。
 * 一番上の紙の根元は、左右の紙面の根元と同じ位置の頂点にして(seam: updatePageSurfaceGeometry の返す値)、紙面と束の間に隙間をあけない。
 * 根元の近くの他の頂点は、根元を動かした分を、根元からの距離で減らしながら動かす。
 * 仕切りは、左右の束の一番下の根元(空洞の下の角)と、空洞の上の角(めくる紙の根元の角。ないときは真ん中の谷)を結ぶ四角形。
 */
export function updatePageStackGeometry(geo, dims, open, leftT, rightT, seam) {
  const { left, right, nL, rim, topRoots, bottomLeft, bottomRight, baffle } = geo.userData.stackSeam;
  const pos = geo.attributes.position.array;
  const pull = seamPull(dims, open, leftT, rightT);
  const corners = seam && seam.corners;
  // 一番上の紙の根元の行き先。seam がないときは、左右とも真ん中の谷
  const target = [seam && seam.left ? seam.left : [pull.x, pull.y], seam && seam.right ? seam.right : [pull.x, pull.y]];

  const raise = seamOptions.stackTopRaise;
  // 動かさない形に並べて、根元の元の位置から、行き先までの動かす量を求める
  placeInSpine(pos, 0, left, -1, dims, open, leftT, NO_SHIFT, raise, rim);
  placeInSpine(pos, nL, right, 1, dims, open, rightT, NO_SHIFT, raise, rim);
  const shift = topRoots.map((list, side) => (list.length
    ? { x: target[side][0] - pos[list[0] * 3], y: target[side][1] - pos[list[0] * 3 + 1] }
    : NO_SHIFT));
  placeInSpine(pos, 0, left, -1, dims, open, leftT, shift[0], raise, rim);
  placeInSpine(pos, nL, right, 1, dims, open, rightT, shift[1], raise, rim);
  topRoots.forEach((list, side) => list.forEach(i => {
    pos[i * 3] = target[side][0];
    pos[i * 3 + 1] = target[side][1];
  }));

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
