# 爆発・魔法エフェクト

爆発6種と魔法7種のエフェクトを確認し、爆発の外殻シェーダーと UdonSharp を `.unitypackage` に書き出します。起動方法は[一番上のREADME](../README.md)を参照してください。

| 操作 | 内容 |
| --- | --- |
| 左ドラッグ / 右ドラッグ / ホイール | 回転 / 平行移動 / ズーム |
| Shift+地面クリック | その場所で起爆 |
| Space / P | 再生し直す / 一時停止 |
| 下の帯をドラッグ | 好きな時刻を表示 |

## 中心の火球の動き

外殻と同じ動きにならないように、別の時間割にしています(`js/vfx/core-motion.js`)。展開の途中で現れ、行き過ぎてから縮み、縦横に揺れながら少し上り、外殻より先に消えます。書き出す UdonSharp にも同じ式が入っています。

## Unityへの書き出し

- `Assets/MyAssets/VFX/Explosion/` に、外殻のシェーダー・`ReadableExplosionVFX.cs`・手順(`Setup.md`)が入ります。
- Prefab・マテリアル・中心と地面の輪のシェーダーは含みません。

## 構成

| 場所 | 役割 |
| --- | --- |
| `js/config.js` / `js/math.js` / `js/shaders.js` | 設定・計算・シェーダー |
| `js/scene/` | 背景・的・判定の線・カメラ |
| `js/vfx/` | エフェクトの組み立て |
| `js/timeline.js` / `js/ui.js` | 時間の管理・操作 |
| `js/export/` | Unity 向けの書き出し |
