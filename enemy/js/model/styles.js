// 見た目の系統。体の比率・色と、部位ごとの形を決める
// 引数 m: メッシュ、d: 寸法(character.js)、c: 色

// 先がほぼ尖った上下対称の結晶
function gem(m, y0, y1, radius, color, sides = 6) {
  const mid = y0 + (y1 - y0) * 0.45;
  m.addPrism({ y0, y1: mid, radius: radius * 0.08, topRadius: radius, sides }, color);
  m.addPrism({ y0: mid, y1, radius, topRadius: radius * 0.08, sides }, color);
}

// 関節から下へ length 伸びる節
const rod = (m, length, top, bottom, color, gap = 0.025) =>
  m.addBox({ y0: -length + gap, y1: -gap, w: bottom, d: bottom, topW: top, topD: top }, color);
const cube = (m, size, color, y = 0) => m.addBox({ y0: y - size / 2, y1: y + size / 2, w: size, d: size }, color);
const hand = (m, d, size, color) =>
  m.addBox({ y0: -d.foreArm - size * 0.55, y1: -d.foreArm + size * 0.45, w: size, d: size * 1.1 }, color);
const foot = (m, d, color) => m.addBox({
  z: d.limb * 0.35, y0: -d.shin, y1: -d.shin + 0.09 * d.u,
  w: d.limb * 1.35, d: d.limb * 2.2, topD: d.limb * 1.6, topZ: d.limb * 0.15
}, color);

const knight = {
  label: '騎士',
  colors: { bodyColor: '#8d97a8', jointColor: '#3a3f47', trimColor: '#a8393a', eyeColor: '#ffd966' },
  shape: {},
  hips(m, d, c) {
    m.addBox({ y0: -0.03 * d.u, y1: d.hipH, w: d.chestW * 0.7, d: d.chestD * 0.8, topW: d.waistW, topD: d.chestD * 0.75 }, c.jointColor);
    // 腰から下がる前掛け
    m.addBox({ z: d.chestD * 0.42, y0: -d.thigh * 0.55, y1: d.hipH * 0.7, w: d.chestW * 0.34, d: 0.03 * d.b }, c.trimColor);
  },
  torso(m, d, c) {
    m.addBox({ y0: 0, y1: d.torso * 0.3, w: d.waistW * 0.8, d: d.chestD * 0.6 }, c.jointColor);
    m.addBox({ y0: d.torso * 0.27, y1: d.torso, w: d.waistW, d: d.chestD * 0.75, topW: d.chestW, topD: d.chestD }, c.bodyColor);
    m.addBox({ z: d.chestD * 0.46, y0: d.torso * 0.36, y1: d.torso * 0.86, w: d.chestW * 0.28, d: 0.05 * d.b }, c.trimColor);
  },
  head(m, d, c) {
    const w = d.headW;
    m.addBox({ y0: d.neck, y1: d.neck + d.headH * 0.82, w, d: w }, c.bodyColor);
    m.addBox({ y0: d.neck + d.headH * 0.82, y1: d.neck + d.headH, w, d: w, topW: w * 0.55, topD: w * 0.55 }, c.bodyColor);
    m.addBox({ z: w * 0.5, y0: d.neck + d.headH * 0.4, y1: d.neck + d.headH * 0.55, w: w * 0.78, d: 0.02 * d.u }, c.jointColor);
    m.addBox({ z: w * 0.52, y0: d.neck + d.headH * 0.44, y1: d.neck + d.headH * 0.51, w: w * 0.5, d: 0.015 * d.u }, c.eyeColor);
    m.addPlate([[-0.16, 0], [-0.1, 0.09], [0.06, 0.07], [0.1, 0]].map(([z, y]) => [z * d.u, d.neck + d.headH + y * d.u - 0.005]), 0.035 * d.u, c.trimColor);
  },
  upperArm(m, d, c) {
    m.addBox({ y0: -d.limb * 0.45, y1: d.limb * 0.75, w: d.limb * 1.6, d: d.limb * 1.65, topW: d.limb * 1.1, topD: d.limb * 1.2 }, c.bodyColor);
    rod(m, d.upperArm, d.limb * 0.85, d.limb * 0.7, c.jointColor);
  },
  foreArm(m, d, c) {
    cube(m, d.limb * 0.75, c.jointColor);
    rod(m, d.foreArm, d.limb * 0.8, d.limb * 1.15, c.bodyColor);
    hand(m, d, d.limb * 0.85, c.jointColor);
  },
  thigh(m, d, c) {
    cube(m, d.limb * 0.9, c.jointColor);
    rod(m, d.thigh, d.limb * 1.25, d.limb * 0.9, c.bodyColor);
  },
  shin(m, d, c) {
    cube(m, d.limb * 0.8, c.jointColor);
    rod(m, d.shin - 0.04 * d.u, d.limb * 0.95, d.limb * 1.2, c.bodyColor);
    foot(m, d, c.jointColor);
  }
};

