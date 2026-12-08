package app

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/rand"
	"encoding/hex"
	"image/jpeg"
	"io"
	"io/fs"
	"net/http"
	"os"
	"path"
	"path/filepath"
	"sort"
	"strings"
)

type templateReview struct {
	Files      []string `json:"files"`
	Candidates []string `json:"candidates"`
	Suggested  string   `json:"suggested"`
	Ignored    []string `json:"ignored"`
}

type distribution struct {
	item    templateContents
	review  templateReview
	inspect bool
}

func distributionReader(inspect bool) *distribution {
	return &distribution{item: templateContents{Files: map[string][]byte{}}, review: templateReview{Files: []string{}, Ignored: []string{}}, inspect: inspect}
}
func (d *distribution) add(name string, size int64, reader io.Reader) error {
	if !templateFileAllowed(name) {
		d.review.Ignored = append(d.review.Ignored, name)
		return nil
	}
	if size < 0 || size > maxImportedAsset || int64(d.item.Bytes)+size > maxTemplateBytes || len(d.item.Files) >= maxTemplateFiles {
		return fail(413, "テンプレートに登録できるファイルは 200 個、合計 32 MiB、1 ファイル 8 MiB までです。")
	}
	limit := size
	if d.inspect {
		if strings.EqualFold(path.Ext(name), ".tex") {
			if limit > 32768 {
				limit = 32768
			}
		} else {
			limit = 0
		}
	}
	readLimit := limit
	if !d.inspect {
		readLimit++
	}
	data, err := io.ReadAll(io.LimitReader(reader, readLimit))
	if err != nil || int64(len(data)) != limit {
		return fail(400, "ZIP 内のファイルを読み取れません。")
	}
	d.item.Files[name] = data
	d.item.Bytes += int(size)
	d.review.Files = append(d.review.Files, name)
	return nil
}
func (d *distribution) finish() (templateContents, templateReview, error) {
	sort.Strings(d.review.Files)
	sort.Strings(d.review.Ignored)
	var docs, styles, md []string
	rank := 0
	for _, name := range d.review.Files {
		switch strings.ToLower(path.Ext(name)) {
		case ".tex":
			docs = append(docs, name)
			score := 1
			if strings.Contains(maskedSource(string(d.item.Files[name]), false), `\documentclass`) {
				score = 4
			}
			if strings.EqualFold(path.Base(name), "main.tex") {
				score++
			}
			if score > rank {
				rank = score
				d.review.Suggested = name
			}
		case ".cls", ".sty":
			styles = append(styles, name)
		case ".md", ".markdown":
			md = append(md, name)
		}
	}
	d.review.Candidates = docs
	if len(docs) == 0 {
		d.review.Candidates = append(styles, md...)
	}
	if len(d.review.Candidates) == 0 {
		return d.item, d.review, fail(422, "原稿または LaTeX のクラス・スタイルファイルを含む ZIP を選んでください。")
	}
	if d.review.Suggested == "" {
		d.review.Suggested = d.review.Candidates[0]
	}
	return d.item, d.review, nil
}

func readTemplateDistribution(ctx context.Context, data []byte, filename string, inspect bool) (templateContents, templateReview, error) {
	d := distributionReader(inspect)
	if len(data) >= 2 && data[0] == 0x1f && data[1] == 0x8b {
		gz, err := gzip.NewReader(bytes.NewReader(data))
		if err != nil {
			return d.item, d.review, err
		}
		defer gz.Close()
		limited := &io.LimitedReader{R: gz, N: maxTemplateBytes + (10 << 20)}
		tr := tar.NewReader(limited)
		var entries []projectArchiveImportEntry
		count := 0
		var expanded int64
		for {
			if err := ctx.Err(); err != nil {
				return d.item, d.review, err
			}
			header, err := tr.Next()
			if err == io.EOF {
				break
			}
			if err != nil {
				return d.item, d.review, err
			}
			count++
			if count > 20000 {
				return d.item, d.review, fail(413, "テンプレートの容量が上限を超えています。")
			}
			dir := header.Typeflag == tar.TypeDir
			if !dir && header.Typeflag != tar.TypeReg && header.Typeflag != tar.TypeRegA {
				return d.item, d.review, fail(400, "配布物にあるリンクや特殊なファイルは登録できません。")
			}
			raw := strings.TrimPrefix(header.Name, "./")
			if dir && (raw == "" || raw == ".") {
				continue
			}
			name, ignored, err := projectArchiveImportPath(raw, dir)
			if err != nil {
				return d.item, d.review, err
			}
			expanded += header.Size
			if len(entries) >= 20000 || expanded > maxTemplateBytes {
				return d.item, d.review, fail(413, "テンプレートの容量が上限を超えています。")
			}
			if ignored {
				continue
			}
			entries = append(entries, projectArchiveImportEntry{path: name, directory: dir})
			if !dir {
				if err = d.add(name, header.Size, tr); err != nil {
					return d.item, d.review, err
				}
			}
		}
		if limited.N == 0 {
			return d.item, d.review, fail(413, "テンプレートの容量が上限を超えています。")
		}
		if err := validateProjectArchiveImportPaths(entries); err != nil {
			return d.item, d.review, err
		}
		return d.finish()
	}
	r, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return d.item, d.review, fail(400, "ZIP を読み取れません。")
	}
	entries, err := inspectProjectArchive(r, filename, strings.TrimSuffix(filename, path.Ext(filename)))
	if err != nil {
		return d.item, d.review, err
	}
	for _, e := range entries {
		if err := ctx.Err(); err != nil {
			return d.item, d.review, err
		}
		if e.directory {
			continue
		}
		rc, err := e.file.Open()
		if err != nil {
			return d.item, d.review, err
		}
		err = d.add(e.path, int64(e.file.UncompressedSize64), rc)
		rc.Close()
		if err != nil {
			return d.item, d.review, err
		}
	}
	return d.finish()
}

