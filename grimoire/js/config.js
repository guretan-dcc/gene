// 形状の定数

export const STACK_MIN_FRAC = 0.14;

// めくる紙のシェイプキーの数。基準の形 Turn_00 と、Turn_08 … Turn_100。
// 間は形を直線で混ぜるので、少ないと、めくりの途中で紙が縮んで見える
export const TURN_STAGE_COUNT = 12;

// めくる紙の、長さ方向(根元から小口まで)の分割数。束の紙面(book/stack.js の STACK_SEGMENTS)と同じにする
// (分割がそろっていないと、束に載っている紙が束の形とぴったり重ならず、めくり始め・終わりに見た目が飛ぶ)
export const TURN_SEGMENTS = 32;
