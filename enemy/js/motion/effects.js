// 剣閃・魔法・衝撃波。クリップの時刻だけから毎回求める(状態を持たない)
import { WEAPONS } from '../model/weapons.js';
import { sampleClip, worldPoint } from './clip.js';
import { add, sub, scale } from './math.js';

const TRAIL_TIME = 0.14;   // 剣閃が残る時間
const TRAIL_STEPS = 10;
const ENEMY_SIDE = '#ff6b4a';  // 敵に向かってくる攻撃の色
const FLIGHT = 0.35;           // 向かってくる攻撃が届くまでの時間
const mix = (a, b, t) => add(a, scale(sub(b, a), t));
const clamp = t => Math.max(0, Math.min(1, t));

// 戻り値は描画する図形の一覧:
//   { kind: 'ribbon', rows: [[根元, 先端, 濃さ]], color }
//   { kind: 'solid', shape: 'cube'|'sphere', position, size, spin, color, alpha }
//   { kind: 'line', from, to, width, color, alpha }
//   { kind: 'ring', position, radius, color, alpha }
export function sampleEffects(clip, time, { parts, body, color, shape }) {
  const effects = [];
  const weapon = WEAPONS[clip.weapon];
  const at = t => sampleClip(clip, t, body);
  const u = body.u;
  const bladePoint = (sample, hand, z) => worldPoint(sample, parts, hand, [0, 0, z * body.weaponScale]);

  for (const trail of clip.trails) {
    const end = Math.min(time, trail.end);
    const start = Math.max(trail.start, time - TRAIL_TIME);
    if (end <= start) continue;
    for (const hand of ['Weapon', 'WeaponL']) {
      if (!parts.has(hand)) continue;
      // 双剣の左手は少し遅れて振る
      const delay = hand === 'WeaponL' ? 0.09 : 0;
      const rows = Array.from({ length: TRAIL_STEPS + 1 }, (_, i) => {
        const t = start + (end - start) * i / TRAIL_STEPS;
        const sample = at(t + delay);
        const alpha = clamp(1 - (time - t) / TRAIL_TIME);
        return [bladePoint(sample, hand, weapon.blade[0]), bladePoint(sample, hand, weapon.blade[1]), alpha];
      });
      effects.push({ kind: 'ribbon', rows, color });
    }
  }

  for (const impact of clip.impacts) {
    const age = time - impact;
    if (age < 0 || age > 0.45) continue;
    const tip = bladePoint(at(impact), 'Weapon', weapon.blade ? weapon.blade[1] : 0);
    const t = age / 0.45;
    effects.push({ kind: 'ring', position: [tip[0], 0.03, tip[2]], radius: (0.2 + 1.5 * (1 - (1 - t) ** 2)) * u, color, alpha: 1 - t });
  }

  // 火花: 点から放射状に飛び散る線
  const sparks = (center, age, tint) => {
    if (age < 0 || age > 0.3) return;
    const t = age / 0.3;
    for (let i = 0; i < 10; i++) {
      const angle = i * 2.4;
      const direction = [Math.cos(angle), Math.sin(angle), 0.35 + (i % 3) * 0.3];
      const from = add(center, scale(direction, (0.05 + 0.5 * t) * u));
      effects.push({ kind: 'line', from, to: add(from, scale(direction, 0.18 * (1 - t) * u)), width: 0.025 * u, color: tint, alpha: 1 - t });
    }
    effects.push({ kind: 'ring', position: center, radius: (0.08 + 0.45 * t) * u, color: tint, alpha: (1 - t) * 0.8 });
  };

  // 何かがぶつかる瞬間
  for (const { time: when, move } of clip.strikes) {
    const age = time - when;
    const sample = at(when);
    const shieldFront = () => worldPoint(sample, parts, 'Shield', [0.12 * body.weaponScale, 0, 0]);
    const chest = worldPoint(sample, parts, 'Torso', [0, body.shoulder.R[1] * 0.6, body.front]);
    if (clip.kind === 'attack') {
      // 盾打ちと蹴りが当たる位置
      const point = move.needs === 'shield' && parts.has('Shield') ? shieldFront()
        : worldPoint(sample, parts, 'ShinR', [0, -0.35 * u, 0.15 * u]);
      sparks(point, age, color);
      continue;
    }
    if (clip.kind === 'parried') {
      sparks(bladePoint(sample, parts.has('Weapon') ? 'Weapon' : 'ForeArmR', weapon.blade ? weapon.blade[1] : 0), age, '#ffe9b0');
      continue;
    }
    if (clip.kind === 'die') continue;
    let point = chest;
    if (clip.kind === 'block') {
      if (parts.has('Shield')) point = shieldFront();
      else if (weapon.blade) point = bladePoint(sample, 'Weapon', weapon.blade[0]);
      else point = add(chest, [0, 0.1 * u, 0.4 * u]);
    }
    // 回避は、構えていた位置を通り抜けていく
    if (move.dodge) point = worldPoint(at(0), parts, 'Torso', [0, body.shoulder.R[1] * 0.6, 0]);
    const from = add(point, [0.3 * u, 0.2 * u, 3.0 * u]);
    const flight = age / FLIGHT + 1;
    const end = move.dodge ? 1.8 : 1;
    if (flight >= 0 && flight < end) {
      const head = add(from, scale(sub(point, from), flight));
      effects.push({ kind: 'line', from: add(head, scale(sub(from, point), 0.2)), to: head, width: 0.07 * u, color: ENEMY_SIDE, alpha: 1 });
    }
    if (!move.dodge) sparks(point, age, clip.kind === 'block' ? '#ffe9b0' : ENEMY_SIDE);
  }

  // 盾がない魔法使いの防御は、正面の障壁で表す
  const casting = clip.stance === 'bare' || clip.stance === 'staff';
  if (casting && !body.hasShield && (clip.kind === 'guard' || clip.kind === 'block')) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 6);
    const center = worldPoint(at(time), parts, 'Torso', [0, body.shoulder.R[1] * 0.7, body.front + 0.55 * u]);
    for (const [radius, alpha] of [[0.62, 0.7], [0.42, 0.35]]) {
      effects.push({ kind: 'ring', position: center, radius: (radius + 0.03 * pulse) * u, color, alpha });
    }
  }

  const target = [0, 0.9 * u, 3.4 * u];
  const solid = (position, size, alpha = 1) =>
    effects.push({ kind: 'solid', shape, position, size: size * u, spin: time * 5, color, alpha });
  const burst = (position, age, size) => {
    if (age < 0 || age > 0.35) return;
    const t = age / 0.35;
    solid(position, size * (1 + 1.5 * t), (1 - t) * 0.8);
    effects.push({ kind: 'ring', position, radius: (0.15 + t) * u * size * 3, color, alpha: 1 - t });
  };

  for (const fire of clip.fires) {
    const age = time - fire.time;
    const charge = clamp((time - fire.start) / Math.max(0.01, fire.time - fire.start));
    const charging = time >= fire.start && age < 0;
    // 放つ位置: 杖の先か右手
    const source = sample => (parts.has('Weapon')
      ? worldPoint(sample, parts, 'Weapon', [0, 0, (weapon.muzzle || 0) * body.weaponScale])
      : worldPoint(sample, parts, 'ForeArmR', [0, -body.foreArm - 0.06 * u, 0]));

    if (['arrow', 'triple', 'arc'].includes(fire.spell)) {
      const drawn = at(Math.min(time, fire.time));
      if (charging && drawn.draw > 0.02) {
        const nock = worldPoint(drawn, parts, 'ForeArmR', [0, -body.foreArm, 0]);
        const grip = worldPoint(drawn, parts, 'Weapon');
        effects.push({ kind: 'line', from: nock, to: add(grip, [0, 0, 0.12 * u]), width: 0.018 * u, color, alpha: 1 });
      }
      const flight = fire.spell === 'arc' ? 0.8 : 0.32;
      if (age >= 0 && age < flight) {
        const from = worldPoint(at(fire.time), parts, 'Weapon');
        for (const spread of fire.spell === 'triple' ? [-0.9, 0, 0.9] : [0]) {
          // 曲射は山なりに飛んで地面へ落ちる
          const position = t => (fire.spell === 'arc'
            ? add(mix(from, [0, 0.05, target[2] + u], t), [0, Math.sin(Math.PI * t) * 1.8 * u, 0])
            : mix(from, [spread * u, from[1], target[2] + u], t));
          const t = age / flight;
          const head = position(t);
          const back = sub(position(t - 0.05), head);
          const tail = add(head, scale(back, 0.7 * u / (Math.hypot(...back) || 1)));
          effects.push({ kind: 'line', from: tail, to: head, width: 0.022 * u, color, alpha: 1 });
        }
      }
    } else if (fire.spell === 'shot') {
      if (charging) solid(source(at(time)), 0.03 + 0.15 * charge, 0.4 + 0.6 * charge);
      if (age >= 0 && age < 0.45) {
        const from = source(at(fire.time));
        for (let i = 3; i >= 0; i--) {
          const t = clamp((age - i * 0.025) / 0.45);
          solid(mix(from, target, t), 0.22 - i * 0.035, 1 - i * 0.24);
        }
      }
      burst(target, age - 0.45, 0.25);
    } else if (fire.spell === 'nova') {
      // 自分の周りに集めてから、輪になって広げる
      for (let i = 0; i < 8; i++) {
        const angle = i / 8 * Math.PI * 2;
        const around = (radius, y) => [Math.cos(angle) * radius * u, y * u, Math.sin(angle) * radius * u];
        if (charging) solid(around(1.4 - 0.7 * charge, 0.3 + 0.9 * charge), 0.06 + 0.12 * charge, charge);
        if (age >= 0 && age < 0.55) solid(around(0.7 + 2.0 * (1 - (1 - age / 0.55) ** 2), 0.25), 0.24, 1 - age / 0.55);
      }
      if (age >= 0 && age < 0.55) {
        const t = age / 0.55;
        for (const delay of [1, 0.7]) {
          effects.push({ kind: 'ring', position: [0, 0.03, 0], radius: (0.4 + 2.5 * (1 - (1 - t) ** 2)) * delay * u, color, alpha: 1 - t });
        }
      }
    } else if (fire.spell === 'drop') {
      // 目標の上に現れて落ちる
      [[0, 0, 0], [-0.8, 0.35, 0.08], [0.8, -0.3, 0.16]].forEach(([x, z, delay]) => {
        const start = [x * u, 3.0 * u, target[2] - u + z * u];
        const end = [start[0], 0.18 * u, start[2]];
        if (charging) solid(start, 0.08 + 0.26 * charge, charge);
        const t = (age - delay) / 0.4;
        if (age >= 0 && t < 1) solid(mix(start, end, clamp(t) ** 2), 0.34);
        burst(end, age - delay - 0.4, 0.3);
      });
    } else if (fire.spell === 'pincer') {
      for (const x of [-1, 1]) {
        const start = [x * 2.0 * u, 1.1 * u, 1.6 * u];
        if (charging) solid(start, 0.06 + 0.24 * charge, charge);
        if (age >= 0 && age < 0.5) {
          // 外へ膨らみながら目標で重なる
          const t = (age / 0.5) ** 1.5;
          solid(add(mix(start, target, t), [x * Math.sin(Math.PI * t) * 0.5 * u, 0, 0]), 0.3);
        }
      }
      burst(target, age - 0.5, 0.4);
    }
  }
  return effects;
}