func readTemplateFolder(ctx context.Context, folder string, inspect bool) (templateContents, templateReview, error) {
	d := distributionReader(inspect)
	if !filepath.IsAbs(folder) {
		return d.item, d.review, fail(400, "フォルダーの絶対パスを入力してください．")
	}
	root, err := filepath.EvalSymlinks(folder)
	if err != nil {
		return d.item, d.review, err
	}
	count := 0
	err = filepath.WalkDir(root, func(filename string, entry fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if err := ctx.Err(); err != nil {
			return err
		}
		if filename == root {
			if !entry.IsDir() {
				return fail(400, "フォルダーを選んでください。")
			}
			return nil
		}
		count++
		if count > 20000 {
			return fail(413, "テンプレートの容量が上限を超えています。")
		}
		if entry.IsDir() && excludedDirectory(entry.Name()) {
			return filepath.SkipDir
		}
		rel, err := filepath.Rel(root, filename)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		name, ignored, err := projectArchiveImportPath(rel, entry.IsDir())
		if err != nil {
			return err
		}
		if ignored {
			if entry.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		safe, info, err := entryTreePath(root, name)
		if err != nil {
			return err
		}
		if entry.IsDir() {
			return nil
		}
		if !templateFileAllowed(name) {
			d.review.Ignored = append(d.review.Ignored, name)
			return nil
		}
		file, err := os.Open(safe)
		if err != nil {
			return err
		}
		defer file.Close()
		return d.add(name, info.Size(), file)
	})
	if err != nil {
		return d.item, d.review, err
	}
	return d.finish()
}

func templateSourceSample(files map[string][]byte, main string) string {
	if main == "" {
		var names []string
		for name := range files {
			if isMarkdownSource(name) || strings.HasSuffix(strings.ToLower(name), ".tex") {
				names = append(names, name)
			}
		}
		sort.Strings(names)
		if len(names) == 0 {
			return ""
		}
		main = names[0]
	}
	var lines []string
	for _, s := range strings.Split(string(files[main]), "\n") {
		s = strings.TrimSpace(s)
		if s == "" || strings.HasPrefix(s, "%") {
			continue
		}
		runes := []rune(s)
		if len(runes) > 72 {
			s = string(runes[:72]) + "…"
		}
		lines = append(lines, s)
		if len(lines) >= 5 {
			break
		}
	}
	return strings.Join(lines, "\n")
}

func prepareImportedTemplate(item *templateContents, review templateReview, selection, name string) error {
	valid := false
	for _, p := range review.Candidates {
		if p == selection {
			valid = true
			break
		}
	}
	if !valid {
		return fail(400, "ZIP 内のメイン原稿を選んでください。")
	}
	var err error
	item.Name, err = templateName(name)
	if err != nil {
		return err
	}
	extension := strings.ToLower(path.Ext(selection))
	item.Main = selection
	item.Mode = defaultCompileMode
	if extension == ".cls" || extension == ".sty" {
		packageName := strings.TrimSuffix(path.Base(selection), path.Ext(selection))
		if strings.ContainsAny(packageName, "{}%\\#$&~^\r\n") {
			return fail(400, "このファイル名からメイン原稿を作成できません。")
		}
		head := `\documentclass{` + packageName + "}"
		if extension == ".sty" {
			head = "\\documentclass{article}\n\\usepackage{" + packageName + "}"
		}
		item.Main = path.Join(path.Dir(selection), "main.tex")
		raw := []byte(head + "\n\\begin{document}\n\\section{Introduction}\nWrite here.\n\\end{document}\n")
		if len(item.Files) >= maxTemplateFiles || item.Bytes+len(raw) > maxTemplateBytes {
			return fail(413, "テンプレートの容量が上限を超えています。")
		}
		item.Files[item.Main] = raw
		item.Bytes += len(raw)
	} else if isMarkdownSource(selection) {
		item.Main = ""
	}
	for _, ext := range []string{".pdf", ".png", ".jpg", ".jpeg", ".webp"} {
		candidate := strings.TrimSuffix(selection, path.Ext(selection)) + ext
		if _, ok := item.Files[candidate]; ok {
			item.Preview = candidate
			break
		}
	}
	if item.Preview == "" {
		for _, f := range review.Files {
			name := strings.ToLower(path.Base(f))
			if name == "preview.pdf" || name == "preview.png" || name == "thumbnail.png" || name == "cover.jpg" {
				item.Preview = f
				break
			}
		}
	}
	var id [16]byte
	if _, err = rand.Read(id[:]); err != nil {
		return err
	}
	item.ID = hex.EncodeToString(id[:])
	item.FileCount = len(item.Files)
	item.SourceSample = templateSourceSample(item.Files, item.Main)
	return nil
}

func (a *App) templateArchiveHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	limited := http.MaxBytesReader(w, r.Body, maxTemplateBytes+(2<<20))
	defer limited.Close()
	data, err := io.ReadAll(limited)
	if err != nil {
		writeError(w, fail(413, "テンプレートの ZIP を読み込めません。サイズを確認してください。"))
		return
	}
	q := r.URL.Query()
	var item templateContents
	var review templateReview
	if folder := q.Get("folder"); folder != "" {
		item, review, err = readTemplateFolder(r.Context(), folder, q.Get("register") != "1")
	} else {
		item, review, err = readTemplateDistribution(r.Context(), data, path.Base(q.Get("filename")), q.Get("register") != "1")
	}
	if err != nil {
		writeError(w, err)
		return
	}
	if q.Get("register") != "1" {
		writeJSON(w, 200, review)
		return
	}
	if err = prepareImportedTemplate(&item, review, q.Get("main"), q.Get("name")); err == nil {
		a.templateMu.Lock()
		err = a.saveTemplateLocked(item, false)
		a.templateMu.Unlock()
	}
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, 201, item.projectTemplate)
}

