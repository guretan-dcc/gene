// 綴じ目(左右の紙面・左右の束が出会うところ)を一体に見せる、画面用のメッシュ
//  - PageSurfaces: 左右の紙面を1つのメッシュにまとめたもの。綴じ目の頂点は左右で同じ位置にそろえるので、合わせ目に隙間ができない
//  - PageStacks: 左右の束を1つのメッシュにまとめたもの。綴じ目の下の空洞の口(左右の束の端の面の間)は、
//    左右の束の端の面(小口の縞)を中心線まで延ばして、左右で同じ頂点につなぐ。端から見ても、縞がひと続きになる
// 画面にだけ出す。書き出し(GLB)は、左右別々の紙面・束(シェイプキー付き)をそのまま書き出す(export/models.js)
import { foldAngle, stackProfile, stackPoint, seamRoots } from './stack.js';

// 左右の根元の位置がこれ以上離れていたら(めくる紙が空中にある間は)、そのままにして頂点を寄せない
const WELD_TOLERANCE = 1e-7;
// 根元の頂点とみなす u の上限(u = 0 が根元)
const ROOT_U = 1e-6;
// BoxGeometry の面の順(+X, -X, +Y, -Y, +Z, -Z)のうち、上面と底面(紙の色)と、天地の端の面(小口の縞)
const TOP_BOTTOM_FACES = new Set([2, 3]);
const END_FACES = [4, 5];

/**
 * 表紙の座標系の束の頂点(u, v)を、背表紙の座標系(本の骨組み spineRig の中)に直して pos に書く。
 * 表紙の回転と中心の位置は pose.js の updateBookPose と同じ(左の表紙は -fold、右は +fold だけ回る)。
 */
function placeInSpine(pos, offset, stack, dir, dims, open, stackT) {
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const s = dir * Math.sin(fold);
  const profile = stackProfile(dims, open, stackT);
  const pivotX = dir * dims.gutter; // 表紙の軸(背表紙の端)
  for (let i = 0; i < stack.u.length; i++) {
    const p = stackPoint(profile, dir, stack.u[i], stack.v[i]);
    const y = p.y + stack.lift;
    const k = (offset + i) * 3;
    pos[k] = pivotX + p.x * cos - y * s;
    pos[k + 1] = p.x * s + y * cos;
    pos[k + 2] = stack.z[i];
  }
}

/**
 * 左右の紙面(userData.stack を持つ PlaneGeometry 由来のジオメトリ)を、1つのジオメトリにまとめる。
 * 頂点は左(0 〜)・右(nL 〜)の順。group で材質を分ける(左 = 0、右 = 1)。
 * 頂点の位置は updatePageSurfaceGeometry が、背表紙の座標系(本の骨組み spineRig の中)で毎回作る。
 */
export function buildPageSurfaceGeometry(leftGeo, rightGeo) {
  const left = leftGeo.userData.stack;
  const right = rightGeo.userData.stack;
  const nL = leftGeo.attributes.position.count;
  const nR = rightGeo.attributes.position.count;

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((nL + nR) * 3), 3));
  const uv = new Float32Array((nL + nR) * 2);
  uv.set(leftGeo.attributes.uv.array, 0);
  uv.set(rightGeo.attributes.uv.array, nL * 2);
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  const leftIndex = leftGeo.index.array;
  const rightIndex = rightGeo.index.array;
  const index = Array.from(leftIndex);
  for (let i = 0; i < rightIndex.length; i++) index.push(rightIndex[i] + nL);
  geo.setIndex(index);
  geo.addGroup(0, leftIndex.length, 0);
  geo.addGroup(leftIndex.length, rightIndex.length, 1);

  // 綴じ目の頂点(根元)を、天地の位置(z)が同じもの同士で左右の組にする
  const roots = [];
  for (let i = 0; i < nL; i++) {
    if (left.u[i] > ROOT_U) continue;
    for (let j = 0; j < nR; j++) {
      if (right.u[j] <= ROOT_U && Math.abs(right.z[j] - left.z[i]) < 1e-6) roots.push([i, nL + j]);
    }
  }
  geo.userData.seam = { left, right, nL, roots };
  // OBJ 書き出しで、これまでどおり左右の紙面を別々のオブジェクト名で書くための名前(材質の番号 = 左 0 / 右 1)
  geo.userData.groupNames = ['LeftPageUI', 'RightPageUI'];
  return geo;
}

