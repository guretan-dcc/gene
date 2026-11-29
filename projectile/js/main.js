// 起動と毎フレームの更新
import { state } from './config.js';
import { createScene, renderer, scene, camera } from './scene.js';
import { fireMagic, updateProjectiles, updateRings, updateFlashes } from './vfx/launch.js';
import { updateParticles } from './vfx/particles.js';
import { bindUI, showToast } from './ui.js';

const AUTO_INTERVAL = 1.25; // 自動連射の間隔(秒)
let autoTimer = 0.25;
let last = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = last ? Math.max(0, Math.min(0.05, (now - last) * 0.001)) : 0.016;
  last = now;

  if (state.auto) {
    autoTimer -= dt;
    if (autoTimer <= 0) {
      fireMagic();
      autoTimer = AUTO_INTERVAL;
    }
  }
  updateProjectiles(dt);
  updateRings(dt);
  updateFlashes(dt);
  updateParticles(dt);
  renderer.render(scene, camera);
}

try {
  createScene(document.getElementById('viewport'));
  bindUI();
  fireMagic();
  requestAnimationFrame(animate);
} catch (err) {
  console.error(err);
  showToast('初期化中にエラーが発生しました');
}
