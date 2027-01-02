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
  pageThick: 0.03, // ページ1枚の厚み(の目安)。束は紙の枚数で数えるので、本全体の厚みがちょうど整数枚になる厚みに丸められる
  pageFan: 0.5, // 開いたときの綴じ目の位置(0 左右の厚みの差の分だけ薄い側へずれる 〜 1 常に中央)。小口の位置はどちらでも動かない
  openTilt: 12, // 開き切ったときに残る表紙どうしの傾き(度。0 は完全に平らに開く)
  hollowLength: 1.0, // 紙の束がたわんで表紙に着くまでの長さ(紙の長さに対する割合。0 は底が平ら)。中央の厚みの値で、束が薄いほど短くなる
  hollowAngle: 0.62, // 紙が綴じ目から立ち上がる角度(0 = 18 度、0.62 ≒ 34 度、1 = 62 度。book/dimensions.js の riseAngle)。中央の厚みの値で、束の厚みに比例する
  turnBend: 0.6, // めくる紙の根元のしなり(0 は板のまま回る 〜 1 は根元が束の面に沿って寝てから立ち上がる)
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
  progress: 0, // 今めくっている1枚の進み(0〜1)
  fromSpread: 0,
  nextSpread: 0, // 今めくっている1枚が終わったあとの見開き
  goalSpread: 0, // 続けてめくる最終的な見開き(何枚も先へ飛ぶときは、1枚ずつ順にめくる)
  speed: 1.75, // 1枚をめくる速さ(1 秒あたりの進み)
  turnBase: 0, // めくる紙の下にある見開きのうち、小さいほうの番号(めくる1枚は turnBase と turnBase+1 の間)
  manualScrub: false,
  scrubProgress: 0
};
