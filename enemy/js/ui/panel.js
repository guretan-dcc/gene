// サイドバーと状態の同期
import { state, applyType, applyStyle, applyWeapon, resetSettings } from '../settings.js';
import { STYLES } from '../model/styles.js';
import { WEAPONS, canUseShield } from '../model/weapons.js';
import { MOTIONS, moveGroup, movesFor } from '../motion/clip.js';
import { MOVES, PRESETS } from '../motion/moves.js';

const $ = id => document.getElementById(id);
const FIELDS = ['name', 'seed', 'height', 'bulk', 'weapon', 'bodyColor', 'jointColor', 'trimColor', 'eyeColor', 'magicShape'];
const SLOTS = 4;
const options = entries => entries.map(([value, label]) => new Option(label, value));
const slots = () => [...document.querySelectorAll('[data-slot]')];

function setActive(attribute, value) {
  document.querySelectorAll(`[data-${attribute}]`).forEach(button => {
    const active = button.dataset[attribute] === value;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}

function syncCombo() {
  const group = moveGroup(state.weapon);
  const usable = movesFor(state);
  const moves = [['', 'なし'], ...usable.map(id => [id, MOVES[id].label])];
  // 盾や脚がなくなって使えない技は、表示と再生から外れる
  const chosen = state.combo.split(',').filter(id => usable.includes(id));
  slots().forEach((select, i) => {
    select.replaceChildren(...options(moves));
    select.value = chosen[i] || '';
  });
  const presets = Object.entries(PRESETS[group])
    .filter(([, ids]) => ids.every(id => usable.includes(id)))
    .map(([label, ids]) => [ids.join(','), label]);
  $('preset').replaceChildren(...options([...presets, ['', '自由']]));
  $('preset').value = presets.some(([value]) => value === state.combo) ? state.combo : '';
  $('magicRow').hidden = group !== 'cast';
}

export function syncPanel() {
  for (const key of FIELDS) $(key).value = state[key];
  $('shield').checked = state.shield && canUseShield(state.weapon);
  $('shield').disabled = !canUseShield(state.weapon);
  $('heightVal').textContent = `${state.height.toFixed(2)}m`;
  $('bulkVal').textContent = state.bulk.toFixed(2);
  setActive('type', state.type);
  setActive('style', state.style);
  setActive('motion', state.motion);
  syncCombo();
}

// onChange(frame): frame が true ならカメラも合わせ直す
export function bindPanel(onChange) {
  const changed = (frame = false) => { syncPanel(); onChange(frame); };
  const buttons = (attribute, handler) => {
    document.querySelectorAll(`[data-${attribute}]`).forEach(button => {
      button.addEventListener('click', () => handler(button.dataset[attribute]));
    });
  };
  $('styles').replaceChildren(...Object.entries(STYLES).map(([value, style]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'type-button';
    button.dataset.style = value;
    button.textContent = style.label;
    return button;
  }));
  $('motions').replaceChildren(...Object.entries(MOTIONS).map(([value, motion]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'type-button';
    button.dataset.motion = value;
    button.textContent = motion.label;
    return button;
  }));
  $('weapon').replaceChildren(...options(Object.entries(WEAPONS).map(([value, w]) => [value, w.label])));

  for (const key of FIELDS) {
    $(key).addEventListener('input', e => {
      if (key === 'weapon') {
        applyWeapon(e.target.value);
      } else if (typeof state[key] === 'number') {
        const value = Number(e.target.value);
        if (!Number.isFinite(value) || e.target.value === '') return;
        state[key] = value;
      } else {
        state[key] = e.target.value;
      }
      if (key !== 'name') syncPanel();
      onChange(false);
    });
  }
  $('shield').addEventListener('change', e => { state.shield = e.target.checked; changed(); });
  buttons('type', type => { applyType(type); changed(true); });
  buttons('style', style => { applyStyle(style); changed(); });
  buttons('motion', motion => { state.motion = motion; changed(); });

  // 技を変えたら、攻撃の再生に切り替える
  const setCombo = combo => { state.combo = combo; state.motion = 'attack'; changed(); };
  $('preset').addEventListener('input', e => { if (e.target.value) setCombo(e.target.value); });
  slots().slice(0, SLOTS).forEach(select => {
    select.addEventListener('input', () => setCombo(slots().map(s => s.value).filter(Boolean).join(',')));
  });

  $('btnRandomSeed').addEventListener('click', () => {
    state.seed = Math.floor(Math.random() * 100000);
    changed();
  });
  $('btnReset').addEventListener('click', () => { resetSettings(); changed(true); });
}

let toastTimer = null;
export function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.remove('opacity-0');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('opacity-0'), 2400);
}
