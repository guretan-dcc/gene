// 押し合い: 元のアニメーションに、根元から順に重ねる。
//   1. 腰をずらす(足す)  2. 胴と頭を傾ける(掛ける)  3. 足を残す(脚のIK)  4. 腕を接点に合わせる(腕のIK)
import { WEAPONS } from '../model/weapons.js';
import { createClip, sampleClip, worldPoint, holdWithBothHands } from '../motion/clip.js';
import {
  add, sub, scale, dot, cross, length, normalize, rotate, multiply, conjugate, fromEuler, fromAxisAngle, slerp, solveArm
} from '../motion/math.js';
import { createBalance } from './balance.js';
import { bladeContact, shieldContact, bodyContact, along } from './contact.js';

const SWORD = { from: 0, to: 0.92 }; // プレイヤーの剣の当たる範囲(柄の根元も含めて、すり抜けを防ぐ)
const SIDES = ['L', 'R'];

const worldRotation = (sample, parts, name) => {
  let rotation = [0, 0, 0, 1];
  for (let part = parts.get(name); part; part = parts.get(part.parent)) {
    rotation = multiply(sample.rotations.get(part.name) || [0, 0, 0, 1], rotation);
  }
  return rotation;
};

const blend = (a, b, t) => ({
  rotations: new Map([...a.rotations].map(([name, q]) => [name, slerp(q, b.rotations.get(name) || q, t)])),
  hips: a.hips.map((v, i) => v + (b.hips[i] - v) * t),
  draw: a.draw
});

// +z を direction へ向ける回転
function pointAt(direction) {
  const [x, y, z] = normalize(direction);
  return fromEuler([-Math.asin(y), Math.atan2(x, z), 0]);
}

