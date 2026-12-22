// 開閉とシェイプキーの反映
import { TURN_STAGE_COUNT } from '../config.js';
import { state, flipAnim } from '../state.js';
import { getBookDims, getStackThicknesses, getLeafPose } from '../book/dimensions.js';
import { applyStackShape, foldAngle, valleyPoint } from '../book/stack.js';
import { updatePageSurfaceGeometry, updatePageStackGeometry } from '../book/seam.js';
import { turnStageWeights } from '../book/curves.js';
import { createPageTexture } from '../textures/pages.js';
import { getTabSpreads, getTabPlacement, getTurningTab } from '../book/edge.js';
import { getRidingTabPose } from '../book/tab-ride.js';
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

  // めくっている最中は、紙の動きに合わせて左右の束の厚みが変わる(book/dimensions.js の getStackThicknesses)
  const turn = getTurnState();
  const stack = getStackThicknesses(dims, turn);
  const { leftT, rightT } = stack;
  applyStackShape(rig.leftBlockMesh.geometry, dims, -1, open, leftT);
  applyStackShape(rig.leftPageMesh.geometry, dims, -1, open, leftT);
  applyStackShape(rig.rightBlockMesh.geometry, dims, 1, open, rightT);
  applyStackShape(rig.rightPageMesh.geometry, dims, 1, open, rightT);

  // めくる紙の根元は、左右の束の一番上の紙の根元(綴じ目で重なる点)=谷に差し込む。
  // 紙が空中にある間は、左右の根元の間に紙1枚ぶんのすき間があくので、その真ん中に紙を立てる。
  // 位置は束の厚み(紙が離れた瞬間・降りた瞬間に一度に変わる)ではなく、なめらかに変わる leafLeftT / leafRightT で決める。
  // 一度に変わる厚みで決めると、離れた瞬間・降りた瞬間に紙が横へずれて、下の見出しタブの見える長さが変わってしまう。
  // (画面に出す紙面のメッシュが、めくる紙の位置から形を作るので、先に位置を決める)
  if (rig.turningPageGroup) {
    const valley = valleyPoint(dims, open, stack.leafLeftT, stack.leafRightT);
    rig.turningPageGroup.position.set(valley.x, valley.y, 0);
  }

  // 画面に出す、綴じ目が一体の紙面(めくる紙を含む)と束(book/seam.js)。
  // 綴じ目の頂点は、左右の紙面・めくる紙の根元・左右の束で、同じ位置にそろえる
  const seam = rig.pageSurfaceMesh ? updatePageSurfaceGeometry(rig.pageSurfaceMesh.geometry, dims, open, leftT, rightT, stack) : null;
  if (rig.pageStackMesh) updatePageStackGeometry(rig.pageStackMesh.geometry, dims, open, leftT, rightT, seam);

  // 束の側面の縞は紙1枚ぶん(縞の間隔 = 紙の厚み)。縞はテクスチャに 16 本あり、下(表紙側)から数える。
  // 束の厚みは紙の枚数ぶんなので、縞はちょうど枚数だけ並ぶ。めくると、左の束に縞が1本増え、右の束から1本減る
  const stripe = Math.max(0.006, dims.pageThick);
  if (rig.leftEdgeTex) {
    rig.leftEdgeTex.repeat.set(1, Math.max(0.05, leftT / (16 * stripe)));
  }
  if (rig.rightEdgeTex) {
    rig.rightEdgeTex.repeat.set(1, Math.max(0.05, rightT / (16 * stripe)));
  }

  // 見出しタブを束の端に合わせる。紙が空中にある間は、めくる紙に付いているタブを、紙といっしょに動かす(book/tab-ride.js)
  const tabSpreads = getTabSpreads(state.spreads);
  const turning = turn && turn.p > 0 && turn.p < 1 && rig.turningFrontMesh && rig.turningBackMesh
    ? getTurningTab(tabSpreads, stack.turnBase)
    : -1;
  rig.tabMeshes.forEach((pair, i) => {
    if (i >= tabSpreads.length) return;
    if (i === turning) {
      const at = getRidingTabPose(dims, open, i, tabSpreads, state.spreads.length, turn,
        { front: rig.turningFrontMesh.geometry, back: rig.turningBackMesh.geometry });
      pair.left.visible = false;
      pair.right.visible = false;
      pair.turn.visible = true;
      pair.turn.position.set(at.x, at.y, at.z);
      pair.turn.rotation.z = at.angle;
      return;
    }
    const at = getTabPlacement(dims, open, i, tabSpreads, state.spreads.length, stack);
    pair.turn.visible = false;
    pair.left.visible = at.left;
    pair.right.visible = !at.left;
    (at.left ? pair.left : pair.right).position.set(at.x, at.y, at.z);
  });

  updateShapeKeyReadout(open, leftT, rightT, flipAnim.active || flipAnim.manualScrub ? getActiveTurnProgress() : null);
}

// めくっている最中の状態(base: めくる紙の下の小さいほうの見開き番号、p: 0 右 〜 1 左)。めくっていないときは null
export function getTurnState() {
  if (flipAnim.manualScrub) return { base: flipAnim.turnBase, p: flipAnim.scrubProgress };
  if (flipAnim.active) return { base: flipAnim.turnBase, p: getActiveTurnProgress() };
  return null;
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

  // 表の面・裏の面・側面は、同じシェイプキーで一緒に動く(重みの決め方は book/curves.js の turnStageWeights)
  const weights = turnStageWeights(clamped);
  const turnMeshes = [rig.turningFrontMesh, rig.turningBackMesh, rig.turningEdgeMesh].filter(Boolean);
  turnMeshes.forEach(mesh => {
    const w = mesh.morphTargetInfluences;
    for (let i = 0; i < TURN_STAGE_COUNT; i++) w[i] = weights[i];
  });

  // Exact rigid spine tilt so p=0 matches right stack slope and p=1 matches left stack slope
  // (紙が離れる・降りる間になめらかに切り替わる厚みで合わせる)
  // 束の厚みは、紙が離れた瞬間(右)・降りた瞬間(左)に一度に変わるが、めくる紙の姿勢は、離れる間・降りる間になめらかに切り替える。
  // 紙の長さは左右の束の一番上の紙の長さに合わせ、めくりの間は滑らかに変える(形はそのまま拡縮するだけなので、どちらの端でも束の紙とぴったり重なる)
  const { rotation, scale } = getLeafPose(getBookDims(), { base: flipAnim.turnBase, p: clamped });
  rig.turningPageGroup.rotation.z = rotation;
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
