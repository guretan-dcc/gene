# 爆発・魔法エフェクト

爆発6種と魔法7種のエフェクトを確認し、爆発の外殻シェーダーと UdonSharp を `.unitypackage` に書き出します。起動方法は[一番上のREADME](../README.md)を参照してください。

| 操作 | 内容 |
| --- | --- |
| 左ドラッグ / 右ドラッグ / ホイール | 回転 / 平行移動 / ズーム |
| Shift+地面クリック | その場所で起爆 |
| Space / P | 再生し直す / 一時停止 |
| 下の帯をドラッグ | 好きな時刻を表示 |

## 中心の表現

動く球は置かず、起爆の瞬間に、下向きや地面沿いを含む長い光の筋と火花を爆破半径の外まで飛ばし、薄く消します(`js/vfx/flash.js`)。中心は空け、中央の光は起爆直後だけ淡く出ます。参考: [BotW のリモコンバクダン再現の解説](https://danielilett.com/2022-03-05-tut5-23-botw-bomb/)。外殻は奥の面も描いて奥行きを出します。書き出す UdonSharp とシェーダーにも同じ内容が入っています。

## Unityへの書き出し

- `Assets/MyAssets/VFX/Explosion/` に、外殻と閃光のシェーダー・閃光のメッシュ3つ・`ReadableExplosionVFX.cs`・手順(`Setup.md`)が入ります。
- Prefab・マテリアル・地面の輪のシェーダーは含みません。

## 構成

| 場所 | 役割 |
| --- | --- |
| `js/config.js` / `js/math.js` / `js/shaders.js` | 設定・計算・シェーダー |
| `js/scene/` | 背景・的・判定の線・カメラ |
| `js/vfx/` | エフェクトの組み立て |
| `js/timeline.js` / `js/ui.js` | 時間の管理・操作 |
| `js/export/` | Unity 向けの書き出し |
