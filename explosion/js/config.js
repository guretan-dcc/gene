// プリセット・配色・アプリの状態

export const TEMPO_PRESETS = {
  heavy:   { name: 'ゆったり重厚 (標準)', expand: 0.26, hold: 0.58, dissolve: 0.95 },
  botw:    { name: 'ブレワイ標準',        expand: 0.16, hold: 0.34, dissolve: 0.58 },
  inspect: { name: '超じっくり確認',      expand: 0.45, hold: 1.10, dissolve: 1.45 }
};

// 濁りのない明るく洗練された BotW 調パレット（黒茶色は一切使わない）
const PALETTES = {
  botw_fire: {
    rim: '#fff9c4',        // 明るいイエローホワイト外周リム
    shellCore: '#ff8a1f',  // 温かく透き通ったオレンジ内面
    coreInner: '#fffef0',  // 内側コアのクリーム白
    coreOuter: '#ff922b',  // 内側コアのオレンジ縁
    groundEdge: '#fef08a', // 地面交差リング外縁
    groundFill: '#fb923c', // 地面交差リング極薄フィル
    smokeLit: '#fff7e6',   // 煙の明るい面（クリーム）
    smokeShade: '#ffcf9e', // 煙の陰面（ピーチオレンジ）
    smokeCoolLit: '#f1f5f9',   // 後半の煙明面（ソフトホワイトグレー）
    smokeCoolShade: '#cbd5e1', // 後半の煙陰面（ソフトウォームグレー）
    debrisA: '#ffffff',
    debrisB: '#fdba74'
  },
  sheikah_cyan: {
    rim: '#e6ffff',
    shellCore: '#14d4f4',
    coreInner: '#f0fdff',
    coreOuter: '#22d3ee',
    groundEdge: '#cffafe',
    groundFill: '#0ea5e9',
    smokeLit: '#ecfeff',
    smokeShade: '#a5f3fc',
    smokeCoolLit: '#e0f2fe',
    smokeCoolShade: '#93c5fd',
    debrisA: '#ffffff',
    debrisB: '#67e8f9'
  },
  crimson: {
    rim: '#ffe4e6',
    shellCore: '#fb4d6a',
    coreInner: '#fff5f7',
    coreOuter: '#f43f5e',
    groundEdge: '#fecdd3',
    groundFill: '#f43f5e',
    smokeLit: '#fff1f2',
    smokeShade: '#fda4af',
    smokeCoolLit: '#f1f5f9',
    smokeCoolShade: '#cbd5e1',
    debrisA: '#ffffff',
    debrisB: '#fda4af'
  },
  implosion: {
    rim: '#f5d0fe',
    shellCore: '#a855f7',
    coreInner: '#faf5ff',
    coreOuter: '#c084fc',
    groundEdge: '#e9d5ff',
    groundFill: '#9333ea',
    smokeLit: '#f5f3ff',
    smokeShade: '#d8b4fe',
    smokeCoolLit: '#f1f5f9',
    smokeCoolShade: '#cbd5e1',
    debrisA: '#ffffff',
    debrisB: '#d8b4fe'
  },
  magic_cyan: {
    rim: '#e0f2fe',
    shellCore: '#38bdf8',
    coreInner: '#f0f9ff',
    coreOuter: '#0ea5e9',
    groundEdge: '#bae6fd',
    groundFill: '#38bdf8',
    smokeLit: '#f0f9ff',
    smokeShade: '#bae6fd',
    smokeCoolLit: '#f1f5f9',
    smokeCoolShade: '#cbd5e1',
    debrisA: '#ffffff',
    debrisB: '#7dd3fc'
  },
  magic_gold: {
    rim: '#fef9c3',
    shellCore: '#facc15',
    coreInner: '#fefce8',
    coreOuter: '#f59e0b',
    groundEdge: '#fef08a',
    groundFill: '#eab308',
    smokeLit: '#fefce8',
    smokeShade: '#fde68a',
    smokeCoolLit: '#f1f5f9',
    smokeCoolShade: '#cbd5e1',
    debrisA: '#ffffff',
    debrisB: '#fde047'
  }
};

