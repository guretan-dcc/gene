// 形状の定数

export const STACK_MIN_FRAC = 0.14;

export const PAGE_ARCH_AMP = 0.26;

export const TURN_STAGE_COUNT = 6; // Turn_00 (Basis) + 6 progressive Shape Keys (Turn_17..Turn_100)

// めくる紙の、長さ方向(根元から小口まで)の分割数。根元のしなり(book/curves.js)が角ばって見えないよう、束(STACK_SEGMENTS)より細かくする
export const TURN_SEGMENTS = 28;
