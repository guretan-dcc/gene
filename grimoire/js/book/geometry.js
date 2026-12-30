// シェイプキー(MorphTarget)付きのメッシュ
import { TURN_STAGE_COUNT } from '../config.js';
import { sampleTurnPageCurve, evalCurveAt } from './curves.js';
import { smooth01 } from './dimensions.js';
import { applyStackShape, buildStackKeys, segmentU, stackEdgePoint } from './stack.js';

// 束の紙面は、束の一番上の紙からこれだけ浮かせる(束の本体の上面と重ならないように)
export const PAGE_SURFACE_LIFT = 0.004;

/**
 * Computes exact smooth vertex normals for a morph target position array.
 */
export function computeMorphNormals(baseGeo, targetPosArray) {
  const scratch = new THREE.BufferGeometry();
  scratch.setAttribute('position', new THREE.BufferAttribute(new Float32Array(targetPosArray), 3));
  if (baseGeo.index) scratch.setIndex(baseGeo.index);
  scratch.computeVertexNormals();
  const normArr = new Float32Array(scratch.attributes.normal.array);
  scratch.dispose();
  return normArr;
}

/**
 * 束の頂点ごとの (u, v, z) を覚えさせ、閉じた薄い形にして、書き出し用のシェイプキーを付ける。
 * 画面の形は stack.js の applyStackShape が開き具合ごとに作る(キーでは途中の形を正確に作れないため)。
 * uOf は segX 等分の位置を返し、実際の位置は segmentU で根元の側を細かくする。
 */
function setupStackGeometry(geo, dims, isLeft, segX, uOf, vOf, lift) {
  const base = geo.attributes.position;
  const count = base.count;
  const u = new Float32Array(count);
  const v = new Float32Array(count);
  const z = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    u[i] = segmentU(Math.round(uOf(base.array[i * 3]) * segX), segX);
    v[i] = vOf(base.array[i * 3 + 1]);
    z[i] = base.array[i * 3 + 2];
  }
  geo.userData.stack = { u, v, z, lift };
  const dir = isLeft ? -1 : 1;
  applyStackShape(geo, dims, dir, 0, dims.minT);

  const { basis, keys } = buildStackKeys(geo, dims, dir);
  geo.userData.stack.basis = basis;
  geo.morphAttributes.position = keys.map(k => {
    const attr = new THREE.BufferAttribute(k.positions, 3);
    attr.name = k.name;
    return attr;
  });
  geo.morphAttributes.normal = keys.map(k => new THREE.BufferAttribute(computeMorphNormals(geo, k.positions), 3));
  geo.morphTargetsRelative = false;
}

/**
 * Builds a left or right page block. The live shape is set by applyStackShape (stack.js);
 * Closed_Thick / Open_Thin / Open_Thick are kept as Shape Keys for the GLB export.
 */
export function buildPageBlockGeometryWithMorphs(dims, isLeft, segX) {
  const geo = new THREE.BoxGeometry(dims.pageW, 1, dims.pageH, segX, 4, 1);
  const uOf = bx => (isLeft ? (dims.pageW * 0.5 - bx) / dims.pageW : (bx + dims.pageW * 0.5) / dims.pageW);
  const vOf = by => Math.max(0, Math.min(1, by + 0.5));
  setupStackGeometry(geo, dims, isLeft, segX, uOf, vOf, 0);
  return geo;
}

/**
 * Builds a left or right UI page surface (the top of the stack).
 */
export function buildPageSurfaceGeometryWithMorphs(dims, isLeft, segX) {
  const geo = new THREE.PlaneGeometry(dims.pageW, dims.pageH, segX, 1);
  geo.rotateX(-Math.PI / 2);
  const uOf = bx => (isLeft ? (dims.pageW * 0.5 - bx) / dims.pageW : (bx + dims.pageW * 0.5) / dims.pageW);
  setupStackGeometry(geo, dims, isLeft, segX, uOf, () => 1, PAGE_SURFACE_LIFT);
  // ページの絵が伸び縮みしないよう、絵の横の位置も紙の上の位置に合わせる(左ページは根元が右端)
  const { u } = geo.userData.stack;
  const uv = geo.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setX(i, isLeft ? 1 - u[i] : u[i]);
  return geo;
}

// めくる紙の厚み(表の面と裏の面の間)。厚みが 0 でも、2 つの面が重ならないよう最低限だけ離す
const TURN_FACE_GAP = 0.0028;
// めくる紙が束に載っているとき(p=0 の表の面、p=1 の裏の面)に、束の紙面よりさらに浮かせる量(重なって点滅しないように)
const TURN_SURFACE_CLEARANCE = 0.002;
// 基準の曲線からの浮き。束の紙面(PAGE_SURFACE_LIFT)のすぐ上に紙の面が来る高さ
const TURN_REST_LIFT = PAGE_SURFACE_LIFT + TURN_SURFACE_CLEARANCE;
// 紙の下側が、谷(めくる紙の座標で y = 0)よりこれだけ下までしか出ないようにする。
// 束の下側(空洞の天井)は、谷から外へ向かって下がる屋根のような形なので、
// 紙を谷の高さより上に収めれば、紙は束の中か谷の上にあり、束の下の空洞へはみ出さない
const TURN_ROOT_FLOOR = -0.0008;
// 側面の縞は、紙1枚の厚みの間に縞1本分(テクスチャは縞が 16 本)
export const TURN_EDGE_V = 1 / 16;
// 束の上に載っているとき、紙の天地の端の面が束の側面と同じ平面にならないよう、紙の高さを両側から少しだけ詰める
const TURN_Z_INSET = 0.0015;

