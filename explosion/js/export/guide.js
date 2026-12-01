// 使い方と設定値
import { state, getEffectMeta, getPalette, getEffectiveRadius } from '../config.js';

export function buildGuideAndJsonExport() {
  const meta = getEffectMeta();
  const settings = {
    effect: { id: state.effectId, title: meta.title },
    timingSec: {
      tempoPreset: state.tempoPreset,
      expandDuration: Number(state.expandDuration.toFixed(2)),
      holdDuration: Number(state.holdDuration.toFixed(2)),
      dissolveDuration: Number(state.dissolveDuration.toFixed(2))
    },
    spatialMeters: {
      explosionRadius: Number(getEffectiveRadius().toFixed(2)),
      heightAboveGround: Number(state.height.toFixed(2)),
      groundLineWidth: Number(state.groundLineWidth.toFixed(3))
    },
    centerDither: Number(state.centerDither.toFixed(2)),
    centerGlow: Number(state.centerGlow.toFixed(2)),
    palette: getPalette()
  };
  return `# 爆発エフェクトの使い方

1. Unity の上のメニュー \`Tools > MyWorld > 爆発VFX生成\` を実行します。\`ExplosionVFX.prefab\` ができます。
2. Prefab をシーンに置きます。置いた位置が爆心です。再生を始めると1回だけ再生されます。
3. 編集中は、Prefab を置いたオブジェクトを選んで、Scene 画面の Particle Effect の Restart で確認します。

- 閃光は、爆心から \`${state.height.toFixed(2)}m\` より下を表示しません。爆心の高さを変えるときは \`Explosion_Flash\` マテリアルの \`_GroundDistance\` を合わせます。
- 地面や壁と交わる線と、奥の面を地面の近くで薄くする表現は、カメラの深度テクスチャが必要です。VRChat ではワールドに影ありの Directional Light などを置いてください。
- 当たり判定とスクリプトはありません。以前書き出した \`ReadableExplosionVFX.cs\` は不要なので削除できます。

## 書き出し時の設定

\`\`\`json
${JSON.stringify(settings, null, 2)}
\`\`\`
`;
}
