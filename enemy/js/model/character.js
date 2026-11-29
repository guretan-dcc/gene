// 敵を関節ごとの部品に分けて組み立てる。
// 座標はメートル、+z が正面、+x がキャラクターの左。各部品の原点は関節の位置。
import { Mesh } from './mesh.js';
import { STYLES } from './styles.js';
import { WEAPONS, buildWeapon, buildShield, canUseShield } from './weapons.js';

// シードから体の比率に小さな違いを作る(同じシードなら同じ形)
function createVariation(seed) {
  let a = seed >>> 0;
  return amount => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return 1 + (((t ^ (t >>> 14)) >>> 0) / 4294967296 * 2 - 1) * amount;
  };
}

function measureBody(settings, shape) {
  const { height, bulk } = settings;
  const vary = createVariation(settings.seed);
  const u = height / 1.7;           // 身長の倍率
  const b = u * bulk;               // 太さの倍率
  const legs = vary(0.06) * (shape.legs || 1);
  const thigh = 0.4 * u * legs;
  const shin = 0.42 * u * legs;
  const hipH = 0.14 * u;
  const headH = 0.27 * u * vary(0.08) * (shape.head || 1);
  const neck = 0.04 * u;
  const chestW = 0.46 * b * vary(0.1) * (shape.chestW || 1);
  const arm = shape.arm || 1;
  return {
    u, b, thigh, shin, hipH, headH, neck,
    torso: height - thigh - shin - hipH - headH - neck,
    chestW,
    chestD: 0.28 * b * vary(0.1) * (shape.chestD || 1),
    waistW: chestW * 0.62,
    headW: 0.25 * u * (0.6 + 0.4 * bulk) * (shape.head || 1),
    upperArm: 0.31 * u * vary(0.07) * arm,
    foreArm: 0.3 * u * vary(0.07) * arm,
    limb: 0.11 * b * vary(0.1) * (shape.limb || 1),
    hover: Boolean(shape.hover)
  };
}

// 戻り値: { parts: [{ name, parent, position, mesh }](親が先), body: 動きで使う寸法 }
export function buildEnemy(settings) {
  const style = STYLES[settings.style] || STYLES.knight;
  const weapon = WEAPONS[settings.weapon] || WEAPONS.none;
  const d = measureBody(settings, style.shape);
  const parts = [];
  const part = (name, parent, position, build) => {
    const mesh = new Mesh();
    build(mesh);
    parts.push({ name, parent, position, mesh });
  };

  part('Hips', null, [0, d.thigh + d.shin, 0], m => style.hips(m, d, settings));
  part('Torso', 'Hips', [0, d.hipH, 0], m => style.torso(m, d, settings));
  part('Head', 'Torso', [0, d.torso, 0], m => {
    m.addBox({ y0: -0.02 * d.u, y1: d.neck + 0.01, w: 0.08 * d.b, d: 0.08 * d.b }, settings.jointColor);
    style.head(m, d, settings);
  });

  // 太い胴に腕が埋まらないよう、肩は胴の幅より外側にする
  const shoulderX = d.chestW / 2 + d.limb * 0.7;
  const shoulderY = d.torso * 0.86;
  for (const [side, dir] of [['L', 1], ['R', -1]]) {
    part(`UpperArm${side}`, 'Torso', [dir * shoulderX, shoulderY, 0], m => style.upperArm(m, d, settings, side));
    part(`ForeArm${side}`, `UpperArm${side}`, [0, -d.upperArm, 0], m => style.foreArm(m, d, settings, side));
  }
  if (!d.hover) {
    for (const [side, dir] of [['L', 1], ['R', -1]]) {
      part(`Thigh${side}`, 'Hips', [dir * d.chestW * 0.22, 0, 0], m => style.thigh(m, d, settings));
      part(`Shin${side}`, `Thigh${side}`, [0, -d.thigh, 0], m => style.shin(m, d, settings));
    }
  }

  const weaponScale = d.u * Math.sqrt(settings.bulk);
  const hand = [0, -d.foreArm, 0];
  if (settings.weapon !== 'none') {
    const hold = (name, side) =>
      part(name, `ForeArm${side}`, hand, m => buildWeapon(m, settings.weapon, weaponScale, settings));
    // 弓は左手に持つ
    hold('Weapon', weapon.stance === 'bow' ? 'L' : 'R');
    if (weapon.stance === 'dual') hold('WeaponL', 'L');
  }
  if (settings.shield && canUseShield(settings.weapon)) {
    part('Shield', 'ForeArmL', [d.limb * 0.65, -d.foreArm * 0.6, 0], m => buildShield(m, weaponScale, settings));
  }

  return {
    parts,
    body: {
      u: d.u, hover: d.hover, weaponScale,
      upperArm: d.upperArm, foreArm: d.foreArm,
      thigh: d.thigh, shin: d.shin, hipY: d.thigh + d.shin, front: d.chestD / 2, lie: d.chestD * 0.55,
      hasShield: parts.some(p => p.name === 'Shield'),
      shoulder: { L: [shoulderX, shoulderY, 0], R: [-shoulderX, shoulderY, 0] }
    }
  };
}

// 左右反転(面の向きが保たれるように三角形の順序も入れ替える)
export function mirrorX(mesh) {
  for (let i = 0; i < mesh.positions.length; i += 3) {
    mesh.positions[i] = -mesh.positions[i];
    mesh.normals[i] = -mesh.normals[i];
  }
  for (let i = 0; i < mesh.indices.length; i += 3) {
    [mesh.indices[i + 1], mesh.indices[i + 2]] = [mesh.indices[i + 2], mesh.indices[i + 1]];
  }
}

// 立ち姿勢での全体の大きさ(当たり判定とカメラに使う)
export function measureParts(parts) {
  const world = new Map();
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    const base = world.get(p.parent) || [0, 0, 0];
    const at = p.position.map((v, k) => v + base[k]);
    world.set(p.name, at);
    p.mesh.positions.forEach((v, i) => {
      const k = i % 3;
      min[k] = Math.min(min[k], v + at[k]);
      max[k] = Math.max(max[k], v + at[k]);
    });
  }
  return { min, max, world };
}