/**
 * 紙面の頂点を、今の形に更新する。形は左右の束の一番上の紙(book/stack.js)と同じで、
 * 表紙の座標系ではなく背表紙の座標系に直して並べる。
 * 左右の根元は、重なる(または触れる)ときは真ん中の同じ位置にそろえて、左右の紙面を1枚のようにつなぐ。
 */
export function updatePageSurfaceGeometry(geo, dims, open, leftT, rightT) {
  const { left, right, nL, roots } = geo.userData.seam;
  const pos = geo.attributes.position.array;
  placeInSpine(pos, 0, left, -1, dims, open, leftT);
  placeInSpine(pos, nL, right, 1, dims, open, rightT);

  // 左の根元が右の根元より右へ出ている(重なっている)か触れているときは、2点を真ん中の同じ位置にする。
  // めくる紙が空中にある間は根元の間にすき間があくので、そのままにする(めくる紙の根元がふさぐ)
  for (const [a, b] of roots) {
    const ax = pos[a * 3];
    const bx = pos[b * 3];
    if (ax < bx - WELD_TOLERANCE) continue;
    const x = (ax + bx) * 0.5;
    const y = (pos[a * 3 + 1] + pos[b * 3 + 1]) * 0.5;
    pos[a * 3] = pos[b * 3] = x;
    pos[a * 3 + 1] = pos[b * 3 + 1] = y;
  }

  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
  if (geo.computeBoundingSphere) geo.computeBoundingSphere();
}

// 束の天地の端の面(face 番目の面)の、綴じ目側の根元の頂点を、下(v = 0)から上(v = 1)の順に返す
function rootColumn(geo, face) {
  const { u, v } = geo.userData.stack;
  const group = geo.groups.find(g => g.materialIndex === face);
  if (!group) return [];
  const index = geo.index.array;
  const found = new Set();
  for (let i = group.start; i < group.start + group.count; i++) {
    if (u[index[i]] <= ROOT_U) found.add(index[i]);
  }
  return Array.from(found).sort((a, b) => v[a] - v[b]);
}

/**
 * 左右の束(BoxGeometry 由来で userData.stack を持つもの)を、1つのジオメトリにまとめる。
 * 材質は 4 つ: [左の側面(縞), 左の上面と底面, 右の側面(縞), 右の上面と底面]。
 *
 * 綴じ目の下には、左右の束の根元の面に囲まれた三角形の空洞があり、天地の端から見ると口が開いている。
 * その口は、左右の束の端の面(縞のある面)を、根元の列から中心線まで水平に延ばしてふさぐ。
 * 縞のテクスチャ座標は根元の列と同じ(下から上へ v = 0 〜 1)なので、縞は端の面からそのまま続く。
 * 中心線の頂点は左右で同じものを使う(位置が必ず一致する)。
 * めくる紙が空中にある間は、左右の根元の上の角の間にすき間があくので、そこは上の面と同じ色の細い帯でふさぐ。
 */
