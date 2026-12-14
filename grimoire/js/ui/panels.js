// パネルの表示と状態の同期
import { PRESETS, BG_PRESETS } from '../data/presets.js';
import { state, flipAnim } from '../state.js';
import { buildBook } from '../book/build.js';
import { getBookDims } from '../book/dimensions.js';
import { refreshPageTextures, updateBookPose } from '../animation/pose.js';
import { endManualScrub, startPageFlipTo } from '../animation/flip.js';
import { MAGIC_PAGE_TYPES } from '../textures/magic.js';
import { rig } from '../rig.js';

export function applyBackground(hex) {
  state.bgColor = hex;
  if (rig.scene) rig.scene.background = new THREE.Color(hex);
  document.body.style.backgroundColor = hex;

  const bgInfo = BG_PRESETS.find(b => b.hex.toLowerCase() === hex.toLowerCase());
  const titleEl = document.getElementById('viewport-title');
  if (titleEl) {
    titleEl.className = bgInfo && bgInfo.dark
      ? 'text-xs font-semibold tracking-wide text-[#ffffffcc]'
      : 'text-xs font-semibold tracking-wide text-[#404040cc]';
  }
  renderBgSwatches();
}

export function renderPresets() {
  const grid = document.getElementById('preset-grid');
  if (!grid) return;
  grid.innerHTML = '';

  PRESETS.forEach(p => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'flex items-center gap-2 bg-neutral-50 hover:bg-neutral-100 border border-neutral-200 rounded-md px-2 py-1.5 text-left transition';
    btn.innerHTML = `
          <span class="w-3.5 h-3.5 rounded-sm shrink-0 border border-black/15" style="background:${p.coverColor}"></span>
          <span class="text-xs text-neutral-700 font-medium truncate">${p.name}</span>
        `;
    btn.addEventListener('click', () => {
      state.bookTitle = p.bookTitle;
      state.coverColor = p.coverColor;
      state.metalColor = p.metalColor;
      state.paperColor = p.paperColor;
      state.corners = p.corners;
      state.coverPattern = p.coverPattern || 'arcane';
      state.emblem = p.emblem;
      state.tabs = p.tabs;
      syncControlsFromState();
      buildBook();
    });
    grid.appendChild(btn);
  });
}

export function renderBgSwatches() {
  const wrap = document.getElementById('bg-swatches');
  if (!wrap) return;
  wrap.innerHTML = '';

  BG_PRESETS.forEach(bg => {
    const active = state.bgColor.toLowerCase() === bg.hex.toLowerCase();
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.title = bg.name;
    btn.className = `w-5 h-5 rounded-full border transition ${active ? 'ring-2 ring-neutral-800 ring-offset-1 border-black/20' : 'border-black/20 hover:scale-110'}`;
    btn.style.backgroundColor = bg.hex;
    btn.addEventListener('click', () => applyBackground(bg.hex));
    wrap.appendChild(btn);
  });
}

// 見開きの番号ボタンの見た目。選んでいる見開きは、すぐ下のタブと同じ「選択中」の色にする
const SPREAD_BTN_BASE = 'spread-select-btn flex-1 min-w-[1.75rem] rounded-md py-1.5 text-xs font-medium tabular-nums transition';

// いま選んでいる見開き。めくっている間は、押した瞬間から行き先を指す
function shownSpread() {
  return flipAnim.active ? flipAnim.goalSpread : state.currentSpread;
}

function updateSpreadButtons() {
  const shown = shownSpread();
  document.querySelectorAll('.spread-select-btn').forEach(btn => {
    const active = Number(btn.dataset.spread) === shown;
    btn.className = `${SPREAD_BTN_BASE} ${active ? 'tab-btn-active' : 'tab-btn-inactive'}`;
    if (active) btn.setAttribute('aria-current', 'true');
    else btn.removeAttribute('aria-current');
  });
}

export function renderSpreadButtons() {
  const group = document.getElementById('spread-selector-group');
  if (!group) return;
  group.innerHTML = '';

  state.spreads.forEach((_, idx) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.spread = String(idx);
    btn.textContent = String(idx + 1);
    btn.title = `見開き ${idx + 1}`;
    btn.className = `${SPREAD_BTN_BASE} tab-btn-inactive`;
    btn.addEventListener('click', () => {
      if (flipAnim.active || idx === state.currentSpread) return;
      if (state.openTarget > 0.5 && state.openCurrent > 0.92) {
        startPageFlipTo(idx);
      } else {
        endManualScrub();
        state.currentSpread = idx;
        state.spreadVisual = idx;
        refreshPageTextures();
        updateBookPose();
        syncPageEditorFromState();
        updateNavUI();
      }
    });
    group.appendChild(btn);
  });
  updateSpreadButtons();
}

// ページ1枚の厚みの表示。束は紙の枚数で数えるので、実際に使う厚み(本の厚みがちょうど整数枚になる値)と、本全体の紙の枚数も出す
export function updatePageThickLabel() {
  const label = document.getElementById('val-page-thick');
  if (!label) return;
  const dims = getBookDims();
  label.textContent = dims.pageCount > 0
    ? `${dims.pageThick.toFixed(3)}(紙${dims.pageCount}枚)`
    : '0.000';
}

