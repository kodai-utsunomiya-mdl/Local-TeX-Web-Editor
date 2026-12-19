# Local TeX Web Editor の実装

Windows と macOS のブラウザでローカルの TeX / Markdown プロジェクトを編集する．Go の HTTP サーバーが UI，API，PDF を同じ loopback のポートから配信する．原稿は選択したフォルダーに保存し，既存の latexmkrc を用いる．UI は CodeMirror 6 と PDF.js を使用し，ビルド時に Go の実行ファイルへ組み込む．

## 共通の規則

- API は JSON．PDF と画像のプレビューは各形式の bytes を返し，`/api/session` は接続を続けるための stream を返す．失敗は適切な HTTP status と `{ "error": "説明" }`．画面は HTTP の失敗とプロセスの失敗を表示する．
- UI は選択した言語を `Accept-Language: en` または `Accept-Language: ja` で送る．応答は `Content-Language` と `Vary: Accept-Language` を付け，エラー，ツールの案内，コンパイル結果，ショートカットの説明をその言語で返す．ヘッダーがない既存 API クライアントには日本語を返す．原稿，パス，外部ツールの出力は送られた文字列のまま扱い，アプリ自身がコンパイルログに追加する説明はテンプレートから翻訳する．
- API と PDF は `X-Local-Token` ヘッダーで起動時のランダムな token を受け取る．UI は起動 URL の `#token=...` を読み，sessionStorage に置き，URL の fragment を取り除く．Host と Origin も検査する．サーバーは loopback だけに bind する．
- プロジェクトの操作には `X-Project-Root: encodeURIComponent(root)` を付ける．別のタブでプロジェクトが変わった場合は HTTP 409 を返す．
- パスはプロジェクトからの相対パス．絶対パス，親への移動，symlink / reparse point によるプロジェクト外へのアクセスを拒否する．プロジェクトを開く操作ではユーザーが選んだ絶対パスを受け付ける．
- テキストの編集には UTF-8 を使う．既存の CRLF と UTF-8 BOM を保存時に尊重する．読めない文字コードは画面へ説明する．ファイルの SHA-256 を revision として返し，保存時の競合を HTTP 409 で通知する．
- HTML / CSS / JS と UI のライブラリは実行ファイルに同梱し，認証なしで配信する．ユーザーファイルやプロジェクトの情報は API の認証後に扱う．

ブラウザタブを識別する `X-Editor-Tab`，選んだフォルダーの `X-Editor-Workspace` と改名後も共通の `X-Editor-Project-ID` で，タブごとの操作先を指定する．ホームのタブは `X-Editor-Home: 1` を付ける．このタブの状態取得ではフォルダーのファイル一覧やコンパイル結果を読み込まない．

## API

### GET /api/state

```json
{"version":"0.1.4","executablePath":"C:\\Users\\user\\AppData\\Local\\Programs\\LocalTeXEditor\\local-tex-web-editor.exe","platform":"windows","shortcutsSupported":true,"texBin":"C:\\texlive\\2025\\bin\\windows","latexmk":"...","synctex":"...","synctexInstallCommands":[],"project":null,"recentProjects":[],"build":null}
```

`executablePath` は動いている実行ファイルの絶対パス．配置済みのアプリやショートカットの更新が失敗した場合は，`installationError` も返す．画面にはアプリのバージョンとパス，更新に失敗した際の案内を表示する．

synctex は利用できる実行ファイルのパス．見つからない場合は空文字列と synctexError の説明を返す．Windows で TeX Live の管理ツールと年版が確認できた場合は，設定画面に表示する PowerShell のコマンドを synctexInstallCommands へ入れる．

`texPackages` は `bin`，`manager`，`year`，`repository`，`shell`，`commandPrefix` と `programs` を返す．`programs` の各要素は `name`，`path`，`available`，`packages` を持つ．設定済みの TeX Live に `latexmk`，`synctex`，各エンジン，文献処理用のプログラムがあるかをファイルから確認する．`shell` は Windows で `powershell`，macOS で `posix` となる．