const mage = {
  label: '魔術師',
  colors: { bodyColor: '#4a3f82', jointColor: '#1e1b2b', trimColor: '#d4a24c', eyeColor: '#7df9ff' },
  shape: { hover: true, chestW: 0.84, limb: 0.85 },
  hips(m, d, c) {
    const bottom = -(d.thigh + d.shin) + 0.1 * d.u;
    m.addPrism({ y0: bottom, y1: d.hipH, radius: d.chestW * 0.78, topRadius: d.waistW * 0.55 }, c.bodyColor);
    m.addPrism({ y0: bottom - 0.035 * d.u, y1: bottom, radius: d.chestW * 0.8, sides: 8 }, c.trimColor);
  },
  torso(m, d, c) {
    m.addBox({ y0: -0.02, y1: d.torso, w: d.waistW, d: d.chestD * 0.7, topW: d.chestW, topD: d.chestD * 0.9 }, c.bodyColor);
    m.addBox({ y0: d.torso * 0.86, y1: d.torso * 1.02, w: d.chestW * 1.18, d: d.chestD * 1.15, topW: d.chestW * 0.6, topD: d.chestD * 0.7 }, c.jointColor);
    m.addBox({ z: d.chestD * 0.42, y0: 0, y1: d.torso * 0.82, w: d.chestW * 0.13, d: 0.04 * d.b }, c.trimColor);
  },
  head(m, d, c) {
    const w = d.headW * 0.85;
    m.addBox({ y0: d.neck, y1: d.neck + d.headH * 0.62, w, d: w }, c.jointColor);
    for (const x of [-0.22, 0.22]) {
      m.addBox({ x: x * w, z: w * 0.5, y0: d.neck + d.headH * 0.3, y1: d.neck + d.headH * 0.42, w: w * 0.16, d: 0.015 * d.u }, c.eyeColor);
    }
    const brim = d.neck + d.headH * 0.6;
    m.addPrism({ y0: brim, y1: brim + 0.03 * d.u, radius: d.headW * 1.05, sides: 10 }, c.bodyColor);
    m.addPrism({ y0: brim + 0.03 * d.u, y1: brim + 0.08 * d.u, radius: w * 0.66, sides: 10 }, c.trimColor);
    m.addPrism({ y0: brim + 0.08 * d.u, y1: brim + d.headH * 1.35, radius: w * 0.62, topRadius: w * 0.05, sides: 10 }, c.bodyColor);
  },
  upperArm(m, d, c) {
    rod(m, d.upperArm, d.limb * 1.15, d.limb * 1.2, c.bodyColor, -0.01);
  },
  foreArm(m, d, c) {
    rod(m, d.foreArm, d.limb * 1.1, d.limb * 1.9, c.bodyColor, 0);
    m.addBox({ y0: -d.foreArm, y1: -d.foreArm + 0.035 * d.u, w: d.limb * 1.98, d: d.limb * 1.98 }, c.trimColor);
    hand(m, d, d.limb * 0.7, c.jointColor);
  }
};

