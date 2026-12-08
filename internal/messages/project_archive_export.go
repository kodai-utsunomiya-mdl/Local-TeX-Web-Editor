package messages

func init() {
	for key, value := range map[string]string{
		"参照した文献データベースの合計が 64 MiB を超えています．":           "The referenced bibliography databases exceed 64 MiB in total.",
		"メインの TeX 原稿を選んでください．":                       "Choose the main TeX manuscript.",
		"追加するファイルをプロジェクト内から選んでください．":                 "Choose additional files from within the open project.",
		"ZIP 内で同じ名前になります: %s":                        "Two files would have the same name in the ZIP: %s",
		"原稿の ZIP のファイル数または容量が上限を超えています．":             "The archive exceeds 10,000 files or 512 MiB. Review the list of inputs.",
		"TeX パッケージのファイルが大きすぎます．":                     "A TeX package file exceeds 64 MiB.",
		"ZIP 内で同じファイル名になります: %s":                     "A package file would overwrite another file in the ZIP: %s",
		"原稿の ZIP が 512 MiB を超えています．":                 "The archive exceeds 512 MiB. Review the files to include.",
		"ZIP の検証コンパイルに失敗しました: %s":                    "The extracted manuscript failed to compile. Compiler output: %s",
		"ZIP の検証に必要な .fls を確認できません．":                 "The compiler did not produce the .fls input record needed to verify this ZIP.",
		"ZIP の外にある入力を使用しました．コピーに含めて参照を変更してください: %s":  "The compiler read files outside the ZIP. Include them in the ZIP and update the paths: %s",
		"ZIP に含める項目が多すぎます．原稿を含むフォルダーを直接選んでください．":     "There are too many entries to archive. Open the folder containing the manuscript directly.",
		"ZIP に含めるファイル名を確認してください: %s":                 "Review this file name before exporting the project ZIP: %s",
		"ZIP に含める名前が大文字小文字の違いで重複しています: %s / %s":      "These names differ only in letter case and cannot be exported together: %s / %s",
		"ZIP に含める 1 ファイルは 128 MiB 以内にしてください: %s":     "Each file in the ZIP must be 128 MiB or smaller: %s",
		"ZIP に含めるファイルは合計 512 MiB，10,000 件以内にしてください．": "The project ZIP can include up to 10,000 files totalling 512 MiB.",
		"ZIP に含めるファイルとフォルダーは合計 20,000 件以内にしてください．":   "The project ZIP can include up to 20,000 files and folders in total.",
		"作成する ZIP は 512 MiB 以内にしてください．":              "The resulting ZIP must be 512 MiB or smaller.",
		"ZIP にするプロジェクトを開いてから，もう一度操作してください．":          "Open the project to export, then try again.",
		"ZIP の保存先には .zip ファイル名を指定してください．":            "Choose a file name ending in .zip for the exported project.",
		"プロジェクトの ZIP を保存できません: %w":                   "Could not save the project ZIP: %w",
	} {
		english[key] = value
	}
}
