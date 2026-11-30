// 起爆の閃光: 空中と地面の長い光の筋、飛び散る火花、外殻の中央の淡い光。
// 動きは Unity の書き出し(export/udon.js)と同じ式なので、変えるときは両方直す。
import { createRng, clamp01 } from '../math.js';

const RAYS = 13;
const GROUND_RAYS = 11;
const SPARKS = 34;
// 決まった乱数にして、プレビューと書き出しで同じ形にする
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

// 向き。x・z は全周、y は minY〜maxY の中でばらつかせる
function randomDirection(rng, minY, maxY) {
  const y = minY + (maxY - minY) * rng();
  const flat = Math.sqrt(Math.max(0, 1 - y * y));
  const angle = rng() * Math.PI * 2;
  return [Math.cos(angle) * flat, y, Math.sin(angle) * flat];
}

const emptyMesh = () => ({ positions: [], normals: [], colors: [], indices: [] });

// 外まで飛び出す長い筋(半径1=爆破半径)。下向きも含め、中心は空ける
export function rayMeshData() {
  const data = emptyMesh();
  const rng = createRng(SEEDS.rays);
  for (let i = 0; i < RAYS; i++) {
    const dir = randomDirection(rng, -0.7, 0.95);
    const start = 0.2 + rng() * 0.35;
    const end = 1.05 + rng() * rng() * 0.8;
    addNeedle(data, dir, start, start + (end - start) * 0.35, end, 0.008 + rng() * 0.012);
  }
  return data;
}

// 地面に沿って走る筋。地面の高さに置いて使う
export function groundRayMeshData() {
  const data = emptyMesh();
  const rng = createRng(SEEDS.ground);
  for (let i = 0; i < GROUND_RAYS; i++) {
    const dir = randomDirection(rng, 0, 0.04);
    const start = 0.3 + rng() * 0.5;
    const end = 1.1 + rng() * rng() * 0.8;
    addNeedle(data, dir, start, start + (end - start) * 0.4, end, 0.007 + rng() * 0.011);
  }
  return data;
}

// 外へ飛び散る短い筋
export function sparkMeshData() {
  const data = emptyMesh();
  const rng = createRng(SEEDS.sparks);
  for (let i = 0; i < SPARKS; i++) {
    const dir = randomDirection(rng, -0.6, 1);
    const far = 0.55 + rng() * 0.45;
    const length = 0.05 + rng() * 0.09;
    addNeedle(data, dir, far - length, far - length * 0.3, far, 0.005 + rng() * 0.006);
  }
  return data;
}

// 長い筋(空中と地面): 一気に外へ飛び出し、少し伸び続けながら薄く消える。reach は爆破半径に対する倍率
export function rayMotion(lt, expand) {
  const duration = Math.max(0.45, expand * 2);
  const p = clamp01(lt / duration);
  const u = 1 - clamp01(p / 0.25);
  return {
    visible: lt >= 0 && lt < duration,
    reach: (1 - 0.55 * u * u * u) * (1 + 0.12 * p),
    fade: Math.pow(1 - clamp01((p - 0.15) / 0.85), 1.3)
  };
}

// 火花: 落ちずにまっすぐ外へ飛んで、薄く消える
export function sparkMotion(lt, expand, hold) {
  const duration = Math.max(0.6, expand + hold);
  const p = clamp01(lt / duration);
  const u = 1 - p;
  return {
    visible: lt >= 0 && lt < duration,
    reach: 0.35 + 1.25 * (1 - u * u * u),
    fade: Math.pow(1 - clamp01((p - 0.2) / 0.8), 1.3)
  };
}

// 外殻の中央の光(0〜1): 起爆直後だけ出て、停止の途中で消える
export function glowAmount(lt, expand, hold) {
  return 1 - clamp01((lt - expand * 0.5) / Math.max(0.001, expand * 0.5 + hold * 0.5));
}
