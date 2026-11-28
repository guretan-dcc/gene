// 技の定義。姿勢の値は[ラジアン]で、構え(stances)から変える部分だけを書く。
//   torso/head/armR/armL/wristR/wristL: [x, y, z]   foreR/foreL: 肘(負で曲げる)
//   legR/legL: 脚(負で前)   kneeR/kneeL: 膝(正で曲げる)
//   root: [高さ, 前後, 回転]   draw: 弓の引き具合   ik: 添える手を武器に合わせる強さ
//   腕の x は 0 で下、-1.57 で前、-3.14 で真上
const TAU = Math.PI * 2;

// 腕の曲げに対して、武器の先端を pitch の向き(0で前、-1.57で上、1.57で下)にする手首の角度
const aim = (arm, fore, pitch, yaw = 0) => [pitch - arm - fore, yaw, 0];
// 右腕の姿勢と手首をまとめて書く
const right = (x, y, z, fore, pitch, wristYaw = 0) => ({ armR: [x, y, z], foreR: fore, wristR: aim(x, fore, pitch, wristYaw) });

const LUNGE = { legR: 0.35, kneeR: 0.2, legL: -0.6, kneeL: 0.55 };
const COIL = { legR: -0.15, kneeR: 0.45, legL: -0.25, kneeL: 0.45 };

// trail/fire/impact は剣閃の区間・魔法や矢を放つ瞬間・地面を打つ瞬間のキー番号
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
  shootBow: {
    label: '弓を射る', group: 'bow', fire: 1, spell: 'arrow', recover: 0.5,
    keys: [
      // 半身になって左腕を正面へ伸ばし、右手(IK)で弦を引く
      key(0.4, { torso: [0, -1.15, 0], head: [0, 1.05, 0], armL: [-1.55, 1.15, 0], foreL: -0.03, wristL: [1.58, 0, 0], draw: 0, ik: 1, root: [-0.04, 0, 0], ...COIL }),
      key(0.5, { draw: 1, torso: [-0.03, -1.2, 0], head: [0, 1.12, 0], armL: [-1.57, 1.2, 0] }),
      key(0.18, { draw: 0, ik: 0, armR: [-1.2, -0.9, -0.5], foreR: -1.5 }, 'out'),
      key(0.3, { torso: [0, -1.1, 0], armR: [-0.9, -0.8, -0.55], foreR: -1.2 }, 'out')
    ]
  }
};

// 武器の系統ごとの連続技の例(先頭が初期値)
export const PRESETS = {
  melee: {
    '三段斬り': ['slashH', 'slashBack', 'slam'],
    '突き上げ跳び': ['thrust', 'rise', 'leap'],
    '四連撃': ['slashH', 'slashBack', 'spin', 'leap']
  },
  cast: {
    '撃ち分け': ['cast', 'castPincer', 'castDrop'],
    '連射': ['cast', 'cast', 'cast'],
    '大技': ['castDrop', 'cast']
  },
  bow: {
    '単射': ['shootBow'],
    '三連射': ['shootBow', 'shootBow', 'shootBow']
  }
};
