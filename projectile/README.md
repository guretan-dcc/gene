# 魔法射出エフェクト

丸い先端の弾を撃ち、当たった場所で減速しながら反射するキューブを確認して、Unity 用の `.unitypackage` を書き出します。起動方法は[一番上のREADME](../README.md)を参照してください。

## Unityへの書き出し

- `Assets/MyWorld_MagicLaunchVFX/` に、ディザのシェーダー・エディタースクリプト・`MagicLaunchVfxPlayer.cs` が入ります。
- 取り込んだあと `Tools > MyWorld > 魔法射出＆減速反射VFX生成` を実行すると、弾・発射口・反射の Prefab ができます。
- 色・先端の大きさ・減速・弾むかどうかは、書き出した時点の設定が反映されます。

## 構成

| 場所 | 役割 |
| --- | --- |
| `js/config.js` / `js/scene.js` | 設定と配色 / 3D画面 |
| `js/vfx/` | 射出・反射・キューブ |
| `js/export/` | Unity 向けの書き出し |
| `js/ui.js` | 操作パネル |
