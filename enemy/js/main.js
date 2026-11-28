// 起動処理
import { state, saveSettings, restoreSettings } from './settings.js';
import { buildEnemy } from './model/character.js';
import { createMoveClip, createLoopClip, sampleClip } from './motion/clip.js';
import { sampleEffects } from './motion/effects.js';
import { initScene, showModel, setPose, showEffects, resetCamera, render } from './preview/scene.js';
import { createEnemyPackage, safeName } from './export/unity.js';
import { bindPanel, syncPanel, showToast } from './ui/panel.js';

const PAUSE = 0.8; // 攻撃を繰り返す間の待ち時間(秒)
let current = null; // { parts, body, clip, key, start }

function rebuild(frame) {
  const { parts, body } = buildEnemy(state);
  showModel(parts);
  const attacking = state.motion === 'attack';
  if (frame || attacking !== (current?.clip.loop === false)) resetCamera(state.height, attacking);
  const clip = attacking ? createMoveClip(state.weapon, state.combo.split(',')) : createLoopClip(state.weapon, state.motion);
  // 技が変わったときは最初から再生する
  const key = `${state.motion}|${state.weapon}|${state.combo}`;
  const start = current?.key === key ? current.start : performance.now();
  current = { parts: new Map(parts.map(p => [p.name, p])), body, clip, key, start };
  const triangles = parts.reduce((sum, p) => sum + p.mesh.triangleCount, 0);
  document.getElementById('stats').textContent = `${triangles} tris / 部品 ${parts.length}`;
  saveSettings();
}

async function exportPackage() {
  try {
    const name = safeName(state.name);
    const url = URL.createObjectURL(await createEnemyPackage({ ...state }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${name}.unitypackage`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    showToast(`${name}.unitypackage を書き出しました`);
  } catch (err) {
    console.error(err);
    showToast('unitypackage書き出し中にエラーが発生しました');
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const { clip, body, parts } = current;
  const elapsed = Math.max(0, now - current.start) / 1000;
  const time = clip.loop ? elapsed : elapsed % (clip.duration + PAUSE);
  setPose(sampleClip(clip, time, body));
  showEffects(sampleEffects(clip, time, { parts, body, color: state.eyeColor, shape: state.magicShape }));
  render();
}

restoreSettings();
bindPanel(rebuild);
syncPanel();
initScene(document.getElementById('canvas'));
rebuild(true);
document.getElementById('btnExportUnity').addEventListener('click', exportPackage);
requestAnimationFrame(animate);
