# Claude Artifact Diff

Claude.ai の artifact ダウンロード API レスポンスをキャプチャし、バージョン間の差分を表示する Chrome 拡張です。

## 仕組み

```plain
[Claude.ai]
    │
    │  fetch("…/wiggle/download-file?path=/mnt/user-data/outputs/foo.md")
    │
    ▼
[interceptor.js]  (MAIN world)
    │  window.fetch をモンキーパッチ
    │  response.clone().text() でボディを取得
    │  window.postMessage で ISOLATED world に転送
    │
    ▼
[content.js]  (ISOLATED world)
    │  バージョンを (conversationId, filePath) で管理
    │  chrome.storage.session に永続化
    │  diff UI を描画
    │
    ▼
[Diff Viewer Overlay]
    ファイル選択 → バージョン選択 → unified diff 表示
```

### キャプチャ対象 URL パターン

```plain
/api/organizations/{org_id}/conversations/{conv_id}/wiggle/download-file?path=...
```

artifact のプレビュー、ダウンロード、コード表示などでこの API が呼ばれるたびにレスポンスボディを自動保存します。

## インストール

1. `chrome://extensions` を開く
2. 右上の「デベロッパーモード」を有効にする
3. 「パッケージ化されていない拡張機能を読み込む」をクリック
4. この `claude-artifact-diff` フォルダを選択

## 使い方

1. Claude.ai で artifact を含む会話を開く
2. artifact が生成・更新されるたびに API レスポンスが自動キャプチャされる
3. 画面右下に **Diff (N files)** バッジが表示される
4. クリックすると diff ビューアが開く
5. **ファイル選択** → **From / To バージョン選択** で差分を確認

## ファイル構成

| ファイル         | World    | 役割                                 |
| ---------------- | -------- | ------------------------------------ |
| `interceptor.js` | MAIN     | `fetch` パッチ、レスポンスキャプチャ |
| `content.js`     | ISOLATED | バージョン管理、diff UI              |
| `diff-core.js`   | ISOLATED | LCS ベース行差分アルゴリズム         |
| `styles.css`     | —        | UI スタイル (dark/light)             |

## 制限事項

- **セッション単位**: `chrome.storage.session` を使用するためブラウザ終了でリセットされます。永続化が必要なら `chrome.storage.local` に変更してください。
- **テキストのみ**: バイナリファイル（画像、pptx 等）の差分は非対応です。
- **同一パスの判定**: ファイルパスが完全一致でバージョンを紐付けます。ファイル名が変わると別ファイル扱いになります。
