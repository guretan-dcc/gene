// 武器と盾。原点は握る位置で、+z が先端の向き、+y が刃の背の向き

// stance: 構え方 / blade: 剣閃を出す区間(z) / off: 添える手の位置(z)
export const WEAPONS = {
  sword: { label: '剣', stance: 'one', blade: [0.2, 0.92] },
  greatsword: { label: '大剣', stance: 'two', blade: [0.25, 1.28], off: -0.17 },
  axe: { label: '斧', stance: 'two', blade: [0.45, 0.8], off: -0.18 },
  spear: { label: '槍', stance: 'two', blade: [0.7, 1.2], off: -0.32 },
  scythe: { label: '大鎌', stance: 'two', blade: [0.5, 0.95], off: -0.28 },
  hammer: { label: '大槌', stance: 'two', blade: [0.55, 0.95], off: -0.18 },
  twin: { label: '双剣', stance: 'dual', blade: [0.15, 0.62] },
  bow: { label: '弓', stance: 'bow', string: -0.215 },
  staff: { label: '杖', stance: 'staff', muzzle: 0.95 },
  none: { label: '素手(魔法)', stance: 'bare' }
};

export const canUseShield = type => ['one', 'staff', 'bare'].includes(WEAPONS[type]?.stance);

export function buildWeapon(mesh, type, s, colors) {
  const wood = '#6b4a2f';
  const steel = '#cfd6e0';
  const { jointColor, trimColor, bodyColor, eyeColor } = colors;
  // 前後に伸びる棒・刃
  const bar = (z0, z1, w, h, color, y = 0) =>
    mesh.addBox({ z: (z0 + z1) / 2 * s, y0: y - h / 2 * s, y1: y + h / 2 * s, w: w * s, d: (z1 - z0) * s }, color);
  const plate = (outline, thickness, color) =>
    mesh.addPlate(outline.map(p => p.map(v => v * s)), thickness * s, color);
  const sword = (length, width, grip) => {
    bar(-grip, 0.09, 0.035, 0.035, wood);
    bar(-grip - 0.04, -grip, 0.055, 0.055, trimColor);
    bar(0.09, 0.13, 0.05, width * 2.6, trimColor);
    plate([[0.13, -width / 2], [length - 0.12, -width / 2], [length, 0], [length - 0.12, width / 2], [0.13, width / 2]], 0.022, steel);
  };

  if (type === 'sword') {
    sword(0.92, 0.1, 0.12);
  } else if (type === 'greatsword') {
    sword(1.28, 0.19, 0.26);
  } else if (type === 'twin') {
    sword(0.62, 0.085, 0.1);
  } else if (type === 'axe') {
    bar(-0.28, 0.78, 0.045, 0.045, wood);
    plate([[0.52, -0.02], [0.44, -0.3], [0.84, -0.3], [0.74, -0.02]], 0.04, steel);
    bar(0.54, 0.72, 0.075, 0.09, jointColor);
  } else if (type === 'spear') {
    bar(-0.55, 0.95, 0.035, 0.035, wood);
    bar(0.9, 0.96, 0.055, 0.055, trimColor);
    plate([[0.96, -0.06], [1.24, 0], [0.96, 0.06]], 0.025, steel);
  } else if (type === 'scythe') {
    bar(-0.4, 0.95, 0.04, 0.04, wood);
    // 反った刃は凸の2枚に分ける
    plate([[0.95, 0.04], [0.82, -0.28], [0.74, -0.24], [0.8, -0.02]], 0.025, steel);
    plate([[0.82, -0.28], [0.52, -0.46], [0.74, -0.24]], 0.025, steel);
  } else if (type === 'hammer') {
    bar(-0.28, 0.72, 0.045, 0.045, wood);
    bar(0.62, 0.88, 0.17, 0.4, jointColor);
    bar(0.65, 0.85, 0.19, 0.08, trimColor);
  } else if (type === 'bow') {
    // 縦の弓: 握りと、後ろへ反った上下の腕、弦
    mesh.addBox({ y0: -0.09 * s, y1: 0.09 * s, w: 0.05 * s, d: 0.06 * s }, jointColor);
    for (const dir of [1, -1]) {
      const limb = [[0.025, 0.09], [-0.19, 0.6], [-0.23, 0.58], [-0.025, 0.09]].map(([z, y]) => [z, y * dir]);
      plate(dir > 0 ? limb : limb.reverse(), 0.035, wood);
    }
    mesh.addBox({ z: -0.215 * s, y0: -0.59 * s, y1: 0.59 * s, w: 0.008 * s, d: 0.008 * s }, steel);
  } else if (type === 'staff') {
    bar(-0.6, 0.8, 0.04, 0.04, wood);
    bar(0.78, 0.84, 0.09, 0.09, trimColor);
    bar(0.88, 1.0, 0.1, 0.1, eyeColor);
    plate([[0.82, 0.07], [0.96, 0.12], [0.96, 0.09]], 0.03, bodyColor);
    plate([[0.96, 0.12], [1.04, 0.06], [0.96, 0.09]], 0.03, bodyColor);
  }
}

export function buildShield(mesh, s, colors) {
  // 前腕の外側(+x)に付く縦長の板
  const outline = [[-0.2, 0.3], [-0.22, -0.2], [0, -0.4], [0.22, -0.2], [0.2, 0.3]]
    .map(p => p.map(v => v * s));
  mesh.addPlate(outline, 0.045 * s, colors.bodyColor, 0.04 * s);
  mesh.addPlate(outline.map(([z, y]) => [z * 0.62, y * 0.62]), 0.03 * s, colors.trimColor, 0.075 * s);
}