// Read just the selected preview member. Listing or previewing templates never
// executes the TeX, style files, or compiler configuration from a distribution.
func (a *App) templatePreviewHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet, http.MethodPut) {
		return
	}
	id := r.URL.Query().Get("id")
	if !templateIDValid(id) {
		writeError(w, fail(404, "テンプレートが見つかりません．"))
		return
	}
	var thumbnail []byte
	if r.Method == http.MethodPut {
		var err error
		thumbnail, err = io.ReadAll(http.MaxBytesReader(w, r.Body, 256<<10))
		if err != nil {
			writeError(w, fail(413, "見本画像は 256 KiB 以内にしてください。"))
			return
		}
		dims, err := jpeg.DecodeConfig(bytes.NewReader(thumbnail))
		if err != nil || dims.Width > 1024 || dims.Height > 1024 {
			writeError(w, fail(400, "見本画像を読み取れません。"))
			return
		}
	}
	a.templateMu.Lock()
	defer a.templateMu.Unlock()
	if thumbnail != nil {
		item, err := a.readTemplateLocked(id, "en")
		if err == nil {
			item.Thumbnail = thumbnail
			item.Preview = "@preview"
			err = a.saveTemplateLocked(item, true)
		}
		if err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, 200, item.projectTemplate)
		return
	}
	dir, err := a.templateDirectory()
	if err != nil {
		writeError(w, err)
		return
	}
	filename, err := safePath(dir, id+".zip", false)
	if err != nil {
		writeError(w, err)
		return
	}
	file, err := os.Open(filename)
	if err != nil {
		writeError(w, err)
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		writeError(w, err)
		return
	}
	z, err := zip.NewReader(file, info.Size())
	if err != nil {
		writeError(w, err)
		return
	}
	item, err := decodeTemplate(z, id, true)
	if err != nil {
		writeError(w, err)
		return
	}
	ext := strings.ToLower(path.Ext(item.Preview))
	kind := map[string]string{".pdf": "application/pdf", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp"}[ext]
	memberName := "files/" + item.Preview
	if item.Preview == "@preview" {
		kind = "image/jpeg"
		memberName = "preview.jpg"
	}
	if kind != "" {
		for _, member := range z.File {
			if member.Name != memberName {
				continue
			}
			reader, err := member.Open()
			if err != nil {
				writeError(w, err)
				return
			}
			defer reader.Close()
			w.Header().Set("Content-Type", kind)
			w.Header().Set("X-Content-Type-Options", "nosniff")
			w.Header().Set("Content-Security-Policy", "sandbox; default-src 'none'")
			io.Copy(w, io.LimitReader(reader, maxImportedAsset))
			return
		}
	}
	writeError(w, fail(404, "見本画像がありません。"))
}
