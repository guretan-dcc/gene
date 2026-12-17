// 綴じ目(左右の紙面が出会うところ)を一体に見せる、画面用のメッシュ
//  - PageSurfaces: 左右の紙面を1つのメッシュにまとめたもの。綴じ目の頂点は左右で同じ位置にそろえるので、合わせ目に隙間ができない
// 画面にだけ出す。書き出し(GLB)は、左右別々の紙面(シェイプキー付き)をそのまま書き出す(export/models.js)
import { foldAngle, stackProfile, stackPoint } from './stack.js';

// 左右の根元の位置がこれ以上離れていたら(めくる紙が空中にある間)、そのままにして頂点を寄せない
const WELD_TOLERANCE = 1e-7;
// 根元の頂点とみなす u の上限(u = 0 が根元)
const ROOT_U = 1e-6;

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
 * 表紙の座標系ではなく背表紙の座標系に直して並べる(表紙の回転と中心の位置は pose.js の updateBookPose と同じ)。
 * 左右の根元は、重なる(または触れる)ときは真ん中の同じ位置にそろえて、左右の紙面を1枚のようにつなぐ。
 */
export function updatePageSurfaceGeometry(geo, dims, open, leftT, rightT) {
  const { left, right, nL, roots } = geo.userData.seam;
  const fold = foldAngle(dims, open);
  const cos = Math.cos(fold);
  const sin = Math.sin(fold);
  const pos = geo.attributes.position.array;

  const place = (stack, dir, stackT, offset) => {
    const profile = stackProfile(dims, open, stackT);
    const pivotX = dir * dims.gutter; // 表紙の軸(背表紙の端)
    const s = dir * sin;              // 左の表紙は -fold、右は +fold だけ回る
    for (let i = 0; i < stack.u.length; i++) {
      const p = stackPoint(profile, dir, stack.u[i], 1);
      const y = p.y + stack.lift;
      const k = (offset + i) * 3;
      pos[k] = pivotX + p.x * cos - y * s;
      pos[k + 1] = p.x * s + y * cos;
      pos[k + 2] = stack.z[i];
    }
  };
  place(left, -1, leftT, 0);
  place(right, 1, rightT, nL);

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
