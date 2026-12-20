// 綴じ目(左右の紙面・左右の束・めくる紙の根元が出会うところ)を一体に見せる、画面用のメッシュ
//  - PageSurfaces: 左右の紙面と、めくる紙(表・裏・側面)を1つのメッシュにまとめたもの。
//    綴じ目では、左右の紙面の根元とめくる紙の根元が、同じ位置の頂点になる。だから合わせ目に隙間ができない
//  - PageStacks: 左右の束を1つのメッシュにまとめたもの。一番上の紙の根元は、左右とも同じ位置の頂点にする。
//    綴じ目の下の空洞は口を開けたまま(ふさがない)にして、端から端まで見通せないよう、空洞の真ん中に仕切りを1枚置く
// 画面にだけ出す。書き出し(GLB)は、左右別々の紙面・束と、めくる紙(シェイプキー付き)をそのまま書き出す(export/models.js)
import { foldAngle, stackProfile, stackPoint, seamRoots, STACK_SEGMENTS } from './stack.js';

// 根元の頂点とみなす u の上限(u = 0 が根元)
const ROOT_U = 1e-6;
// 束の一番上・一番下の紙の頂点とみなす v の下限・上限
const TOP_V = 1 - 1e-6;
const BOTTOM_V = 1e-6;
// 左右の根元の間にすき間があくとき、根元を真ん中へ寄せる範囲(根元から、紙面の最初の分割の終わりまで)
const PULL_U = 1 / STACK_SEGMENTS;
// BoxGeometry の面の順(+X, -X, +Y, -Y, +Z, -Z)のうち、上面と底面(紙の色)
const TOP_BOTTOM_FACES = new Set([2, 3]);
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

/**
 * 表紙の座標系の束の頂点(u, v)を、背表紙の座標系(本の骨組み spineRig の中)に直して pos に書く。
 * 表紙の回転と中心の位置は pose.js の updateBookPose と同じ(左の表紙は -fold、右は +fold だけ回る)。
 *
 * めくる紙が空中にある間は、左右の一番上の紙の根元の間にすき間があく。そこで、根元の近くだけを真ん中へ寄せて、
 * 左右の根元を同じ位置にそろえる(寄せるのは横方向だけ。寄せる量は、根元(u = 0)で最大、紙面の最初の分割の終わり(u = PULL_U)で 0、
 * 束の中では下の紙ほど小さく、一番下の紙は動かさない)。紙面と束の一番上の紙は、同じだけ寄せるので、浮かせた高さは変わらない。
 */
