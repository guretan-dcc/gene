// 中心の閃光: 起爆の瞬間に中心から走る光の筋と、外殻の中央の光。
// どちらも Unity の書き出し(export/udon.js)と同じ式なので、変えるときは両方直す。
import { clamp01 } from '../math.js';

const SPIKES = 16;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

// 光の筋のメッシュ(半径1)。細い三角すいを、中心から上半分に均等に向ける
export function flashMeshData() {
  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];
  for (let i = 0; i < SPIKES; i++) {
    const y = -0.08 + 1.04 * ((i + 0.5) / SPIKES);
    const flat = Math.sqrt(1 - y * y);
    const angle = i * GOLDEN_ANGLE;
    const dir = [Math.cos(angle) * flat, y, Math.sin(angle) * flat];
    const side = [-Math.sin(angle), 0, Math.cos(angle)];
    const up = [
      dir[1] * side[2] - dir[2] * side[1],
      dir[2] * side[0] - dir[0] * side[2],
      dir[0] * side[1] - dir[1] * side[0]
    ];
    const length = [1, 0.72, 0.88, 0.62][i % 4];
    const corner = k => {
      const a = (k / 3) * Math.PI * 2;
      return dir.map((d, axis) => d * 0.12 + (side[axis] * Math.cos(a) + up[axis] * Math.sin(a)) * 0.045);
    };
    const tip = dir.map(d => d * length);
    for (let k = 0; k < 3; k++) {
      for (const point of [corner(k), corner(k + 1), tip]) {
        indices.push(positions.length / 3);
        positions.push(...point);
        normals.push(...dir);
        colors.push(1, 1, 1);
      }
    }
  }
  return { positions, normals, colors, indices };
}

// 光の筋: 一気に伸びて、点が抜けるように消える。reach は爆破半径に対する倍率(1を超えない)
export function flashMotion(lt, expand) {
  const duration = Math.max(0.18, expand * 1.15);
  const p = clamp01(lt / duration);
  const u = 1 - clamp01(p / 0.45);
  return {
    visible: lt >= 0 && lt < duration,
    reach: Math.max(0.05, 1 - u * u * u),
    fade: 1 - clamp01((p - 0.35) / 0.65)
  };
}

// 外殻の中央の光(0〜1): 展開中は最大、停止中に弱まり、消散の前半で消える
export function glowAmount(lt, expand, hold, dissolve) {
  if (lt < expand) return 1;
  if (lt < expand + hold) return 1 - 0.7 * clamp01((lt - expand) / Math.max(0.001, hold));
  return 0.3 * (1 - clamp01((lt - expand - hold) / Math.max(0.001, dissolve) * 2.5));
}
