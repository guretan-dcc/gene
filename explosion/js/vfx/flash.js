// 起爆の閃光: 全方向と水平の長い光の筋、飛び散る火花、外殻の中央の淡い光。
// 時間変化の式は Unity の書き出し(export/generator.js)でもそのまま使う。
import { createRng, clamp01, evalExpandScaleFactor } from '../math.js';

const RAYS = 10;
const GROUND_RAYS = 5;
const SPARKS = 16;
// 決まった乱数にして、プレビューと書き出しで同じ形にする
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
const SEEDS = { rays: 41, ground: 7, sparks: 93 };

// 向き dir に沿った、両端が尖った細い筋を足す。中心から start〜end の位置で、mid が一番太い
function addNeedle(data, dir, start, mid, end, width) {
  const flat = Math.hypot(dir[0], dir[2]) || 1;
  const side = [-dir[2] / flat, 0, dir[0] / flat];
  const up = [
    dir[1] * side[2] - dir[2] * side[1],
    dir[2] * side[0] - dir[0] * side[2],
    dir[0] * side[1] - dir[1] * side[0]
  ];
  const corner = k => {
    const a = (k / 3) * Math.PI * 2;
    return dir.map((d, axis) => d * mid + (side[axis] * Math.cos(a) + up[axis] * Math.sin(a)) * width);
  };
  for (let k = 0; k < 3; k++) {
    for (const tip of [start, end]) {
      for (const point of [corner(k), corner(k + 1), dir.map(d => d * tip)]) {
        data.indices.push(data.positions.length / 3);
        data.positions.push(...point);
        data.normals.push(...dir);
        data.colors.push(1, 1, 1);
      }
    }
  }
}

// i 番目の向き。上下左右に偏らないように区切り、その中でばらつかせる。
// y は minY〜maxY を count 等分した i 番目の帯から選ぶ
function randomDirection(rng, i, count, minY, maxY) {
  const y = minY + (maxY - minY) * ((i + rng()) / count);
  const flat = Math.sqrt(Math.max(0, 1 - y * y));
  const angle = i * GOLDEN_ANGLE + (rng() - 0.5) * 1.4;
  return [Math.cos(angle) * flat, y, Math.sin(angle) * flat];
}

const emptyMesh = () => ({ positions: [], normals: [], colors: [], indices: [] });

// 外まで飛び出す長い筋(半径1=爆破半径)。下向きも含め、中心は空ける
export function rayMeshData() {
  const data = emptyMesh();
  const rng = createRng(SEEDS.rays);
  for (let i = 0; i < RAYS; i++) {
    const dir = randomDirection(rng, i, RAYS, -1, 1);
    const start = 0.2 + rng() * 0.35;
    const end = 1.05 + rng() * rng() * 0.8;
    addNeedle(data, dir, start, start + (end - start) * 0.35, end, 0.016 + rng() * 0.02);
  }
  return data;
}

// 爆心から横(水平)に走る筋。地面近くの起爆では地面に沿って見える
export function groundRayMeshData() {
  const data = emptyMesh();
  const rng = createRng(SEEDS.ground);
  for (let i = 0; i < GROUND_RAYS; i++) {
    const dir = randomDirection(rng, i, GROUND_RAYS, 0, 0.04);
    const start = 0.3 + rng() * 0.5;
    const end = 1.1 + rng() * rng() * 0.8;
    addNeedle(data, dir, start, start + (end - start) * 0.4, end, 0.014 + rng() * 0.018);
  }
  return data;
}

// 外へ飛び散る短い筋
export function sparkMeshData() {
  const data = emptyMesh();
  const rng = createRng(SEEDS.sparks);
  for (let i = 0; i < SPARKS; i++) {
    const dir = randomDirection(rng, i, SPARKS, -1, 1);
    const far = 0.55 + rng() * 0.45;
    const length = 0.05 + rng() * 0.09;
    addNeedle(data, dir, far - length, far - length * 0.3, far, 0.009 + rng() * 0.01);
  }
  return data;
}

// 筋と火花は同時に出て同時に消える。勢いよく飛び出したあとも少しだけ進みながら、
// 細くなって薄く消える。reach はメッシュの大きさ(伸びきった状態を 1 とする)、width は太さの倍率
export function burstMotion(lt, expand) {
  const grow = Math.max(0.2, expand * 0.8);
  const duration = Math.max(grow + 0.35, expand * 2.23);
  const g = clamp01(lt / grow);
  const thinStart = grow * 0.6;
  const fadeStart = grow + 0.08;
  return {
    visible: lt >= 0 && lt < duration,
    reach: 0.4 + 0.52 * g * (1.4 - 0.4 * g) + 0.18 * clamp01(lt / duration),
    width: 1 - 0.9 * clamp01((lt - thinStart) / (duration - thinStart)),
    fade: 1 - clamp01((lt - fadeStart) / (duration - fadeStart))
  };
}

// 火花のメッシュ(半径1)を爆破半径の外まで広げる倍率
export const SPARK_SCALE = 1.5;

// 外殻の中央の光(0〜1): 起爆直後だけ出て消える。閃光はホールドの長さに左右されない
export function glowAmount(lt, expand) {
  return 1 - clamp01((lt - expand * 0.5) / Math.max(0.001, expand * 1.12));
}

// 外殻: 一瞬で広がり、少し止まって、ディザで消える。scale は爆破半径を 1 とした大きさ
export function shellMotion(lt, expand, hold, dissolve) {
  if (lt < expand) {
    const p = lt / Math.max(0.001, expand);
    return { scale: evalExpandScaleFactor(p), dissolve: 0, flash: Math.pow(1 - p, 1.6) };
  }
  if (lt < expand + hold) {
    const hp = (lt - expand) / Math.max(0.001, hold);
    return { scale: 1 + Math.sin(hp * Math.PI * 2) * 0.01, dissolve: 0, flash: 0.05 * (1 - hp) };
  }
  const dp = clamp01((lt - expand - hold) / Math.max(0.001, dissolve));
  return { scale: 1 + dp * 0.02, dissolve: dp, flash: 0 };
}
