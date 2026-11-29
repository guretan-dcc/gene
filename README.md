# gene

myWorld 用のジェネレーター集です。各ページの切り替えリンクで移動します。

| フォルダ | 内容 |
| --- | --- |
| [`island/`](island/README.md) | 群島・浮島＆橋ジェネレーター |
| [`stage/`](stage/README.md) | ボクセルステージジェネレーター |
| [`grimoire/`](grimoire/README.md) | ローポリ魔導書ジェネレーター |
| [`enemy/`](enemy/README.md) | 敵(ファンタジー系)ジェネレーター |
| [`projectile/`](projectile/README.md) | 魔法射出エフェクトジェネレーター |
| [`explosion/`](explosion/README.md) | 爆発・魔法エフェクトジェネレーター |
| `shared/` | 共通処理(`.unitypackage`、固定GUID、Unity の YAML)と共通UI(`ui.css`、`ui.js`) |
| `Editor.md` | Unity エディタースクリプトの資料 |

## 起動

ES Modules を使っているため、このフォルダ(リポジトリの一番上)でローカルサーバーを起動して開きます。各フォルダ単体では `shared/` を読み込めません。

```bash
python3 -m http.server 8000   # → http://localhost:8000/
```
