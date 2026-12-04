// 本の設定・カメラ・ページめくりの状態
import { buildMagicSpreads } from './data/magic-pages.js';

export const state = {
  bookTitle: 'GRIMOIRE',
  coverColor: '#7c2d36',
  metalColor: '#d4a853',
  paperColor: '#dcd0b8',
  bgColor: '#12141a',
  proportion: 'standard',
  corners: 'chunky',
  coverPattern: 'arcane',
  emblem: 'compass',
  thickness: 0.4,
  edgeSlant: 12, // 開き切ったときの小口の傾き(度。0 は垂直)
  pageFan: 0.5, // 開いたとき紙の根元をどれだけ綴じ目に寄せるか(0 表紙の端そろえ 〜 1 綴じ目から扇状)
  openTarget: 1.0,
  openCurrent: 1.0,
  tabs: true,
  flatShading: true,
  autoRotate: false,
  currentSpread: 0,
  spreadVisual: 0, // Continuous spread index for smooth dynamic stack thickness
  spreads: buildMagicSpreads()
};

export const camOrbit = {
  theta: 0.0,
  phi: 0.92,
  radius: 7.1,
  targetTheta: 0.0,
  targetPhi: 0.92,
  targetRadius: 7.1,
  isDragging: false,
  prevX: 0,
  prevY: 0,
  pinchDist: 0
};

export const flipAnim = {
  active: false,
  dir: 1,
  progress: 0,
  fromSpread: 0,
  nextSpread: 0,
  manualScrub: false,
  scrubProgress: 0
};