export const EFFECTS = {
  // 爆発6種（射出系なし）
  botw_standard:   { title: 'ブレワイ標準爆発',       isExplosion: true,  palette: 'botw_fire',    preDelay: 0.0,  preLabel: '',     radiusScale: 1.0 },
  sheikah_cyan:    { title: 'シーカー爆弾',           isExplosion: true,  palette: 'sheikah_cyan', preDelay: 0.0,  preLabel: '',     radiusScale: 1.0 },
  telegraph_blast: { title: '予兆チャージ爆発',       isExplosion: true,  palette: 'crimson',      preDelay: 0.85, preLabel: '予兆', radiusScale: 1.0 },
  aerial_blast:    { title: '空中起爆 (H=2.2m)',      isExplosion: true,  palette: 'sheikah_cyan', preDelay: 0.0,  preLabel: '',     radiusScale: 1.0, forceHeight: 2.2 },
  shatter_dome:    { title: 'ローポリ破片ポップ',     isExplosion: true,  palette: 'botw_fire',    preDelay: 0.0,  preLabel: '',     radiusScale: 1.0, hasDebris: true },
  implosion_nova:  { title: '収束インプロージョン',   isExplosion: true,  palette: 'implosion',    preDelay: 0.45, preLabel: '吸引', radiusScale: 1.0 },
  // myWorld 自機魔法7種（射出系なし）
  magic_cast_tap:  { title: '詠唱タップ',             isExplosion: false, palette: 'magic_cyan',   magicDuration: 2.5 },
  magic_spawn:     { title: 'オブジェクト出現',       isExplosion: false, palette: 'magic_cyan',   magicDuration: 2.4 },
  magic_despawn:   { title: 'オブジェクト消失',       isExplosion: false, palette: 'magic_cyan',   magicDuration: 2.3 },
  magic_scale:     { title: '拡大・縮小 (<> / ><)',  isExplosion: false, palette: 'magic_cyan',   magicDuration: 3.0 },
  magic_nograv:    { title: '無重力化 (―∨)',         isExplosion: false, palette: 'magic_cyan',   magicDuration: 3.0 },
  magic_freeze:    { title: '空中固定 (×)',          isExplosion: false, palette: 'implosion',    magicDuration: 2.5 },
  magic_timer:     { title: 'タイマーカウント (/ │)', isExplosion: true,  palette: 'magic_gold',   preDelay: 1.40, preLabel: '計時', radiusScale: 0.65, isTimerBlast: true }
};

export const state = {
  effectId: 'botw_standard',
  tempoPreset: 'heavy',
  expandDuration: 0.26,
  holdDuration: 0.58,
  dissolveDuration: 0.95,
  radius: 4.0,
  height: 0.6,
  centerDither: 0.36,
  coreDither: 0.42,
  groundLineWidth: 0.035,
  detonationXZ: new THREE.Vector2(0, 0),
  // 4x4 Bayer ディザのドット粒度 (1.0 = myWorld MagicObjectFade.shader 同一のネイティブ1px)
  ditherPixelSize: 1.0,
  // 個別レイヤー表示トグル（外殻＋滑らかな真ん中コア＋極細床リング＋実判定ワイヤー）
  layers: {
    shell: true,
    core: true,
    ground: true,
    hitbox: true
  },
  speed: 1.0,
  paused: false,
  autoLoop: true,
  shapeType: 'cube',
  camPreset: 'orbit',
  envPreset: 'island',
  elapsed: 0,
  totalDuration: 1.79,
  scrubbing: false,
  seedCounter: 2026
};

// 決定論的PRNG（スクラブで前後移動しても完全に同じ形状を再現）

export function getEffectMeta() { return EFFECTS[state.effectId] || EFFECTS.botw_standard; }
export function getPalette() { return PALETTES[getEffectMeta().palette] || PALETTES.botw_fire; }
export function getEffectiveRadius() { return state.radius * (getEffectMeta().radiusScale || 1.0); }
export function getGroundRadius(R, h) {
  if (h < 0 || h >= R) return 0;
  return Math.sqrt(Math.max(0, R * R - h * h));
}
export function computeTimelineDuration() {
  const meta = getEffectMeta();
  if (!meta.isExplosion) return meta.magicDuration || 2.5;
  const pre = meta.preDelay || 0;
  const shellSpan = state.expandDuration + state.holdDuration + state.dissolveDuration;
  return pre + shellSpan;
}

// イージング & 決定論的バウンド物理（タイムラインスクラブ完全再現用）
