// 開閉とシェイプキーの反映
import { TURN_STAGE_COUNT } from '../config.js';
import { state, flipAnim } from '../state.js';
import { getBookDims, getStackThicknesses, getStackSlope, getStackLength } from '../book/dimensions.js';
import { applyStackShape, foldAngle, valleyPoint } from '../book/stack.js';
import { createPageTexture } from '../textures/pages.js';
import { getTabSpreads, getTabPlacement } from '../book/edge.js';
import { rig } from '../rig.js';

export function refreshPageTextures() {
  const spread = state.spreads[state.currentSpread];
  if (!spread || !rig.leftPageMesh || !rig.rightPageMesh) return;

  const oldLeft = rig.leftPageTex;
  const oldRight = rig.rightPageTex;

  rig.leftPageTex = createPageTexture(spread.left, true, state.currentSpread * 2 + 1);
  rig.rightPageTex = createPageTexture(spread.right, false, state.currentSpread * 2 + 2);

  rig.leftPageMesh.material.map = rig.leftPageTex;
  rig.leftPageMesh.material.needsUpdate = true;

  rig.rightPageMesh.material.map = rig.rightPageTex;
  rig.rightPageMesh.material.needsUpdate = true;

  if (oldLeft) oldLeft.dispose();
  if (oldRight) oldRight.dispose();
}

/**
 * 左右の紙の束(と紙面)を、開き具合と束の厚みから作る。
 * 紙の長さは変わらず、根元は背表紙の面に沿って並ぶ(形の決め方は book/stack.js)。
 */
export function applyPageStack(dims, open) {
  if (!rig.leftBlockMesh || !rig.rightBlockMesh || !rig.leftPageMesh || !rig.rightPageMesh) return;

  const { leftT, rightT } = getStackThicknesses(dims);
  applyStackShape(rig.leftBlockMesh.geometry, dims, -1, open, leftT);
  applyStackShape(rig.leftPageMesh.geometry, dims, -1, open, leftT);
  applyStackShape(rig.rightBlockMesh.geometry, dims, 1, open, rightT);
  applyStackShape(rig.rightPageMesh.geometry, dims, 1, open, rightT);

  // Sync side page-layer stripe density with stack thickness (anchored at bottom cover)
  if (rig.leftEdgeTex) {
    rig.leftEdgeTex.repeat.set(1, Math.max(0.35, leftT * 4.2));
  }
  if (rig.rightEdgeTex) {
    rig.rightEdgeTex.repeat.set(1, Math.max(0.35, rightT * 4.2));
  }

  // 見出しタブを束の端に合わせる
  const tabSpreads = getTabSpreads(state.spreads);
  rig.tabMeshes.forEach((pair, i) => {
    if (i >= tabSpreads.length) return;
    const at = getTabPlacement(dims, open, i, tabSpreads, state.spreadVisual, state.spreads.length);
    pair.left.visible = at.left;
    pair.right.visible = !at.left;
    (at.left ? pair.left : pair.right).position.set(at.x, at.y, at.z);
  });

  // めくる紙の根元は、左右の束の一番上の紙の根元(綴じ目で重なる点)に合わせる
  if (rig.turningPageGroup) {
    const valley = valleyPoint(dims, open, leftT);
    rig.turningPageGroup.position.set(valley.x, valley.y + 0.009, 0);
  }

  updateShapeKeyReadout(open, leftT, rightT, flipAnim.active || flipAnim.manualScrub ? getActiveTurnProgress() : null);
}

export function getActiveTurnProgress() {
  if (flipAnim.manualScrub) return flipAnim.scrubProgress;
  const t = flipAnim.progress;
  const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  return flipAnim.dir === 1 ? ease : 1 - ease;
}

/**
 * Drives the turning page purely via its 6 progressive Shape Keys (Turn_17..Turn_100)
 * plus a spine-pivot tilt that matches both left & right dynamic stack heights seamlessly.
 */
