// 動き(クリップ)を作り、時刻ごとの関節の回転にする。Three.js に依存しない
import { WEAPONS, canUseShield } from '../model/weapons.js';
import { STYLES } from '../model/styles.js';
import { MOVES } from './moves.js';
import { stancePose, guardPose } from './stances.js';
import { add, sub, scale, rotate, multiply, conjugate, fromEuler, slerp, solveArm } from './math.js';

const TAU = Math.PI * 2;
const EASE = {
  in: t => t * t * (0.6 + 0.4 * t),
  out: t => 1 - (1 - t) ** 3,
  inout: t => t * t * (3 - 2 * t),
  linear: t => t
};

export function moveGroup(weapon) {
  const stance = WEAPONS[weapon]?.stance;
  if (stance === 'bow') return 'bow';
  return stance === 'staff' || stance === 'bare' ? 'cast' : 'melee';
}

// 動きの一覧(プレビューの切り替えと、書き出すアニメーション名)。loop 以外は MOVES から作る
export const MOTIONS = {
  idle: { label: '待機', name: 'Idle', loop: 2.8 },
  walk: { label: '歩き', name: 'Walk', loop: 1.1 },
  run: { label: '走り', name: 'Run', loop: 0.64 },
  guard: { label: '防御', name: 'Guard', loop: 2.2 },
  attack: { label: '攻撃', name: 'Attack' },
  block: { label: '受け', name: 'Block' },
  parried: { label: '弾かれ', name: 'Parried' },
  hit: { label: '被弾', name: 'Hit' },
  dodgeBack: { label: '後ろ回避', name: 'DodgeBack' },
  dodgeSide: { label: '横跳び', name: 'DodgeSide' },
  roar: { label: '威嚇', name: 'Roar' },
  die: { label: '倒れる', name: 'Die' }
};

// その敵が使える攻撃の技
export function movesFor({ weapon, shield, style }) {
  const has = {
    shield: shield && canUseShield(weapon),
    legs: !STYLES[style]?.shape.hover
  };
  return Object.keys(MOVES).filter(id => MOVES[id].group === moveGroup(weapon) && (!MOVES[id].needs || has[MOVES[id].needs]));
}

export function createClip(settings, motion) {
  const { weapon } = settings;
  if (MOTIONS[motion]?.loop) return createLoopClip(weapon, motion);
  if (motion === 'attack') {
    const usable = movesFor(settings);
    return createMoveClip(weapon, settings.combo.split(',').filter(id => usable.includes(id)));
  }
  return createMoveClip(weapon, [motion]);
}

const mixValue = (a, b, t) => (Array.isArray(a) ? a.map((v, i) => v + (b[i] - v) * t) : a + (b - a) * t);
const mixPose = (a, b, t) => Object.fromEntries(Object.keys(a).map(k => [k, mixValue(a[k], b[k], t)]));

// 技を順につないだクリップ。技と技の間は構えに戻らず、次の振りかぶりへつなげる
export function createMoveClip(weapon, moveIds) {
  const stance = WEAPONS[weapon].stance;
  const moves = moveIds.map(id => MOVES[id]).filter(m => m && (m.group === 'react' || m.group === moveGroup(weapon)));
  const base = moves[0]?.fromGuard ? guardPose(stance) : stancePose(stance);
  const keys = [{ time: 0, pose: base, ease: 'linear' }];
  const trails = [];
  const fires = [];
  const impacts = [];
  const strikes = [];
  let time = 0;

  for (const move of moves) {
    const times = [];
    const begin = time;
    let pose = base;
    for (const k of move.keys) {
      time += k.duration;
      // 書いていない値は、同じ技の中では直前のキーを引き継ぐ
      pose = { ...pose, ...k.pose };
      // 添える手がある武器は、指定がなければ両手持ちのまま
      keys.push({ time, pose: stance === 'two' ? { ...pose, ik: k.pose.ik ?? 1 } : pose, ease: k.ease });
      times.push(time);
    }
    for (let i = 0; i < (move.trail?.length || 0); i += 2) {
      trails.push({ start: times[move.trail[i]], end: times[move.trail[i + 1]] });
    }
    if (move.fire !== undefined) {
      let start = begin;
      for (const index of [].concat(move.fire)) {
        fires.push({ time: times[index], start, spell: move.spell });
        start = times[index];
      }
    }
    if (move.impact !== undefined) impacts.push(times[move.impact]);
    if (move.strike !== undefined) strikes.push({ time: move.strike < 0 ? begin : times[move.strike], move });
    // 1回転した後は、見た目が同じ角度へ戻してから次へつなぐ
    const last = keys[keys.length - 1].pose;
    if (Math.abs(last.root[2]) > Math.PI) {
      keys.push({ time, pose: { ...last, root: [last.root[0], last.root[1], last.root[2] - TAU] }, ease: 'linear' });
    }
  }
  // hold の動きは構えに戻らず、最後の姿勢のまま終わる
  const last = moves[moves.length - 1];
  if (!last?.hold) {
    time += last ? last.recover : 0.1;
    keys.push({ time, pose: base, ease: 'inout' });
  }
  const kind = moves[0]?.group === 'react' ? moveIds[0] : 'attack';
  return { stance, weapon, kind, keys, trails, fires, impacts, strikes, duration: time, loop: false };
}