const golem = {
  label: 'ゴーレム',
  colors: { bodyColor: '#8a8478', jointColor: '#4d4840', trimColor: '#6d7f45', eyeColor: '#5ad1ff' },
  shape: { legs: 0.78, chestW: 1.5, chestD: 1.45, limb: 1.55, head: 0.85, arm: 1.17 },
  hips(m, d, c) {
    m.addBox({ y0: -0.05 * d.u, y1: d.hipH, w: d.chestW * 0.55, d: d.chestD * 0.75 }, c.jointColor);
  },
  torso(m, d, c) {
    m.addBox({ y0: 0, y1: d.torso * 0.42, w: d.waistW * 0.8, d: d.chestD * 0.6 }, c.jointColor);
    m.addBox({ y0: d.torso * 0.34, y1: d.torso * 1.08, w: d.chestW * 0.78, d: d.chestD * 0.85, topW: d.chestW * 1.08, topD: d.chestD }, c.bodyColor);
    m.addBox({ z: d.chestD * 0.48, y0: d.torso * 0.58, y1: d.torso * 0.8, w: d.torso * 0.22, d: 0.07 * d.u }, c.eyeColor);
    // 肩の苔
    m.addBox({ x: d.chestW * 0.3, y0: d.torso * 1.08, y1: d.torso * 1.14, w: d.chestW * 0.34, d: d.chestD * 0.6 }, c.trimColor);
  },
  head(m, d, c) {
    const w = d.headW;
    m.addBox({ z: d.chestD * 0.18, y0: -d.headH * 0.12, y1: d.neck + d.headH * 0.9, w: w * 1.05, d: w, topW: w * 0.8, topD: w * 0.75 }, c.bodyColor);
    m.addBox({ z: d.chestD * 0.18 + w * 0.47, y0: d.headH * 0.32, y1: d.headH * 0.48, w: w * 0.55, d: 0.04 * d.u }, c.eyeColor);
  },
  upperArm(m, d, c) {
    cube(m, d.limb * 1.5, c.bodyColor, d.limb * 0.1);
    rod(m, d.upperArm, d.limb * 0.8, d.limb * 0.75, c.jointColor);
  },
  foreArm(m, d, c) {
    cube(m, d.limb * 0.8, c.jointColor);
    rod(m, d.foreArm, d.limb * 1.05, d.limb * 1.65, c.bodyColor);
    hand(m, d, d.limb * 1.3, c.bodyColor);
  },
  thigh(m, d, c) {
    rod(m, d.thigh, d.limb * 0.95, d.limb * 0.85, c.jointColor, 0);
  },
  shin(m, d, c) {
    rod(m, d.shin - 0.05 * d.u, d.limb * 1.0, d.limb * 1.5, c.bodyColor, 0);
    foot(m, d, c.bodyColor);
  }
};