`commandPrefix` はその TeX Live の `tlmgr` をシェルに合わせて引用した文字列で，管理ツールが見つかった場合に返す．旧年度は該当する `tlnet-final` の取得先を付け，年度が不明の場合は既存の取得先の設定を使う．UI は入力されたパッケージ名や不足ファイル名を確認し，`install` / `search` のコマンドを表示する．利用者が端末へコピーして実行する．

project は開いている場合に次の形式で返す．

```json
{"root":"絶対パス","main":"main.tex","mode":"project","files":[{"path":"main.tex","size":123,"kind":"text"},{"path":"figures/chart.png","size":456,"kind":"image"}],"directories":["figures","figures/empty"]}
```

mode の標準は `document`．選択肢は `document`，`project`，`pdflatex`，`uplatex`，`xelatex`，`lualatex`．project では既存の latexmkrc をそのまま読み，出力形式を上書きしない．`document` は対象文書からプロジェクトルートまでで最も近い latexmkrc のフォルダーを作業ディレクトリにする．

files は通常のファイルを一覧にし，path は `/` を使うルートからの相対パス，size は byte 数とする．kind は `text`，`image`，`pdf`，`binary`．UI は `text` を編集・草稿・TeX の補完の読込対象にする．`image` / `pdf` はプレビュー，`binary` は名前・サイズと未対応の種類である旨を表示する．

directories はルートからの相対パスの配列で，空のフォルダーも含む．ルート自体は含めない．`.git`，`.local-tex-editor`，`node_modules` 等の作業用フォルダーと，symlink / junction を経由した項目は一覧から除く．Windows の OneDrive cloud placeholder は，cloud tag と通常ファイル / フォルダーの属性を確認して扱う．ファイルの読込時には Windows が必要な内容を取得する．

### POST /api/project/open

入力 `{ "path": "絶対パス" }`．state と同じ形式を返す．コンパイル中は 409．

### GET /api/project/bibliographies

The repeatable `source` parameter names a TeX manuscript inside the open project. The response lists external BibTeX databases referenced by literal bibliography declarations in that manuscript or its included TeX files. Each item contains a project-relative path and text for the citation index. Pass the returned `revision` to check for changes without transferring the same text twice. These databases are read-only in the editor.

### GET /api/project/opened?path=...

After an interrupted open, returns the project's state if this tab selected that folder. Send the same tab ID as the original request. A response without a project means the open was not confirmed. This request does not change the workspace or scan a new folder.

### POST /api/project/rename

`path` で指定した登録済みプロジェクトのフォルダーを，同じ親フォルダー内で `name` に改名する．編集履歴，草稿，組版済み PDF は改名後も利用できる．

### POST /api/entry/links

`path` と `newPath` に対して，参照元のファイル，行番号，移動前後のパス，確認した版を識別する `token` を返す．`PATCH /api/entry` で `linkToken` と `linkFiles` を渡すと，選んだファイルの参照を更新する．確認中に対象が変わった場合は HTTP 409 を返す．

### POST /api/project/manuscript-zip

`main` にメイン原稿を指定する．`additional` は手動で追加するファイルの相対パス，`stripComments` と `includeLocalTeX` は ZIP に含めるコピーの設定である．最初の要求でファイル一覧と `token` を取得する．同じ設定と `token` を渡すと ZIP を返す．`verify` を有効にすると，展開先でのコンパイルと入力ファイルの確認を行う．

### POST /api/project/pick

Windows または macOS のフォルダー選択ダイアログを開く．成功時 `{ "path": "絶対パス" }`，取消時 `{ "path": "" }`．UI はパスの入力でも開ける．

### PUT /api/settings

ホームから既存環境を選ぶ場合は `{"texDirectory":"..."}` を送る．TeX Live のインストール先，bin フォルダー，または OS 別の実行ファイルのフォルダーを指定できる．TeX を確認できない場合はエラーを返し，現在の設定を引き続き使う．


入力 `{ "texBin": "絶対パスまたは空", "main": "main.tex", "mode": "project" }`．state を返す．texBin は TeX の実行ファイルがあるフォルダー．main / mode は開いた project 用．未指定の値は変更しない．

