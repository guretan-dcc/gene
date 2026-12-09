// ページめくり
import { state, flipAnim } from '../state.js';
import { getBookDims } from '../book/dimensions.js';
import { createPageTexture } from '../textures/pages.js';
import { refreshPageTextures, applyPageStack, applyTurningShapeKeys, updateBookPose } from './pose.js';
import { syncPageEditorFromState, updateNavUI } from '../ui/panels.js';
import { rig } from '../rig.js';

export function prepareTurningTextures(fromIdx, toIdx) {
  const dir = toIdx > fromIdx ? 1 : -1;
  const cur = state.spreads[fromIdx];
  const nxt = state.spreads[toIdx];

  if (rig.turningFrontMat.map && rig.turningFrontMat.map !== rig.leftPageTex && rig.turningFrontMat.map !== rig.rightPageTex) {
    rig.turningFrontMat.map.dispose();
  }
  if (rig.turningBackMat.map && rig.turningBackMat.map !== rig.leftPageTex && rig.turningBackMat.map !== rig.rightPageTex) {
    rig.turningBackMat.map.dispose();
  }

  if (dir === 1) {
    // Peeling right page (cur.right) over to land on left (nxt.left), revealing nxt.right underneath
    rig.turningFrontMat.map = createPageTexture(cur.right, false, fromIdx * 2 + 2);
    rig.turningBackMat.map = createPageTexture(nxt.left, true, toIdx * 2 + 1);

    const oldRight = rig.rightPageTex;
    rig.rightPageTex = createPageTexture(nxt.right, false, toIdx * 2 + 2);
    rig.rightPageMesh.material.map = rig.rightPageTex;
    rig.rightPageMesh.material.needsUpdate = true;
    if (oldRight) oldRight.dispose();
  } else {
    // Peeling left page (cur.left) back to land on right (nxt.right), revealing nxt.left underneath
    rig.turningBackMat.map = createPageTexture(cur.left, true, fromIdx * 2 + 1);
    rig.turningFrontMat.map = createPageTexture(nxt.right, false, toIdx * 2 + 2);

    const oldLeft = rig.leftPageTex;
    rig.leftPageTex = createPageTexture(nxt.left, true, toIdx * 2 + 1);
    rig.leftPageMesh.material.map = rig.leftPageTex;
    rig.leftPageMesh.material.needsUpdate = true;
    if (oldLeft) oldLeft.dispose();
  }

  rig.turningFrontMat.needsUpdate = true;
  rig.turningBackMat.needsUpdate = true;
}

export function endManualScrub() {
  if (!flipAnim.manualScrub) return;
  flipAnim.manualScrub = false;
  flipAnim.scrubProgress = 0;
  if (rig.turningPageGroup) rig.turningPageGroup.visible = false;
  const scrubEl = document.getElementById('ctrl-flip-scrub');
  const scrubVal = document.getElementById('val-flip-scrub');
  if (scrubEl) scrubEl.value = '0';
  if (scrubVal) scrubVal.textContent = 'OFF';
  state.spreadVisual = state.currentSpread;
  refreshPageTextures();
  updateBookPose();
}

// 1枚をめくる速さ(1 秒あたりの進み)。何枚も先へ飛ぶときは、残りの枚数が増えるごとに速くする
const FLIP_SPEED = 1.75;
const FLIP_SPEED_PER_EXTRA = 0.9;
const FLIP_SPEED_MAX = 4.5;

// 隣の見開きへ、紙を1枚めくり始める。紙は1枚ずつしか動かさない(束の厚みも1枚ぶんずつ移る)
function beginTurn(fromSpread, toSpread) {
  prepareTurningTextures(fromSpread, toSpread);
  flipAnim.active = true;
  flipAnim.dir = toSpread > fromSpread ? 1 : -1;
  flipAnim.progress = 0;
  flipAnim.fromSpread = fromSpread;
  flipAnim.nextSpread = toSpread;
  flipAnim.turnBase = Math.min(fromSpread, toSpread);
  rig.turningPageGroup.visible = true;
  applyTurningShapeKeys(flipAnim.dir === 1 ? 0 : 1);
  applyPageStack(getBookDims(), state.openCurrent);
}

export function startPageFlipTo(targetSpread) {
  if (flipAnim.active) return;
  if (state.openTarget < 0.5 || state.openCurrent < 0.92) return;
  if (targetSpread < 0 || targetSpread >= state.spreads.length || targetSpread === state.currentSpread) return;

  endManualScrub();
  const distance = Math.abs(targetSpread - state.currentSpread);
  flipAnim.goalSpread = targetSpread;
  flipAnim.speed = Math.min(FLIP_SPEED_MAX, FLIP_SPEED + FLIP_SPEED_PER_EXTRA * (distance - 1));
  beginTurn(state.currentSpread, state.currentSpread + (targetSpread > state.currentSpread ? 1 : -1));
  // 押した瞬間から、番号と「‹ ›」の表示を行き先に合わせる
  updateNavUI();
}

export function startPageFlip(dir) {
  startPageFlipTo(state.currentSpread + dir);
}

export function updateFlipAnimation(dt) {
  if (!flipAnim.active) return;

  flipAnim.progress += dt * flipAnim.speed;
  if (flipAnim.progress >= 1.0) {
    // 紙が着地した。見開きを1つ進める
    state.currentSpread = flipAnim.nextSpread;
    state.spreadVisual = state.currentSpread;
    refreshPageTextures();
    if (state.currentSpread !== flipAnim.goalSpread) {
      // まだ先へ進むので、続けて次の1枚をめくる
      beginTurn(state.currentSpread, state.currentSpread + (flipAnim.goalSpread > state.currentSpread ? 1 : -1));
      return;
    }
    flipAnim.active = false;
    flipAnim.progress = 0;
    rig.turningPageGroup.visible = false;
    updateBookPose();
    syncPageEditorFromState();
    updateNavUI();
  } else {
    const t = flipAnim.progress;
    const ease = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    const p = flipAnim.dir === 1 ? ease : 1 - ease;
    state.spreadVisual = flipAnim.fromSpread + (flipAnim.nextSpread - flipAnim.fromSpread) * ease;
    applyTurningShapeKeys(p);
    applyPageStack(getBookDims(), state.openCurrent);
  }
}
