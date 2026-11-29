// 組み立て直しと、指定した時刻の表示
import { state, getEffectMeta, getPalette, getEffectiveRadius, computeTimelineDuration } from './config.js';
import { computeDummyHitPlan, evaluateDummiesAt } from './scene/dummies.js';
import { syncHitboxAndGuides } from './scene/guides.js';
import { timelineElements, clearTimelineElements } from './vfx/elements.js';
import { buildCleanBotwExplosion } from './vfx/explosion.js';
import { buildMagicEffect } from './vfx/magic.js';
import { buildTelegraphPhase, buildImplosionPhase, buildTimerPhase } from './vfx/phases.js';

function rebuildVfxScene() {
  clearTimelineElements();

  const meta = getEffectMeta();
  const pal = getPalette();
  const R = getEffectiveRadius();
  const origin = new THREE.Vector3(state.detonationXZ.x, state.height, state.detonationXZ.y);
  const magicCenter = new THREE.Vector3(state.detonationXZ.x, Math.max(1.45, state.height), state.detonationXZ.y);

  state.totalDuration = computeTimelineDuration();
  syncHitboxAndGuides();
  computeDummyHitPlan(origin, R, meta.isExplosion);

  if (meta.isExplosion) {
    const pre = meta.preDelay || 0;
    if (state.effectId === 'telegraph_blast') buildTelegraphPhase(origin, R, pre, pal);
    else if (state.effectId === 'implosion_nova') buildImplosionPhase(origin, R, pre, pal);
    else if (state.effectId === 'magic_timer') buildTimerPhase(origin, R, pre, pal);

    buildCleanBotwExplosion(origin, R, pre, pal, {
      hasDebris: !!meta.hasDebris
    });
  } else {
    buildMagicEffect(state.effectId, magicCenter, pal);
  }

  renderTimelineSegments();
  state.elapsed = Math.min(state.elapsed, state.totalDuration);
  evaluateTimeline(state.elapsed);
}

export function rebuildAndPlay(resetTime) {
  if (resetTime) {
    state.elapsed = 0;
    state.paused = false;
    syncPauseUI();
  }
  rebuildVfxScene();
}

// 今の時刻の段階名
function phaseName(t) {
  const meta = getEffectMeta();
  if (!meta.isExplosion) return '魔法';
  const lt = t - (meta.preDelay || 0);
  if (lt < 0) return meta.preLabel || '予兆';
  if (lt < state.expandDuration) return '展開';
  if (lt < state.expandDuration + state.holdDuration) return 'ホールド';
  return '消散';
}

function isLayerVisible(layerKey) {
  if (layerKey === 'magic') return true;
  return state.layers[layerKey] !== false;
}

export function evaluateTimeline(t) {
  for (let i = 0; i < timelineElements.length; i++) {
    const el = timelineElements[i];
    if (isLayerVisible(el.layerKey) && t >= el.startTime && t <= el.endTime) {
      el.mesh.visible = true;
      const lt = t - el.startTime;
      const p = Math.min(1, lt / Math.max(0.0001, el.endTime - el.startTime));
      el.evaluate(el.mesh, lt, p);
    } else {
      el.mesh.visible = false;
    }
  }

  const meta = getEffectMeta();
  evaluateDummiesAt(t, meta.preDelay || 0, clock.idle);

  const pct = Math.min(100, (t / Math.max(0.001, state.totalDuration)) * 100);
  document.getElementById('timeline-playhead').style.left = pct.toFixed(2) + '%';
  document.getElementById('tl-current').textContent = t.toFixed(2) + 's';
  document.getElementById('tl-total').textContent = state.totalDuration.toFixed(2) + 's';

  document.getElementById('hud-phase').textContent = phaseName(t);
}

// 下の時間の帯を、段階ごとの長さで区切る
function renderTimelineSegments() {
  const meta = getEffectMeta();
  const total = Math.max(0.01, state.totalDuration);
  const segments = !meta.isExplosion ? [[meta.title, total]] : [
    ...(meta.preDelay ? [[meta.preLabel, meta.preDelay]] : []),
    ['展開', state.expandDuration],
    ['ホールド', state.holdDuration],
    ['消散', state.dissolveDuration]
  ];
  document.getElementById('timeline-segments').replaceChildren(...segments.map(([label, duration]) => {
    const el = document.createElement('span');
    el.style.width = `${(duration / total) * 100}%`;
    el.textContent = label;
    return el;
  }));
}

export function syncPauseUI() {
  document.getElementById('btn-pause').textContent = state.paused ? '再開' : '一時停止';
}

export const clock = { idle: 0 }; // 的の待機の揺れに使う時間
