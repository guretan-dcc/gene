// 本全体の組み立て
import { state, flipAnim } from '../state.js';
import { getBookDims } from './dimensions.js';
import { TURN_SEGMENTS } from '../config.js';
import { STACK_SEGMENTS } from './stack.js';
import { buildPageSurfaceGeometry, buildPageStackGeometry } from './seam.js';
import {
  buildPageBlockGeometryWithMorphs, buildPageSurfaceGeometryWithMorphs,
  buildTurningPageGeometryWithMorphs, buildTurningEdgeGeometryWithMorphs
} from './geometry.js';
import { makeToonMat } from './materials.js';
import { disposeObject3D, addCartoonCorners, addSimpleMetalEmblem } from './details.js';
import { shadeHex } from '../textures/canvas-utils.js';
import { createPageEdgeTexture, createFrontCoverTexture, createBackCoverTexture, createSpineCoverTexture } from '../textures/covers.js';
import { refreshPageTextures, updateBookPose } from '../animation/pose.js';
import { getTabSpreads, TAB_SIZE, TAB_COLORS } from './edge.js';
import { rig } from '../rig.js';

export function buildBook() {
  flipAnim.active = false;
  flipAnim.progress = 0;
  flipAnim.manualScrub = false;
  flipAnim.scrubProgress = 0;
  const scrubEl = document.getElementById('ctrl-flip-scrub');
  const scrubVal = document.getElementById('val-flip-scrub');
  if (scrubEl) scrubEl.value = '0';
  if (scrubVal) scrubVal.textContent = 'OFF';
  state.spreadVisual = state.currentSpread;

  if (rig.turningFrontMat && rig.turningFrontMat.map && rig.turningFrontMat.map !== rig.leftPageTex && rig.turningFrontMat.map !== rig.rightPageTex) {
    rig.turningFrontMat.map.dispose();
    rig.turningFrontMat.map = null;
  }
  if (rig.turningBackMat && rig.turningBackMat.map && rig.turningBackMat.map !== rig.leftPageTex && rig.turningBackMat.map !== rig.rightPageTex) {
    rig.turningBackMat.map.dispose();
    rig.turningBackMat.map = null;
  }
  if (rig.bookRoot) {
    rig.scene.remove(rig.bookRoot);
    disposeObject3D(rig.bookRoot);
  }
  if (rig.frontCoverTex) { rig.frontCoverTex.dispose(); rig.frontCoverTex = null; }
  if (rig.backCoverTex) { rig.backCoverTex.dispose(); rig.backCoverTex = null; }
  if (rig.spineCoverTex) { rig.spineCoverTex.dispose(); rig.spineCoverTex = null; }
  if (rig.leftEdgeTex) { rig.leftEdgeTex.dispose(); rig.leftEdgeTex = null; }
  if (rig.rightEdgeTex) { rig.rightEdgeTex.dispose(); rig.rightEdgeTex = null; }
  if (rig.turningEdgeTex) { rig.turningEdgeTex.dispose(); rig.turningEdgeTex = null; }

  rig.tabMeshes = [];

  const dims = getBookDims();
  // 紙面と束は同じ分割にする(束の上の面が紙面を突き抜けないように)
  const segX = STACK_SEGMENTS;
  const blockSegX = STACK_SEGMENTS;

  rig.bookRoot = new THREE.Group();
  rig.bookRoot.name = 'BookRoot';
  rig.scene.add(rig.bookRoot);

  rig.spineRig = new THREE.Group();
  rig.spineRig.name = 'SpineRig';
  rig.bookRoot.add(rig.spineRig);

  // Shared low-poly toon materials (front cover, back cover, spine match 100%)
  const coverMat = makeToonMat(state.coverColor);
  const metalMat = makeToonMat(state.metalColor);

  rig.leftEdgeTex = createPageEdgeTexture();
  rig.rightEdgeTex = createPageEdgeTexture();

  // Multi-material for page blocks: stripes ONLY on side edges, clean solid paper on top/bottom
  const makeBlockMaterials = edgeTex => {
    const sideMat = new THREE.MeshToonMaterial({
      color: new THREE.Color('#e3ded4'),
      map: edgeTex,
      gradientMap: rig.toonGradientTex,
      flatShading: state.flatShading
    });
    const capMat = new THREE.MeshToonMaterial({
      color: new THREE.Color(shadeHex(state.paperColor, -10)),
      gradientMap: rig.toonGradientTex,
      flatShading: state.flatShading
    });
    // BoxGeometry group order: +X, -X, +Y (top), -Y (bottom), +Z, -Z
    return [sideMat, sideMat, capMat, capMat, sideMat, sideMat];
  };

  const leftBlockMats = makeBlockMaterials(rig.leftEdgeTex);
  const rightBlockMats = makeBlockMaterials(rig.rightEdgeTex);

  rig.frontCoverTex = createFrontCoverTexture();
  const frontPlateMat = new THREE.MeshToonMaterial({
    map: rig.frontCoverTex,
    gradientMap: rig.toonGradientTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  rig.backCoverTex = createBackCoverTexture();
  const backPlateMat = new THREE.MeshToonMaterial({
    map: rig.backCoverTex,
    gradientMap: rig.toonGradientTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  rig.spineCoverTex = createSpineCoverTexture();
  const spinePlateMat = new THREE.MeshToonMaterial({
    map: rig.spineCoverTex,
    gradientMap: rig.toonGradientTex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  // -----------------------------------------------------------------------
  // A. FLAT SPINE (WITH FLUSH FOIL BANDS, NO PROTRUSION)
  // -----------------------------------------------------------------------
  rig.spineBoxMesh = new THREE.Mesh(
    new THREE.BoxGeometry(dims.spineFullW, dims.coverThick, dims.h),
    coverMat
  );
  rig.spineBoxMesh.name = 'SpineMesh';
  rig.spineBoxMesh.position.set(0, -dims.coverThick * 0.5, 0);
  rig.spineRig.add(rig.spineBoxMesh);

  const spinePlateGeo = new THREE.PlaneGeometry(dims.spineFullW, dims.h);
  spinePlateGeo.rotateX(Math.PI / 2);
  const spinePlateMesh = new THREE.Mesh(spinePlateGeo, spinePlateMat);
  spinePlateMesh.name = 'SpineFoilOverlay';
  spinePlateMesh.position.set(0, -dims.coverThick * 0.5 - 0.002, 0);
  rig.spineBoxMesh.add(spinePlateMesh);

  // -----------------------------------------------------------------------
  // B. LEFT COVER PIVOT (Front Cover when closed + Shape-Key Left Page Stack)
  // -----------------------------------------------------------------------
  rig.leftCoverPivot = new THREE.Group();
  rig.leftCoverPivot.name = 'LeftCoverPivot';
  rig.spineRig.add(rig.leftCoverPivot);

  const leftCoverMesh = new THREE.Mesh(
    new THREE.BoxGeometry(dims.w, dims.coverThick, dims.h),
    coverMat
  );
  leftCoverMesh.name = 'FrontCoverMesh';
  leftCoverMesh.position.set(-dims.w * 0.5, -dims.coverThick * 0.5, 0);
  rig.leftCoverPivot.add(leftCoverMesh);

  const frontExteriorGroup = new THREE.Group();
  frontExteriorGroup.name = 'FrontCoverDetails';
  frontExteriorGroup.position.set(-dims.w * 0.5, -dims.coverThick, 0);
  frontExteriorGroup.rotation.z = Math.PI;
  rig.leftCoverPivot.add(frontExteriorGroup);

  const frontPlateGeo = new THREE.PlaneGeometry(dims.w, dims.h);
  frontPlateGeo.rotateX(-Math.PI / 2);
  const frontPlateMesh = new THREE.Mesh(frontPlateGeo, frontPlateMat);
  frontPlateMesh.name = 'FrontCoverFoilOverlay';
  frontPlateMesh.position.set(0, 0.002, 0);
  frontExteriorGroup.add(frontPlateMesh);

  if (state.corners !== 'none') {
    addCartoonCorners(frontExteriorGroup, dims.w, dims.h, metalMat, state.corners);
  }
  if (state.emblem !== 'none') {
    addSimpleMetalEmblem(frontExteriorGroup, metalMat, coverMat, state.emblem, dims.h);
  }

  // Left page block (形は開き具合から計算。書き出し用に Closed_Thick, Open_Thin, Open_Thick のシェイプキーも持つ)
  const leftBlockGeo = buildPageBlockGeometryWithMorphs(dims, true, blockSegX);
  rig.leftBlockMesh = new THREE.Mesh(leftBlockGeo, leftBlockMats);
  rig.leftBlockMesh.name = 'LeftPageStack';
  rig.leftCoverPivot.add(rig.leftBlockMesh);

  // Left UI page surface (形は開き具合から計算。書き出し用に Closed_Thick, Open_Thin, Open_Thick のシェイプキーも持つ)
  const leftPageGeo = buildPageSurfaceGeometryWithMorphs(dims, true, segX);
  const leftPageMat = new THREE.MeshToonMaterial({
    color: new THREE.Color('#e8e3da'),
    gradientMap: rig.toonGradientTex
  });
  rig.leftPageMesh = new THREE.Mesh(leftPageGeo, leftPageMat);
  rig.leftPageMesh.name = 'LeftPageUI';
  rig.leftCoverPivot.add(rig.leftPageMesh);

  // -----------------------------------------------------------------------
  // C. RIGHT COVER PIVOT (Back Cover when closed + Shape-Key Right Page Stack)
  // -----------------------------------------------------------------------
  rig.rightCoverPivot = new THREE.Group();
  rig.rightCoverPivot.name = 'RightCoverPivot';
  rig.spineRig.add(rig.rightCoverPivot);

  const rightCoverMesh = new THREE.Mesh(
    new THREE.BoxGeometry(dims.w, dims.coverThick, dims.h),
    coverMat
  );
  rightCoverMesh.name = 'BackCoverMesh';
  rightCoverMesh.position.set(dims.w * 0.5, -dims.coverThick * 0.5, 0);
  rig.rightCoverPivot.add(rightCoverMesh);

  const backExteriorGroup = new THREE.Group();
  backExteriorGroup.name = 'BackCoverDetails';
  backExteriorGroup.position.set(dims.w * 0.5, -dims.coverThick, 0);
  backExteriorGroup.rotation.z = Math.PI;
  rig.rightCoverPivot.add(backExteriorGroup);

  const backPlateGeo = new THREE.PlaneGeometry(dims.w, dims.h);
  backPlateGeo.rotateX(-Math.PI / 2);
  const backPlateMesh = new THREE.Mesh(backPlateGeo, backPlateMat);
  backPlateMesh.name = 'BackCoverFoilOverlay';
  backPlateMesh.position.set(0, 0.002, 0);
  backExteriorGroup.add(backPlateMesh);

  if (state.corners !== 'none') {
    addCartoonCorners(backExteriorGroup, dims.w, dims.h, metalMat, state.corners);
  }

  // Right page block (形は開き具合から計算。書き出し用に Closed_Thick, Open_Thin, Open_Thick のシェイプキーも持つ)
  const rightBlockGeo = buildPageBlockGeometryWithMorphs(dims, false, blockSegX);
  rig.rightBlockMesh = new THREE.Mesh(rightBlockGeo, rightBlockMats);
  rig.rightBlockMesh.name = 'RightPageStack';
  rig.rightCoverPivot.add(rig.rightBlockMesh);

  // Right UI page surface (形は開き具合から計算。書き出し用に Closed_Thick, Open_Thin, Open_Thick のシェイプキーも持つ)
  const rightPageGeo = buildPageSurfaceGeometryWithMorphs(dims, false, segX);
  const rightPageMat = new THREE.MeshToonMaterial({
    color: new THREE.Color('#e8e3da'),
    gradientMap: rig.toonGradientTex
  });
  rig.rightPageMesh = new THREE.Mesh(rightPageGeo, rightPageMat);
  rig.rightPageMesh.name = 'RightPageUI';
  rig.rightCoverPivot.add(rig.rightPageMesh);

  // 画面には、左右の束を1つにまとめたメッシュを出す(一番上の紙の根元を左右で同じ位置の頂点にそろえる。book/seam.js)。
  // 材質は左右の束と同じものを使うので、縞や色の差し替えはそのまま効く。
  // 元の LeftPageStack / RightPageStack は、書き出し(シェイプキー付き GLB)用に形を更新し続けるが、画面には出さない。
  // 束の材質: [左の側面(縞), 左の上面と底面, 右の側面(縞), 右の上面と底面, 綴じ目の下の空洞の仕切り(背表紙の内側に見えるよう表紙の色)]
  rig.pageStackMesh = new THREE.Mesh(
    buildPageStackGeometry(leftBlockGeo, rightBlockGeo),
    [leftBlockMats[0], leftBlockMats[2], rightBlockMats[0], rightBlockMats[2], coverMat]
  );
  rig.pageStackMesh.name = 'PageStacks';
  rig.spineRig.add(rig.pageStackMesh);
  rig.leftBlockMesh.visible = false;
  rig.rightBlockMesh.visible = false;

  // -----------------------------------------------------------------------
  // D. INDEX TABS (見出しタブ。位置は pose.js で束の端に合わせる)
  // -----------------------------------------------------------------------
  if (state.tabs) {
    getTabSpreads(state.spreads).forEach((spreadIndex, i) => {
      const geometry = new THREE.BoxGeometry(TAB_SIZE.w, TAB_SIZE.h, TAB_SIZE.d);
      const material = makeToonMat(TAB_COLORS[i % TAB_COLORS.length]);
      // 左右どちらの束にも付けられるように2つ作り、片方だけ表示する
      const [left, right] = [rig.leftCoverPivot, rig.rightCoverPivot].map((pivot, side) => {
        const tab = new THREE.Mesh(geometry, material);
        tab.name = `IndexTab_${i + 1}_${side ? 'Right' : 'Left'}`;
        pivot.add(tab);
        return tab;
      });
      // めくっている紙が空中にある間は、紙といっしょに動かす3つめ(位置は背表紙の座標系。book/tab-ride.js)
      const turn = new THREE.Mesh(geometry, material);
      turn.name = `IndexTab_${i + 1}_Turning`;
      turn.visible = false;
      rig.spineRig.add(turn);
      rig.tabMeshes.push({ left, right, turn });
    });
  }

  // -----------------------------------------------------------------------
  // E. SHAPE-KEY TURNING PAGE SHEET (Progressive MorphTargets: Turn_08..100)
  // -----------------------------------------------------------------------
  rig.turningPageGroup = new THREE.Group();
  rig.turningPageGroup.name = 'TurningPageGroup';
  rig.turningPageGroup.position.set(0, dims.seamY, 0);
  rig.turningPageGroup.visible = false;
  rig.spineRig.add(rig.turningPageGroup);

  const turningFrontGeo = buildTurningPageGeometryWithMorphs(dims, false, TURN_SEGMENTS);
  const turningBackGeo = buildTurningPageGeometryWithMorphs(dims, true, TURN_SEGMENTS);

  rig.turningFrontMat = new THREE.MeshToonMaterial({
    color: new THREE.Color('#e8e3da'),
    gradientMap: rig.toonGradientTex,
    side: THREE.FrontSide
  });
  rig.turningBackMat = new THREE.MeshToonMaterial({
    color: new THREE.Color('#e8e3da'),
    gradientMap: rig.toonGradientTex,
    side: THREE.FrontSide
  });

  rig.turningFrontMesh = new THREE.Mesh(turningFrontGeo, rig.turningFrontMat);
  rig.turningFrontMesh.name = 'TurningPageFront';
  rig.turningBackMesh = new THREE.Mesh(turningBackGeo, rig.turningBackMat);
  rig.turningBackMesh.name = 'TurningPageBack';
  rig.turningPageGroup.add(rig.turningFrontMesh);
  rig.turningPageGroup.add(rig.turningBackMesh);

  // めくる紙の側面(小口・天地の端・根元)。表と裏の面の間をふさいで、紙に厚み(dims.pageThick)を持たせる
  rig.turningEdgeTex = createPageEdgeTexture();
  rig.turningEdgeMat = new THREE.MeshToonMaterial({
    color: new THREE.Color('#e3ded4'),
    map: rig.turningEdgeTex,
    gradientMap: rig.toonGradientTex,
    flatShading: state.flatShading,
    side: THREE.FrontSide
  });
  rig.turningEdgeMesh = new THREE.Mesh(buildTurningEdgeGeometryWithMorphs(dims, TURN_SEGMENTS), rig.turningEdgeMat);
  rig.turningEdgeMesh.name = 'TurningPageEdge';
  rig.turningPageGroup.add(rig.turningEdgeMesh);
  rig.pageStackMesh.material.push(rig.turningEdgeMat); // 束の材質の5番目: 綴じ目へ下りる紙の根元(紙の側面と同じ)

  // 画面には、左右の紙面とめくる紙を1つにまとめたメッシュを出す。めくる紙は根元まで元の厚みのままにして、
  // 左の紙面の根元を紙の表の面の根元の角、右の紙面の根元を裏の面の根元の角と、同じ位置の頂点にそろえる
  // (合わせ目に隙間ができないようにする。book/seam.js)。
  // 材質は元のメッシュと同じものを使うので、ページの絵や色の差し替えはそのまま効く。めくる紙の形は、元のメッシュの
  // シェイプキーの重みと位置から毎回作る。
  // 元の LeftPageUI / RightPageUI とめくる紙のメッシュは、書き出し(シェイプキー付き GLB)用に形を更新し続けるが、画面には出さない
  rig.pageSurfaceMesh = new THREE.Mesh(
    buildPageSurfaceGeometry(leftPageGeo, rightPageGeo, {
      group: rig.turningPageGroup,
      front: rig.turningFrontMesh,
      back: rig.turningBackMesh,
      edge: rig.turningEdgeMesh
    }),
    [leftPageMat, rightPageMat, rig.turningFrontMat, rig.turningBackMat, rig.turningEdgeMat]
  );
  rig.pageSurfaceMesh.name = 'PageSurfaces';
  rig.spineRig.add(rig.pageSurfaceMesh);
  rig.leftPageMesh.visible = false;
  rig.rightPageMesh.visible = false;
  rig.turningFrontMesh.visible = false;
  rig.turningBackMesh.visible = false;
  rig.turningEdgeMesh.visible = false;

  refreshPageTextures();
  updateBookPose();
}
