# Windows と macOS でのテスト

フロントエンドの単体テストは `npm run test:unit`，ローカルサーバーとファイル操作のテストは `go test ./...` で実行する．ブラウザテストでは，フィクスチャーを一時フォルダーへコピーし，テスト用設定で実行ファイルを起動する．

## Windows で実行する

```powershell
npm ci
npm run test:unit
npm run build
npm run build:windows-resources
go test ./...
go build -o bin/local-tex-web-editor.exe ./cmd/local-tex-editor
$env:LOCAL_TEX_EDITOR_TEST_TEX_BIN = 'C:\texlive\2025\bin\windows'
npx playwright install chromium
npm test
```

`LOCAL_TEX_EDITOR_TEST_EXE` でテスト用の実行ファイルを，`LOCAL_TEX_EDITOR_TEST_TEX_BIN` で TeX の bin フォルダーを指定できる．単一のブラウザテストを実行する場合は，例えば `npm test -- tests/editor.spec.mjs -g "改行を貼り付けて検索"` とする．

## 変更箇所に対応するテスト

| 変更箇所 | 対象と確認内容 |
| --- | --- |
| 原稿の保存・復元 | [editor.spec.mjs](editor.spec.mjs)，[session-store.test.mjs](session-store.test.mjs)．日本語・空白を含むパス，ファイルの競合，UTF-8，未保存の草稿，ページ休止・再起動，保存要求が前後した場合を扱う． |
| 複数プロジェクト・ファイル | [manuscript-projects.spec.mjs](manuscript-projects.spec.mjs)，[project-home-workflow.spec.mjs](project-home-workflow.spec.mjs)，[project-zip-workflow.spec.mjs](project-zip-workflow.spec.mjs)．タブ別の編集，フォルダーの改名，ZIP の取り込み・書き出し，復帰後の保存を確かめる． |
| 組版・プレビュー | [日本語原稿](fixtures/japanese/main.tex) を TeX Live で組版し，文献処理，PDF と原稿の往復，失敗後の PDF，実行中の停止を確認する．[pdf-citations.spec.mjs](pdf-citations.spec.mjs) は組版済み PDF とプロジェクト内 PDF の両方で参照リンクを操作する． |
| 執筆・検索・履歴 | [editor.spec.mjs](editor.spec.mjs) の複数行検索，[project-search.test.mjs](project-search.test.mjs) の置換，[edit-history-workflow.spec.mjs](edit-history-workflow.spec.mjs) の比較・部分復元，[file-import.spec.mjs](file-import.spec.mjs) の取り込みを参照． |
| Markdown | [markdown-rich-workflow.spec.mjs](markdown-rich-workflow.spec.mjs)，[markdown-preview.spec.mjs](markdown-preview.spec.mjs)．表・数式の直接編集，ソースとの往復，スクロール同期，画像，印刷を確認する． |
| TeX の導入・管理 | [tex-setup.spec.mjs](tex-setup.spec.mjs)，[tex-management.spec.mjs](tex-management.spec.mjs)，[TeX の実行テスト](../scripts/tex-setup-checks.mjs)．既存の環境，パッケージの取得元，追加・削除，キャンセル，再試行と日本語の組版を扱う． |

## 配布版を検証する

- Windows の MSIX は [test-msix.ps1](../scripts/test-msix.ps1) でテスト用にインストールし，[test-msix.mjs](../scripts/test-msix.mjs) で起動，LocalState，TeX の導入，原稿の編集・保存，組版，終了を検証する．Store 用の画像もインストール済みアプリを操作して撮る．
- macOS は同じ Universal ZIP を Apple Silicon と Intel で展開し，[test-macos.mjs](../scripts/test-macos.mjs) などで日本語の組版・起動・終了・更新を確認する．
- ローカルでブラウザテストが失敗した場合は `test-results` のスクリーンショット，trace，アプリ出力を確認する．`npx playwright show-trace <trace.zip>` で失敗した操作と画面をたどれる．Windows IME の候補選択・変換中の操作は，実機での入力確認も行う．
