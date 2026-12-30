// 形状の定数

export const STACK_MIN_FRAC = 0.14;

export const TURN_STAGE_COUNT = 6; // Turn_00 (Basis) + 6 progressive Shape Keys (Turn_17..Turn_100)

// めくる紙の、長さ方向(根元から小口まで)の分割数。束の紙面(book/stack.js の STACK_SEGMENTS)と同じにする
// (分割がそろっていないと、束に載っている紙が束の形とぴったり重ならず、めくり始め・終わりに見た目が飛ぶ)
export const TURN_SEGMENTS = 32;
