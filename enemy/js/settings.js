// 設定値・種類ごとの初期値・自動保存
import { STYLES } from './model/styles.js';
import { moveGroup } from './motion/clip.js';
import { PRESETS } from './motion/moves.js';

const STORAGE_KEY = 'gene.enemy.settings';

// 種類はステージジェネレーターの敵(近接・遠距離)とボス部屋に合わせる
export const TYPES = {
  melee: { name: 'Enemy_Melee', style: 'knight', height: 1.7, bulk: 1, weapon: 'sword', shield: true },
  ranged: { name: 'Enemy_Ranged', style: 'mage', height: 1.65, bulk: 0.85, weapon: 'staff', shield: false },
  boss: { name: 'Enemy_Boss', style: 'golem', height: 2.7, bulk: 1.2, weapon: 'hammer', shield: false }
};

export const state = { type: 'melee', seed: 1, motion: 'idle', magicShape: 'cube', combo: '' };

export function applyStyle(style) {
  Object.assign(state, { style }, STYLES[style].colors);
}

// 連続技は技の id をカンマでつないで保存する
export const defaultCombo = weapon => Object.values(PRESETS[moveGroup(weapon)])[0].join(',');

export function applyType(type) {
  Object.assign(state, { type }, TYPES[type]);
  applyStyle(state.style);
  state.combo = defaultCombo(state.weapon);
}

// 武器の系統が変わったら、使える技に入れ替える
export function applyWeapon(weapon) {
  const changed = moveGroup(weapon) !== moveGroup(state.weapon);
  state.weapon = weapon;
  if (changed) state.combo = defaultCombo(weapon);
}

applyType('melee');

export function saveSettings() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (_) { /* 保存できなくても続行 */ }
}

export function restoreSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    // 系統がない保存値は以前の形式なので使わない
    if (!STYLES[saved.style]) return;
    if (TYPES[saved.type]) applyType(saved.type);
    for (const key of Object.keys(state)) {
      if (typeof saved[key] === typeof state[key]) state[key] = saved[key];
    }
  } catch (_) { /* 壊れた保存値は無視 */ }
}

export function resetSettings() {
  try { localStorage.removeItem(STORAGE_KEY); } catch (_) { /* noop */ }
  Object.assign(state, { seed: 1, motion: 'idle', magicShape: 'cube' });
  applyType('melee');
}
