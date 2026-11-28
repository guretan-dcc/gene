// 構え(技の始まりと終わり、待機の姿勢)
const BASE = {
  torso: [0.05, 0, 0], head: [0, 0, 0],
  armR: [-0.15, 0, -0.16], foreR: -0.35, wristR: [0, 0, 0],
  armL: [-0.15, 0, 0.16], foreL: -0.35, wristL: [0, 0, 0],
  legR: 0.1, kneeR: 0.12, legL: -0.16, kneeL: 0.16,
  root: [0, 0, 0], tilt: [0, 0], side: 0, drop: 0, guard: 0, bash: 0, draw: 0, ik: 0
};
const aim = (arm, fore, pitch) => [pitch - arm - fore, 0, 0];

export const STANCES = {
  one: { torso: [0.07, -0.18, 0], head: [0, 0.16, 0], armR: [-0.4, 0, -0.2], foreR: -0.85, wristR: aim(-0.4, -0.85, -0.65), armL: [-0.35, 0, 0.25], foreL: -0.75 },
  // 左手は ik で柄に添える
  two: { torso: [0.1, -0.25, 0], head: [0, 0.22, 0], armR: [-0.5, 0, 0.12], foreR: -0.8, wristR: [aim(-0.5, -0.8, -0.8)[0], 0.3, 0], armL: [-0.6, 0, -0.1], foreL: -0.9, ik: 1 },
  dual: { torso: [0.16, 0, 0], head: [-0.1, 0, 0], armR: [-0.35, 0, -0.35], foreR: -0.95, wristR: aim(-0.35, -0.95, -0.35), armL: [-0.35, 0, 0.35], foreL: -0.95, wristL: aim(-0.35, -0.95, -0.35) },
  staff: { armR: [-0.15, 0, -0.24], foreR: -1.05, wristR: aim(-0.15, -1.05, -1.47) },
  bow: { torso: [0.04, -0.3, 0], head: [0, 0.28, 0], armL: [-0.35, 0, 0.22], foreL: -0.45, wristL: aim(-0.35, -0.45, 0) },
  bare: { armR: [-0.3, 0, -0.22], foreR: -0.8, armL: [-0.3, 0, 0.22], foreL: -0.8 }
};

export const stancePose = stance => ({ ...BASE, ...STANCES[stance] });

// 防御の構え。腕の形は guard の値に応じて clip.js が盾や武器の位置から決める
export const guardPose = stance => ({
  ...stancePose(stance), guard: 1, draw: 0, ik: stance === 'two' ? 1 : 0,
  torso: [0.14, -0.08, 0], head: [0.02, 0.06, 0], root: [-0.08, 0, 0], legR: 0.15, kneeR: 0.35, legL: -0.4, kneeL: 0.45
});
