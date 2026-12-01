# 魔法射出エフェクト

丸い先端の弾を撃ち、当たった場所で減速しながら反射するキューブを確認して、Unity 用の `.unitypackage` を書き出します。起動方法は[一番上のREADME](../README.md)を参照してください。

## Unityへの書き出し

- `Assets/MyWorld_MagicLaunchVFX/` に、ディザのシェーダーと Prefab 生成スクリプトが入ります。当たり判定や再生用のスクリプトはありません。
- 取り込んだあと `Tools > MyWorld > 魔法射出VFX生成` を実行すると、Prefab ができます。`MagicLaunchFullVFX` は置くだけで発射・飛行(6m)・反射を1回再生します。弾・発射口・反射の単体もあります。
- 色・先端の大きさ・減速・弾むかどうかは、書き出した時点の設定が反映されます。

## 構成

| 場所 | 役割 |
| --- | --- |
| `js/config.js` / `js/scene.js` | 設定と配色 / 3D画面 |
| `js/vfx/` | 射出・反射・キューブ |
| `js/export/` | Unity 向けの書き出し |
| `js/ui.js` | 操作パネル |