export function syncControlsFromState() {
  document.getElementById('ctrl-cover-color').value = state.coverColor;
  document.getElementById('ctrl-metal-color').value = state.metalColor;
  document.getElementById('ctrl-paper-color').value = state.paperColor;
  document.getElementById('ctrl-book-title').value = state.bookTitle;
  document.getElementById('ctrl-proportion').value = state.proportion;
  document.getElementById('ctrl-thickness').value = state.thickness;
  document.getElementById('val-thickness').textContent = Number(state.thickness).toFixed(2);
  document.getElementById('ctrl-page-thick').value = state.pageThick;
  updatePageThickLabel();
  document.getElementById('ctrl-slant').value = state.edgeSlant;
  document.getElementById('val-slant').textContent = `${Math.round(state.edgeSlant)}°`;
  document.getElementById('ctrl-fan').value = state.pageFan;
  document.getElementById('val-fan').textContent = Number(state.pageFan).toFixed(2);
  document.getElementById('ctrl-tilt').value = state.openTilt;
  document.getElementById('val-tilt').textContent = `${Math.round(state.openTilt)}°`;
  document.getElementById('ctrl-hollow-len').value = Math.round(state.hollowLength * 100);
  document.getElementById('val-hollow-len').textContent = `${Math.round(state.hollowLength * 100)}%`;
  document.getElementById('ctrl-hollow-angle').value = Math.round(state.hollowAngle * 100);
  document.getElementById('val-hollow-angle').textContent = `${Math.round(state.hollowAngle * 100)}%`;
  document.getElementById('ctrl-turn-bend').value = Math.round(state.turnBend * 100);
  document.getElementById('val-turn-bend').textContent = `${Math.round(state.turnBend * 100)}%`;
  document.getElementById('ctrl-corners').value = state.corners;
  document.getElementById('ctrl-cover-pattern').value = state.coverPattern;
  document.getElementById('ctrl-emblem').value = state.emblem;
  document.getElementById('ctrl-tabs').checked = state.tabs;
  document.getElementById('ctrl-flat').checked = state.flatShading;
  document.getElementById('ctrl-autorotate').checked = state.autoRotate;
}

export function syncPageEditorFromState() {
  const spread = state.spreads[state.currentSpread];
  if (!spread) return;

  for (const side of ['left', 'right']) {
    // 呪文データから描くページは、項目の入力欄を使わない(操作方法は項目を使う)
    const type = spread[side].type;
    const input = document.getElementById(`ctrl-${side}-items`);
    input.disabled = MAGIC_PAGE_TYPES.includes(type) && type !== 'notes';
    input.classList.toggle('opacity-40', input.disabled);
  }

  document.getElementById('ctrl-left-type').value = spread.left.type;
  document.getElementById('ctrl-left-title').value = spread.left.title;
  document.getElementById('ctrl-left-items').value = spread.left.items.join(', ');

  document.getElementById('ctrl-right-type').value = spread.right.type;
  document.getElementById('ctrl-right-title').value = spread.right.title;
  document.getElementById('ctrl-right-items').value = spread.right.items.join(', ');

  // ページタブの見出し(いま中身を編集している見開き)
  const editing = document.getElementById('editing-spread');
  if (editing) editing.textContent = `${state.currentSpread + 1} / ${state.spreads.length}`;

  updateSpreadButtons();
}

export function updateNavUI() {
  const isOpen = state.openTarget > 0.5;
  const shown = shownSpread();
  document.getElementById('open-btn-label').textContent = isOpen ? '閉じる' : '開く';
  // 下の操作バーと、右パネルの一番上にある「‹ ›」は、同じ条件で押せなくなる
  document.querySelectorAll('[data-page-step]').forEach(btn => {
    const to = shown + Number(btn.dataset.pageStep);
    btn.disabled = !isOpen || to < 0 || to >= state.spreads.length;
  });
  document.getElementById('spread-indicator').textContent = `${shown + 1} / ${state.spreads.length}`;
  updateSpreadButtons();
}

export function toggleBookOpen() {
  if (flipAnim.active) return;
  endManualScrub();
  state.openTarget = state.openTarget > 0.5 ? 0.0 : 1.0;
  updateNavUI();
}

export function randomizeBook() {
  const pick = arr => arr[Math.floor(Math.random() * arr.length)];
  const coverPalette = ['#7c2d36', '#2c3e5a', '#345947', '#4a3b5c', '#6b442a', '#2f353d', '#5c3a3a', '#2e4f4f'];
  const metalPalette = ['#d4a853', '#c9b37e', '#c9974c', '#9aa4b2', '#b98862'];
  const paperPalette = ['#dcd0b8', '#d8d1c2', '#daceb5', '#d2c9b8'];
  const titles = ['GRIMOIRE', 'ARCANA', 'SPELLBOOK', 'CODEX', 'RUNE TOME', 'CHRONICLE'];

  state.coverColor = pick(coverPalette);
  state.metalColor = pick(metalPalette);
  state.paperColor = pick(paperPalette);
  state.bookTitle = pick(titles);
  state.corners = pick(['chunky', 'round', 'none']);
  state.coverPattern = pick(['arcane', 'classic', 'royal', 'minimal']);
  state.emblem = pick(['compass', 'moon', 'ring', 'crest', 'none']);
  state.thickness = Number((0.36 + Math.random() * 0.42).toFixed(2));
  state.tabs = Math.random() > 0.25;

  syncControlsFromState();
  buildBook();
}
