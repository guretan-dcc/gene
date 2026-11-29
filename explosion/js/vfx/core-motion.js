import { easeOutBack, clamp01 } from '../math.js';

// 中心の火球の動き。外殻と同じ拡大・停止・消散にならないように、別の時間割を持つ。
//   遅れて現れる → 行き過ぎてから縮む → 縦横に揺れながら少し上る → 外殻より先に消える
// lt は起爆からの秒数。size は基本の半径に対する倍率、rise は半径 R に対する上昇量。
// Udon の書き出し(export/udon.js)も同じ式なので、変えるときは両方直す。
export function coreMotion(lt, expand, hold, dissolve) {
  const delay = expand * 0.45;
  const end = expand + hold + dissolve * 0.5;
  const grow = Math.min(expand * 1.9, (end - delay) * 0.6);
  if (lt < delay || lt >= end) return { visible: false, size: 0, squash: 0, rise: 0, opacity: 0 };
  const g = clamp01((lt - delay) / Math.max(0.001, grow));
  const settle = clamp01((lt - delay - grow) / Math.max(0.001, end - delay - grow));
  const size = Math.max(0.05, easeOutBack(g) * (1 - 0.45 * settle * settle));
  const squash = Math.sin((lt - delay) * 11) * 0.09 * (1 - 0.6 * settle);
  const fadeStart = expand + hold * 0.55;
  const opacity = 1 - clamp01((lt - fadeStart) / Math.max(0.001, end - fadeStart));
  return { visible: true, size, squash, rise: 0.12 * settle * (2 - settle), opacity };
}
