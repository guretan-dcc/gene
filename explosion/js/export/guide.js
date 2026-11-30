// セットアップ手順と設定値
import { state, getEffectMeta, getPalette, getEffectiveRadius, getGroundRadius } from '../config.js';

export function buildGuideAndJsonExport() {
  const meta = getEffectMeta();
  const pal = getPalette();
  const R = getEffectiveRadius();
  const rG = getGroundRadius(R, state.height);

  const jsonObj = {
    tool: 'Magic Explosion & VFX Studio (Pure 1px Bayer Dither × myWorld)',
    exportedAt: new Date().toISOString(),
    effect: { id: state.effectId, title: meta.title, isExplosion: meta.isExplosion },
    timingSec: {
      tempoPreset: state.tempoPreset,
      preDelay: meta.preDelay || 0,
      expandDuration: Number(state.expandDuration.toFixed(2)),
      holdDuration: Number(state.holdDuration.toFixed(2)),
      dissolveDuration: Number(state.dissolveDuration.toFixed(2)),
      totalDuration: Number(state.totalDuration.toFixed(2))
    },
    spatialMeters: {
      explosionRadiusR: Number(R.toFixed(2)),
      detonationHeightH: Number(state.height.toFixed(2)),
      groundIntersectionRadius: Number(rG.toFixed(2)),
      groundLineWidthMeters: Number(state.groundLineWidth.toFixed(3))
    },
    layers: { ...state.layers },
    visuals: {
      renderMode: 'opaque_4x4_bayer_cutout',
      centerDitherDensity: Number(state.centerDither.toFixed(2)),
      centerGlow: Number(state.centerGlow.toFixed(2)),
      ditherPixelSize: state.ditherPixelSize,
      palette: pal,
      baseShape: state.shapeType
    }
  };
  return `# Unity / VRChat セットアップ手順 (純正1px 4×4 Bayerディザ・3レイヤー構成)

## 1. 煙・ギザギザ多面体なしのクリーン3レイヤー構成（myWorld統一仕様）
1. **外殻ドーム (\`BlastShell\`)**: 標準の Sphere に同梱の \`BotwReadableExplosionShell.shader\`（\`Queue=AlphaTest\`・\`ZWrite On\`・GPU Instancing ON）を割り当て。
   - \`MagicObjectFade.shader\` と同一のネイティブ1px 4×4 Bayer ディザで、中央面を \`_CenterDither = ${state.centerDither.toFixed(2)}\` の密度で抜きつつ、外周リムで実半径 \`${R.toFixed(2)}m\` をくっきり表示します。
2. **閃光 (\`Rays\` / \`GroundRays\` / \`Sparks\`)**: 空の GameObject を3つ作って MeshFilter と MeshRenderer を付け、メッシュにそれぞれ同梱の \`ExplosionRays.asset\`・\`ExplosionGroundRays.asset\`・\`ExplosionSparks.asset\`、マテリアルに \`ExplosionFlash.shader\` のもの（共通で1つ）を割り当てて、スクリプトの \`rayRenderer\`・\`groundRayRenderer\`・\`sparkRenderer\` に設定します。中心はどれも爆心です（\`GroundRays\` は水平方向の筋）。動き・消え方・地面より下を隠す高さはスクリプトが制御します。中央の光は外殻シェーダーに含まれます。
3. **地面交差リング (\`GroundRing\`)**: 平面 Quad を \`y = +0.025\` に配置し、極細リング（幅 \`${state.groundLineWidth.toFixed(3)}m\`）を \`r_ground = sqrt(R² - H²)\`（現在 \`${rG.toFixed(2)}m\`）へスケーリング。消散も 4×4 Bayer 抜き。

## 2. 現在のパラメータ JSON
\`\`\`json
${JSON.stringify(jsonObj, null, 2)}
\`\`\`
`;
}
