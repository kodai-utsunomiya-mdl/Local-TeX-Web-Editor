# Microsoft Store listing

Listing text and review instructions for the Windows x64 MSIX edition of Local TeX Web Editor. English is the first listing language; Japanese is the second.

## Submission details

| Field | Value |
| --- | --- |
| Product name | Local TeX Web Editor |
| Store ID | `9P6QF32N19HG` |
| Published Store page | https://apps.microsoft.com/detail/9P6QF32N19HG |
| Price | Free |
| Suggested category | Productivity |
| Device family | Windows desktop |
| Architecture | x64 |
| Minimum Windows version | Windows 10 version 2004 (build 19041), or Windows 11 |
| Listing languages | English (United States), Japanese |
| Website | https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/ |
| Japanese website | https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/ja/ |
| Support | https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/issues |
| Privacy policy | https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/privacy/ |
| Japanese privacy policy | https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/ja/privacy/ |
| Source code | https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor |
| License | MIT |
| Copyright | Copyright (c) 2026 Local TeX Web Editor contributors |

The published product uses the publisher name and package identity configured in `packaging/windows/store-identity.json`. The manifest's identity and publisher values must match the product's identity page in Partner Center. [Microsoft's preparation guide](https://learn.microsoft.com/en-us/windows/apps/publish/store-readiness-checklist)

The three public identity fields in `packaging/windows/store-identity.json` are `identityName`, `publisher` and `publisherDisplayName`. The build also accepts `MSIX_IDENTITY_NAME`, `MSIX_PUBLISHER` and `MSIX_PUBLISHER_DISPLAY_NAME` as overrides. These are product identity fields; account passwords and identity-verification documents are not part of this file.

### Initial registration and submission

1. Start at [storedeveloper.microsoft.com](https://storedeveloper.microsoft.com/), choose **Get started for free**, then **Individual developer** for the personal project account.
2. The account owner signs in with a Microsoft account and completes the requested identity verification using a government-issued ID and a selfie.
3. In Partner Center, reserve the product name and create an MSIX submission. Select Free pricing, the intended markets, and the Windows desktop device family.
4. Upload the MSIX package, complete the age-rating questionnaire, and add the English and Japanese listings below. Enter the public privacy-policy URL and support URL.
5. Add the reviewer notes and the explanation for the restricted capability used by the package, then submit the completed entry for review.

Microsoft documents the free registration flow at [Free developer registration for individual developers](https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer). Begin at the Store developer website; the article notes that other registration entry points can show the older flow. If a payment screen appears, return to that free entry point.

For MSIX submissions, Microsoft provides Store signing after review. This route does not require purchasing signing services. See [App package requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/package-version-numbering) and [MSIX submission steps](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/create-app-submission).

## English listing

### Short description

```text
Edit documents and code on your PC. Compile LaTeX papers without a time limit and proofread the PDF beside your source. Free, with no account required.
```

### Description

```text
Open a local folder in your usual browser to work on manuscripts, bibliographies, notes or source code. Write a paper or report, compile it, and read the PDF beside the manuscript. Your source, figures and bibliography stay in your own folders.

When proofreading, double-click a passage in the PDF to edit the corresponding line. Hover over a citation or equation number to check the reference without losing your place. If compilation stops, read the suggested fix and follow the line number back to the source.

Continue an existing project with TeX Live, or install TeX from the app and create your first PDF from a template. English and Japanese templates are included. Compilation runs on your computer, so long papers can finish without an app-imposed time limit.

For notes and documentation, edit Markdown with headings, tables and equations shown as you write. Export a manuscript with its figures and bibliography as a ZIP and check that the extracted copy compiles. You can also open projects exported from Overleaf. All features are free and no account is required.
```

### Product features

Enter each line as one feature, without adding a bullet character to the Store field.

```text
Search across chapters and replace just the matches you select
Find every use of a citation key or label and review changes before renaming it
Edit two source files side by side and open another project in its own browser tab
Compare revisions and restore selected passages from edit history
Insert images or paste a table copied from a spreadsheet
Review and update links in selected documents when moving a file or folder
```

### Search terms

```text
LaTeX
TeX editor
Markdown editor
SyncTeX
PDF preview
scientific writing
local editor
```

### Additional requirements

```text
Tested with current releases of Google Chrome and Microsoft Edge
TeX installed through the app, or an existing TeX Live with latexmk and SyncTeX
Internet access for TeX setup and additional package downloads
About 2 GB free for initial TeX setup; extra packages may need more space
```

### What's new

```text
Version 0.1.30

• Create an empty project from Home. Compare templates with the arrow keys or import a template from a conference, journal or university. New projects no longer display a previous project’s PDF.
• Find and replace text in visual Markdown mode. Resize images, change table headers, move rows or columns and color selected cells.
• Updated the ICML 2027 template and added fonts and packages to the TeX installer.
• The editor now retries interrupted file checks and shows extra blank lines in visual Markdown mode.
```

## 日本語の掲載内容

### 短い説明

```text
PC 上の文書やコードを編集する無料のエディタです。LaTeX の原稿と PDF を並べて推敲でき、長い論文も手元で時間制限なく組版できます。
```

### 説明

```text
普段のブラウザで手元のフォルダーを開き、原稿、参考文献、ノートやプログラムを編集できます。論文やレポートを書いてコンパイルすると、原稿の隣に PDF が表示されます。日本語の文書にも対応しています。原稿や図は自分の PC に保存され、アカウント登録は不要です。

長い論文を推敲するときは、PDF の直したい箇所をダブルクリックすると原稿の該当行に戻れます。文中の引用や式番号にカーソルを合わせれば、読んでいるページのまま文献や式を確認できます。コンパイルでエラーが出たときは、対処の案内を読み、行番号から原稿を開いて修正できます。

既存の TeX Live を使って、これまでの原稿の続きを書けます。初めて LaTeX を使う方は、アプリから TeX を導入し、日本語のテンプレートで最初の PDF を作れます。組版は自分の PC で実行するため、長い原稿にもアプリによるコンパイル時間の上限はありません。

Markdown では、見出しや表、数式の仕上がりを見ながらノートを編集できます。メイン原稿と関連する図・参考文献を ZIP にまとめ、展開したコピーが組版できることも確認できます。Overleaf から書き出したプロジェクトも ZIP のまま読み込めます。すべての機能を無料で使えます。
```

### 製品の機能

各行を 1 件の機能として入力する。Store の入力欄には箇条書きの記号を付けない。

```text
章をまたいで語句を検索し、変更箇所を選んで置換
引用キーやラベルの定義と使用箇所を確認し、まとめて改名
原稿を左右に並べて編集し、別のプロジェクトはブラウザの別タブで開く
編集履歴を見比べ、戻したい箇所を選んで復元
図を取り込み、表計算ソフトからコピーした表を挿入
ファイルの移動時に参照元のパスを確認し、選んだ原稿のリンクを更新
```

### 検索語

```text
LaTeX
TeX エディタ
Markdown
SyncTeX
PDF プレビュー
論文執筆
ローカル編集
```

### 追加の動作条件

```text
ブラウザでは、Google Chrome と Microsoft Edge の現行版で動作を確認しています。
アプリから導入する TeX、または latexmk と SyncTeX を含む既存の TeX Live
TeX の導入と追加パッケージの取得にはインターネット接続
初期導入時の空き容量は約 2 GB が目安。追加パッケージによって増加
```

### このバージョンの最新情報

```text
バージョン 0.1.30

・ホームで空のプロジェクトを作成できます。テンプレートの見本を左右の矢印キーで比較できます。同じフォルダー名を再利用したときに以前の PDF が表示される問題を修正しました。
・Markdown のビジュアル編集で、本文の検索・置換、画像の幅の調整、表の見出しの変更、行や列の移動、セルの色付けができます。
・ICML 2027 のテンプレートを更新し、TeX のインストール時に追加するフォントやパッケージを増やしました。
・ファイルの変更を確認できなかった場合は、自動で再試行します。Markdown の余分な空行をビジュアル編集でも削除できます。
```

## Images and captions

Use the 1600 × 1000 PNGs captured from the installed MSIX. The Store gallery shows the source and PDF, visual Markdown, split editors, PDF references, search, compilation guidance, revision history and TeX setup. Choose the matching language for filenames ending in `-en.png` or `-ja.png`. The remaining setup images illustrate the installation guide. `screenshot-source.json` records the origin of the captures.

| Image | English caption | 日本語の説明 |
| --- | --- | --- |
| `editor-tex-dark.png` | Proofread the typeset paper alongside the LaTeX source. | LaTeX の原稿と組版した PDF を見比べながら論文を推敲。 |
| `editor-markdown-dark.png` | Edit a Markdown note with its headings, equations and tables in view. | 見出し、数式、表の仕上がりを見ながら Markdown のノートを編集。 |
| `source-editors-en.png` | Consult source code and the manuscript in two editors beside the compiled PDF. | プログラムと原稿を二つのエディタに開き、組版した PDF を確認。 |
| `source-editors-ja.png` | Consult source code and the manuscript in two editors beside the compiled PDF. | プログラムと原稿を二つのエディタに開き、組版した PDF を確認。 |
| `pdf-reference-en.png` | Hover over a citation to read the title and authors. Open the publication link in a new tab. | PDF の引用にカーソルを合わせて題名と著者を確認。文献のリンクから論文を別のタブで開けます。 |
| `pdf-reference-ja.png` | Hover over a citation to read the title and authors. Open the publication link in a new tab. | PDF の引用にカーソルを合わせて題名と著者を確認。文献のリンクから論文を別のタブで開けます。 |
| `project-search-en.png` | Paste a multiline TeX block, compare matches across files and select the changes to apply. | 数式環境を改行のまま検索し、複数のファイルの変更前後を見て置換箇所を選択。 |
| `project-search-ja.png` | Paste a multiline TeX block, compare matches across files and select the changes to apply. | 数式環境を改行のまま検索し、複数のファイルの変更前後を見て置換箇所を選択。 |
| `compile-guidance-en.png` | Find the source line behind a TeX error and read the suggested fix and original message. | TeX のエラーが出た原稿の行を開き、対処の案内と元のメッセージを確認。 |
| `compile-guidance-ja.png` | Find the source line behind a TeX error and read the suggested fix and original message. | TeX のエラーが出た原稿の行を開き、対処の案内と元のメッセージを確認。 |
| `edit-history-en.png` | Compare a named revision with the current document and select passages to restore. | 名前を付けた過去の版と現在の本文を見比べ、戻したい変更箇所を選択。 |
| `edit-history-ja.png` | Compare a named revision with the current document and select passages to restore. | 名前を付けた過去の版と現在の本文を見比べ、戻したい変更箇所を選択。 |
| `tex-setup-plan.png` | Review the tools and packages included in TeX setup. | 導入するプログラムとパッケージを確認する。 |

For the Store app icon, export a **300 × 300 PNG** from [the existing app icon](../internal/branding/app-icon.svg). The package's manifest icons are also required by the package format and are prepared with the MSIX. A separate Store icon gives the listing a consistent image.

Desktop listings accept up to 10 screenshots, each as PNG up to 50 MB. At least one screenshot is required. Captions can contain up to 200 characters. Use images of the submitted app's interface. [Microsoft's image specifications](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/screenshots-and-images)

The first two views show the manuscript and Markdown editors. The following views show the actual editor state during a task. The TeX setup plan appears once at the end of the gallery.

## Reviewer notes

In Partner Center, open **Supplemental info > Additional Testing Information** (補足情報 > 追加のテスト情報), paste the notes into **Description**, and choose **Save description**. The app uses no account credentials, so the credentials table can stay empty.

Use these notes with the Store package after checking its launch, save and compile behavior on Windows. The build puts `main.tex` and `notes.md` from [the sample folder](../packaging/windows/review-sample/) at the root of `dist/store-listing/store-review-sample.zip`. The sample URL below already provides that project. Check the download before submitting the app, and update the published ZIP if the sample files have changed.

### English

```text
Local TeX Web Editor is a Windows desktop application with a browser interface. Launching it from the Start menu starts a server on the local loopback address and opens the editor in the default browser. The page is served by the installed app on this computer. No app login or subscription is required.

We tested the steps below in current versions of Google Chrome and Microsoft Edge. Download the sample ZIP below and extract it to a writable project folder. It contains main.tex and notes.md.

Sample project: https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/downloads/store-review-sample.zip

1. Launch Local TeX Web Editor and use Open to select that folder.
2. Open notes.md. It starts in Visual editing with the preview closed. Edit a rendered sentence and save with Ctrl+S. Switch to Source to edit the Markdown notation and use the separate preview. Show preview / Hide preview controls its visibility.
3. Open Settings, switch Language between English and Japanese, and change the theme. These changes do not alter document contents.
4. To test installation, choose Install TeX… on Home or open Settings > TeX & compilation > Install TinyTeX…. Review TinyTeX v2026.11, the packages, about 250 MB of downloads and the destination under the app's LocalState folder. Choose Download and install. Allow about 2 GB of free space and an internet connection. Follow the progress log; Close and continue editing allows editing while setup continues. On a disposable first attempt, Stop setup and confirm that it can be started again.
5. After setup succeeds, the app selects the new environment. Choose pdfLaTeX as the compilation mode for the sample. An existing TeX installation can also be selected in Settings, for example C:\texlive\2026\bin\windows.
6. Open main.tex, set the preview to Auto, and click Compile. A PDF appears on the right.
7. Double-click a sentence in the PDF to open its source line. Ctrl-click that source line to navigate back to the PDF.
8. Open notes.md, use Show preview if it is closed, and choose PDF in the preview toolbar. Editing and saving the Markdown keeps the PDF visible. Select Auto to return to the Markdown preview.
9. Save the files and close the browser tab. The local app keeps running. Launch the same app again to reopen the running editor. Use Quit at the top right to stop it.

In Settings > Manage TeX…, verify the actual folder and installed packages. Search for math, clear the search, and add a small extra package such as blindtext using Review packages to add… and Add these packages. Refresh the list, select that package, and open Remove selected packages…. Review the proposed removals and dependency information; try Cancel before confirming Remove the displayed packages. For an existing shared TeX installation, the Store edition offers Open the TeX management tool when tlshell is installed; this opens the official tool, which handles any administrator approval. Refresh the app's list after changes there.

After the compilation checks, use the disposable app-installed environment to test Remove the entire TeX environment…. Review its actual path, file count and size. The acknowledgment and exact folder name are both required. Try Cancel first, then confirm removal; the sample project's files and Markdown editing remain available. For a shared external installation, Uninstall in Windows Settings… opens the native app settings; opening that screen alone does not mark TeX as removed. The app runs with the current user's permissions.

In notes.md, also try Ctrl + wheel, a trackpad pinch or a two-finger touchscreen pinch in Visual editing. The font size is shared with Source and the other editor pane, and is saved for the next launch.

Right-click main.tex and try Download, then Save as… to choose a folder and file name in the Windows dialog. Confirm the saved text, including a small unsaved edit, and try cancelling the dialog. After compiling main.tex, use Download and Save as… on its Compiled PDFs entry and confirm that both save a PDF. Then use Copy into project… to create saved-main.pdf. Open Delete… on the compiled entry, review the TeX document and file count, and try Cancel. Open the confirmation again and choose Delete. Check that main.tex and the ordinary saved-main.pdf remain in the file list. Compile main.tex again and confirm that its result returns under Compiled PDFs.

Also try Search project with an unsaved edit and review a selected replacement; use Back after following a source or PDF link; and open the second source editor. In Editing tools, try Document history, References and citations, Insert an image, Insert a table, and Manage templates. History settings explains the storage limits and allows recording to be disabled. The Markdown toolbar in notes.md adds formatting, links, code blocks and tables; in Source mode, Sync scrolling links source and preview in both directions. Reopen the app to review the saved tabs and layout. F1 opens Help, and Settings > Appearance provides the color scheme and editor font.

In main.tex, type \b, accept \begin, type i inside the braces, and accept itemize; Tab / Shift+Tab moves between fields. In Settings, try Enable TeX completion and Show suggestions while typing; with automatic suggestions off, Ctrl+Space opens the list. Add \subsection{Details} below the sample section. Fold the section with its line-number arrow or Ctrl+Shift+[, then select Details in Outline: its source should unfold with space above it. Ctrl+Shift+] unfolds at the cursor. Use the Outline arrows to collapse and expand child headings, and also try folding a heading in notes.md. For the compiled PDF, toggle Dark PDF view, narrow the preview, and use the always-visible +/− and Download buttons, and … (PDF actions) for the zoom selector and search. Confirm that the toolbar stays on one row and the saved PDF uses its original colors.

To test v0.1.24, open two disposable projects in separate browser tabs and rename one via its name at the top left. Open a PDF reference tooltip, then expand a compilation error and click its source line. Interrupt the local app and start the same Store edition again. The original tab resumes saving edits and its editing position.

Leave the editor in a background browser tab, return, and continue editing. In Settings, selecting a language changes the dialog immediately; Cancel restores the saved language, and Save and apply settings confirms it. The label always shows Language / 言語設定. Try Close all tabs with Save, Discard and Cancel. Right-click a project entry to create a file/folder, copy a path, rename it, or delete a disposable file or folder. A folder's confirmation lists its contents. Add files from your computer opens the file picker and copies the selected files into the project after reviewing conflicts. Click the TeX logo to see Home, then Return to editing to resume unsaved text. To test project deletion, create a disposable project and review its path, file list, and drafts; the acknowledgment and exact project name are required. A .py file can be edited and saved with syntax highlighting. In notes.md, use the Insert an image, Insert a table and New Markdown page icons in the formatting toolbar. The same actions remain available in Editing tools. Then use Editing tools > Save Markdown as PDF > Print / Save as PDF. Display the compiled PDF and choose Editing tools > Convert PDF to text > Download TXT. The conversion extracts existing PDF text, with no OCR.

In notes.md, insert inline equations using each notation in the math dialog, then switch between visual and source editing. Type --- followed by Enter to add a horizontal rule, and check active toolbar buttons before typing formatted text. Check Japanese italic and strikethrough text next to punctuation. Right-click in TeX and Markdown to open insertion commands, and use Shift+right-click for the browser menu. Try sorting files by name and date, then drag entries into a manual order. Save a file and reopen the app to check the selected order. Save and apply settings should show a clearly visible notification in light and dark themes.

TeX is required for TeX compilation; Markdown editing and preview work without it. Setup and package changes begin after the user reviews and confirms them. Setup downloads the official TinyTeX archive from GitHub, verifies its SHA-256, and obtains packages from CTAN or the matching TeX Live archive. Existing installations use their configured repositories, with a matching-year archive retry for a CTAN year mismatch. Project documents are not uploaded.

The Store edition uses Windows to manage installation and app updates. Source files remain in the selected project folder. Settings, drafts, edit history, custom templates and PDF preview copies are stored in the app's local user data.

TeX setup and usage: https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/blob/main/README.md#requirements
Privacy: https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/privacy/
```

### 日本語

```text
Local TeX Web Editor は、ブラウザを画面として使う Windows のデスクトップアプリです。スタートメニューから起動すると、PC の loopback アドレスでサーバーを起動し、既定のブラウザに編集画面を開きます。このページは、同じ PC にインストールされたアプリから読み込みます。アプリのログインやサブスクリプションは不要です。

以下の手順は Google Chrome と Microsoft Edge の現行版で確認しています。下記のサンプル ZIP をダウンロードし、書き込み可能なプロジェクトフォルダーへ展開します。main.tex と notes.md が入っています。

サンプルのプロジェクト: https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/downloads/store-review-sample.zip

1. アプリを起動し、Open からそのフォルダーを選びます。
2. notes.md を開きます。初期状態は「ビジュアル編集」で、プレビューは閉じています。表示された文章を編集し、Ctrl + S で保存します。「ソース編集」へ切り替えると Markdown の記法とプレビューを使えます。「プレビューを表示 / プレビューを閉じる」で表示を変更できます。
3. Settings の Language で英語と日本語を切り替え、テーマも変更します。原稿の内容は変わりません。
4. インストールを確認するには、ホームで「TeX をインストール…」を選ぶか、「設定 → TeX と組版 → TinyTeX をインストール…」を開きます。TinyTeX v2026.11、パッケージ、約 250 MB のダウンロード、アプリの LocalState 内の導入先を確認し、「ダウンロードしてインストール」を選びます。インターネット接続と約 2 GB の空き容量が必要です。進捗とログを確認し、「閉じて編集を続ける」で導入中も編集できます。試験用の最初の操作では「セットアップを停止」も試し、再度開始できることを確認します。
5. 導入が成功すると、新しい環境が選ばれます。このサンプルのコンパイル方法には pdfLaTeX を選びます。設定で C:\texlive\2026\bin\windows などの既存の TeX を選ぶこともできます。
6. main.tex を開き、プレビューを Auto にして Compile を押します。右側に PDF が表示されます。
7. PDF の文章をダブルクリックして原稿の行へ移動し、その行を Ctrl + クリックして PDF へ移動します。
8. notes.md を開き、閉じている場合は「プレビューを表示」を押します。プレビューを PDF にすると、Markdown の編集・保存中も PDF を表示します。Auto に戻すと Markdown を表示します。
9. 原稿を保存してブラウザのタブを閉じても、アプリは動作を続けます。同じアプリを起動すると、起動中の編集画面へ戻ります。右上の終了ボタンで終了します。

「設定 → TeX を管理…」で、実際の保存先と導入済みのパッケージを確認します。math で検索した後に検索を解除し、blindtext などの小さい追加パッケージを入力して「追加する内容を確認…」「確認したパッケージを追加」へ進みます。一覧を更新してその項目を選び、「選んだパッケージを削除…」で削除予定と依存関係を確認します。キャンセルを試してから、「表示したパッケージを削除」で実行します。既存の共用 TeX では、tlshell が導入済みなら「TeX の管理ツールを開く」へ進めます。公式の管理ツールが必要な管理者承認を扱います。そこで変更した後、アプリの一覧を更新します。

コンパイルの確認が終わったら、試験用にアプリから導入した環境で「TeX の環境全体を削除…」を開きます。実際のパス、項目数、容量を確認します。チェックと正確なフォルダー名の入力が両方必要です。キャンセルを試してから削除し、サンプルの原稿と Markdown の編集が引き続き使えることを確認します。共用の外部環境では、「Windows の設定でアンインストール…」から OS のアプリ設定を開きます。この画面を開くだけで TeX が削除された扱いにはなりません。アプリは現在のユーザーの通常の権限で動作します。

notes.md の「ビジュアル編集」では Ctrl + ホイール、トラックパッドのピンチ、タッチ画面の 2 本指のピンチも試してください。文字サイズはソースと別のペインで共通になり、次回の起動にも使われます。

main.tex の右クリックから「ダウンロード」と「名前を付けて保存…」を試します。後者では Windows の画面でフォルダーと名前を選び、未保存の変更を含む本文を保存できることとキャンセルを確認します。main.tex をコンパイルした後、「コンパイルした PDF」の項目でも両方の操作で PDF を保存します。続いて「プロジェクトへコピー…」から saved-main.pdf を作ります。同じコンパイル結果で「削除…」を開き、TeX 文書とファイルの件数を確認して「キャンセル」を試します。もう一度確認画面を開いて「削除」を押し、main.tex と通常のファイルの saved-main.pdf が一覧に残ることを確認します。main.tex を再コンパイルすると、その結果が「コンパイルした PDF」に戻ります。

未保存の編集を含む Search project と選んだ箇所の置換、原稿や PDF のリンクから Back で戻る操作、二つ目のエディタを開く操作も確認できます。Editing tools には Document history、References and citations、Insert an image、Insert a table、Manage templates があります。History settings で上限を確認し、記録を停止できます。notes.md の Markdown ツールバーから装飾・リンク・コードブロック・表を挿入できます。「ソース編集」の Sync scrolling では原稿とプレビューが両方向に動きます。アプリを開き直すと、タブと配置を読み戻します。F1 ではヘルプ、Settings → Appearance では配色と原稿のフォントを確認できます。

main.tex で \b から \begin を選び、中括弧に i と入力して itemize を選びます。Tab / Shift + Tab で入力箇所を移動できます。「設定」の「TeX の入力補完を使う」と「入力中に候補を自動で表示する」を試し、自動表示をオフにした状態で Ctrl + Space から候補を開きます。サンプルのセクションの下に \subsection{Details} を追加し、行番号の横の矢印か Ctrl + Shift + [ でセクションを折りたたみます。アウトラインの Details を選び、原稿が展開され、上側に余白を付けて表示されることを確認します。Ctrl + Shift + ] でも展開できます。アウトラインの矢印で下位の見出しを開閉し、notes.md の見出しも折りたたんでください。コンパイルした PDF で「PDF を暗く表示」を切り替え、表示欄を狭くして常に表示される +/− と「ダウンロード」、「… (PDF の操作)」内の倍率の選択と検索を試します。操作欄が 1 行に収まり、保存した PDF が元の配色であることを確認します。

別のブラウザタブで作業してから編集画面へ戻り、編集を続けてください。設定で言語を選ぶと直ちに表示が切り替わり、キャンセルで元へ戻り、「設定を保存して反映」で確定します。項目名は「Language / 言語設定」です。「すべてのタブを閉じる」の保存・破棄・キャンセルも確認できます。ファイル一覧の右クリックで新規ファイル・フォルダー、パスのコピー、名前の変更を試し、不要なテスト用ファイルやフォルダーを削除してください。フォルダーの確認画面には中身の一覧が表示されます。「コンピューターからファイルを追加…」では選択画面からファイルを選び、同名の項目を確認してプロジェクトへコピーします。TeX のロゴからホームへ移り、「編集に戻る」で未保存の本文から続けられます。プロジェクト削除はテスト用のフォルダーで試し、パス、中身、草稿を確認してください。チェックと正確なプロジェクト名が必要です。.py ファイルも色付けして編集・保存できます。notes.md の書式ツールバーで「画像を挿入」「表を挿入」「新しい Markdown ページ」のアイコンを試します。同じ操作は「編集の操作」からも開けます。続いて「編集の操作 → Markdown を PDF に保存 → 印刷画面で PDF に保存」を試します。コンパイルした PDF を表示して「編集の操作 → PDF をテキストに変換 → TXT をダウンロード」を使えます。この変換は PDF の文字情報を読み取り、OCR は行いません。

notes.md の数式ダイアログでインライン数式の 3 形式を試し、直接編集とソースを切り替えます。--- の後で Enter を押して水平線を追加し、文字を入力する前に選んだ書式もボタンに表示されることを確認します。句読点に接した日本語の斜体と取り消し線を試してください。TeX と Markdown の原稿で右クリックから挿入を選び、Shift + 右クリックでブラウザのメニューを開きます。名前や日時でファイルを並べた後、ドラッグで手動の順序へ並べ替え、保存後と起動し直した後の順番を確認します。「設定を保存して反映」の後に、ライトとダークの両方で通知が読みやすいことを確認します。

TeX は原稿を PDF に組版するときに使います。導入とパッケージの変更は、ユーザーが内容を確認して開始します。GitHub から公式の TinyTeX を取得して SHA-256 を照合し、パッケージは CTAN または TeX Live の年度に合う過去の配布元から取得します。既存の環境には設定済みの取得先を使い、CTAN との年度の不一致が出た場合は同じ年度の配布元へ再試行します。原稿はアップロードしません。手動のパッケージ用コマンドも使えます。

Store 版のインストールとアプリの更新は Windows が管理します。原稿は選んだプロジェクトフォルダーに保存し、設定・草稿・編集履歴・自分のテンプレート・PDF の表示用コピーはアプリのローカルデータへ保存します。

TeX の導入と使い方: https://github.com/kodai-utsunomiya-mdl/Local-TeX-Web-Editor/blob/main/README.ja.md
プライバシー: https://kodai-utsunomiya-mdl.github.io/Local-TeX-Web-Editor/ja/privacy/
```

### Explanation for `runFullTrust`

Enter this explanation in **Submission options > Restricted capabilities**. The text fits the form's 500-character limit.

```text
Local TeX Web Editor uses runFullTrust to read and save selected project files, run latexmk, TeX and SyncTeX, and open its loopback editor in the browser. With user confirmation it downloads and verifies TinyTeX, installs it in the user's folder, and manages TeX packages and removal. It runs with normal user permissions. For shared TeX requiring administrator approval, it opens the existing official TeX tool or Windows app settings. Documents stay on the PC.
```

If the submitted manifest declares additional restricted capabilities, document the concrete feature that uses each one. Microsoft's [submission-options guide](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/manage-submission-options) explains the information reviewers need.

### Sample `main.tex`

```tex
\documentclass{article}
\title{Local TeX Web Editor sample}
\author{}
\date{}
\begin{document}
\maketitle
\section{A local document}
This document is compiled with TeX Live on this computer.
Double-click this sentence in the PDF to open its source line.
\[
  E = mc^2
\]
\end{document}
```

### Sample `notes.md`

````markdown
# Reading notes

Edit this sentence to update the preview.

- [x] Open the project
- [ ] Compile the TeX document

$$
E = mc^2
$$

| File | Purpose |
| --- | --- |
| main.tex | TeX document |
| notes.md | Notes |
````

## Field limits and remaining submission information

The description supports 10,000 characters. The short description supports 1,000, with fewer than 270 recommended for the views that shorten it. Up to 20 product features can be entered, each at most 200 characters. The first submission leaves What's new empty; later entries support 1,500 characters. See [Store listing fields](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/add-and-edit-store-listing-info).

The proposed search terms use seven entries in each language. [Store policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies) limit search terms to seven relevant terms or phrases. The same policies require a privacy policy for Win32 and Desktop Bridge apps.

Before submitting, the account owner completes the publisher profile, product-name reservation, age-rating questionnaire and market selection. The package's actual minimum Windows version, identity, supported languages and capabilities should match the submission. The website and both privacy URLs should be reachable, and the submitted MSIX should have been tested with the sample above. These steps use the free Store registration and MSIX distribution route.
