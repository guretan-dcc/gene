// 操作パネルと下の時間バー
import { state, EFFECTS, TEMPO_PRESETS, getEffectMeta } from './config.js';
import { applyCameraPreset } from './scene/camera.js';
import { applyEnvironment } from './scene/environment.js';
import { syncHitboxAndGuides } from './scene/guides.js';
import { rebuildAndPlay, evaluateTimeline, syncPauseUI } from './timeline.js';
import { downloadPackage } from './export/package.js';

const $ = id => document.getElementById(id);
// rebuild: 動かすと形や時間割が変わる項目
const SLIDERS = [
  { key: 'radius', digits: 1, unit: 'm', rebuild: true },
  { key: 'height', digits: 2, unit: 'm', rebuild: true },
  { key: 'expandDuration', digits: 2, unit: 's', rebuild: true },
  { key: 'holdDuration', digits: 2, unit: 's', rebuild: true },
  { key: 'dissolveDuration', digits: 2, unit: 's', rebuild: true },
  { key: 'centerDither', digits: 2, unit: '' },
  { key: 'centerGlow', digits: 2, unit: '' },
  { key: 'groundLineWidth', digits: 3, unit: 'm' }
];
const LAYERS = ['shell', 'core', 'ground', 'hitbox'];

let toastTimer = null;
export function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.remove('off');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('off'), 2400);
}

// 値が同じボタンを選択中にする
function mark(group, value) {
  for (const button of $(group).querySelectorAll('button')) {
    button.classList.toggle('active', button.dataset.value === String(value));
  }
}

function choices(group, onPick) {
  $(group).addEventListener('click', e => {
    const button = e.target.closest('button[data-value]');
    if (!button) return;
    mark(group, button.dataset.value);
    onPick(button.dataset.value);
  });
}

function syncSliders() {
  for (const { key, digits, unit } of SLIDERS) {
    $(key).value = state[key];
    $(`${key}Val`).textContent = state[key].toFixed(digits) + unit;
  }
}

const redraw = () => evaluateTimeline(state.elapsed);

function replay() {
  state.seedCounter++;
  rebuildAndPlay(true);
}

function togglePause() {
  state.paused = !state.paused;
  syncPauseUI();
}

function selectEffect(id) {
  state.effectId = id;
  const { forceHeight } = getEffectMeta();
  // 空中起爆は高さを固定し、他へ移ったら地面の近くへ戻す
  if (forceHeight !== undefined) state.height = forceHeight;
  else if (state.height > 1.8) state.height = 0.6;
  syncSliders();
  rebuildAndPlay(true);
}

function bindTimeline() {
  const track = $('timeline-track');
  const scrub = e => {
    const rect = track.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / Math.max(1, rect.width)));
    state.elapsed = ratio * state.totalDuration;
    redraw();
  };
  track.addEventListener('pointerdown', e => {
    track.setPointerCapture(e.pointerId);
    state.scrubbing = true;
    state.paused = true;
    syncPauseUI();
    scrub(e);
  });
  track.addEventListener('pointermove', e => { if (state.scrubbing) scrub(e); });
  for (const type of ['pointerup', 'pointercancel']) track.addEventListener(type, () => { state.scrubbing = false; });

  $('btn-replay').addEventListener('click', replay);
  $('btn-pause').addEventListener('click', togglePause);
  $('btn-loop').addEventListener('click', e => {
    state.autoLoop = !state.autoLoop;
    e.currentTarget.setAttribute('aria-pressed', String(state.autoLoop));
  });
  $('speed').addEventListener('change', e => { state.speed = Number(e.target.value); });
}

export function bindUI() {
  for (const [id, meta] of Object.entries(EFFECTS)) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.value = id;
    button.textContent = meta.title;
    $(meta.isExplosion && id !== 'magic_timer' ? 'explosionEffects' : 'magicEffects').append(button);
  }
  // 2つの一覧で、選択中は1つだけにする
  for (const group of ['explosionEffects', 'magicEffects']) {
    choices(group, id => {
      mark(group === 'explosionEffects' ? 'magicEffects' : 'explosionEffects', id);
      selectEffect(id);
    });
    mark(group, state.effectId);
  }

  choices('tempo', key => {
    const preset = TEMPO_PRESETS[key];
    state.tempoPreset = key;
    state.expandDuration = preset.expand;
    state.holdDuration = preset.hold;
    state.dissolveDuration = preset.dissolve;
    syncSliders();
    rebuildAndPlay(true);
  });
  mark('tempo', state.tempoPreset);

  for (const slider of SLIDERS) {
    $(slider.key).addEventListener('input', e => {
      state[slider.key] = Number(e.target.value);
      $(`${slider.key}Val`).textContent = state[slider.key].toFixed(slider.digits) + slider.unit;
      if (slider.key.endsWith('Duration')) mark('tempo', '');
      if (slider.rebuild) rebuildAndPlay(false);
      else redraw();
    });
  }
  syncSliders();

  choices('dither', value => { state.ditherPixelSize = Number(value); redraw(); });
  choices('shape', value => { state.shapeType = value; rebuildAndPlay(false); });
  choices('cameraPreset', applyCameraPreset);
  choices('environment', applyEnvironment);
  mark('dither', state.ditherPixelSize);
  mark('shape', state.shapeType);
  mark('cameraPreset', state.camPreset);
  mark('environment', state.envPreset);

  for (const key of LAYERS) {
    const box = $(`layer-${key}`);
    box.checked = state.layers[key];
    box.addEventListener('change', () => {
      state.layers[key] = box.checked;
      if (key === 'hitbox') syncHitboxAndGuides();
      redraw();
    });
  }

  $('btn-center').addEventListener('click', () => {
    state.detonationXZ.set(0, 0);
    rebuildAndPlay(true);
  });
  $('btn-export').addEventListener('click', async () => {
    try {
      showToast(`${await downloadPackage()} を書き出しました`);
    } catch (err) {
      console.error(err);
      showToast('unitypackage の書き出しに失敗しました');
    }
  });

  bindTimeline();
  window.addEventListener('keydown', e => {
    if (e.repeat || e.target.matches('input, select, button')) return;
    if (e.code === 'Space') {
      e.preventDefault();
      replay();
    } else if (e.code === 'KeyP') {
      togglePause();
    }
  });
}
