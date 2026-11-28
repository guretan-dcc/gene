// 技の定義。姿勢の値は[ラジアン]で、構え(stances)から変える部分だけを書く。
//   torso/head/armR/armL/wristR/wristL: [x, y, z]   foreR/foreL: 肘(負で曲げる)
//   legR/legL: 脚(負で前)   kneeR/kneeL: 膝(正で曲げる)
//   root: [高さ, 前後, 回転]   draw: 弓の引き具合   ik: 添える手を武器に合わせる強さ
//   tilt: 体全体の[前後, 左右]の傾き   side: 左右の移動   drop: 倒れ込む量
//   guard: 防御の構え(盾・武器を正面へ)の強さ   bash: 盾を突き出す量
//   腕の x は 0 で下、-1.57 で前、-3.14 で真上
const TAU = Math.PI * 2;

// 腕の曲げに対して、武器の先端を pitch の向き(0で前、-1.57で上、1.57で下)にする手首の角度
const aim = (arm, fore, pitch, yaw = 0) => [pitch - arm - fore, yaw, 0];
// 右腕の姿勢と手首をまとめて書く
const right = (x, y, z, fore, pitch, wristYaw = 0) => ({ armR: [x, y, z], foreR: fore, wristR: aim(x, fore, pitch, wristYaw) });

const LUNGE = { legR: 0.35, kneeR: 0.2, legL: -0.6, kneeL: 0.55 };
const COIL = { legR: -0.15, kneeR: 0.45, legL: -0.25, kneeL: 0.45 };

// trail は剣閃の区間(始まりと終わりの組)、fire は魔法や矢を放つ瞬間、impact は地面を打つ瞬間、
// strike は何かがぶつかる瞬間(キー番号。-1 は開始時)。needs は盾(shield)か脚(legs)が必要な技
// key(前のキーからの秒数, 姿勢, 緩急)
const key = (duration, pose, ease = 'inout') => ({ duration, pose, ease });