export function buildPageStackGeometry(leftGeo, rightGeo) {
  const left = leftGeo.userData.stack;
  const right = rightGeo.userData.stack;
  const nL = leftGeo.attributes.position.count;
  const nR = rightGeo.attributes.position.count;

  // 左右それぞれの、天地の端の面の根元の列。頂点の番号は、まとめたジオメトリでの番号
  const ends = [];
  let total = nL + nR;
  for (const face of END_FACES) {
    const l = rootColumn(leftGeo, face);
    const r = rootColumn(rightGeo, face).map(i => i + nL);
    if (l.length < 2 || l.length !== r.length) continue;
    ends.push({
      sign: Math.sign(left.z[l[0]]),
      z: left.z[l[0]],
      left: l,
      right: r,
      center: l.map(() => total++), // 中心線の上の頂点(左右の端の面で共有する)
      lip: { left: total++, mid: total++, right: total++ } // 上の帯の頂点(左右の根元の上の角と、中心線の上の角)
    });
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(total * 3), 3));
  const uv = new Float32Array(total * 2);
  uv.set(leftGeo.attributes.uv.array, 0);
  uv.set(rightGeo.attributes.uv.array, nL * 2);
  // 中心線の頂点は、根元の列と同じ v(下から上へ)。縞は v だけで決まるので、u はどれでもよい
  ends.forEach(e => e.center.forEach((vertex, j) => {
    uv[vertex * 2] = 0.5;
    uv[vertex * 2 + 1] = left.v[e.left[j]];
  }));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));

  // 材質ごとの三角形の列(左の側面 / 左の上面と底面 / 右の側面 / 右の上面と底面)
  const lists = [[], [], [], []];
  [leftGeo, rightGeo].forEach((block, side) => {
    const offset = side ? nL : 0;
    const index = block.index.array;
    block.groups.forEach(group => {
      const list = lists[side * 2 + (TOP_BOTTOM_FACES.has(group.materialIndex) ? 1 : 0)];
      for (let i = group.start; i < group.start + group.count; i++) list.push(index[i] + offset);
    });
  });

  const quad = (list, a, b, c, d, reversed) => {
    if (reversed) list.push(a, c, b, a, d, c);
    else list.push(a, b, c, a, c, d);
  };
  ends.forEach(e => {
    // 端の面の延長。左の束は右へ、右の束は左へ延びて、端の面の外向き(e.sign)を向く
    [e.left, e.right].forEach((roots, side) => {
      for (let j = 0; j + 1 < roots.length; j++) {
        quad(lists[side * 2], roots[j], e.center[j], e.center[j + 1], roots[j + 1], (e.sign > 0) !== (side === 0));
      }
    });
  });
  // 上の帯。上向きの面で、左右の根元の上の角(lip.left / lip.right)と中心線(lip.mid)の間を、天地の端から端までふさぐ
  const near = ends.find(e => e.sign > 0);
  const far = ends.find(e => e.sign < 0);
  if (near && far) {
    lists[1].push(far.lip.left, near.lip.mid, far.lip.mid, far.lip.left, near.lip.left, near.lip.mid);
    lists[3].push(far.lip.mid, near.lip.right, far.lip.right, far.lip.mid, near.lip.mid, near.lip.right);
  }

  const index = [];
  lists.forEach((list, material) => {
    if (list.length) geo.addGroup(index.length, list.length, material);
    list.forEach(i => index.push(i));
  });
  geo.setIndex(index);

  geo.userData.stackSeam = { left, right, nL, ends, rows: ends.map(e => e.left.map(i => left.v[i])) };
  // OBJ 書き出しで、左右の束を、これまでどおり別々のオブジェクト名で書くための名前(材質の番号ごと)
  geo.userData.groupNames = ['LeftPageStack', 'LeftPageStack', 'RightPageStack', 'RightPageStack'];
  return geo;
}

/**
 * 束の頂点を、今の形に更新する。左右の束は背表紙の座標系に直して並べ、端の面の延長(中心線の頂点)は、
 * 左右の根元の真ん中(book/stack.js の seamRoots)に、根元の列と同じ高さで置く。
 */
export function updatePageStackGeometry(geo, dims, open, leftT, rightT) {
  const { left, right, nL, ends, rows } = geo.userData.stackSeam;
  const pos = geo.attributes.position.array;
  placeInSpine(pos, 0, left, -1, dims, open, leftT);
  placeInSpine(pos, nL, right, 1, dims, open, rightT);

  const roots = seamRoots(dims, open, leftT, rightT);
  const centerX = (roots.left + roots.right) * 0.5;
  const copy = (to, from) => {
    pos[to * 3] = pos[from * 3];
    pos[to * 3 + 1] = pos[from * 3 + 1];
    pos[to * 3 + 2] = pos[from * 3 + 2];
  };
  ends.forEach((e, n) => {
    e.center.forEach((vertex, j) => {
      pos[vertex * 3] = centerX;
      pos[vertex * 3 + 1] = rows[n][j] * roots.y;
      pos[vertex * 3 + 2] = e.z;
    });
    const top = e.left.length - 1;
    copy(e.lip.left, e.left[top]);
    copy(e.lip.mid, e.center[top]);
    copy(e.lip.right, e.right[top]);
  });

  geo.attributes.position.needsUpdate = true;
  geo.computeVertexNormals();
  if (geo.computeBoundingSphere) geo.computeBoundingSphere();
}
