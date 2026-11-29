// プレイヤーの刃(線分)と、敵の刃・盾・体との接触
import { add, sub, scale, dot, cross, length, normalize } from '../motion/math.js';

const clamp = t => Math.max(0, Math.min(1, t));
export const along = ([a, b], t) => add(a, scale(sub(b, a), t));

// 2本の直線が最も近づく位置(線分上の割合。範囲外にもなる)。平行なら null
function lineParams([p0, p1], [q0, q1]) {
  const d1 = sub(p1, p0);
  const d2 = sub(q1, q0);
  const r = sub(p0, q0);
  const a = dot(d1, d1);
  const e = dot(d2, d2);
  const b = dot(d1, d2);
  const denom = a * e - b * b;
  if (denom < 0.03 * a * e) return null;
  const c = dot(d1, r);
  const f = dot(d2, r);
  const s = (b * f - c * e) / denom;
  return [s, (b * s + f) / e];
}

// 線分どうしの最も近い点(線分上の割合)
export function closestParams(first, second) {
  const d1 = sub(first[1], first[0]);
  const d2 = sub(second[1], second[0]);
  const r = sub(first[0], second[0]);
  const a = dot(d1, d1) || 1e-9;
  const e = dot(d2, d2) || 1e-9;
  const b = dot(d1, d2);
  const c = dot(d1, r);
  const f = dot(d2, r);
  const denom = a * e - b * b;
  let s = denom > 1e-9 ? clamp((b * f - c * e) / denom) : 0.5;
  let t = (b * s + f) / e;
  if (t < 0 || t > 1) {
    t = clamp(t);
    s = clamp((b * t - c) / a);
  }
  return [s, t];
}

const BREAK_DEPTH = 0.65; // これ以上食い込んだら、刃が外れて通り抜ける

// 刃と刃。memory に「相手のどちら側にいたか」を覚えて、すり抜けを防ぐ。
// 戻り値: { normal(敵→プレイヤー), depth, playerT, enemyT, point } または null
export function bladeContact(player, enemy, radius, memory) {
  const line = lineParams(player, enemy);
  if (line && line.every(t => t >= -0.02 && t <= 1.02)) {
    const [s, t] = line.map(clamp);
    let normal = normalize(cross(sub(player[1], player[0]), sub(enemy[1], enemy[0])));
    if (memory.normal && dot(normal, memory.normal) < 0) normal = scale(normal, -1);
    const point = along(enemy, t);
    const distance = dot(sub(along(player, s), point), normal);
    memory.normal = normal;
    if (!memory.side) memory.side = distance >= 0 ? 1 : -1;
    const depth = radius - memory.side * distance;
    if (depth > BREAK_DEPTH) {
      memory.side = distance >= 0 ? 1 : -1;
      return null;
    }
    return depth > 0 ? { normal: scale(normal, memory.side), depth, playerT: s, enemyT: t, point } : null;
  }
  // 端どうし・平行に近いときは、距離だけで押し返す
  memory.side = 0;
  memory.normal = null;
  const [s, t] = closestParams(player, enemy);
  const point = along(enemy, t);
  const offset = sub(along(player, s), point);
  const distance = length(offset);
  if (distance >= radius || distance < 1e-6) return null;
  return { normal: scale(offset, 1 / distance), depth: radius - distance, playerT: s, enemyT: t, point };
}

// 盾は表側だけで受ける円盤
export function shieldContact(player, center, normal, radius) {
  let best = null;
  for (let i = 0; i <= 10; i++) {
    const offset = sub(along(player, i / 10), center);
    const front = dot(offset, normal);
    const side = length(sub(offset, scale(normal, front)));
    const depth = 0.05 - front;
    if (side < radius && depth > 0 && depth < 0.45 && (!best || depth > best.depth)) {
      best = { normal, depth, playerT: i / 10, enemyT: 0.5, point: add(center, sub(offset, scale(normal, front))) };
    }
  }
  return best;
}

// 胴と頭は太さのある線分
export function bodyContact(player, spine, radius) {
  const [s, t] = closestParams(player, spine);
  const point = along(spine, t);
  const offset = sub(along(player, s), point);
  const distance = length(offset);
  if (distance >= radius || distance < 1e-6) return null;
  const normal = scale(offset, 1 / distance);
  return { normal, depth: radius - distance, playerT: s, enemyT: t, point: add(point, scale(normal, radius)) };
}