export function createLoopClip(weapon, kind) {
  return {
    stance: WEAPONS[weapon].stance, weapon, kind, trails: [], fires: [], impacts: [], strikes: [],
    duration: MOTIONS[kind].loop, loop: true
  };
}

function sampleKeys(keys, time) {
  let i = 1;
  while (i < keys.length - 1 && keys[i].time < time) i++;
  const a = keys[i - 1];
  const b = keys[i];
  const span = b.time - a.time;
  const t = span > 0 ? Math.max(0, Math.min(1, (time - a.time) / span)) : 1;
  return mixPose(a.pose, b.pose, EASE[b.ease](t));
}

function loopPose(clip, time, hover) {
  const pose = { ...(clip.kind === 'guard' ? guardPose(clip.stance) : stancePose(clip.stance)) };
  const phase = time / clip.duration * TAU;
  const shift = (key, offset) => {
    pose[key] = Array.isArray(pose[key]) ? pose[key].map((v, i) => v + offset[i]) : pose[key] + offset;
  };
  if (clip.kind === 'idle' || clip.kind === 'guard') {
    const breath = Math.sin(phase);
    shift('root', [breath * (hover ? 0.05 : 0.008) - (hover ? 0 : 0.01), 0, 0]);
    shift('torso', [breath * 0.025, 0, 0]);
    shift('head', [-breath * 0.02, 0, 0]);
    shift('armR', [breath * 0.025, 0, 0]);
    shift('armL', [breath * 0.025, 0, 0]);
  } else {
    const run = clip.kind === 'run';
    const swing = Math.sin(phase);
    const bounce = Math.abs(Math.cos(phase));
    shift('root', [hover ? Math.sin(phase * 2) * 0.03 : bounce * (run ? 0.12 : 0.045) - (run ? 0.1 : 0.04), 0, 0]);
    shift('torso', [(hover ? 0.16 : 0.08) + (run ? 0.24 : 0), swing * (run ? 0.16 : 0.09), 0]);
    shift('head', [(hover ? -0.1 : -0.05) - (run ? 0.2 : 0), -swing * (run ? 0.14 : 0.08), 0]);
    pose.legR = swing * (run ? 0.9 : 0.55) - (run ? 0.15 : 0);
    pose.legL = -swing * (run ? 0.9 : 0.55) - (run ? 0.15 : 0);
    pose.kneeR = 0.15 + Math.max(0, -Math.cos(phase)) * (run ? 1.6 : 0.9) + (run ? 0.2 : 0);
    pose.kneeL = 0.15 + Math.max(0, Math.cos(phase)) * (run ? 1.6 : 0.9) + (run ? 0.2 : 0);
    // 武器を持つ腕は小さく振る
    const speed = run ? 1.8 : 1;
    const armR = (clip.stance === 'bare' ? 0.35 : 0.1) * speed;
    const armL = (clip.stance === 'bare' || clip.stance === 'one' || clip.stance === 'staff' ? 0.35 : 0.08) * speed;
    shift('armR', [-swing * armR, 0, 0]);
    shift('armL', [swing * armL, 0, 0]);
  }
  return pose;
}

// 体の回転は少し先行し、手首は少し遅れる(動きの重なり)
const LEAD = { torso: 0.035, root: 0.02, head: 0.01, wristR: -0.02, wristL: -0.02 };
const DUAL_DELAY = 0.09;
const mirror = v => [v[0], -v[1], -v[2]];