// めくる紙の高さ(天地)。紙の側面の組み立てと同じ値を使う
function turnPageHeight(dims) {
  return dims.pageH - TURN_Z_INSET * 2;
}

export function turnSlabThickness(dims) {
  return Math.max(dims.pageThick || 0, TURN_FACE_GAP);
}

// 束の小口は斜めなので、紙1枚の厚みのあいだに端がずれる長さ(束の厚みが中央で開き切ったとき)
function turnEdgeSlant(dims) {
  const h = Math.min(dims.pageThick || 0, dims.halfT);
  const below = stackEdgePoint(dims, 1, dims.halfT, 1 - h / dims.halfT);
  return below.x - stackEdgePoint(dims, 1, dims.halfT, 1).x;
}

/**
 * めくる紙の、表(front)または裏(back)の面の上の1点(めくる紙の座標系)。
 * 基準の曲線 ref は、紙が右の束に載っているとき(p=0)は表の面、左の束に載っているとき(p=1)は裏の面が、束の一番上の紙に重なる。
 * 表と裏の面は、曲線の法線 n(p=0 では上向き、p=1 では下向き)の方向に、次の位置にある(L = TURN_REST_LIFT)。
 *   表の面: L から thick - L へ
 *   裏の面: L - thick から -L へ
 * どちらも p に比例して動くので、間隔は常に thick のまま、
 * p=0 では表の面が右の束の紙面のすぐ上(L)に来て、紙の本体は束の中。
 * p=1 では上を向く裏の面が、厚みの増えた左の束の紙面のすぐ上(法線の向きで -L)に来て、紙の本体は束の中、になる。
 * どちらの端でも、めくる紙は束の紙面と同じ高さに載るので、めくり始め・終わりで紙が浮いたり沈んだりしない。
 *
 * 束に載っているときは、下になる面(p=0 の裏、p=1 の表)の端を、束の小口の斜め(slant)の分だけ外へ出して、
 * 束の一番上の紙1枚と同じ斜め切りの端にする。めくりの真ん中では、端はまっすぐ切った形になる(紙の長さは増やさない)。
 *
 * 根元(綴じ目)は、めくる紙の座標の原点(谷)に差し込む。紙の下側は谷より下へ出さない(TURN_ROOT_FLOOR)。
 */
function slabPoint(curvePts, u, z, side, p, thick, slant) {
  const pt = evalCurveAt(curvePts, u);
  const tx = Math.cos(pt.theta);
  const ty = Math.sin(pt.theta);
  const front = TURN_REST_LIFT + (thick - 2 * TURN_REST_LIFT) * p;
  const offset = side === 'front' ? front : front - thick;
  const under = side === 'front' ? smooth01(0.5, 1, p) : 1 - smooth01(0, 0.5, p);
  const along = slant * under * u * u;
  return [pt.x - ty * offset + tx * along, Math.max(TURN_ROOT_FLOOR, pt.y + tx * offset + ty * along), z];
}

// 位置の配列(各段階 p ごと)から、シェイプキー付きのジオメトリにする
function applyTurnMorphs(geo, stagePositions) {
  const stageNames = ['Turn_17', 'Turn_33', 'Turn_50', 'Turn_67', 'Turn_83', 'Turn_100'];
  const morphPos = [];
  const morphNorm = [];
  for (let s = 1; s <= TURN_STAGE_COUNT; s++) {
    const targetPos = stagePositions(s / TURN_STAGE_COUNT);
    const posAttr = new THREE.BufferAttribute(targetPos, 3);
    posAttr.name = stageNames[s - 1];
    morphPos.push(posAttr);
    morphNorm.push(new THREE.BufferAttribute(computeMorphNormals(geo, targetPos), 3));
  }
  geo.morphAttributes.position = morphPos;
  geo.morphAttributes.normal = morphNorm;
  geo.morphTargetsRelative = false;
}

/**
 * Builds the turning page front or back surface with 6 progressive Shape Keys:
 *   Basis:    Turn_00 (resting on right page)
 *   morph[0]: Turn_17
 *   morph[1]: Turn_33
 *   morph[2]: Turn_50 (upright curved mid-turn)
 *   morph[3]: Turn_67
 *   morph[4]: Turn_83
 *   morph[5]: Turn_100 (resting on left page)
 * Back face reverses winding and bakes u = 1 - u directly into UV for clean GLB/Unity export.
 * 表と裏の面は紙の厚み(dims.pageThick)だけ離れていて、その間は buildTurningEdgeGeometryWithMorphs の側面でふさぐ。
 */