const skeleton = {
  label: '骸骨',
  colors: { bodyColor: '#d9d0b6', jointColor: '#8a806a', trimColor: '#6e4231', eyeColor: '#ff4a3d' },
  shape: { chestW: 0.88, chestD: 0.85, limb: 0.6 },
  hips(m, d, c) {
    m.addBox({ y0: -0.02 * d.u, y1: d.hipH * 0.65, w: d.chestW * 0.45, d: d.chestD * 0.45, topW: d.chestW * 0.62, topD: d.chestD * 0.5 }, c.bodyColor);
    m.addBox({ z: d.chestD * 0.28, y0: -d.thigh * 0.4, y1: d.hipH * 0.3, w: d.chestW * 0.26, d: 0.02 * d.b }, c.trimColor);
  },
  torso(m, d, c) {
    m.addBox({ z: -d.chestD * 0.2, y0: -d.hipH * 0.4, y1: d.torso, w: 0.06 * d.b, d: 0.06 * d.b }, c.jointColor);
    [0.46, 0.62, 0.78].forEach((f, i) => {
      const w = d.chestW * (0.7 + i * 0.13);
      m.addBox({ y0: d.torso * f, y1: d.torso * (f + 0.09), w, d: d.chestD * (0.62 + i * 0.09) }, c.bodyColor);
    });
    m.addBox({ y0: d.torso * 0.87, y1: d.torso * 0.95, w: d.chestW * 1.05, d: d.chestD * 0.4 }, c.bodyColor);
  },
  head(m, d, c) {
    const w = d.headW;
    m.addBox({ y0: d.neck - 0.02, y1: d.neck + d.headH * 0.18, w: w * 0.62, d: w * 0.72 }, c.jointColor);
    m.addBox({ y0: d.neck + d.headH * 0.22, y1: d.neck + d.headH * 0.78, w, d: w }, c.bodyColor);
    m.addBox({ y0: d.neck + d.headH * 0.78, y1: d.neck + d.headH, w, d: w, topW: w * 0.65, topD: w * 0.65 }, c.bodyColor);
    for (const x of [-0.23, 0.23]) {
      m.addBox({ x: x * w, z: w * 0.5, y0: d.neck + d.headH * 0.38, y1: d.neck + d.headH * 0.6, w: w * 0.28, d: 0.012 * d.u }, c.jointColor);
      m.addBox({ x: x * w, z: w * 0.53, y0: d.neck + d.headH * 0.45, y1: d.neck + d.headH * 0.53, w: w * 0.12, d: 0.012 * d.u }, c.eyeColor);
    }
  },
  upperArm(m, d, c, side) {
    if (side === 'L') m.addBox({ y0: -d.limb * 0.4, y1: d.limb * 1.2, w: d.limb * 2.6, d: d.limb * 2.6, topW: d.limb * 1.4, topD: d.limb * 1.6 }, c.trimColor);
    cube(m, d.limb * 1.05, c.jointColor);
    rod(m, d.upperArm, d.limb * 0.75, d.limb * 0.6, c.bodyColor);
  },
  foreArm(m, d, c) {
    cube(m, d.limb * 0.9, c.jointColor);
    rod(m, d.foreArm, d.limb * 0.6, d.limb * 0.85, c.bodyColor);
    hand(m, d, d.limb * 1.0, c.bodyColor);
  },
  thigh(m, d, c) {
    cube(m, d.limb * 1.0, c.jointColor);
    rod(m, d.thigh, d.limb * 0.9, d.limb * 0.65, c.bodyColor);
  },
  shin(m, d, c) {
    cube(m, d.limb * 0.95, c.jointColor);
    rod(m, d.shin - 0.04 * d.u, d.limb * 0.65, d.limb * 0.8, c.bodyColor);
    foot(m, d, c.bodyColor);
  }
};

const spirit = {
  label: '精霊',
  colors: { bodyColor: '#4fa8cc', jointColor: '#245a78', trimColor: '#c4f1ff', eyeColor: '#ffffff' },
  shape: { hover: true, limb: 1.1 },
  hips(m, d, c) {
    gem(m, -(d.thigh + d.shin) * 0.72, d.hipH, d.waistW * 0.55, c.jointColor, 4);
  },
  torso(m, d, c) {
    gem(m, 0, d.torso * 1.05, d.chestW * 0.62, c.bodyColor);
    m.addBox({ z: d.chestW * 0.54, y0: d.torso * 0.42, y1: d.torso * 0.6, w: d.torso * 0.14, d: 0.05 * d.u }, c.eyeColor);
  },
  head(m, d, c) {
    gem(m, d.neck + 0.01, d.neck + d.headH * 1.25, d.headW * 0.58, c.trimColor, 4);
    m.addBox({ z: d.headW * 0.46, y0: d.neck + d.headH * 0.52, y1: d.neck + d.headH * 0.62, w: d.headW * 0.4, d: 0.04 * d.u }, c.jointColor);
  },
  upperArm(m, d, c) {
    gem(m, -d.upperArm * 0.9, -d.upperArm * 0.05, d.limb * 0.75, c.jointColor, 4);
    gem(m, -d.limb * 0.7, d.limb * 1.1, d.limb * 0.8, c.trimColor, 4);
  },
  foreArm(m, d, c) {
    gem(m, -d.foreArm * 0.95, -d.foreArm * 0.1, d.limb * 0.95, c.bodyColor, 4);
    hand(m, d, d.limb * 0.65, c.trimColor);
  }
};

export const STYLES = { knight, mage, golem, skeleton, spirit };