function poseAt(clip, time, hover) {
  if (clip.loop) return loopPose(clip, time, hover);
  const pose = sampleKeys(clip.keys, time);
  for (const [name, lead] of Object.entries(LEAD)) {
    // 1回転を戻す瞬間をまたがないよう、root は回転中の値をそのまま使う
    if (name === 'root') continue;
    pose[name] = sampleKeys(clip.keys, time + lead)[name];
  }
  if (clip.stance === 'dual' && clip.kind === 'attack') {
    // 左手は右手を鏡写しにして少し遅らせる
    const late = sampleKeys(clip.keys, Math.max(0, time - DUAL_DELAY));
    const base = clip.keys[0].pose;
    const w = Math.min(1, time / 0.2, (clip.duration - time) / 0.3);
    pose.armL = mixValue(base.armL, mirror(late.armR), w);
    pose.foreL = mixValue(base.foreL, late.foreR, w);
    pose.wristL = mixValue(base.wristL, mirror(late.wristR), w);
  }
  return pose;
}

// 点を、中心から radius 以内に収める
function within(point, center, radius) {
  const offset = sub(point, center);
  const length = Math.hypot(...offset);
  return length > radius ? add(center, scale(offset, radius / length)) : point;
}

export function holdWithBothHands(rotations, body, { from, to, z, pole }, weight) {
  const upper = rotations.get(`UpperArm${from}`);
  const fore = multiply(upper, rotations.get(`ForeArm${from}`));
  const elbow = rotate(upper, [0, -body.upperArm, 0]);
  const hand = add(add(body.shoulder[from], elbow), rotate(fore, [0, -body.foreArm, 0]));
  const held = multiply(fore, rotations.get('Weapon'));
  const offset = rotate(held, [0, 0, z * body.weaponScale]);
  const reach = (body.upperArm + body.foreArm) * 0.995;

  // 添える手が届かないときは、持ち手を両肩から届く位置へ寄せる
  let grip = hand;
  const otherCenter = sub(body.shoulder[to], offset);
  for (let i = 0; i < 6; i++) grip = within(within(grip, body.shoulder[from], reach), otherCenter, reach);
  grip = add(hand, scale(sub(grip, hand), weight));

  if (Math.hypot(...sub(grip, hand)) > 0.001) {
    // 持ち手を動かしても、武器の向きは変えない
    const moved = solveArm(body.shoulder[from], grip, body.upperArm, body.foreArm, add(elbow, [0, -0.01, -0.01]));
    rotations.set(`UpperArm${from}`, moved.upper);
    rotations.set(`ForeArm${from}`, moved.fore);
    rotations.set('Weapon', multiply(conjugate(multiply(moved.upper, moved.fore)), held));
    const solvedHand = add(add(body.shoulder[from], rotate(moved.upper, [0, -body.upperArm, 0])),
      rotate(multiply(moved.upper, moved.fore), [0, -body.foreArm, 0]));
    grip = solvedHand;
  }
  const solved = solveArm(body.shoulder[to], add(grip, offset), body.upperArm, body.foreArm, pole);
  for (const [name, q] of [[`UpperArm${to}`, solved.upper], [`ForeArm${to}`, solved.fore]]) {
    rotations.set(name, slerp(rotations.get(name), q, weight));
  }
}

// 刃などの +z を direction の向きにする回転
function pointAt(direction) {
  const [x, y, z] = scale(direction, 1 / Math.hypot(...direction));
  return fromEuler([-Math.asin(y), Math.atan2(x, z), 0]);
}

