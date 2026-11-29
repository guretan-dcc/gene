// 体勢: 腰と胴のずれ(バネ)と、足の置き直し。
// stand は両足の置き場所のずれ。押されて重心が足から離れると、後ろに残った足を踏み出す
import { add, sub, scale, length } from '../motion/math.js';

const STEP_TIME = 0.22;
const SIDES = ['L', 'R'];
const flat = v => [v[0], 0, v[2]];
const limit = (v, max) => (length(v) > max ? scale(v, max / length(v)) : v);

export function createBalance(u) {
  const feet = { L: { offset: [0, 0, 0], step: null }, R: { offset: [0, 0, 0], step: null } };
  const spring = () => ({ value: [0, 0, 0], speed: [0, 0, 0] });
  const hips = spring();   // 腰の水平のずれ
  const lean = spring();   // 胴の傾き [前後, ひねり, 左右]
  const head = spring();   // 頭は胴に遅れて動く
  let center = [0, 0, 0];  // 腰が追いかける足の中心
  let calm = 0;

  function advance(s, force, stiffness, damping, dt) {
    s.speed = add(s.speed, scale(sub(force, add(scale(s.value, stiffness), scale(s.speed, damping))), dt));
    s.value = add(s.value, scale(s.speed, dt));
  }

  const stand = () => scale(add(feet.L.offset, feet.R.offset), 0.5);
  const stepping = () => SIDES.some(side => feet[side].step);

  function stepTo(side, target) {
    feet[side].step = { from: feet[side].offset, to: limit(target, 2.4), time: 0 };
  }

  return {
    // push: 水平の押される力、torque: 胴を傾ける力 [前後, ひねり, 左右]、strength: 踏ん張る強さ
    step(dt, { push, torque, strength, down }) {
      calm = length(push) > 0.01 ? 0 : calm + dt;
      advance(hips, scale(flat(push), 20 / strength), 34, 9, dt);
      advance(lean, scale(torque, 90 / strength), 56, 10, dt);
      advance(head, scale(lean.value, 90), 90, 11, dt);
      hips.value = limit(hips.value, 0.4 * u);
      lean.value = limit(lean.value, 0.75);

      for (const side of SIDES) {
        const foot = feet[side];
        if (!foot.step) continue;
        foot.step.time += dt;
        const t = Math.min(1, foot.step.time / STEP_TIME);
        const ease = t * t * (3 - 2 * t);
        foot.offset = add(foot.step.from, scale(sub(foot.step.to, foot.step.from), ease));
        foot.offset[1] = Math.sin(Math.PI * t) * 0.11 * u;
        if (t >= 1) foot.step = null;
      }

      const middle = flat(stand());
      center = add(center, scale(sub(middle, center), 1 - Math.exp(-dt * 7)));
      // 重心の位置: 腰のずれ + 胴の傾きで流れる分
      const tilt = [-lean.value[2] * 0.55 * u, 0, lean.value[0] * 0.55 * u];
      const mass = add(add(center, hips.value), tilt);
      const error = sub(mass, middle);
      if (down || stepping()) return;

      const distance = length(error);
      const behind = (side, direction) => feet[side].offset[0] * direction[0] + feet[side].offset[2] * direction[2];
      if (distance > 0.2 * u) {
        const direction = scale(error, 1 / distance);
        const side = behind('L', direction) <= behind('R', direction) ? 'L' : 'R';
        stepTo(side, add(mass, scale(direction, 0.2 * u)));
      } else if (calm > 1.5) {
        // 落ち着いたら、遠い方の足から少しずつ元の位置へ歩いて戻る
        const side = length(feet.L.offset) >= length(feet.R.offset) ? 'L' : 'R';
        const away = length(feet[side].offset);
        if (away > 0.02) stepTo(side, scale(feet[side].offset, Math.max(0, 1 - 0.3 * u / away)));
      } else if (length(sub(feet.L.offset, feet.R.offset)) > 0.25 * u) {
        // 片足だけ踏み出したら、もう片方をそろえる
        const side = length(sub(feet.L.offset, mass)) > length(sub(feet.R.offset, mass)) ? 'L' : 'R';
        stepTo(side, flat(feet[side === 'L' ? 'R' : 'L'].offset));
      }
    },
    // 大きく揺さぶられたときの勢い
    kick(direction, amount) {
      hips.speed = add(hips.speed, scale(flat(direction), amount * u));
    },
    get feet() { return { L: feet.L.offset, R: feet.R.offset }; },
    get hips() { return add(center, hips.value); },
    get lean() { return lean.value; },
    get headLag() { return sub(head.value, lean.value); },
    // 足の中心からの崩れ具合(腰を落とす量に使う)
    get strain() { return length(hips.value) + length(lean.value) * 0.4 * u; }
  };
}
