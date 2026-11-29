// 起動処理
import { state, saveSettings, restoreSettings } from './settings.js';
import { buildEnemy } from './model/character.js';
import { createClip, sampleClip } from './motion/clip.js';
import { Mesh } from './model/mesh.js';
import { buildWeapon } from './model/weapons.js';
import { createDuel } from './duel/duel.js';
import { bindDuelPanel, showDuelState } from './ui/duel-panel.js';
import { sampleEffects } from './motion/effects.js';
import {
  initScene, showModel, setPose, showEffects, resetCamera, render, createSword, showSword, setDragHandler, duelCamera, followDuel
} from './preview/scene.js';
import { createEnemyPackage, safeName } from './export/unity.js';
import { bindPanel, syncPanel, showToast } from './ui/panel.js';

const PAUSE = 0.8; // 攻撃を繰り返す間の待ち時間(秒)
let current = null; // { parts, body, clip, key, start }
let duelPanel = null;
let duel = null;    // 押し合い中だけ作る
let last = 0;

function rebuild(frame) {
  const { parts, body } = buildEnemy(state);
  showModel(parts);
  // 待機・歩き・走り以外は、前後の動きや演出が見える構図にする
  const wide = !['idle', 'walk', 'run'].includes(state.motion);
  // 押し合いの間は、専用のカメラのままにする
  if (!duel && (frame || wide !== current?.wide)) resetCamera(state.height, wide);
  const clip = createClip(state, state.motion);
  // 動きや技が変わったときは最初から再生する
  const key = `${state.motion}|${state.weapon}|${state.combo}`;
  const start = current?.key === key ? current.start : performance.now();
  current = { parts: new Map(parts.map(p => [p.name, p])), body, clip, key, start, wide };
  const triangles = parts.reduce((sum, p) => sum + p.mesh.triangleCount, 0);
  document.getElementById('stats').textContent = `${triangles} tris / 部品 ${parts.length}`;
  saveSettings();
  // 体や武器が変わったら、押し合いも作り直す(動きの切り替えだけなら続ける)
  const shape = JSON.stringify([state.style, state.weapon, state.shield, state.height, state.bulk, state.seed]);
  if (duel && (frame || duel.shape !== shape)) startDuel(frame);
}

// 押し合いを始める(frame が true ならカメラも合わせる)
function startDuel(frame) {
  const settings = { ...state };
  duel = createDuel(settings, current.parts, current.body);
  duel.shape = JSON.stringify([state.style, state.weapon, state.shield, state.height, state.bulk, state.seed]);
  setDragHandler(delta => duel.moveHand(delta));
  if (frame) duelCamera(state.height);
}

function toggleDuel(active) {
  if (active) {
    // 防御の構えから始める
    state.motion = 'guard';
    syncPanel();
    rebuild(false);
    startDuel(true);
  } else {
    duel = null;
    setDragHandler(null);
    showSword(null);
    resetCamera(state.height, current.wide);
  }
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
  const delta = Math.max(0, now - last) / 1000;
  last = now;
  if (duel) {
    const frame = duel.update(delta, clip, duelPanel.strength());
    setPose(frame.sample);
    followDuel(frame.focus);
    showSword(frame.sword, frame.real, frame.offset > 0.03);
    // 接点の火花
    showEffects(frame.points.map(p => ({
      kind: 'solid', shape: 'sphere', position: p.position, size: Math.min(0.14, 0.03 + p.power * 0.3), spin: now / 60, color: '#ffe9b0', alpha: 0.9
    })));
    showDuelState(frame);
  } else {
    const time = clip.loop ? elapsed : elapsed % (clip.duration + PAUSE);
    setPose(sampleClip(clip, time, body));
    showEffects(sampleEffects(clip, time, { parts, body, color: state.eyeColor, shape: state.magicShape }));
  }
  render();
}

restoreSettings();
bindPanel(rebuild);
syncPanel();
initScene(document.getElementById('canvas'));
const sword = new Mesh();
buildWeapon(sword, 'sword', 1, { bodyColor: '#3b6ea8', jointColor: '#23272e', trimColor: '#5fb3ff', eyeColor: '#ffffff' });
createSword(sword);
duelPanel = bindDuelPanel({
  onToggle: toggleDuel,
  onDepth: amount => duel?.moveHand([0, 0, amount]),
  onReset: () => startDuel(true)
});
rebuild(true);
document.getElementById('btnExportUnity').addEventListener('click', exportPackage);
requestAnimationFrame(animate);
