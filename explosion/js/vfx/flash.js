// 起爆の閃光: 長い光の筋、飛び散る火花、外殻の中央の淡い光。
// 動きは Unity の書き出し(export/udon.js)と同じ式なので、変えるときは両方直す。
import { clamp01 } from '../math.js';

const RAYS = 8;
const SPARKS = 36;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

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

// 上半分(少し下も含む)に均等に散らした向き
function spreadDirection(i, count, turn) {
  const y = -0.08 + 1.04 * ((i + 0.5) / count);
  const flat = Math.sqrt(1 - y * y);
  const angle = i * GOLDEN_ANGLE + turn;
  return [Math.cos(angle) * flat, y, Math.sin(angle) * flat];
}

const emptyMesh = () => ({ positions: [], normals: [], colors: [], indices: [] });

// 長い光の筋(半径1)。中心は空けて、まぶしくならないようにする
export function rayMeshData() {
  const data = emptyMesh();
  for (let i = 0; i < RAYS; i++) {
    const length = [1, 0.74, 0.9, 0.66][i % 4];
    addNeedle(data, spreadDirection(i, RAYS, 0.6), 0.22, 0.46 * length, length, 0.017);
  }
  return data;
}

// 火花(半径1)。外寄りに散らした短い筋
export function sparkMeshData() {
  const data = emptyMesh();
  for (let i = 0; i < SPARKS; i++) {
    const far = 0.7 + 0.3 * ((i * 7) % 11) / 10;
    addNeedle(data, spreadDirection(i, SPARKS, 2.1), far - 0.09, far - 0.025, far, 0.009);
  }
  return data;
}

// 光の筋: ほぼ伸びきった状態で現れ、まとめて点が抜けるように消える。reach は爆破半径に対する倍率
export function rayMotion(lt, expand) {
  const duration = Math.max(0.26, expand * 1.15);
  const p = clamp01(lt / duration);
  const u = 1 - clamp01(p / 0.3);
  return {
    visible: lt >= 0 && lt < duration,
    reach: 1 - 0.45 * u * u,
    fade: 1 - clamp01((p - 0.6) / 0.4)
  };
}

// 火花: 勢いよく外へ飛び、落ちながら消える。drop は爆破半径に対する落下量
export function sparkMotion(lt, expand, hold) {
  const duration = Math.max(0.5, expand + hold);
  const p = clamp01(lt / duration);
  const u = 1 - p;
  return {
    visible: lt >= 0 && lt < duration,
    reach: 0.3 + 0.85 * (1 - u * u * u),
    drop: 0.3 * p * p,
    fade: 1 - clamp01((p - 0.45) / 0.55)
  };
}

// 外殻の中央の光(0〜1): 起爆直後だけ出て、停止の途中で消える
export function glowAmount(lt, expand, hold) {
  return 1 - clamp01((lt - expand * 0.5) / Math.max(0.001, expand * 0.5 + hold * 0.5));
}