export function applyTurningShapeKeys(p) {
  if (!rig.turningFrontMesh || !rig.turningBackMesh || !rig.turningPageGroup) return;
  const clamped = Math.max(0, Math.min(1, p));
  const scaled = clamped * TURN_STAGE_COUNT;
  const seg = Math.min(TURN_STAGE_COUNT - 1, Math.floor(scaled));
  const alpha = scaled - seg;

  for (let i = 0; i < TURN_STAGE_COUNT; i++) {
    rig.turningFrontMesh.morphTargetInfluences[i] = 0;
    rig.turningBackMesh.morphTargetInfluences[i] = 0;
  }

  // seg === 0 blends Basis (Turn_00) -> morph[0] (Turn_17)
  // seg > 0 blends morph[seg-1] -> morph[seg]
  if (seg === 0) {
    rig.turningFrontMesh.morphTargetInfluences[0] = alpha;
    rig.turningBackMesh.morphTargetInfluences[0] = alpha;
  } else {
    rig.turningFrontMesh.morphTargetInfluences[seg - 1] = 1 - alpha;
    rig.turningBackMesh.morphTargetInfluences[seg - 1] = 1 - alpha;
    rig.turningFrontMesh.morphTargetInfluences[seg] = alpha;
    rig.turningBackMesh.morphTargetInfluences[seg] = alpha;
  }

  // Exact rigid spine tilt so p=0 matches right stack slope and p=1 matches left stack slope
  const dims = getBookDims();
  const { leftT, rightT } = getStackThicknesses(dims);
  const slopeMid = getStackSlope(dims.halfT, dims);
  const slopeRight = getStackSlope(rightT, dims);
  const slopeLeft = getStackSlope(leftT, dims);
  rig.turningPageGroup.rotation.z = (slopeRight - slopeMid) * (1 - clamped) - (slopeLeft - slopeMid) * clamped;

  // 紙の長さは左右の束の一番上の紙の長さに合わせ、めくりの間は滑らかに変える(形はそのまま拡縮するだけなので、どちらの端でも束の紙とぴったり重なる)
  const lengthRight = getStackLength(rightT, dims);
  const lengthLeft = getStackLength(leftT, dims);
  const scale = ((1 - clamped) * lengthRight + clamped * lengthLeft) / dims.pageW;
  rig.turningPageGroup.scale.set(scale, scale, 1);
}

export function updateShapeKeyReadout(open, leftT, rightT, turnP) {
  const box = document.getElementById('shapekey-readout');
  if (!box) return;
  const stackLine = `Stack: 開き ${Math.round(open * 100)}% | 厚み 左 ${leftT.toFixed(2)} / 右 ${rightT.toFixed(2)}`;
  let turnLine = 'TurnPage: 待機中 (非表示)';
  if (turnP !== null && rig.turningFrontMesh) {
    const names = ['Turn_17', 'Turn_33', 'Turn_50', 'Turn_67', 'Turn_83', 'Turn_100'];
    const activeParts = [];
    for (let i = 0; i < TURN_STAGE_COUNT; i++) {
      const w = rig.turningFrontMesh.morphTargetInfluences[i];
      if (w > 0.005) activeParts.push(`${names[i]} ${w.toFixed(2)}`);
    }
    if (activeParts.length === 0) activeParts.push('Turn_00 (Basis) 1.00');
    turnLine = `TurnPage: ${activeParts.join(' + ')}`;
  }
  box.innerHTML = `${stackLine}<br />${turnLine}`;
}

export function updateBookPose() {
  if (!rig.spineRig || !rig.leftCoverPivot || !rig.rightCoverPivot) return;
  const dims = getBookDims();
  const open = Math.max(0, Math.min(1, state.openCurrent));
  // 開き切っても dims.restFold だけ残る(完全に平らには開かない)
  const fold = foldAngle(dims, open);
  const sinA = Math.sin(fold);

  // 表紙の縁は背表紙の面から一定の距離にあり、背表紙と一緒に回る
  rig.leftCoverPivot.position.set(-dims.gutter, 0, 0);
  rig.leftCoverPivot.rotation.z = -fold;

  rig.rightCoverPivot.position.set(dims.gutter, 0, 0);
  rig.rightCoverPivot.rotation.z = fold;

  if (rig.spineBoxMesh) {
    rig.spineBoxMesh.visible = true;
    rig.spineBoxMesh.scale.set(1, 1, 1);
  }

  // 背表紙は、開き切ったとき(傾きの分だけ残る)に原点、閉じたときに表紙の幅の半分だけ左へ来る(どちらも本が中央に収まる)
  const rest = Math.sin(dims.restFold);
  rig.spineRig.rotation.z = -fold;
  rig.spineRig.position.x = -dims.w * 0.5 * (sinA - rest) / (1 - rest);
  rig.spineRig.position.y = 0;

  applyPageStack(dims, open);
}