main は，コンパイルのリクエストに文書の指定がない場合に使う既定の文書．main の変更は，表示中の PDF とその更新状態を変更しない．mode / texBin が変わった場合は，build の `sourceChanged` と，成功済みの PDF がある場合の `pdfSourceChanged` を true にする．同じ設定の再送と空の入力では，これらのフラグを現在の値のままにする．文字サイズ等の UI 設定は `/api/storage` へ保存する．

### GET /api/file?path=相対パス

`{"path":"main.tex","content":"...","revision":"sha256","lineEnding":"lf"}`．読み書きはテキストの拡張子を許可リストで限定する．

### PUT /api/file

入力 `{ "path":"main.tex", "content":"...", "revision":"読込時のsha256" }`．保存後に GET と同じ形式を返す．新規作成は revision を空文字列にし，既存なら 409．成功するまで UI の未保存状態を解除しない．同じフォルダーの一時ファイルへ書き込んで置き換える．

### GET /api/asset?path=相対パス

プロジェクト内の画像または PDF を返す．`X-Local-Token` と `X-Project-Root` は他のプロジェクト用 API と共通．HEAD と HTTP Range にも対応する．128 MiB までのファイルをストリームで配信し，上限を超えた場合は 413．

対応する拡張子は PNG / APNG，JPEG，GIF，WebP，BMP，SVG，ICO，AVIF，PDF．拡張子に対応する MIME type を明示し，先頭データも確認する．SVG は SVG namespace のルート要素を持つ XML を受け付ける．未対応の種類，HTML，形式と拡張子が合わないデータは 415．テキスト用の `/api/file` では画像や PDF の読み書きを受け付けない．

