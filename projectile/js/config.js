// アプリの状態と白系の配色

export const state = {
  targetType: 'floor',   // 'floor' | 'wall' | 'air'
  impactMode: 'decel',   // 'decel' | 'bounce' | 'trigger'
  style: 'refined',      // 'minimal' | 'refined' | 'layered'
  render: 'dither',      // 'dither' | 'alpha'
  palette: 'white',      // 'white' | 'ice' | 'warm'
  headRadius: 0.095,     // 先端の丸み半径 (m)
  decel: 5.5,            // 減速係数 (大きいほどキュッと止まって消える)
  speed: 22,             // 弾速 (m/s)
  density: 0.85,         // ディザ基準不透明度
  auto: true
};

// 色を多用せず、白を軸にした控えめな白系トーンに統一
export const PALETTES = {
  white: { core: 0xffffff, sub: 0xf1f5f9, dust: 0xe2e8f0, rgb: [1.00, 1.00, 1.00], subRgb: [0.95, 0.97, 0.99] },
  ice:   { core: 0xffffff, sub: 0xf0f9ff, dust: 0xe0f2fe, rgb: [1.00, 1.00, 1.00], subRgb: [0.94, 0.98, 1.00] },
  warm:  { core: 0xffffff, sub: 0xfefce8, dust: 0xf5f5f4, rgb: [1.00, 1.00, 1.00], subRgb: [0.99, 0.98, 0.94] }
};