function placeInSpine(pos, offset, stack, dir, dims, open, stackT, pull) {
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const s = dir * Math.sin(fold);
  const profile = stackProfile(dims, open, stackT);
  const pivotX = dir * dims.gutter; // 表紙の軸(背表紙の端)
  for (let i = 0; i < stack.u.length; i++) {
    const p = stackPoint(profile, dir, stack.u[i], stack.v[i]);
    const y = p.y + stack.lift;
    const k = (offset + i) * 3;
    const weight = stack.u[i] < PULL_U ? stack.v[i] * (1 - stack.u[i] / PULL_U) : 0;
    pos[k] = pivotX + p.x * cos - y * s - dir * pull.dx * weight;
    pos[k + 1] = p.x * s + y * cos;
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
    // めくる紙の側面は、根元の面(最後の2つの三角形)を入れない。根元は1本の線につぶれて、見えないので
    const length = n === 4 ? source.userData.turn.bodyIndexCount : array.length;
    geo.addGroup(index.length, length, n);
    for (let i = 0; i < length; i++) index.push(array[i] + offsets[n]);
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
  // 根元の天地の位置(z)。めくる紙の根元も、この位置の頂点にそろえる
  const rootZ = [0, 0];
  roots.forEach(([a]) => { rootZ[left.z[a] < 0 ? 0 : 1] = left.z[a]; });

  let leafData = null;
  if (leaf) {
    const parts = [leaf.front, leaf.back, leaf.edge].map((mesh, n) => {
      const source = mesh.geometry;
      const turnU = source.userData.turn.u;
      const base = source.attributes.position.array;
      const rootVertices = [];
      for (let i = 0; i < turnU.length; i++) {
        if (turnU[i] <= ROOT_U) rootVertices.push({ i, side: base[i * 3 + 2] < 0 ? 0 : 1 });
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

  geo.userData.seam = { left, right, nL, roots, rootZ, leaf: leafData };
  // OBJ 書き出しで、左右の紙面とめくる紙を、これまでどおり別々のオブジェクト名で書くための名前(材質の番号 = 左 0 / 右 1 / 表 2 / 裏 3 / 側面 4)
  geo.userData.groupNames = ['LeftPageUI', 'RightPageUI', 'TurningPageFront', 'TurningPageBack', 'TurningPageEdge'].slice(0, sources.length);
  return geo;
}

/**
 * 紙面の頂点を、今の形に更新する。形は左右の束の一番上の紙(book/stack.js)と同じで、
 * 表紙の座標系ではなく背表紙の座標系に直して並べる。
 * 左右の根元は、真ん中の同じ位置にそろえる(めくる紙が空中にある間は、根元の近くを真ん中へ寄せてから)。
 * めくる紙が出ているときは、その根元も同じ位置にそろえる。
 */
export function updatePageSurfaceGeometry(geo, dims, open, leftT, rightT) {
  const { left, right, nL, roots, rootZ, leaf } = geo.userData.seam;
  const pos = geo.attributes.position.array;
  const pull = seamPull(dims, open, leftT, rightT);
  placeInSpine(pos, 0, left, -1, dims, open, leftT, pull);
  placeInSpine(pos, nL, right, 1, dims, open, rightT, pull);

  // 左右の根元の2点を、同じ位置の1つの頂点にする(位置の値が完全に同じになる)
  for (const [a, b] of roots) {
    const x = (pos[a * 3] + pos[b * 3]) * 0.5;
    const y = (pos[a * 3 + 1] + pos[b * 3 + 1]) * 0.5;
    pos[a * 3] = pos[b * 3] = x;
    pos[a * 3 + 1] = pos[b * 3 + 1] = y;
  }

  if (leaf) {
    const visible = leaf.group.visible;
    geo.groups.slice(2).forEach((group, n) => { group.count = visible ? leaf.lengths[n] : 0; });
    if (visible && roots.length) placeTurningLeaf(pos, leaf, pos[roots[0][0] * 3], pos[roots[0][0] * 3 + 1], rootZ);
  }

  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
  if (geo.computeBoundingSphere) geo.computeBoundingSphere();
}

/**
 * めくる紙(表・裏・側面)の頂点を、今の形(シェイプキーの重みと、親のグループの位置・回転・拡大)で pos に書く。
 * 根元の頂点は、左右の紙面の根元と同じ位置(x, y は rootX, rootY、天地の位置は rootZ)の頂点にする。
 * 紙の根元は、表と裏が1本の線に合わさって、そこから厚みが増えていく。
 */
function placeTurningLeaf(pos, leaf, rootX, rootY, rootZ) {
  leaf.group.updateMatrix();
  const e = leaf.group.matrix.elements;
  leaf.parts.forEach(({ mesh, offset, count, base, targets, rootVertices }) => {
    const weights = mesh.morphTargetInfluences;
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
      pos[k] = e[0] * x + e[4] * y + e[8] * z + e[12];
      pos[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      pos[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    rootVertices.forEach(({ i, side }) => {
      const k = (offset + i) * 3;
      pos[k] = rootX;
      pos[k + 1] = rootY;
      pos[k + 2] = rootZ[side];
    });
  });
}

/**
 * 左右の束(BoxGeometry 由来で userData.stack を持つもの)を、1つのジオメトリにまとめる。
 * 材質は 5 つ: [左の側面(縞), 左の上面と底面, 右の側面(縞), 右の上面と底面, 仕切り]。
 *
 * 左右の束の一番上の紙の根元(綴じ目)は、どの面の頂点も、同じ位置の頂点にそろえる(updatePageStackGeometry)。
 * 綴じ目の下には、左右の束の根元の面に囲まれた三角形の空洞があり、天地の端に口が開いている。口はふさがないが、
 * 端から端まで見通せて、向こう側の背景が細い線のように見えることがないよう、空洞の真ん中(天地の中央)に、
 * 空洞の断面と同じ形の仕切りを表裏2枚(中の面は、どちら向きからでも見えるように)置く。
 */
export function buildPageStackGeometry(leftGeo, rightGeo) {
  const left = leftGeo.userData.stack;
  const right = rightGeo.userData.stack;
  const nL = leftGeo.attributes.position.count;
  const nR = rightGeo.attributes.position.count;

  // 一番上の紙の根元の頂点(面ごとに分かれているので複数ある)と、一番下の紙の根元の頂点(空洞の下の角)
  const topRoots = [];
  let bottomLeft = -1;
  let bottomRight = -1;
  [[left, 0], [right, nL]].forEach(([stack, offset], side) => {
    for (let i = 0; i < stack.u.length; i++) {
      if (stack.u[i] > ROOT_U) continue;
      if (stack.v[i] >= TOP_V) topRoots.push(offset + i);
      else if (stack.v[i] <= BOTTOM_V) {
        if (side === 0 && bottomLeft < 0) bottomLeft = offset + i;
        if (side === 1 && bottomRight < 0) bottomRight = offset + i;
      }
    }
  });
  const hasBaffle = bottomLeft >= 0 && bottomRight >= 0;
  const baffle = nL + nR; // 仕切りの頂点 6 つの先頭(表向き 3 つ + 裏向き 3 つ)
  const total = nL + nR + (hasBaffle ? 6 : 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
  const uv = new Float32Array(total * 2);
  uv.set(leftGeo.attributes.uv.array, 0);
  uv.set(rightGeo.attributes.uv.array, nL * 2);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  // 材質ごとの三角形の列(左の側面 / 左の上面と底面 / 右の側面 / 右の上面と底面 / 仕切り)
  const lists = [[], [], [], [], []];
  [leftGeo, rightGeo].forEach((block, side) => {
    const offset = side ? nL : 0;
    const index = block.index.array;
    block.groups.forEach(group => {
      const list = lists[side * 2 + (TOP_BOTTOM_FACES.has(group.materialIndex) ? 1 : 0)];
      for (let i = group.start; i < group.start + group.count; i++) list.push(index[i] + offset);
    });
  });
  if (hasBaffle) {
    // 左の下の角 → 右の下の角 → 谷、の順で、+z 向きの面。裏向きは、頂点の順を逆にする
    lists[BAFFLE_MATERIAL].push(baffle, baffle + 1, baffle + 2, baffle + 3, baffle + 4, baffle + 5);
  }

  const index = [];
  lists.forEach((list, material) => {
    if (list.length) geo.addGroup(index.length, list.length, material);
    list.forEach(i => index.push(i));
  });
  geo.setIndex(index);

  geo.userData.stackSeam = { left, right, nL, topRoots, bottomLeft, bottomRight, baffle: hasBaffle ? baffle : -1 };
  // OBJ 書き出しで、左右の束を、これまでどおり別々のオブジェクト名で書くための名前(材質の番号ごと)。
  // 仕切りは画面にだけ置くものなので、名前を付けず、書き出さない
  geo.userData.groupNames = ['LeftPageStack', 'LeftPageStack', 'RightPageStack', 'RightPageStack', null];
  return geo;
}

/**
 * 束の頂点を、今の形に更新する。左右の束は背表紙の座標系に直して並べ(根元の近くは真ん中へ寄せる)、
 * 一番上の紙の根元は、左右とも真ん中の同じ位置(book/stack.js の seamRoots の真ん中)にそろえる。
 * 仕切りは、左右の束の一番下の根元(空洞の下の角)と、その真ん中の位置を結ぶ三角形。
 */
export function updatePageStackGeometry(geo, dims, open, leftT, rightT) {
  const { left, right, nL, topRoots, bottomLeft, bottomRight, baffle } = geo.userData.stackSeam;
  const pos = geo.attributes.position.array;
  const pull = seamPull(dims, open, leftT, rightT);
  placeInSpine(pos, 0, left, -1, dims, open, leftT, pull);
  placeInSpine(pos, nL, right, 1, dims, open, rightT, pull);

  for (const i of topRoots) {
    pos[i * 3] = pull.x;
    pos[i * 3 + 1] = pull.y;
  }

  if (baffle >= 0) {
    const corners = [
      [pos[bottomLeft * 3], pos[bottomLeft * 3 + 1]],
      [pos[bottomRight * 3], pos[bottomRight * 3 + 1]],
      [pull.x, pull.y]
    ];
    // 表向き(左の下の角, 右の下の角, 谷)と、裏向き(左の下の角, 谷, 右の下の角)。どちらも天地の中央(z = 0)
    [0, 1, 2, 0, 2, 1].forEach((corner, n) => {
      const k = (baffle + n) * 3;
      pos[k] = corners[corner][0];
      pos[k + 1] = corners[corner][1];
      pos[k + 2] = 0;
    });
  }

  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
  if (geo.computeBoundingSphere) geo.computeBoundingSphere();
}
