// 操作パネル
import { state } from './config.js';
import { updateSceneProps } from './scene.js';
import { fireMagic } from './vfx/launch.js';
import { downloadPackage } from './export/package.js';

const $ = id => document.getElementById(id);
const GROUPS = ['targetType', 'impactMode', 'style', 'render', 'palette'];
const SLIDERS = [
  { key: 'headRadius', digits: 3, unit: 'm' },
  { key: 'decel', digits: 1, unit: '' },
  { key: 'speed', digits: 0, unit: 'm/s' }
];

let toastTimer = null;
export function showToast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.remove('off');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('off'), 2800);
}

export function bindUI() {
  // 選び直したら、すぐに撃って確かめる
  for (const key of GROUPS) {
    const buttons = [...$(key).querySelectorAll('button')];
    const mark = () => buttons.forEach(b => b.classList.toggle('active', b.dataset.value === state[key]));
    $(key).addEventListener('click', e => {
      const button = e.target.closest('button[data-value]');
      if (!button) return;
      state[key] = button.dataset.value;
      mark();
      if (key === 'targetType') updateSceneProps();
      fireMagic();
    });
    mark();
  }

  for (const { key, digits, unit } of SLIDERS) {
    const show = () => { $(`${key}Val`).textContent = state[key].toFixed(digits) + unit; };
    $(key).value = state[key];
    $(key).addEventListener('input', () => {
      state[key] = Number($(key).value);
      show();
    });
    show();
  }

  $('btnFire').addEventListener('click', fireMagic);
  $('btnAuto').addEventListener('click', e => {
    state.auto = !state.auto;
    e.currentTarget.setAttribute('aria-pressed', String(state.auto));
  });
  $('btnExport').addEventListener('click', async () => {
    try {
      showToast(`${await downloadPackage()} を書き出しました`);
    } catch (err) {
      console.error(err);
      showToast('unitypackage の書き出しに失敗しました');
    }
  });
  window.addEventListener('keydown', e => {
    if (e.code !== 'Space' || e.repeat || e.target.matches('input, button')) return;
    e.preventDefault();
    fireMagic();
  });
}