SVG を含む画像は認証付き fetch で読み込んだ Blob を `<img>` へ渡し，PDF は PDF.js へ渡す．[SVG 2 の image としての処理](https://www.w3.org/TR/SVG/latest/conform.html)では，script，操作，外部ファイルの参照が無効になる．API の応答にも `Content-Security-Policy: sandbox; default-src 'none'; ...` と `X-Content-Type-Options: nosniff` を付ける．

応答は `Cache-Control: no-store` とし，ファイルが同じ秒内に更新された場合も現在の bytes を返す．`Last-Modified` による 304 応答は行わない．パスの移動，プロジェクト外，symlink / junction 経由，通常ファイル以外の項目は拒否する．

### POST /api/build

入力は `{ "main":"notes/paper.tex" }`．main は省略可能で，`{}` または body がない場合には，プロジェクトに設定された既定のメイン文書を使う．指定された文書は，プロジェクト内にある通常の `.tex` ファイルとして確認する．その指定は今回のコンパイルに使い，既定のメイン文書の設定は書き換えない．

確認した文書とコンパイラーの設定をコンパイル開始時に記録し，latexmk の実行中はその記録を使う．即座に HTTP 202 と build を返し，同時実行は 409．ファイル変更はコンパイル前に UI から保存する．

プロジェクト直下の `main.tex` は，従来の `.local-tex-editor/build` を出力先にする．ほかの文書は，相対パスの SHA-256 から作った `.local-tex-editor/build/doc-<hash>` を使う．同じ basename の文書や同じ job name の文書にも，各文書の中間ファイルと PDF が対応する．再コンパイルでは，同じ文書の中間ファイルを使う．

### GET /api/build

```json
{"id":"...","main":"notes/paper.tex","status":"running","command":"...","log":"標準出力と標準エラー","exitCode":null,"error":"","startedAt":"ISO8601","finishedAt":"","pdfReady":false,"pdfBuildId":"","pdfMain":"","pdfSourceChanged":false,"pdfMarkdownInputs":null,"synctexReady":false,"elapsedMs":0,"sourceChanged":false,"restored":false}
```

build がまだない場合は `null`．status は `running`，`success`，`failed`，`cancelled`．main は今回のコンパイルの対象．ログは上限を設けるが，エラーの理由と終了コードは必ず返す．最後に成功した PDF がある場合は失敗後も pdfReady=true とし，UI に最新のコンパイルが失敗した旨を表示する．PDF の版は pdfBuildId，その PDF を作った文書は pdfMain で識別する．別の文書のコンパイルが実行中，失敗，停止となった場合も，最後に成功した PDF と対応する文書を返す．

コンパイル開始後にアプリから保存が行われた場合は，`sourceChanged: true` を返す．表示中の PDF の作成後にアプリから保存が行われた場合は，`pdfSourceChanged: true` を返す．PDF の更新案内には `pdfSourceChanged` を使う．別の文書のコンパイルを開始しても，表示中の PDF の更新状態は変わらず，新しい PDF の作成に成功するとその PDF の状態になる．

`pdfMarkdownInputs` は表示中の PDF が参照した `.md` / `.markdown` の相対パスを配列で返す．例えば `["notes/methods.md"]` は，その Markdown の編集と保存が PDF の変更通知の対象になることを表す．`[]` は Markdown の入力がない場合，`null` は入力の記録を取得できなかった場合で，後者では従来通り Markdown の保存も変更として扱う．成功したコンパイルの `.fls` と `.fdb_latexmk` から入力を調べ，配列に含まれない Markdown の編集と保存では PDF を変更扱いにしない．この情報も PDF のキャッシュへ保存する．

`synctexReady` は `pdfBuildId` の PDF に対応する SyncTeX データがある場合に true．プロジェクトを開いた際に前回の PDF を読み込んだ場合は `restored: true`．その時点の原稿と保存された SHA-256 を比べ，変更があれば `sourceChanged: true` と `pdfSourceChanged: true` にする．

### POST /api/build/stop

現在のプロセスとその子を停止し，build を返す．

### GET /api/pdf

最後に成功した PDF のコピーを配信する．認証が必要．HTTP Range をサポートする．`?build=pdfBuildId` を指定すると，その版の同じ PDF を配信する．削除済みの版は HTTP 410 を返す．ファイルをコンパイル中に読む競合を避けるため，成功した PDF をアプリのキャッシュへコピーする．キャッシュはプロジェクトごとに現行版と直前の版までとする．

PDF，対応する SyncTeX データ，実際にコンパイルした文書，原稿のハッシュと版の情報を設定フォルダーへ保存する．次の起動でも，同じプロジェクトと mode に対応する，最後に成功した PDF を再コンパイルせずに表示できる．その文書が現在の既定のメイン文書と異なる場合も読み込む．キャッシュの不備がある場合もプロジェクトを開ける．

### POST /api/synctex/forward

入力 `{ "buildId":"表示中の PDF の版", "path":"章/原稿.tex", "line":42, "column":1 }`．path はプロジェクトからの相対パス．line / column は 1 始まりで，列が不明の場合は column を 0 とする．

```json
{"buildId":"...","locations":[{"page":2,"x":72,"y":204,"width":430,"height":12}],"sourceChanged":false}
```

page は 1 始まり．x / y は該当箇所を囲むボックスの左上で，ページの左上を原点とする．座標と width / height の単位は PDF point (72 point = 1 inch)．該当箇所がなければ HTTP 200 と `locations: []` を返す．コンパイルに使った原稿と現在の保存済み原稿が異なる場合は `sourceChanged: true` とし，その PDF を作った時点の行に基づく位置を返す．UI 内の未保存の編集については UI でも確認する．

空の結果には `reason` を添える．原稿が Input の一覧にない場合は `source-not-recorded`，CLI が該当箇所を返さなかった場合は `no-location` とする．

### POST /api/synctex/inverse

入力 `{ "buildId":"表示中の PDF の版", "page":2, "x":95, "y":210 }`．PDF 上でダブルクリックした座標を forward と同じ単位・原点で送る．

```json
{"buildId":"...","path":"章/原稿.tex","line":42,"column":0,"sourceChanged":false}
```

path は `/` を使うプロジェクト内の相対パス．line は 1 始まり．column は 1 始まりで，不明の場合は 0．プロジェクト内の原稿に対応する位置がなければ HTTP 404．プロジェクト外の TeX パッケージのファイル等は返さない．

両方の API は共通の token / Origin / プロジェクトの確認を受ける．削除済みの版は 410，SyncTeX データが未生成の場合は 404，synctex 実行ファイルが見つからない場合は 503，実行の失敗は 502，6 秒を超えた場合は 504．失敗時は `{ "error":"説明" }` を返し，CLI の実行に失敗した理由をコンパイルのログにも記す．

CLI は PDF を生成した TeX Live の bin にある `synctex` を，シェルを介さず実行する．Windows の文字コードによるファイル名の変化を防ぐため，キャッシュにコピーする際に SyncTeX の Input 名を ASCII の名前にし，アプリ内で元の相対パスへ対応付ける．エンジンが Input 名を Windows の文字コードに変換している場合は，原稿の名前にも同じ変換を適用して照合する．recorder (`.fls`) が記録した原稿を使って候補を絞り，同じ表現になる名前が複数残る場合はその Input への移動を行わない．Input の番号，行，ページと座標は元のデータを使う．PDF と SyncTeX のファイルには同じ版の名前を付け，次のコンパイルで元のファイルが書き換わっても，表示中の PDF のデータを使って照合する．

CLI の形式と座標は TeX Live の [synctex_main.c](https://github.com/TeX-Live/texlive-source/blob/trunk/texk/web2c/synctexdir/synctex_main.c) の `synctex help view` / `synctex help edit` と出力処理に基づく．forward のボックスは CLI の h / v / W / H から x = h，y = v - H，width = W，height = H とする (負の寸法は向きに合わせて左上と正の幅へ直す)．Input 名を置き換えた際の byte 数は [synctex.c](https://github.com/TeX-Live/texlive-source/blob/trunk/texk/web2c/synctexdir/synctex.c) の `synctex_record_anchor` に従って更新する．

[texmfmp.c](https://github.com/TeX-Live/texlive-source/blob/trunk/texk/web2c/lib/texmfmp.c) の `generic_synctex_get_current_name` は相対名へ working directory を前置するため，Input に `..././原稿.tex` が記録される．Windows では working directory が 8.3 形式になる場合もあるため，`GetShortPathNameW` で取得したプロジェクトのパスも照合の候補に加える．照合では文字コードを復元した後に `/./` 等を整理する．CP932 の後半 byte にある `0x5c` をパスの区切りとして扱わない．

### GET /api/session

編集タブごとに認証付きの `fetch` で開く．応答は `text/event-stream` とし，開始時と 15 秒ごとにコメントを送る．タブが閉じると HTTP の接続が切れ，最後の接続から 5 秒経過した時点でコンパイルとアプリを終了する．その間にページの再読み込み等で接続が戻ると，終了の予定を取り消す．

`beforeunload` の確認を取り消した場合や，タブが背景へ移った場合は接続を続ける．`pagehide` で接続を閉じ，`pageshow` で再開する．接続の一時的なエラーでも再接続を試みる．通常の `--no-browser` で起動し，一度もこの API を利用していないプロセスには，自動終了の期限を設けない．

通常の GUI 起動と旧版からの移行では，初回の編集画面の接続を 30 秒待つ．画面が開かれる前にタブを閉じた場合も，その期限でアプリが終了する．一度接続した後は，最後のタブの切断から 5 秒という上記の動作へ進む．

### POST /api/shutdown

コンパイルを停止し，`{"ok":true}` を返してサーバーを終了する．UI は未保存の編集がある場合に確認し，保存または草稿の記録を済ませてから呼ぶ．成功後に `window.close()` を呼び，ブラウザがタブを残した場合は終了画面へ切り替える．

### POST /api/initial-setup/dismiss

初回の案内を閉じ，次回起動時に自動で開かないよう設定を保存する．TeX の追加はホームに，ショートカットの操作は「設定」に残る．

### POST /api/shortcuts

Windows の起動用ショートカットを扱う．入力は `{ "destination": "desktop" }` などで，操作は次の 5 種類である．

- `remove-desktop` はデスクトップのこのアプリへのリンクを確認して削除する．
- `unpin-start` は Windows にスタートへのピン留めの解除を要求する．
- `desktop` はデスクトップにショートカットを作成する．Store 版では Windows に登録されたアプリを起動する．ZIP 版ではユーザーの LocalAppData にある `Programs\\LocalTeXEditor\\local-tex-web-editor.exe` を起動する．
- `start-menu` は ZIP 版をスタートメニューのアプリ一覧に追加する．Store 版はインストール時に登録される．
- `pin-start` はユーザーの操作を受けて Windows にピン留めを要求する．Shell がこの操作を提供しない場合は，対象を選択したエクスプローラーを開く．

作成操作は `executable`，`shortcut`，`message` を返す．パッケージの起動先を表すファイルパスがない場合は `executable` が，ファイル作成を伴わない場合は `shortcut` が空になる．

ZIP 版の配置先とショートカット名はアプリ側で決める．実行ファイルと専用アイコンのハッシュを照合し，同名の別ファイルがある場合はそのファイルを保護する．初回画面を閉じると選択された操作を実行する．


### GET /api/storage?key=文字列

UI の設定や草稿を `{ "value":..., "serialized":"JSON の文字列", "revision":"sha256" }` として読み込む．`revision` は `serialized` の UTF-8 bytes の SHA-256．未登録の場合は `{ "value":null, "serialized":"", "revision":"" }`．キーはパスとして扱わず，SHA-256 をファイル名にして設定フォルダーの `ui-state` に保存する．アプリの次回起動で localhost のポートが変わっても，同じキーから読み込める．

### PUT /api/storage

入力 `{ "key":"文字列", "value":..., "baseRevision":"読込時の revision" }`．`baseRevision` を指定した場合，現在の値と一致するときに書き込む．古い revision には HTTP 409 と現在の値を返す．成功時の形式は GET と同じ．JSON の上限は 16 MiB．同じフォルダーの一時ファイルに書き込み，完成した内容で置き換える．token，Origin，Host の確認は他の API と共通．`X-Project-Root` は参照しないため，プロジェクトを切り替えた直後も元のプロジェクトのキーへ草稿を保存できる．

### PATCH /api/storage

タブを閉じる際の小さな変更は，`fetch` の `keepalive` を使って送信する．長い原稿の全文がブラウザの送信サイズを超える場合にも，変更した部分だけを送れる．

```json
{"key":"drafts:...","patches":[{"baseRevision":"sha256","prefixBytes":100,"suffixBytes":200,"insert":"変更後の文字列"}]}
```

`prefixBytes` と `suffixBytes` は，保存済みの `serialized` の先頭と末尾から引き続き使う UTF-8 bytes の数．その間へ `insert` を入れて JSON を復元する．複数の箇所を更新する場合は，候補の `edits` 配列へ `{ "prefixBytes":..., "suffixBytes":..., "insert":"..." }` を入れる．各範囲は同じ元の文字列を参照する．本文，更新日時，選択位置の変更をそれぞれ送れるため，離れた箇所が変わっても原稿全体の送信を必要としない．原稿の改行や日本語を含む文字列にも使える．UTF-8 の文字の途中を指定した場合，範囲が重なる場合，不正な JSON になる変更は HTTP 400．

`patches` には最大 2 個の候補を送れる．通常の PUT の応答をまだ受け取っていない場合に，最後に確認した revision と送信中の値に対応する revision を指定する．サーバーは現在の revision に一致する候補を使う．一致する候補がなければ HTTP 409 と現在の値を返す．後から到着した古い PUT も `baseRevision` の照合によって HTTP 409 となる．

UI は草稿の書込みにこの照合を使う．別のタブの草稿と競合した場合は自動の再送を止め，利用者の「再保存」で再開する．編集位置と表示設定は通常の PUT で最後の値を保存し，閉じる直前も送信量の範囲内で全文を送る．

### DELETE /api/storage?key=文字列

指定したキーの値を削除し，`{ "ok":true }` を返す．保存済みの原稿ファイルには変更を加えない．

## CLI と起動時の動作

- `--project PATH`，`--tex-bin PATH`，`--listen 127.0.0.1:0`，`--no-browser`，`--ready-file PATH`，`--config-dir PATH`．
- ready-file へ `{ "url": "http://127.0.0.1:port/", "token": "...", "pid": 123 }` を書く．同じ JSON を標準出力にも出す．
- 設定は OS のユーザー用設定フォルダーへ保存する．--config-dir はテスト用にも利用する．
- 同じ設定フォルダーで同じバージョンが起動済みの場合，通常の起動は既存の画面を開く．異なるバージョンが動いている場合は，それぞれの版を示す画面を開き，旧版の終了後に新しいプロセスがアプリのロックを取得する．コンパイルにはプロジェクトごとのロックを使い，異なる設定フォルダーからの同時起動でも生成物の競合を防ぐ．
- `--no-browser` と `--ready-file` を同時に指定した場合は，異なるバージョンが起動中でも，移行画面をブラウザで開かずに準備する．この段階の ready-file には `phase: "update"` を加える．通常の編集サーバーを起動すると，同じファイルをその接続情報で更新する．
- 起動時に main.tex を優先して候補を選ぶが，UI から選択を変更できる．
- Compile は `document` モードでは原稿に近い latexmkrc のフォルダー，その他のモードではプロジェクトのルートで latexmk を実行する．既存の latexmkrc / .latexmkrc と jobname の設定を使い，出力先は `POST /api/build` に記した文書ごとのフォルダーを `-outdir` で指定する．main に対応する fls / fdb_latexmk と生成された PDF から出力を特定し，latexmk の終了コードを確認する．
- 実行の失敗，終了コード，PDF の探索結果を `build.error` または `build.log` に記録する．
- HTTP サーバーには Go 標準ライブラリの `net/http` を使う．

## ファイル構成

- `internal/app`: アプリの状態，ファイル，設定，コンパイル，API．
- `internal/messages`: API と OS の操作から返す説明の言語対応．
- `internal/platform`: OS ごとのフォルダー選択，ファイルの操作，プロセスの実行．
- `web/src`: CodeMirror，PDF.js，Markdown のプレビュー，日英の UI．
- `tests` と `.github/workflows`: Windows / macOS での TeX，ブラウザ，配布物の確認．
- `cmd/local-tex-editor`: 起動，更新，UI の配信．
- `scripts`: UI のビルドと OS ごとの配布ファイルの作成．

The authenticated `GET /api/instance` endpoint returns the running application version without scanning the project. `GET /api/state?refresh=1` requests a fresh directory listing even when a recent scan of a large project is cached.

A browser can pass its `clientId` to `GET /api/instance` to count other connected editors. Posting that ID to `/api/shutdown` returns `{"ok":false,"otherEditors":n}` if other tabs are connected. Set `allTabs: true` after the user explicitly chooses to quit for everyone.

## プロジェクトのテンプレート

- `GET /api/templates` は標準テンプレート，投稿先の書式，利用者が登録したテンプレートの一覧を返す．投稿先の配布物の取得は一覧表示には不要である．
- `POST /api/templates/create-project` は `id`，`parent`，`name` を受け取り，作成したフォルダーとメイン原稿を返す．`id` に `empty` を指定すると，指定した親フォルダーに空のプロジェクトを作成する．投稿先の書式は初回使用時にサーバー側で公式配布元から取得し，内容を確認してキャッシュする．
- `POST /api/templates/from-zip?filename=…` は ZIP または tar.gz のバイト列を受け取り，対象ファイルとメイン原稿の候補を返す．展開済みの配布物には `folder` を指定する．同じ配布物とともに `register=1`，`name`，`main` を指定すると登録する．
- `PUT /api/templates/preview?id=…` にユーザーのテンプレートの見本画像 (JPEG，256 KiB 以内) を送る．`GET` で登録済みの見本を取得する．

`GET /api/tex/packages/lookup?file=algorithmic.sty` は選択中の TeX Live でファイルを提供するパッケージの候補，追加先とその revision を返す．`local=1` ではインストール済みと手元にあるリポジトリのデータベースのみを読む．