export function buildTurningPageGeometryWithMorphs(dims, isBack, segX) {
  const geo = new THREE.PlaneGeometry(dims.pageW, turnPageHeight(dims), segX, 1);
  geo.rotateX(-Math.PI / 2);

  if (isBack) {
    // Reverse triangle winding so Back face uses standard FrontSide culling & outward normals
    const idx = geo.index;
    for (let i = 0; i < idx.count; i += 3) {
      const b = idx.getX(i + 1);
      const c = idx.getX(i + 2);
      idx.setX(i + 1, c);
      idx.setX(i + 2, b);
    }
    idx.needsUpdate = true;
  }

  const baseSrc = Float32Array.from(geo.attributes.position.array);
  const count = geo.attributes.position.count;
  const thick = turnSlabThickness(dims);
  const slant = turnEdgeSlant(dims);

  // 頂点ごとの、根元(0)〜小口(1)の位置。画面用のメッシュ(book/seam.js)が、根元の頂点を見つけるのに使う。
  // 絵の横の位置もこれに合わせる(裏は左右反転。no repeat.x = -1 shader/GLB issues)
  const u = new Float32Array(count);
  const uv = geo.attributes.uv;
  for (let i = 0; i < count; i++) {
    u[i] = segmentU(Math.round((baseSrc[i * 3] / dims.pageW + 0.5) * segX), segX);
    uv.setX(i, isBack ? 1 - u[i] : u[i]);
  }
  uv.needsUpdate = true;

  const makeStagePositions = p => {
    const curvePts = sampleTurnPageCurve(segX, p, dims);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr.set(slabPoint(curvePts, u[i], baseSrc[i * 3 + 2], isBack ? 'back' : 'front', p, thick, slant), i * 3);
    }
    return arr;
  };

  geo.setAttribute('position', new THREE.BufferAttribute(makeStagePositions(0), 3));
  geo.computeVertexNormals();
  applyTurnMorphs(geo, makeStagePositions);
  geo.userData.turn = { u };
  return geo;
}

/**
 * めくる紙の側面(小口・天地の端・根元)。表の面と裏の面の間をふさいで、紙を厚みのある板にする。
 * 面ごとに頂点を分けて、辺は角のまま(なめらかにつながない)。表・裏の面と同じシェイプキーで動く。
 */
export function buildTurningEdgeGeometryWithMorphs(dims, segX) {
  const half = turnPageHeight(dims) * 0.5;
  const thick = turnSlabThickness(dims);
  const slant = turnEdgeSlant(dims);
  const verts = []; // { u, z, side }
  const uvs = [];
  const index = [];
  const add = (u, z, side, uvx) => {
    verts.push({ u, z, side });
    uvs.push(uvx, side === 'front' ? 0 : TURN_EDGE_V);
    return verts.length - 1;
  };
  const tri = (a, b, c) => index.push(a, b, c);

  // 天地の端(z = +half は手前、-half は奥)。外向きの法線は手前が +z、奥が -z
  for (const sign of [1, -1]) {
    const rows = [];
    for (let i = 0; i <= segX; i++) {
      const u = segmentU(i, segX);
      rows.push([add(u, sign * half, 'front', u), add(u, sign * half, 'back', u)]);
    }
    for (let i = 0; i < segX; i++) {
      const [f0, b0] = rows[i];
      const [f1, b1] = rows[i + 1];
      if (sign > 0) { tri(f0, b0, b1); tri(f0, b1, f1); } else { tri(f0, b1, b0); tri(f0, f1, b1); }
    }
  }
  // 小口(u = 1。外向きは紙の向き)と根元(u = 0。外向きは逆)
  for (const u of [1, 0]) {
    const f0 = add(u, -half, 'front', 0);
    const f1 = add(u, half, 'front', 1);
    const b0 = add(u, -half, 'back', 0);
    const b1 = add(u, half, 'back', 1);
    if (u === 1) { tri(f0, b1, b0); tri(f0, f1, b1); } else { tri(f0, b0, b1); tri(f0, b1, f1); }
  }

  const count = verts.length;
  const makeStagePositions = p => {
    const curvePts = sampleTurnPageCurve(segX, p, dims);
    const arr = new Float32Array(count * 3);
    verts.forEach((v, i) => arr.set(slabPoint(curvePts, v.u, v.z, v.side, p, thick, slant), i * 3));
    return arr;
  };

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(makeStagePositions(0), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  applyTurnMorphs(geo, makeStagePositions);
  // 頂点ごとの根元〜小口の位置と、表(0)・裏(1)のどちらの面の側か。画面用のメッシュ(book/seam.js)が使う
  geo.userData.turn = { u: Float32Array.from(verts, v => v.u), face: Uint8Array.from(verts, v => (v.side === 'front' ? 0 : 1)) };
  return geo;
}
