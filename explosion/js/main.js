// 起動と毎フレームの更新
import { state, getEffectMeta } from './config.js';
import { createStage, initSharedGeometries, renderer, scene, camera } from './scene/stage.js';
import { buildEnvironments, applyEnvironment } from './scene/environment.js';
import { buildDummies, evaluateDummiesAt } from './scene/dummies.js';
import { buildHitboxAndAerialGuides } from './scene/guides.js';
import { applyCameraPreset, setupCameraControls, updateCamera } from './scene/camera.js';
import { rebuildAndPlay, evaluateTimeline, syncPauseUI, clock } from './timeline.js';
import { bindUI, showToast } from './ui.js';

let last = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  clock.idle += dt;
  const meta = getEffectMeta();

  if (!state.paused && !state.scrubbing) {
    state.elapsed += dt * state.speed;
    if (state.elapsed >= state.totalDuration) {
      if (state.autoLoop) {
        state.elapsed = 0;
      } else {
        state.elapsed = state.totalDuration;
        state.paused = true;
        syncPauseUI();
      }
    }
    evaluateTimeline(state.elapsed);
  } else {
    evaluateDummiesAt(state.elapsed, meta.preDelay || 0, clock.idle);
  }

  updateCamera(dt, state.elapsed, meta.preDelay || 0, meta.isExplosion);
  renderer.render(scene, camera);
}

try {
  createStage(document.getElementById('viewport'));
  initSharedGeometries();
  buildEnvironments();
  buildDummies();
  buildHitboxAndAerialGuides();
  applyEnvironment(state.envPreset);
  applyCameraPreset(state.camPreset);
  setupCameraControls(renderer.domElement);
  bindUI();
  rebuildAndPlay(true);
  requestAnimationFrame(animate);
} catch (err) {
  console.error(err);
  showToast('初期化中にエラーが発生しました');
}
