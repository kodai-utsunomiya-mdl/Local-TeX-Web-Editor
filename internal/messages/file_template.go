package messages

func init() {
	english["テンプレート内に選んだファイルがありません．"] = "The selected file is not in this template."
	english["ZIP を読み取れません。"] = "Could not read the ZIP archive."
	english["テンプレートに登録できるファイルは 200 個、合計 32 MiB、1 ファイル 8 MiB までです。"] = "A template supports 200 files, up to 32 MiB in total and 8 MiB per file."
	english["ZIP 内のファイルを読み取れません。"] = "Could not read a file in the ZIP."
	english["原稿または LaTeX のクラス・スタイルファイルを含む ZIP を選んでください。"] = "Choose a ZIP with a manuscript or a LaTeX class or style."
	english["ZIP 内のメイン原稿を選んでください。"] = "Select an entry point in the ZIP."
	english["このファイル名からメイン原稿を作成できません。"] = "A starter manuscript cannot use this class or style filename."
	english["テンプレートの容量が上限を超えています。"] = "The template exceeds the size limit."
	english["テンプレートの ZIP を読み込めません。サイズを確認してください。"] = "Could not read the template ZIP. Check the file size."
	english["見本画像は 256 KiB 以内にしてください。"] = "The thumbnail must be no larger than 256 KiB."
	english["見本画像を読み取れません。"] = "Could not read the thumbnail."
	english["見本画像がありません。"] = "No preview is available."

	english["選択したファイルの絶対パスを確認できません。"] = "Could not resolve the selected file path."
	english["フォルダーのパスを入力してください。Linux で選択画面を使うには Zenity または KDialog が必要です。"] = "Enter the folder path, or install Zenity or KDialog to use a Linux folder picker."
	english["「ダウンロード」で保存できます。Linux で保存先を選択するには Zenity または KDialog が必要です。"] = "Use Download, or install Zenity or KDialog to select a save location on Linux."
	english["配布物にあるリンクや特殊なファイルは登録できません。"] = "A template distribution cannot contain links or special files."
	english["フォルダーを選んでください。"] = "Choose a folder."
	english["公式テンプレートを取得できません。接続を確認してもう一度お試しください: %s"] = "Could not download the publisher's template. Check your connection and try again: %s"
	english["公式テンプレートの配布元が HTTP %d を返しました: %s"] = "The template publisher returned HTTP %d: %s"
	english["公式テンプレートの内容を確認できません。配布元をご確認ください: %s"] = "The downloaded template does not match this edition. Check the publisher's distribution: %s"
}