// 防御の構え: 盾があれば盾を、なければ武器や両手を体の正面へ持ってくる(胴から見た座標)
function applyGuard(rotations, body, stance, pose) {
  const weight = Math.min(1, pose.guard);
  const u = body.u;
  const height = body.shoulder.R[1];
  const front = body.front + (0.2 + 0.22 * pose.bash) * u;
  const reachTo = (side, x, dy, dz, pole) => {
    const solved = solveArm(body.shoulder[side], [x * u, height + dy * u, front + dz * u],
      body.upperArm, body.foreArm, pole);
    for (const [name, q] of [[`UpperArm${side}`, solved.upper], [`ForeArm${side}`, solved.fore]]) {
      rotations.set(name, slerp(rotations.get(name), q, weight));
    }
    return multiply(solved.upper, solved.fore);
  };
  const aimWeapon = (name, fore, rotation) =>
    rotations.set(name, slerp(rotations.get(name), multiply(conjugate(fore), rotation), weight));
  const right = [-0.9, -0.6, -0.2];
  const left = [0.9, -0.6, -0.2];

  if (body.hasShield) {
    const fore = reachTo('L', -0.04, -0.08, 0, left);
    // 盾の表(+x)を正面へ向ける
    aimWeapon('Shield', fore, fromEuler([0, -Math.PI / 2, 0]));
  } else if (stance === 'one' || stance === 'two') {
    aimWeapon('Weapon', reachTo('R', -0.14, -0.24, 0, right), pointAt([0.55, 0.8, 0.12]));
  } else if (stance === 'staff') {
    aimWeapon('Weapon', reachTo('R', -0.12, -0.16, 0.03, right), pointAt([0.92, 0.38, 0.1]));
    reachTo('L', 0.2, -0.04, 0.02, left);
  } else if (stance === 'dual') {
    aimWeapon('Weapon', reachTo('R', -0.14, -0.2, 0, right), pointAt([0.6, 0.78, 0.12]));
    aimWeapon('WeaponL', reachTo('L', 0.14, -0.2, 0.07, left), pointAt([-0.6, 0.78, 0.12]));
  } else if (stance === 'bow') {
    reachTo('R', 0.06, -0.06, -0.04, right);
    reachTo('L', -0.06, -0.14, 0.03, left);
  } else {
    reachTo('R', -0.18, -0.08, 0.05, right);
    reachTo('L', 0.18, -0.08, 0.05, left);
  }
}

// 戻り値: { rotations: Map<部品名, 回転>, hips: [x, y, z] のずれ, draw: 弓の引き具合 }
export function sampleClip(clip, time, body) {
  const pose = poseAt(clip, clip.loop ? time % clip.duration : Math.min(time, clip.duration), body.hover);
  const weapon = WEAPONS[clip.weapon];
  const rotations = new Map([
    ['Hips', fromEuler([pose.tilt[0], pose.root[2], pose.tilt[1]])],
    ['Torso', fromEuler(pose.torso)],
    ['Head', fromEuler(pose.head)]
  ]);
  for (const side of ['R', 'L']) {
    rotations.set(`UpperArm${side}`, fromEuler(pose[`arm${side}`]));
    rotations.set(`ForeArm${side}`, fromEuler([pose[`fore${side}`], 0, 0]));
    rotations.set(`Thigh${side}`, fromEuler([pose[`leg${side}`], 0, 0]));
    rotations.set(`Shin${side}`, fromEuler([pose[`knee${side}`], 0, 0]));
  }
  rotations.set('Weapon', fromEuler(clip.stance === 'bow' ? pose.wristL : pose.wristR));
  rotations.set('WeaponL', fromEuler(pose.wristL));
  rotations.set('Shield', [0, 0, 0, 1]);

  if (pose.guard > 0.001) applyGuard(rotations, body, clip.stance, pose);

  // 添える手: 両手武器は左手を柄へ、弓は右手を弦へ合わせる
  const follow = clip.stance === 'two' ? { from: 'R', to: 'L', z: weapon.off, pole: [0.8, -0.6, -0.2] }
    : clip.stance === 'bow' ? { from: 'L', to: 'R', z: weapon.string - pose.draw * 0.36, pole: [-0.9, -0.15, -0.5] }
      : null;
  if (follow && pose.ik > 0.001) holdWithBothHands(rotations, body, follow, Math.min(1, pose.ik));
  // 浮いているキャラクターは前後と回転だけを使い、沈み込みは小さくする
  const height = body.hover ? pose.root[0] * 0.5 : pose.root[0];
  // 倒れるときは、体の厚みが地面に乗る高さまで下ろす
  const y = height * body.u - pose.drop * (body.hipY - body.lie);
  return { rotations, hips: [pose.side * body.u, y, pose.root[1] * body.u], draw: pose.draw };
}

// ある時刻の姿勢で、部品内の点がワールドのどこにあるかを求める
export function worldPoint(sample, parts, name, local = [0, 0, 0]) {
  let point = local;
  for (let part = parts.get(name); part; part = parts.get(part.parent)) {
    const rotation = sample.rotations.get(part.name) || [0, 0, 0, 1];
    const offset = part.name === 'Hips' ? add(part.position, sample.hips) : part.position;
    point = add(rotate(rotation, point), offset);
  }
  return point;
}