export function createDuel(settings, parts, body) {
  const u = body.u;
  const weapon = WEAPONS[settings.weapon];
  const balance = createBalance(u);
  // 敵が持っているもの(刃のある武器と盾)。offset は押されてずれた量
  const held = [];
  for (const name of ['Weapon', 'WeaponL']) {
    if (parts.has(name) && weapon.blade) {
      held.push({ name, side: parts.get(name).parent.slice(-1), blade: [Math.min(0.12, weapon.blade[0]), weapon.blade[1]] });
    }
  }
  if (parts.has('Shield')) held.push({ name: 'Shield', side: 'L' });
  held.forEach(h => Object.assign(h, { offset: [0, 0, 0], at: 0.6, memory: {} }));

  const clips = Object.fromEntries(['guard', 'parried', 'die'].map(m => [m, createClip(settings, m)]));
  const goal = [0.25 * u, 1.05 * u, 1.65 * u]; // 実際の手の位置
  let hand = [...goal];    // 見える剣の持ち手。敵に当たると、実際の手から遅れて止まる
  let time = 0;
  let meter = 0;           // 崩れの蓄積(1でよろける)
  let reaction = null;     // { kind: 'stagger'|'down', time }
  let interrupt = 0;       // 攻撃を中断して防御する残り時間
  let contacts = [];

  // プレイヤーの剣の位置。切っ先は前(敵の方)の斜め上で、左右に動かすと中央寄りに向く
  function swordAt(position) {
    const direction = normalize([-0.5 * position[0], 0.45 * u + 0.5 * (1.15 * u - position[1]), -u]);
    const rotation = pointAt(direction);
    const point = z => add(position, scale(direction, z));
    return { position, rotation, blade: [point(SWORD.from), point(SWORD.to)] };
  }

  // 元の動き。よろけとダウンは前後をなめらかにつなぐ
  function baseSample(clip) {
    const attacking = !clip.loop;
    const normal = interrupt > 0 && attacking ? sampleClip(clips.guard, time, body)
      : sampleClip(clip, clip.loop ? time : time % (clip.duration + 0.8), body);
    if (!reaction) return { sample: normal, planted: 1 };
    const down = reaction.kind === 'down';
    const source = clips[down ? 'die' : 'parried'];
    const total = down ? source.duration + 1.2 : source.duration;
    const fade = down ? 0.8 : 0.35;
    const weight = Math.min(1, reaction.time / 0.12, Math.max(0, total + fade - reaction.time) / fade);
    return { sample: blend(normal, sampleClip(source, reaction.time, body), weight), planted: down ? 1 - weight : 1 };
  }

  function moveArm(sample, h) {
    const part = h.name;
    if (length(h.offset) < 1e-4) return;
    const rotation = worldRotation(sample, parts, part);
    const grip = worldPoint(sample, parts, part);
    let turned = rotation;
    let move = h.offset;
    if (h.blade) {
      // 刃の先の方を押されるほど、手首が回って受け流す
      const arm = rotate(rotation, [0, 0, h.at * body.weaponScale]);
      const axis = cross(arm, h.offset);
      const angle = Math.min(0.9, length(axis) / Math.max(0.05, dot(arm, arm)) * 0.55);
      if (angle > 1e-4) turned = multiply(fromAxisAngle(normalize(axis), angle), rotation);
      move = sub(h.offset, scale(sub(rotate(turned, [0, 0, h.at * body.weaponScale]), arm), 0.6));
    }
    const torsoRotation = worldRotation(sample, parts, 'Torso');
    const toTorso = point => rotate(conjugate(torsoRotation), sub(point, worldPoint(sample, parts, 'Torso')));
    const upperName = `UpperArm${h.side}`;
    const foreName = `ForeArm${h.side}`;
    // 持ち手の位置(盾は前腕の途中に付いているので、手も同じだけ動かす)
    const wrist = worldPoint(sample, parts, foreName, [0, -body.foreArm, 0]);
    const target = toTorso(add(h.name === 'Shield' ? wrist : grip, move));
    // 肘は、元の姿勢の肘の向きを保つ
    const pole = add(rotate(sample.rotations.get(upperName), [0, -body.upperArm, 0]), [0, -0.01, -0.01]);
    const solved = solveArm(body.shoulder[h.side], target, body.upperArm, body.foreArm, pole);
    sample.rotations.set(upperName, solved.upper);
    sample.rotations.set(foreName, solved.fore);
    const parent = multiply(torsoRotation, multiply(solved.upper, solved.fore));
    sample.rotations.set(part, multiply(conjugate(parent), turned));
  }

  function plantFeet(sample, base, planted) {
    if (body.hover || planted <= 0) return;
    for (const side of SIDES) {
      const thigh = parts.get(`Thigh${side}`);
      const shin = parts.get(`Shin${side}`);
      // 足の目標: 元の動きの足の位置 + 踏み出した分
      const footLocal = [0, -body.shin, 0];
      const foot = add(worldPoint(base, parts, shin.name, footLocal), balance.feet[side]);
      foot[1] = Math.max(foot[1], balance.feet[side][1]);
      const hipsRotation = worldRotation(sample, parts, 'Hips');
      const target = rotate(conjugate(hipsRotation), sub(foot, worldPoint(sample, parts, 'Hips')));
      const knee = add(rotate(base.rotations.get(thigh.name), [0, -body.thigh, 0]), [0, 0, 0.25]);
      const solved = solveArm(thigh.position, target, body.thigh, body.shin, knee, -1);
      sample.rotations.set(thigh.name, slerp(sample.rotations.get(thigh.name), solved.upper, planted));
      sample.rotations.set(shin.name, slerp(sample.rotations.get(shin.name), solved.fore, planted));
    }
  }

  function compose({ sample: base, planted }) {
    const sample = { rotations: new Map(base.rotations), hips: [...base.hips], draw: base.draw };
    const stand = balance.hips;
    const crouch = Math.min(0.14 * u, 0.025 * u + balance.strain * 0.28);
    sample.hips = [base.hips[0] + stand[0], base.hips[1] - crouch * planted, base.hips[2] + stand[2]];
    const [pitch, twist, roll] = balance.lean;
    sample.rotations.set('Torso', multiply(fromEuler([pitch, twist, roll]), base.rotations.get('Torso')));
    const lag = balance.headLag;
    sample.rotations.set('Head', multiply(fromEuler(scale(lag, 1.2)), base.rotations.get('Head')));
    plantFeet(sample, base, planted);
    for (const h of held) moveArm(sample, h);
    if (weapon.stance === 'two' && held.some(h => h.name === 'Weapon' && length(h.offset) > 1e-4)) {
      holdWithBothHands(sample.rotations, body, { from: 'R', to: 'L', z: weapon.off, pole: [0.8, -0.6, -0.2] }, 1);
    }
    return sample;
  }

  // 今の姿勢と剣の接触を調べる(memory は刃ごとの接触の記憶)
  function findContacts(sample, sword, memories) {
    const found = [];
    held.forEach((h, i) => {
      let contact;
      if (h.blade) {
        const blade = h.blade.map(z => worldPoint(sample, parts, h.name, [0, 0, z * body.weaponScale]));
        contact = bladeContact(sword.blade, blade, 0.07 * u, memories[i]);
        if (contact) contact.at = h.blade[0] + (h.blade[1] - h.blade[0]) * contact.enemyT;
      } else {
        const rotation = worldRotation(sample, parts, h.name);
        const center = worldPoint(sample, parts, h.name, [0.08 * body.weaponScale, 0, 0]);
        contact = shieldContact(sword.blade, center, rotate(rotation, [1, 0, 0]), 0.3 * body.weaponScale);
      }
      if (contact) found.push({ ...contact, holder: h });
    });
    const spine = [worldPoint(sample, parts, 'Torso'), worldPoint(sample, parts, 'Head', [0, 0.18 * u, 0])];
    const hit = bodyContact(sword.blade, spine, body.front + 0.05 * u);
    if (hit) found.push({ ...hit, holder: null });
    // 持ち手は敵の体のすぐ前より奥へは入れない(体どうしで押し合う)
    const axis = spine[0];
    const keep = body.front + 0.3 * u;
    const dx = sword.position[0] - axis[0];
    const dz = sword.position[2] - axis[2];
    const distance = Math.hypot(dx, Math.max(0, dz));
    if (distance < keep && sword.position[1] < spine[1][1] + 0.2 * u) {
      const normal = normalize([dx, 0, Math.max(dz, 0.5 * keep)]);
      const point = [axis[0], sword.position[1], axis[2] + body.front];
      found.push({ normal, depth: Math.min(0.2, keep - distance), playerT: 0, enemyT: 0, point, holder: null, wall: true });
    }
    return found;
  }

  function tick(dt, clip, strength) {
    time += dt;
    interrupt = Math.max(0, interrupt - dt);
    if (reaction) {
      reaction.time += dt;
      const end = reaction.kind === 'down' ? clips.die.duration + 2 : clips.parried.duration + 0.35;
      if (reaction.time >= end) reaction = null;
    }
    // 見える剣は、実際の手へ少しずつ近づく(刃が一気に通り抜けないように)
    const delta = sub(goal, hand);
    const distance = length(delta);
    if (distance > 1e-6) {
      hand = add(hand, scale(delta, Math.min(distance * Math.min(1, 14 * dt), 3 * dt) / distance));
    }

    const base = baseSample(clip);
    const down = reaction?.kind === 'down';
    const found = down ? [] : findContacts(compose(base), swordAt(hand), held.map(h => h.memory));
    let push = [0, 0, 0];
    let torque = [0, 0, 0];
    let deepest = 0;

    for (const contact of found) {
      const h = contact.holder;
      // てこ: 刃の根元で受けた側ほど強い
      const mine = 1.5 - contact.playerT;
      const theirs = h?.blade ? 1.5 - contact.enemyT : 1.5;
      const yielded = h ? mine / (mine + theirs * strength) : 0;
      // 食い込みを分け合う: 敵の持ち物がずれる分と、見える剣が戻される分
      const depth = Math.max(0, contact.depth - 0.006);
      if (h) {
        h.at = contact.at ?? h.at;
        h.offset = sub(h.offset, scale(contact.normal, depth * yielded));
      }
      // 体の手前の壁は、他の接触と分け合わずに必ず戻す
      hand = add(hand, scale(contact.normal, depth * (1 - yielded) / (contact.wall ? 1 : found.length)));
      // 実際の手が先へ進もうとしている分と、持ち物を押し込まれた分が、体を崩す力になる
      const load = Math.min(0.8, Math.max(0, -dot(sub(goal, hand), contact.normal))) + contact.depth
        + (h ? length(h.offset) * 0.7 : 0);
      const force = scale(contact.normal, -load * (h ? 1.5 - 0.6 * contact.enemyT : 1.2) / found.length);
      push = add(push, force);
      const arm = sub(contact.point, worldPoint(base.sample, parts, 'Hips'));
      torque = add(torque, [force[2], (arm[2] * force[0] - arm[0] * force[2]) * 0.6, -force[0]]);
      deepest = Math.max(deepest, load);
    }

    // 敵は刃を元の位置へ押し戻す
    for (const h of held) {
      h.offset = scale(h.offset, Math.exp(-dt * (down ? 10 : 2.2 * strength)));
      const max = 0.5 * u;
      if (length(h.offset) > max) h.offset = scale(h.offset, max / length(h.offset));
    }
    // 接触中は、敵も前へ踏ん張って押し返す
    if (found.length && !reaction) push = add(push, [0, 0, 0.05 * strength]);
    balance.step(dt, { push, torque, strength, down });

    meter = Math.max(0, meter + (Math.max(0, deepest - 0.18) * 7 / strength - 0.3) * dt);
    if (found.length && !clip.loop && meter > 0.25) interrupt = 1.2;
    if (meter >= 1 && (!reaction || (reaction.kind === 'stagger' && reaction.time > 0.25))) {
      const kind = reaction ? 'down' : 'stagger';
      reaction = { kind, time: 0 };
      meter = kind === 'stagger' ? 0.55 : 0;
      balance.kick(normalize([push[0], 0, push[2]]), 1.6);
    }
    contacts = found;
  }

  return {
    // プレイヤーの手を動かす(目標位置を相対的にずらす)。見える剣から離れすぎないようにする
    moveHand(delta) {
      const low = [-2.5, 0.15, -2.5];
      const high = [2.5, 2.8, 3.2];
      const next = add(goal, delta).map((v, i) => Math.max(low[i] * u, Math.min(high[i] * u, v)));
      const away = sub(next, hand);
      const max = Math.max(0.9 * u, length(sub(goal, hand)));
      goal.splice(0, 3, ...(length(away) > max ? add(hand, scale(away, max / length(away))) : next));
    },
    get hand() { return goal; },
    update(elapsed, clip, strength) {
      const total = Math.min(0.1, elapsed);
      const steps = Math.max(1, Math.ceil(total * 90));
      for (let i = 0; i < steps; i++) tick(total / steps, clip, strength);
      const sample = compose(baseSample(clip));
      const sword = swordAt(hand);
      const real = swordAt([...goal]);
      const offset = length(sub(goal, hand));
      const state = reaction ? { stagger: 'よろけ', down: 'ダウン' }[reaction.kind] : contacts.length ? '接触' : '待機';
      const points = contacts.map(c => ({ position: along(sword.blade, c.playerT), power: c.depth }));
      // カメラが追う位置(敵の腰と手の中間)
      const focus = (worldPoint(sample, parts, 'Hips')[2] + goal[2]) / 2;
      return { sample, sword, real, offset, points, focus, state, meter: Math.min(1, meter) };
    }
  };
}
