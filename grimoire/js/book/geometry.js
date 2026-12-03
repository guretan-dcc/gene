// シェイプキー(MorphTarget)付きのメッシュ
import { TURN_STAGE_COUNT } from '../config.js';
import { sampleTurnPageCurve, evalCurveAt } from './curves.js';
import { applyStackShape, buildStackKeys } from './stack.js';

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
 */
function setupStackGeometry(geo, dims, isLeft, uOf, vOf, lift) {
  const base = geo.attributes.position;
  const count = base.count;
  const u = new Float32Array(count);
  const v = new Float32Array(count);
  const z = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    u[i] = uOf(base.array[i * 3]);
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
  setupStackGeometry(geo, dims, isLeft, uOf, vOf, 0);
  return geo;
}

/**
 * Builds a left or right UI page surface (the top of the stack).
 */
export function buildPageSurfaceGeometryWithMorphs(dims, isLeft, segX) {
  const geo = new THREE.PlaneGeometry(dims.pageW, dims.pageH, segX, 1);
  geo.rotateX(-Math.PI / 2);
  const uOf = bx => (isLeft ? (dims.pageW * 0.5 - bx) / dims.pageW : (bx + dims.pageW * 0.5) / dims.pageW);
  setupStackGeometry(geo, dims, isLeft, uOf, () => 1, 0.004);
  return geo;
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
 */
export function buildTurningPageGeometryWithMorphs(dims, isBack, segX) {
  const geo = new THREE.PlaneGeometry(dims.pageW, dims.pageH, segX, 1);
  geo.rotateX(-Math.PI / 2);

  if (isBack) {
    // Flip U directly in geometry UV (no repeat.x = -1 shader/GLB issues)
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) {
      uv.setX(i, 1 - uv.getX(i));
    }
    uv.needsUpdate = true;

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
  const normalOffset = isBack ? -0.0014 : 0.0014;

  const makeStagePositions = p => {
    const curvePts = sampleTurnPageCurve(segX, p, dims);
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const bx = baseSrc[i * 3];
      const bz = baseSrc[i * 3 + 2];
      const u = (bx + dims.pageW * 0.5) / dims.pageW;
      const pt = evalCurveAt(curvePts, u);
      const nx = -Math.sin(pt.theta);
      const ny = Math.cos(pt.theta);
      arr[i * 3] = pt.x + nx * normalOffset;
      arr[i * 3 + 1] = pt.y + ny * normalOffset;
      arr[i * 3 + 2] = bz;
    }
    return arr;
  };

  const posBasis = makeStagePositions(0);
  geo.setAttribute('position', new THREE.BufferAttribute(posBasis, 3));
  geo.computeVertexNormals();

  const stageNames = ['Turn_17', 'Turn_33', 'Turn_50', 'Turn_67', 'Turn_83', 'Turn_100'];
  const morphPos = [];
  const morphNorm = [];

  for (let s = 1; s <= TURN_STAGE_COUNT; s++) {
    const p = s / TURN_STAGE_COUNT;
    const targetPos = makeStagePositions(p);
    const posAttr = new THREE.BufferAttribute(targetPos, 3);
    posAttr.name = stageNames[s - 1];
    morphPos.push(posAttr);
    morphNorm.push(new THREE.BufferAttribute(computeMorphNormals(geo, targetPos), 3));
  }

  geo.morphAttributes.position = morphPos;
  geo.morphAttributes.normal = morphNorm;
  geo.morphTargetsRelative = false;
  return geo;
}