export const MOVES = {
  slashH: {
    label: '横薙ぎ', group: 'melee', trail: [1, 3], recover: 0.42,
    keys: [
      key(0.34, { torso: [0.06, -0.7, 0], head: [0, 0.4, 0], ...right(-1.3, -1.25, -0.1, -0.5, -0.15, -0.5), armL: [-0.8, -0.2, 0.35], root: [-0.05, -0.1, 0], ...COIL }),
      key(0.1, { torso: [0.14, 0.15, 0], head: [0, 0, 0], ...right(-1.5, -0.1, 0, -0.1, 0), root: [-0.08, 0.25, 0], ...LUNGE }, 'in'),
      key(0.1, { torso: [0.14, 0.7, 0], head: [0, -0.35, 0], ...right(-1.4, 1.05, 0, -0.15, 0.1, 0.35), armL: [-0.5, 0.5, 0.45], root: [-0.08, 0.38, 0], ...LUNGE }, 'out'),
      key(0.16, { torso: [0.12, 0.82, 0], ...right(-1.2, 1.3, 0.05, -0.35, 0.25, 0.45), root: [-0.06, 0.38, 0], ...LUNGE }, 'out')
    ]
  },
  slashBack: {
    label: '返し薙ぎ', group: 'melee', trail: [1, 3], recover: 0.42,
    keys: [
      key(0.3, { torso: [0.06, 0.65, 0], head: [0, -0.35, 0], ...right(-1.35, 1.15, 0.1, -0.7, -0.1, 0.5), root: [-0.04, 0, 0], ...COIL }),
      key(0.1, { torso: [0.12, -0.1, 0], head: [0, 0, 0], ...right(-1.5, 0.05, 0, -0.15, 0), root: [-0.07, 0.25, 0], ...LUNGE }, 'in'),
      key(0.1, { torso: [0.12, -0.65, 0], head: [0, 0.35, 0], ...right(-1.4, -1.05, -0.05, -0.1, 0.05, -0.35), armL: [-0.4, 0.2, 0.7], root: [-0.07, 0.32, 0], ...LUNGE }, 'out'),
      key(0.16, { torso: [0.1, -0.75, 0], ...right(-1.15, -1.3, -0.1, -0.3, 0.2, -0.45), root: [-0.05, 0.32, 0], ...LUNGE }, 'out')
    ]
  },
  slam: {
    label: '振り下ろし', group: 'melee', trail: [1, 2], impact: 1, recover: 0.55,
    keys: [
      key(0.46, { torso: [-0.28, -0.12, 0], head: [0.15, 0, 0], ...right(-2.75, 0, 0.22, -0.7, -3.7), armL: [-2.5, 0, -0.2], root: [0.03, -0.12, 0], legR: 0.1, legL: -0.25, kneeL: 0.15 }),
      key(0.15, { torso: [0.5, 0.08, 0], head: [-0.3, 0, 0], ...right(-0.85, 0, 0.28, -0.2, 0.55), armL: [-0.8, 0, -0.2], root: [-0.16, 0.45, 0], ...LUNGE }, 'in'),
      key(0.3, { torso: [0.55, 0.08, 0], ...right(-0.75, 0, 0.28, -0.2, 0.65), root: [-0.19, 0.47, 0], ...LUNGE }, 'out')
    ]
  },
  rise: {
    label: '切り上げ', group: 'melee', trail: [1, 3], recover: 0.45,
    keys: [
      key(0.32, { torso: [0.35, -0.45, 0], head: [-0.2, 0.25, 0], ...right(0.15, -0.3, -0.2, -0.35, 0.9), root: [-0.18, 0, 0], ...COIL }),
      key(0.1, { torso: [0.1, 0, 0], head: [0, 0, 0], ...right(-1.3, 0, -0.05, -0.25, -0.2), root: [-0.06, 0.25, 0], ...LUNGE }, 'in'),
      key(0.12, { torso: [-0.22, 0.4, 0], head: [-0.1, -0.2, 0], ...right(-2.55, 0.35, 0.05, -0.35, -2.1), armL: [0.1, 0, 0.5], root: [0.02, 0.32, 0], legR: 0.25, legL: -0.4, kneeL: 0.2 }, 'out'),
      key(0.18, { torso: [-0.26, 0.45, 0], ...right(-2.75, 0.4, 0.05, -0.45, -2.5), root: [0.02, 0.32, 0], legR: 0.25, legL: -0.4, kneeL: 0.2 }, 'out')
    ]
  },
  thrust: {
    label: '突き', group: 'melee', trail: [1, 2], recover: 0.42,
    keys: [
      key(0.36, { torso: [0.05, -0.6, 0], head: [0, 0.45, 0], ...right(0.3, -0.1, -0.15, -1.75, 0, 0.1), armL: [-1.1, 0.2, 0.2], root: [-0.1, -0.2, 0], ...COIL }),
      key(0.12, { torso: [0.26, 0.4, 0], head: [-0.1, -0.3, 0], ...right(-1.55, -0.25, 0.05, -0.05, 0), armL: [0.2, 0, 0.4], root: [-0.14, 0.75, 0], legR: 0.55, kneeR: 0.15, legL: -0.85, kneeL: 0.8 }, 'in'),
      key(0.24, { torso: [0.28, 0.44, 0], ...right(-1.55, -0.28, 0.05, -0.02, 0.03), root: [-0.15, 0.78, 0], legR: 0.55, kneeR: 0.15, legL: -0.85, kneeL: 0.8 }, 'out')
    ]
  },
  spin: {
    label: '回転斬り', group: 'melee', trail: [0, 2], recover: 0.5,
    keys: [
      key(0.34, { torso: [0.2, -0.6, 0], head: [0, 0.4, 0], ...right(-1.35, -1.35, -0.1, -0.4, 0), armL: [-1.2, 0.3, 0.3], root: [-0.14, 0, -0.9], ...COIL }),
      key(0.42, { torso: [0.14, 0.1, 0], head: [0, 0, 0], ...right(-1.5, -1.25, -0.1, -0.1, 0.05), armL: [-1.4, 1.4, 0.2], root: [-0.08, 0.2, TAU], ...LUNGE }, 'inout'),
      key(0.16, { torso: [0.12, 0.35, 0], ...right(-1.35, -0.8, -0.05, -0.2, 0.15), root: [-0.06, 0.2, TAU + 0.35], ...LUNGE }, 'out')
    ]
  },
  leap: {
    label: '跳びかかり', group: 'melee', trail: [2, 3], impact: 3, recover: 0.7,
    keys: [
      key(0.32, { torso: [0.42, 0, 0], head: [-0.3, 0, 0], ...right(-0.4, 0, 0.1, -0.5, 0.2), armL: [0.3, 0, 0.35], root: [-0.28, -0.1, 0], legR: -0.7, kneeR: 1.25, legL: -0.7, kneeL: 1.25 }),
      key(0.28, { torso: [-0.3, 0, 0], head: [0.1, 0, 0], ...right(-2.9, 0, 0.22, -0.6, -3.6), armL: [-2.6, 0, -0.2], root: [0.95, 0.85, 0], legR: 0.35, kneeR: 1.0, legL: -0.75, kneeL: 0.9 }, 'out'),
      key(0.14, { torso: [-0.2, 0, 0], ...right(-2.6, 0, 0.22, -0.5, -3.0), armL: [-2.3, 0, -0.2], root: [0.65, 1.35, 0], legR: 0.1, kneeR: 0.7, legL: -0.6, kneeL: 0.6 }),
      key(0.13, { torso: [0.62, 0, 0], head: [-0.35, 0, 0], ...right(-0.8, 0, 0.28, -0.2, 0.6), armL: [-0.75, 0, -0.2], root: [-0.3, 1.75, 0], legR: -0.2, kneeR: 1.3, legL: -1.05, kneeL: 1.15 }, 'in'),
      key(0.34, { torso: [0.58, 0, 0], ...right(-0.75, 0, 0.28, -0.2, 0.65), root: [-0.3, 1.78, 0], legR: -0.2, kneeR: 1.3, legL: -1.05, kneeL: 1.15 }, 'out')
    ]
  },
  diagonal: {
    label: '袈裟斬り', group: 'melee', trail: [1, 3], recover: 0.45,
    keys: [
      key(0.36, { torso: [-0.1, -0.55, 0], head: [0.05, 0.35, 0], ...right(-2.5, -0.75, -0.15, -0.6, -2.7), armL: [-1.0, -0.2, 0.3], root: [-0.02, -0.1, 0], ...COIL }),
      key(0.11, { torso: [0.2, 0, 0], head: [-0.05, 0, 0], ...right(-1.65, -0.15, 0, -0.1, -0.5), root: [-0.08, 0.25, 0], ...LUNGE }, 'in'),
      key(0.11, { torso: [0.38, 0.6, 0], head: [-0.2, -0.3, 0], ...right(-0.85, 0.75, 0.15, -0.15, 0.75, 0.25), armL: [-0.2, 0.2, 0.6], root: [-0.14, 0.38, 0], ...LUNGE }, 'out'),
      key(0.18, { torso: [0.4, 0.68, 0], ...right(-0.65, 0.85, 0.15, -0.3, 1.0, 0.3), root: [-0.14, 0.38, 0], ...LUNGE }, 'out')
    ]
  },
  doubleThrust: {
    label: '二段突き', group: 'melee', trail: [1, 2, 4, 5], recover: 0.42,
    keys: [
      key(0.3, { torso: [0.05, -0.55, 0], head: [0, 0.4, 0], ...right(0.25, -0.1, -0.15, -1.7, 0, 0.1), armL: [-1.1, 0.2, 0.2], root: [-0.1, -0.15, 0], ...COIL }),
      key(0.1, { torso: [0.2, 0.3, 0], head: [-0.05, -0.2, 0], ...right(-1.5, -0.2, 0.05, -0.1, -0.15), root: [-0.1, 0.4, 0], ...LUNGE }, 'in'),
      key(0.08, {}, 'out'),
      key(0.2, { torso: [0.08, -0.45, 0], head: [0, 0.35, 0], ...right(0.15, -0.1, -0.15, -1.6, 0.1, 0.1), root: [-0.12, 0.3, 0], ...COIL }),
      key(0.1, { torso: [0.34, 0.45, 0], head: [-0.15, -0.3, 0], ...right(-1.35, -0.3, 0.05, -0.02, 0.2), armL: [0.2, 0, 0.4], root: [-0.17, 0.85, 0], legR: 0.55, kneeR: 0.15, legL: -0.85, kneeL: 0.85 }, 'in'),
      key(0.25, {}, 'out')
    ]
  },
  shieldBash: {
    label: '盾打ち', group: 'melee', needs: 'shield', strike: 1, recover: 0.4,
    keys: [
      key(0.32, { guard: 1, bash: -0.3, torso: [0.2, 0.4, 0], head: [-0.05, -0.3, 0], root: [-0.14, -0.2, 0], ...COIL }),
      key(0.12, { guard: 1, bash: 1, torso: [0.25, -0.35, 0], head: [-0.1, 0.25, 0], root: [-0.12, 0.75, 0], ...LUNGE }, 'in'),
      key(0.24, { guard: 1, bash: 0.8, root: [-0.12, 0.8, 0] }, 'out')
    ]
  },
  kick: {
    label: '前蹴り', group: 'melee', needs: 'legs', strike: 1, recover: 0.45,
    keys: [
      key(0.28, { torso: [0.05, 0.1, 0], legR: -1.15, kneeR: 1.8, legL: 0.05, kneeL: 0.2, root: [-0.03, 0.15, 0], armL: [-0.6, 0, 0.6], ik: 1 }),
      key(0.1, { torso: [-0.32, 0.15, 0], head: [0.2, 0, 0], legR: -1.55, kneeR: 0.05, legL: 0.15, kneeL: 0.12, root: [0.0, 0.5, 0] }, 'in'),
      key(0.2, {}, 'out'),
      key(0.22, { torso: [0.1, 0, 0], head: [0, 0, 0], legR: -0.5, kneeR: 0.9, root: [-0.05, 0.45, 0] })
    ]
  },
  cast: {
    label: '撃ち出し', group: 'cast', fire: 1, spell: 'shot', recover: 0.45,
    keys: [
      key(0.45, { torso: [-0.05, -0.4, 0], head: [0, 0.3, 0], ...right(-0.7, -0.25, -0.35, -1.7, -1.1), armL: [-1.35, -0.35, 0.1], foreL: -0.9, root: [-0.06, -0.1, 0], ...COIL, ik: 0 }),
      key(0.13, { torso: [0.14, 0.18, 0], head: [0, -0.1, 0], ...right(-1.55, 0.12, -0.05, -0.05, -0.1), armL: [-1.5, -0.25, 0.05], foreL: -0.1, root: [-0.07, 0.28, 0], ...LUNGE }, 'in'),
      key(0.34, { torso: [0.1, 0.14, 0], ...right(-1.48, 0.12, -0.05, -0.15, -0.2), armL: [-1.42, -0.25, 0.08], foreL: -0.2, root: [-0.06, 0.24, 0], ...LUNGE }, 'out')
    ]
  },
  castDrop: {
    label: '頭上から落とす', group: 'cast', fire: 0, spell: 'drop', recover: 0.5,
    keys: [
      key(0.65, { torso: [-0.24, 0, 0], head: [-0.35, 0, 0], ...right(-2.85, 0, -0.35, -0.25, -1.57), armL: [-2.85, 0, 0.35], foreL: -0.25, root: [0.04, 0, 0] }),
      key(0.18, { torso: [0.32, 0, 0], head: [0.05, 0, 0], ...right(-0.95, 0, -0.15, -0.2, -0.2), armL: [-0.95, 0, 0.15], foreL: -0.2, root: [-0.12, 0.1, 0], ...COIL }, 'in'),
      key(0.4, { torso: [0.34, 0, 0], ...right(-0.88, 0, -0.15, -0.2, -0.15), armL: [-0.88, 0, 0.15], foreL: -0.2, root: [-0.13, 0.1, 0], ...COIL }, 'out')
    ]
  },
  castPincer: {
    label: '左右から挟む', group: 'cast', fire: 1, spell: 'pincer', recover: 0.45,
    keys: [
      key(0.5, { torso: [-0.1, 0, 0], ...right(-1.45, -1.35, -0.1, -0.2, -0.8), armL: [-1.45, 1.35, 0.1], foreL: -0.2, root: [-0.05, -0.08, 0], ...COIL }),
      key(0.16, { torso: [0.22, 0, 0], ...right(-1.5, 0.38, 0, -0.35, -0.3), armL: [-1.5, -0.38, 0], foreL: -0.35, root: [-0.08, 0.2, 0], ...LUNGE }, 'in'),
      key(0.36, { torso: [0.2, 0, 0], ...right(-1.45, 0.34, 0, -0.4, -0.35), armL: [-1.45, -0.34, 0], foreL: -0.4, root: [-0.08, 0.18, 0], ...LUNGE }, 'out')
    ]
  },
  barrage: {
    label: '連弾', group: 'cast', fire: [1, 3, 5], spell: 'shot', recover: 0.45,
    keys: [
      key(0.35, { torso: [-0.05, -0.35, 0], head: [0, 0.25, 0], ...right(-1.0, -0.2, -0.25, -1.3, -0.8), armL: [-1.35, -0.35, 0.1], foreL: -0.9, root: [-0.06, -0.05, 0], ...COIL, ik: 0 }),
      key(0.12, { torso: [0.12, 0.2, 0], head: [0, -0.1, 0], ...right(-1.55, 0.15, -0.05, -0.05, -0.1), armL: [-0.8, -0.2, 0.2], foreL: -1.1, root: [-0.07, 0.2, 0], ...LUNGE }, 'in'),
      key(0.18, { torso: [0.02, -0.2, 0], ...right(-1.15, -0.1, -0.2, -1.0, -0.6), armL: [-1.35, -0.35, 0.1], foreL: -0.5 }),
      key(0.12, { torso: [0.12, -0.3, 0], armL: [-1.55, 0.15, 0.05], foreL: -0.05 }, 'in'),
      key(0.18, { torso: [0.02, -0.2, 0], ...right(-1.15, -0.1, -0.2, -1.0, -0.6), armL: [-0.9, -0.3, 0.2], foreL: -1.0 }),
      key(0.12, { torso: [0.14, 0.22, 0], ...right(-1.55, 0.15, -0.05, -0.05, -0.1), armL: [-0.8, -0.2, 0.2], foreL: -1.1 }, 'in'),
      key(0.25, {}, 'out')
    ]
  },
  nova: {
    label: '衝撃波', group: 'cast', fire: 1, spell: 'nova', recover: 0.6,
    keys: [
      key(0.7, { torso: [-0.25, 0, 0], head: [-0.3, 0, 0], ...right(-2.9, 0, -0.45, -0.3, -1.57), armL: [-2.9, 0, 0.45], foreL: -0.3, root: [0.1, 0, 0], ik: 0 }),
      key(0.14, { torso: [0.55, 0, 0], head: [-0.25, 0, 0], ...right(-0.55, 0, -0.55, -0.15, 1.2), armL: [-0.55, 0, 0.55], foreL: -0.15, root: [-0.28, 0, 0], legR: -0.7, kneeR: 1.2, legL: -0.7, kneeL: 1.2 }, 'in'),
      key(0.45, {}, 'out')
    ]
  },
  shootBow: {
    label: '弓を射る', group: 'bow', fire: 1, spell: 'arrow', recover: 0.5,
    keys: [
      // 半身になって左腕を正面へ伸ばし、右手(IK)で弦を引く
      key(0.4, { torso: [0, -1.15, 0], head: [0, 1.05, 0], armL: [-1.55, 1.15, 0], foreL: -0.03, wristL: [1.58, 0, 0], draw: 0, ik: 1, root: [-0.04, 0, 0], ...COIL }),
      key(0.5, { draw: 1, torso: [-0.03, -1.2, 0], head: [0, 1.12, 0], armL: [-1.57, 1.2, 0] }),
      key(0.18, { draw: 0, ik: 0, armR: [-1.2, -0.9, -0.5], foreR: -1.5 }, 'out'),
      key(0.3, { torso: [0, -1.1, 0], armR: [-0.9, -0.8, -0.55], foreR: -1.2 }, 'out')
    ]
  },
  tripleBow: {
    label: '三本射ち', group: 'bow', fire: 1, spell: 'triple', recover: 0.55,
    keys: [
      key(0.45, { torso: [0, -1.15, 0], head: [0, 1.05, 0], armL: [-1.55, 1.15, 0], foreL: -0.03, wristL: [1.58, 0, -0.5], draw: 0, ik: 1, root: [-0.1, 0, 0], ...COIL }),
      key(0.75, { draw: 1, torso: [-0.03, -1.2, 0], head: [0, 1.12, 0], armL: [-1.57, 1.2, 0] }),
      key(0.18, { draw: 0, ik: 0, armR: [-1.2, -0.9, -0.5], foreR: -1.5 }, 'out'),
      key(0.3, { torso: [0, -1.1, 0], armR: [-0.9, -0.8, -0.55], foreR: -1.2 }, 'out')
    ]
  },
  arcBow: {
    label: '曲射', group: 'bow', fire: 1, spell: 'arc', recover: 0.55,
    keys: [
      key(0.45, { torso: [-0.2, -1.15, 0], head: [-0.25, 1.05, 0], armL: [-2.25, 1.15, 0], foreL: -0.03, wristL: [1.58, 0, 0], draw: 0, ik: 1, root: [-0.08, 0, 0], ...COIL }),
      key(0.6, { draw: 1, torso: [-0.28, -1.2, 0], head: [-0.3, 1.12, 0], armL: [-2.3, 1.2, 0] }),
      key(0.18, { draw: 0, ik: 0, armR: [-1.4, -0.9, -0.5], foreR: -1.5 }, 'out'),
      key(0.35, { torso: [-0.1, -1.1, 0], armR: [-0.9, -0.8, -0.55], foreR: -1.2 }, 'out')
    ]
  },

  // 受け・やられの動き(どの武器でも使う)
  block: {
    label: '受け', group: 'react', fromGuard: true, strike: 0, recover: 0.45,
    keys: [
      key(0.45, {}),
      key(0.09, { torso: [-0.1, 0.08, 0], head: [-0.08, 0, 0], root: [-0.12, -0.28, 0], bash: -0.7, legR: 0.35, kneeR: 0.6 }, 'out'),
      key(0.24, { torso: [0.04, 0, 0], root: [-0.1, -0.3, 0], bash: -0.2 })
    ]
  },
  parried: {
    label: '弾かれ', group: 'react', strike: -1, recover: 0.5,
    keys: [
      key(0.16, { torso: [-0.4, -0.55, 0], head: [0.15, 0.35, 0], ...right(-2.5, -0.8, -0.5, -0.5, -3.0), armL: [-0.5, 0, 0.9], root: [-0.02, -0.35, 0], legR: 0.45, kneeR: 0.45, legL: -0.35, ik: 0.5 }, 'out'),
      key(0.5, { torso: [-0.3, -0.6, 0], root: [-0.1, -0.5, 0], kneeR: 0.7, ik: 0.5 })
    ]
  },
  hit: {
    label: '被弾', group: 'react', strike: 0, recover: 0.45,
    keys: [
      key(0.35, {}),
      key(0.1, { torso: [-0.42, 0.28, 0.12], head: [-0.4, -0.2, 0], armR: [0.15, 0, -0.75], foreR: -0.5, armL: [0.15, 0, 0.75], foreL: -0.5, wristR: [0.3, 0, 0], root: [-0.05, -0.3, 0], legR: 0.4, kneeR: 0.4, ik: 0 }, 'out'),
      key(0.22, { torso: [-0.28, 0.2, 0.08], head: [-0.15, -0.1, 0], root: [-0.1, -0.38, 0], ik: 0 })
    ]
  },
  dodgeBack: {
    label: '後ろ回避', group: 'react', strike: 1, dodge: true, recover: 0.3,
    keys: [
      key(0.25, { torso: [0.3, 0, 0], root: [-0.22, 0.05, 0], legR: -0.5, kneeR: 1.0, legL: -0.5, kneeL: 1.0 }),
      key(0.18, { torso: [-0.15, 0, 0], root: [0.35, -0.75, 0], legR: -0.7, kneeR: 1.1, legL: 0.1, kneeL: 0.8 }, 'out'),
      key(0.18, { torso: [0.35, 0, 0], head: [-0.2, 0, 0], root: [-0.24, -1.15, 0], legR: -0.6, kneeR: 1.15, legL: -0.5, kneeL: 1.05 }, 'in'),
      key(0.35, { root: [-0.2, -1.15, 0] }),
      key(0.22, { torso: [0.2, 0, 0], head: [0, 0, 0], root: [0.2, -0.55, 0], legR: 0.1, kneeR: 0.7, legL: -0.7, kneeL: 0.8 }, 'out'),
      key(0.18, { root: [-0.12, 0, 0], legR: -0.3, kneeR: 0.7, legL: -0.35, kneeL: 0.7 }, 'in')
    ]
  },
  dodgeSide: {
    label: '横跳び', group: 'react', strike: 1, dodge: true, recover: 0.3,
    keys: [
      key(0.25, { torso: [0.25, 0, 0], root: [-0.22, 0, 0], legR: -0.5, kneeR: 1.0, legL: -0.5, kneeL: 1.0 }),
      key(0.18, { torso: [0.15, 0, -0.2], tilt: [0, -0.25], side: 0.65, root: [0.3, 0, 0], legR: -0.2, kneeR: 0.3, legL: -0.7, kneeL: 1.2 }, 'out'),
      key(0.18, { torso: [0.3, 0, 0.1], tilt: [0, 0.08], side: 1.1, root: [-0.24, 0, 0], legR: -0.6, kneeR: 1.1, legL: -0.45, kneeL: 1.0 }, 'in'),
      key(0.35, { tilt: [0, 0], torso: [0.2, 0, 0], side: 1.1, root: [-0.18, 0, 0] }),
      key(0.22, { tilt: [0, 0.2], side: 0.5, root: [0.18, 0, 0], legR: -0.6, kneeR: 1.0, legL: 0, kneeL: 0.4 }, 'out'),
      key(0.18, { tilt: [0, 0], side: 0, root: [-0.12, 0, 0], legR: -0.3, kneeR: 0.7, legL: -0.35, kneeL: 0.7 }, 'in')
    ]
  },
  roar: {
    label: '威嚇', group: 'react', recover: 0.5,
    keys: [
      key(0.4, { torso: [0.45, 0, 0], head: [0.15, 0, 0], armR: [-0.5, 0, 0.15], foreR: -1.4, armL: [-0.5, 0, -0.15], foreL: -1.4, root: [-0.18, 0, 0], ...COIL, ik: 0 }),
      key(0.18, { torso: [-0.35, 0, 0], head: [-0.45, 0, 0], armR: [-0.5, 0, -1.25], foreR: -0.65, armL: [-0.5, 0, 1.25], foreL: -0.65, wristR: [-0.4, 0, 0], root: [0.03, 0.1, 0], ik: 0 }, 'out'),
      key(0.14, { torso: [-0.28, 0.1, 0], head: [-0.5, -0.12, 0], ik: 0 }),
      key(0.14, { torso: [-0.36, -0.1, 0], head: [-0.42, 0.12, 0], ik: 0 }),
      key(0.14, { torso: [-0.28, 0.08, 0], head: [-0.5, -0.1, 0], ik: 0 }),
      key(0.18, { torso: [-0.34, 0, 0], head: [-0.45, 0, 0], ik: 0 })
    ]
  },
  die: {
    label: '倒れる', group: 'react', hold: true, strike: -1,
    keys: [
      key(0.25, { torso: [-0.35, 0.25, 0], head: [-0.35, 0, 0], armR: [0.1, 0, -0.6], foreR: -0.5, armL: [0.1, 0, 0.6], foreL: -0.5, root: [-0.08, -0.25, 0], kneeR: 0.5, kneeL: 0.4, ik: 0 }, 'out'),
      key(0.4, { tilt: [-0.4, 0], drop: 0.3, torso: [-0.1, 0.15, 0], head: [0.25, 0, 0], root: [-0.1, -0.45, 0], legR: -0.5, kneeR: 1.1, legL: -0.7, kneeL: 1.2, ik: 0 }),
      key(0.34, { tilt: [-1.5708, 0], drop: 1, torso: [0, 0, 0], head: [0, 0.35, 0], armR: [-0.1, 0, -1.15], foreR: -0.25, armL: [-0.1, 0, 1.15], foreL: -0.25, wristR: [1.57, 0, 0], wristL: [1.57, 0, 0], root: [0, -0.6, 0], legR: -0.05, kneeR: 0.12, legL: -0.2, kneeL: 0.3, ik: 0 }, 'in'),
      key(0.1, { drop: 0.93, head: [0.15, 0.35, 0], ik: 0 }, 'out'),
      key(0.14, { drop: 1, head: [0, 0.35, 0], ik: 0 }, 'in'),
      key(0.8, { ik: 0 })
    ]
  }
};

// 武器の系統ごとの連続技の例(先頭が初期値)
export const PRESETS = {
  melee: {
    '三段斬り': ['slashH', 'slashBack', 'slam'],
    '盾打ち連携': ['shieldBash', 'diagonal', 'slam'],
    '突き上げ跳び': ['thrust', 'rise', 'leap'],
    '蹴り崩し': ['kick', 'diagonal', 'rise'],
    '突き連打': ['doubleThrust', 'thrust'],
    '四連撃': ['slashH', 'slashBack', 'spin', 'leap']
  },
  cast: {
    '撃ち分け': ['cast', 'castPincer', 'castDrop'],
    '連弾': ['barrage', 'cast'],
    '大技': ['castDrop', 'nova']
  },
  bow: {
    '単射': ['shootBow'],
    '三連射': ['shootBow', 'shootBow', 'shootBow'],
    '撃ち分け': ['shootBow', 'tripleBow', 'arcBow']
  }
};
