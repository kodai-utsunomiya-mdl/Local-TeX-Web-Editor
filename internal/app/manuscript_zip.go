package app

import (
	"archive/zip"
	"context"
	"fmt"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
	"io"
	"mime"
	"net/http"
	"os"
	"os/exec"
	"path"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
	"time"
)

type manuscriptInput struct {
	IncludeLocalTeX bool     `json:"includeLocalTeX"`
	Main            string   `json:"main"`
	Additional      []string `json:"additional"`
	Strip           bool     `json:"stripComments"`
	Token           string   `json:"token"`
	Verify          bool     `json:"verify"`
}
type manuscriptMember struct {
	localRoot, localName string
	generated            string
	Source               string `json:"source"`
	Name                 string `json:"name"`
	Size                 int64  `json:"size"`
	info                 os.FileInfo
	edits                []linkEdit
	revision             string
}
type manuscriptPlan struct {
	LocalTeX []string           `json:"localTeX"`
	Main     string             `json:"main"`
	Files    []manuscriptMember `json:"files"`
	Missing  []string           `json:"missing"`
	Token    string             `json:"token"`
	Mode     string             `json:"mode"`
}

func manuscriptFiles(ctx context.Context, p Project, in manuscriptInput, texBin string) (manuscriptPlan, error) {
	z := manuscriptPlan{Files: []manuscriptMember{}, Missing: []string{}, Mode: p.Mode}
	main, _, err := projectFilePath(p.Root, in.Main, false)
	if err != nil {
		return z, err
	}
	if !strings.EqualFold(path.Ext(main), ".tex") {
		return z, fail(400, "メインの TeX 原稿を選んでください．")
	}
	p.Main = main
	out, err := ensureBuildDirectory(p.Root, main)
	if err != nil {
		return z, err
	}
	cwd, out, args, err := latexmkInvocation(p, out)
	if err != nil {
		return z, err
	}
	rcDir := cwd
	// A manuscript may previously have been opened as a project on its own.
	// Its recorder gives the working directory that actually resolved inputs.
	docDir := filepath.Dir(filepath.Join(p.Root, filepath.FromSlash(main)))
	shortOut := filepath.Join(docDir, filepath.FromSlash(buildDirectoryRelative(path.Base(main))))
	stemDefault := strings.TrimSuffix(path.Base(main), path.Ext(main))
	readRecord := func(dir, filename string) ([]byte, error) {
		rel, e := filepath.Rel(p.Root, filepath.Join(dir, filename))
		if e != nil {
			return nil, e
		}
		candidate, e := safePath(p.Root, filepath.ToSlash(rel), false)
		if e != nil {
			return nil, e
		}
		return readBytes(candidate)
	}
	matchedRecord := false
	for _, candidate := range []string{out, shortOut} {
		raw, e := readRecord(candidate, stemDefault+".fls")
		if e != nil {
			continue
		}
		for _, line := range strings.Split(string(raw), "\n") {
			value, ok := strings.CutPrefix(strings.TrimSpace(line), "PWD ")
			if !ok {
				continue
			}
			if samePath(value, cwd) || samePath(value, docDir) {
				cwd = filepath.Clean(value)
				out = candidate
				matchedRecord = true
			}
			break
		}
		if matchedRecord {
			break
		}
	}
	rcRel, _ := filepath.Rel(p.Root, rcDir)
	rcRel = filepath.ToSlash(rcRel)
	base, _ := filepath.Rel(p.Root, cwd)
	base = filepath.ToSlash(base)
	known := map[string]bool{}
	for _, f := range p.Files {
		known[f.Path] = true
	}
	if !matchedRecord && !samePath(cwd, docDir) {
		if doc, e := readDocument(p.Root, main); e == nil {
			fromCWD, fromDoc := 0, 0
			for _, l := range sourceLinks(main, doc.Content) {
				if _, ok := linkTarget(l, base, known); ok {
					fromCWD++
				}
				if _, ok := linkTarget(l, path.Dir(main), known); ok {
					fromDoc++
				}
			}
			if fromDoc > fromCWD {
				cwd = docDir
				base = path.Dir(main)
			}
		}
	}
	projectName := func(f string) string {
		if f == path.Join(rcRel, "latexmkrc") || f == path.Join(rcRel, ".latexmkrc") {
			return path.Base(f)
		}
		r, _ := filepath.Rel(cwd, filepath.Join(p.Root, filepath.FromSlash(f)))
		r = filepath.ToSlash(r)
		if r == ".." || strings.HasPrefix(r, "../") {
			return "_project/" + f
		}
		return r
	}
	// Reserve a directory that does not collide with the author's own files.
	occupied := map[string]bool{}
	for _, file := range p.Files {
		dir, _, _ := strings.Cut(projectName(file.Path), "/")
		occupied[strings.ToLower(dir)] = true
	}
	namespace := "_external"
	for n := 2; occupied[strings.ToLower(namespace)]; n++ {
		namespace = fmt.Sprintf("_external%d", n)
	}
	shared := map[string]manuscriptDependency{}
	nameOf := func(source string) string {
		if item, ok := shared[source]; ok {
			return item.archive
		}
		return projectName(source)
	}
	z.Main = nameOf(main)
	for _, a := range args {
		switch a {
		case "-pdfdvi":
			z.Mode = "uplatex"
		case "-pdf":
			z.Mode = "pdflatex"
		case "-xelatex":
			z.Mode = "xelatex"
		case "-lualatex":
			z.Mode = "lualatex"
		}
	}
	queue := []string{main}
	for _, a := range in.Additional {
		if clean, e := cleanRelative(a); e != nil || !known[clean] {
			return z, fail(400, "追加するファイルをプロジェクト内から選んでください．")
		}
		queue = append(queue, a)
	}
	for _, rc := range []string{"latexmkrc", ".latexmkrc"} {
		if f := path.Join(rcRel, rc); known[f] {
			queue = append(queue, f)
		}
	}
	// The recorder also includes dynamically expanded file names. Keep local
	// inputs; installed TeX packages and build products belong to the environment.
	stem := strings.TrimSuffix(path.Base(main), path.Ext(main))
	if pdf, e := findOutputPDF(p.Root, cwd, main, out); e == nil {
		stem = strings.TrimSuffix(filepath.Base(pdf), filepath.Ext(pdf))
	}
	localTrees := texTrees(ctx, texBin, "TEXMFHOME", "TEXMFLOCAL")
	localFiles := map[string]string{}
	record := func(v string) {
		var abs string
		if filepath.IsAbs(v) {
			abs = filepath.Clean(v)
		} else {
			abs = filepath.Join(cwd, filepath.FromSlash(v))
		}
		if localPackageExtension(abs) {
			for _, tree := range localTrees {
				if projectTreeContains(tree, abs) && !projectTreeContains(p.Root, abs) {
					localFiles[filepath.Clean(abs)] = tree
					return
				}
			}
		}
		rel, e := filepath.Rel(p.Root, abs)
		rel = filepath.ToSlash(rel)
		if e == nil && known[rel] && rel != path.Join(base, stem+".pdf") {
			queue = append(queue, rel)
		}
	}
	if b, e := readRecord(out, stem+".fls"); e == nil {
		for _, l := range strings.Split(string(b), "\n") {
			if v, ok := strings.CutPrefix(strings.TrimSpace(l), "INPUT "); ok {
				record(v)
			}
		}
	}
	if b, e := readRecord(out, stem+".fdb_latexmk"); e == nil {
		for _, l := range strings.Split(string(b), "\n") {
			for _, v := range fdbValues(l) {
				switch strings.ToLower(path.Ext(v)) {
				case ".bib", ".bst", ".bbl", ".md", ".sty", ".cls", ".ist", ".tex":
					record(v)
				}
			}
		}
	}
	seen := map[string]bool{}
	names := map[string]bool{}
	missing := map[string]bool{}
	total := int64(0)
	for len(queue) > 0 {
		f := queue[0]
		queue = queue[1:]
		if seen[f] {
			continue
		}
		seen[f] = true
		if ctx.Err() != nil {
			return z, ctx.Err()
		}
		sourceRoot, sourceName := p.Root, f
		dep, external := shared[f]
		if external {
			sourceRoot, sourceName = dep.root, dep.local
		}
		filename, info, e := entryTreePath(sourceRoot, sourceName)
		if e != nil {
			return z, e
		}
		if info.IsDir() {
			return z, fail(400, "ファイルを選んでください．")
		}
		n := nameOf(f)
		if names[n] {
			return z, fail(409, "ZIP 内で同じ名前になります: %s", n)
		}
		names[n] = true
		total += info.Size()
		if total > 512<<20 || len(seen) > 10000 {
			return z, fail(413, "原稿の ZIP のファイル数または容量が上限を超えています．")
		}
		m := manuscriptMember{Source: f, Name: n, Size: info.Size(), info: info}
		if external {
			m.localRoot, m.localName = dep.root, dep.local
		}
		if linkSourceFile(f) {
			raw, e := readBytes(filename)
			if e != nil {
				return z, e
			}
			m.revision = revision(raw)
			text := string(raw)
			for _, l := range sourceLinks(f, text) {
				based := base
				archiveBase := "."
				if isMarkdownSource(f) {
					based = path.Dir(f)
					archiveBase = path.Dir(n)
				}
				resolve := func(dir string) (string, bool) {
					if target, ok := linkTarget(l, dir, known); ok {
						return target, true
					}
					return findSharedManuscriptInput(p.Root, dir, namespace, l, shared)
				}
				target, ok := resolve(based)
				if !ok && !isMarkdownSource(f) && based != path.Dir(f) {
					target, ok = resolve(path.Dir(f))
				}
				if !ok {
					if l.Command != "usepackage" && l.Command != "documentclass" && l.Command != "bibliographystyle" && (l.Command != "markdown" || strings.Contains(l.Value, ".")) {
						missing[f+" → "+l.Value] = true
					}
					continue
				}
				queue = append(queue, target)
				mapped := nameOf(target)
				if path.Clean(path.Join(archiveBase, l.Value)) == mapped || path.Ext(l.Value) == "" && path.Clean(path.Join(archiveBase, l.Value))+path.Ext(target) == mapped {
					continue
				}
				after := relLink(archiveBase, mapped, l.Value)
				if path.Ext(l.Value) == "" {
					after = strings.TrimSuffix(after, path.Ext(target))
				}
				m.edits = append(m.edits, linkEdit{Start: l.Start, End: l.End, After: after})
			}
		}
		z.Files = append(z.Files, m)
	}
	for absolute, tree := range localFiles {
		z.LocalTeX = append(z.LocalTeX, absolute)
		if !in.IncludeLocalTeX {
			continue
		}
		local, _ := filepath.Rel(tree, absolute)
		local = filepath.ToSlash(local)
		full, e := safePath(tree, local, false)
		if e != nil {
			return z, e
		}
		fi, e := os.Stat(full)
		if e != nil {
			return z, e
		}
		if fi.Size() > 64<<20 {
			return z, fail(413, "TeX パッケージのファイルが大きすぎます．")
		}
		name := filepath.Base(absolute)
		if names[name] {
			return z, fail(409, "ZIP 内で同じファイル名になります: %s", name)
		}
		names[name] = true
		total += fi.Size()
		if total > 512<<20 {
			return z, fail(413, "原稿の ZIP が 512 MiB を超えています．")
		}
		z.Files = append(z.Files, manuscriptMember{Source: absolute, Name: name, Size: fi.Size(), info: fi, localRoot: tree, localName: local})
	}
	sort.Strings(z.LocalTeX)
	if !names["latexmkrc"] && !names[".latexmkrc"] {
		mode := z.Mode
		if mode == "document" || mode == "project" {
			mode = documentEngine(filepath.Join(p.Root, filepath.FromSlash(main)))
		}
		engines := map[string]string{"uplatex": "$pdf_mode = 3;\n$latex = 'uplatex %O %S';\n$bibtex = 'upbibtex %O %B';\n$dvipdf = 'dvipdfmx %O -o %D %S';\n", "pdflatex": "$pdf_mode = 1;\n", "lualatex": "$pdf_mode = 4;\n", "xelatex": "$pdf_mode = 5;\n"}
		if rc := engines[mode]; rc != "" {
			z.Files = append(z.Files, manuscriptMember{Source: "(" + mode + ")", Name: "latexmkrc", Size: int64(len(rc)), generated: rc, revision: revision([]byte(rc))})
		}
	}
	for v := range missing {
		z.Missing = append(z.Missing, v)
	}
	sort.Strings(z.Missing)
	sort.Slice(z.Files, func(i, j int) bool { return z.Files[i].Name < z.Files[j].Name })
	var signature strings.Builder
	fmt.Fprintln(&signature, in.Main, in.Strip, z.Mode)
	for _, f := range z.Files {
		var stamp int64
		if f.info != nil {
			stamp = f.info.ModTime().UnixNano()
		}
		fmt.Fprintln(&signature, f.Source, f.Name, f.Size, stamp, f.revision)
	}
	for _, v := range z.Missing {
		fmt.Fprintln(&signature, v)
	}
	z.Token = revision([]byte(signature.String()))
	return z, nil
}

// url and path read percent signs with verbatim catcodes.
func literalURLEnd(s string, start int) int {
	for _, prefix := range []string{"\\url{", "\\path{", "\\nolinkurl{", "\\href{"} {
		if !strings.HasPrefix(s[start:], prefix) {
			continue
		}
		depth := 1
		for i := start + len(prefix); i < len(s); i++ {
			switch s[i] {
			case '\\':
				i++
			case '{':
				depth++
			case '}':
				depth--
				if depth == 0 {
					return i + 1
				}
			}
		}
	}
	return start
}

func ordinaryCommentsRemoved(s string) string {
	var b strings.Builder
	for i := 0; i < len(s); {
		if s[i] == '\\' {
			if end := literalURLEnd(s, i); end > i {
				b.WriteString(s[i:end])
				i = end
				continue
			}
			if m := literalBegin.FindStringSubmatch(s[i:]); m != nil {
				close := "\\end{" + m[1] + "}"
				j := strings.Index(s[i+len(m[0]):], close)
				if j < 0 {
					b.WriteString(s[i:])
					break
				}
				j += i + len(m[0]) + len(close)
				b.WriteString(s[i:j])
				i = j
				continue
			}
			if strings.HasPrefix(s[i:], "\\verb") {
				j := i + 5
				if j < len(s) && s[j] == '*' {
					j++
				}
				if j < len(s) && !asciiLetter(s[j]) {
					k := strings.IndexByte(s[j+1:], s[j])
					if k >= 0 && !strings.Contains(s[j+1:j+1+k], "\n") {
						k += j + 2
						b.WriteString(s[i:k])
						i = k
						continue
					}
				}
			}
			if i+1 < len(s) && !asciiLetter(s[i+1]) {
				b.WriteString(s[i : i+2])
				i += 2
				continue
			}
		}
		if s[i] == '%' {
			j := strings.IndexByte(s[i:], '\n')
			if j < 0 {
				j = len(s) - i
			}
			j += i
			if strings.HasPrefix(strings.ToLower(strings.TrimSpace(s[i+1:j])), "!tex") {
				b.WriteString(s[i:j])
			} else {
				b.WriteByte('%')
				if j > i && s[j-1] == '\r' {
					b.WriteByte('\r')
				}
			}
			i = j
			continue
		}
		b.WriteByte(s[i])
		i++
	}
	return b.String()
}
func stageManuscript(ctx context.Context, p Project, z manuscriptPlan, in manuscriptInput, dir string) error {
	for _, m := range z.Files {
		if err := ctx.Err(); err != nil {
			return err
		}
		if m.generated != "" {
			if e := os.WriteFile(filepath.Join(dir, m.Name), []byte(m.generated), 0600); e != nil {
				return e
			}
			continue
		}
		sourceRoot, sourceName := p.Root, m.Source
		if m.localRoot != "" {
			sourceRoot, sourceName = m.localRoot, m.localName
		}
		src, info, e := entryTreePath(sourceRoot, sourceName)
		if e != nil || !sameEntryInfo(m.info, info) {
			return entryChangedError()
		}
		dst := filepath.Join(dir, filepath.FromSlash(m.Name))
		if e = os.MkdirAll(filepath.Dir(dst), 0700); e != nil {
			return e
		}
		e = func() error {
			f, e := os.Open(src)
			if e != nil {
				return e
			}
			defer f.Close()
			fi, e := f.Stat()
			if e != nil || !sameEntryInfo(m.info, fi) {
				return entryChangedError()
			}
			out, e := os.OpenFile(dst, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0600)
			if e != nil {
				return e
			}
			if m.revision != "" {
				raw, readErr := io.ReadAll(io.LimitReader(f, maxTextSize+1))
				if readErr != nil || revision(raw) != m.revision {
					out.Close()
					return entryChangedError()
				}
				text := rewrittenLinks(string(raw), m.edits)
				if in.Strip && !isMarkdownSource(m.Source) {
					text = ordinaryCommentsRemoved(text)
				}
				_, e = io.WriteString(out, text)
			} else {
				var n int64
				n, e = io.Copy(out, projectArchiveReader{ctx, io.LimitReader(f, fi.Size()+1)})
				if e == nil && n != fi.Size() {
					e = entryChangedError()
				}
			}
			ce := out.Close()
			if e != nil {
				return e
			}
			if ce != nil {
				return ce
			}
			after, e := f.Stat()
			if e != nil || !sameEntryInfo(m.info, after) {
				return entryChangedError()
			}
			return nil
		}()
		if e != nil {
			return e
		}
	}
	return nil
}
func (a *App) manuscriptZipHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	var in manuscriptInput
	if e := readJSON(w, r, &in); e != nil {
		writeError(w, e)
		return
	}
	a.mu.Lock()
	err := a.checkProjectLocked(r.Header.Get("X-Project-Root"))
	var p Project
	if a.project != nil {
		p = *a.project
	}
	texBin := a.config.TexBin
	a.mu.Unlock()
	if err != nil {
		writeError(w, err)
		return
	}
	if p.Root == "" {
		writeError(w, fail(400, "原稿フォルダーを開いてください．"))
		return
	}
	plan, err := manuscriptFiles(r.Context(), p, in, texBin)
	if err != nil {
		writeError(w, err)
		return
	}
	if in.Token == "" {
		writeJSON(w, 200, plan)
		return
	}
	if in.Token != plan.Token {
		writeError(w, entryChangedError())
		return
	}
	dir, err := os.MkdirTemp("", "local-tex-manuscript-")
	if err != nil {
		writeError(w, err)
		return
	}
	defer os.RemoveAll(dir)
	stage := filepath.Join(dir, "sources")
	if err = os.Mkdir(stage, 0700); err == nil {
		err = stageManuscript(r.Context(), p, plan, in, stage)
	}
	if err != nil {
		writeError(w, err)
		return
	}
	snapshot, err := inspectProjectArchiveSources(r.Context(), stage, "")
	if err != nil {
		writeError(w, err)
		return
	}
	source, err := createProjectArchive(r.Context(), stage, snapshot)
	if err != nil {
		writeError(w, err)
		return
	}
	defer source.close()
	if in.Verify {
		if err = a.verifyManuscript(r.Context(), source, filepath.Join(dir, "check"), plan, texBin); err != nil {
			writeError(w, err)
			return
		}
	}
	filename := strings.TrimSuffix(path.Base(plan.Main), path.Ext(plan.Main)) + "-source.zip"
	w.Header().Set("Content-Type", "application/zip")
	w.Header().Set("Content-Disposition", mime.FormatMediaType("attachment", map[string]string{"filename": filename}))
	http.ServeContent(w, r, filename, time.Time{}, source.reader)
}
func (a *App) verifyManuscript(ctx context.Context, source *projectArchiveSource, dir string, plan manuscriptPlan, bin string) error {
	if err := os.Mkdir(dir, 0700); err != nil {
		return err
	}
	zr, err := zip.NewReader(source.file, source.size)
	if err != nil {
		return err
	}
	for _, entry := range zr.File {
		n := strings.TrimSuffix(entry.Name, "/")
		clean, e := cleanRelative(n)
		if e != nil {
			return e
		}
		dst := filepath.Join(dir, filepath.FromSlash(clean))
		if entry.FileInfo().IsDir() {
			if e = os.MkdirAll(dst, 0700); e != nil {
				return e
			}
			continue
		}
		if e = os.MkdirAll(filepath.Dir(dst), 0700); e != nil {
			return e
		}
		e = func() error {
			r, e := entry.Open()
			if e != nil {
				return e
			}
			defer r.Close()
			w, e := os.OpenFile(dst, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
			if e != nil {
				return e
			}
			_, e = io.Copy(w, projectArchiveReader{ctx, r})
			ce := w.Close()
			if e != nil {
				return e
			}
			return ce
		}()
		if e != nil {
			return e
		}
	}
	q := Project{Root: dir, Main: plan.Main, Mode: plan.Mode}
	out, err := ensureBuildDirectory(dir, plan.Main)
	if err != nil {
		return err
	}
	wd, out, args, err := latexmkInvocation(q, out)
	if err != nil {
		return err
	}
	tool, bin, err := findLatexmk(bin)
	if err != nil {
		return err
	}
	cmd, cleanup, err := latexmkCommand(tool, bin, args, wd, a.options.ConfigDir)
	if err != nil {
		return err
	}
	defer cleanup()
	cmd.Dir = wd
	empty := filepath.Join(filepath.Dir(dir), "empty-texmf")
	if err = os.MkdirAll(empty, 0700); err != nil {
		return err
	}
	for _, name := range []string{"TEXMFHOME", "TEXMFLOCAL"} {
		env := cmd.Env[:0]
		for _, item := range cmd.Env {
			key, _, _ := strings.Cut(item, "=")
			if !strings.EqualFold(key, name) {
				env = append(env, item)
			}
		}
		cmd.Env = append(env, name+"="+filepath.ToSlash(empty))
	}
	platform.PrepareCommand(cmd)
	log, err := os.CreateTemp(filepath.Dir(dir), "verify-*.log")
	if err != nil {
		return err
	}
	defer log.Close()
	cmd.Stdout = log
	cmd.Stderr = log
	if err = cmd.Start(); err != nil {
		return err
	}
	done := make(chan error, 1)
	go func() { done <- cmd.Wait() }()
	select {
	case err = <-done:
	case <-ctx.Done():
		_ = platform.StopProcess(cmd.Process)
		<-done
		return ctx.Err()
	}
	if err != nil {
		stat, _ := log.Stat()
		offset := int64(0)
		if stat.Size() > 7000 {
			offset = stat.Size() - 7000
		}
		_, _ = log.Seek(offset, 0)
		tail, _ := io.ReadAll(io.LimitReader(log, 7000))
		return fail(422, "ZIP の検証コンパイルに失敗しました: %s", platform.DecodeOutput(tail))
	}
	pdf, err := findOutputPDF(dir, wd, plan.Main, out)
	if err != nil {
		return err
	}
	return checkManuscriptInputs(ctx, dir, wd, strings.TrimSuffix(pdf, filepath.Ext(pdf)), bin)
}

// Verification must not silently pick up an absolute path to the author's
// original figures, bibliography or a private texmf tree.
func checkManuscriptInputs(ctx context.Context, root, cwd, stem, bin string) error {
	roots := []string{root}
	roots = append(roots, texTrees(ctx, bin, "TEXMFDIST", "TEXMFSYSVAR", "TEXMFSYSCONFIG", "TEXMFVAR", "TEXMFCONFIG")...)
	// A relocatable TeX Live can be used through a short path or a bin
	// symlink. Its actual distribution is also identifiable on disk when
	// kpsewhich is missing or reports a relative installation path.
	if physicalBin, err := filepath.EvalSymlinks(bin); err == nil {
		install := filepath.Dir(filepath.Dir(physicalBin))
		config := filepath.Join(install, "texmf-dist", "web2c", "texmf.cnf")
		if info, err := os.Stat(config); err == nil && info.Mode().IsRegular() {
			for _, name := range []string{"texmf-dist", "texmf-var", "texmf-config", "texmf.cnf"} {
				roots = append(roots, filepath.Join(install, name))
			}
		}
	}
	if runtime.GOOS == "windows" {
		roots = append(roots, filepath.Join(os.Getenv("SystemRoot"), "Fonts"))
	} else {
		roots = append(roots, "/System/Library/Fonts", "/Library/Fonts", "/usr/share/fonts", "/usr/local/share/fonts")
	}
	for _, r := range texTrees(ctx, bin, "TEXMFROOT") {
		roots = append(roots, filepath.Join(r, "texmf.cnf"))
	}
	for i, allowed := range roots {
		if physical, err := filepath.EvalSymlinks(allowed); err == nil {
			roots[i] = physical
		}
	}
	var outside []string
	seen := map[string]bool{}
	inspect := func(name string) {
		name = strings.TrimSpace(name)
		if name == "" {
			return
		}
		p := filepath.FromSlash(name)
		if !filepath.IsAbs(p) {
			p = filepath.Join(cwd, p)
		}
		p = filepath.Clean(p)
		if seen[p] {
			return
		}
		seen[p] = true
		for _, base := range roots {
			if projectTreeContains(base, p) {
				return
			}
		}
		if fi, e := os.Stat(p); e == nil && fi.Mode().IsRegular() {
			if physical, err := filepath.EvalSymlinks(p); err == nil && physical != p {
				for _, allowed := range roots {
					if projectTreeContains(allowed, physical) {
						return
					}
				}
			}
			outside = append(outside, p)
		}
	}
	b, e := readBytes(stem + ".fls")
	if e != nil {
		return fail(422, "ZIP の検証に必要な .fls を確認できません．")
	}
	for _, l := range strings.Split(string(b), "\n") {
		if v, ok := strings.CutPrefix(strings.TrimSpace(l), "INPUT "); ok {
			inspect(v)
		}
	}
	if b, e = readBytes(stem + ".fdb_latexmk"); e == nil {
		for _, l := range strings.Split(string(b), "\n") {
			for _, v := range fdbValues(l) {
				switch strings.ToLower(filepath.Ext(v)) {
				case ".bib", ".bst", ".sty", ".cls":
					inspect(v)
				}
			}
		}
	}
	if len(outside) > 0 {
		sort.Strings(outside)
		return fail(422, "ZIP の外にある入力を使用しました．コピーに含めて参照を変更してください: %s", strings.Join(outside, "\n"))
	}
	return nil
}

func texTrees(ctx context.Context, bin string, variables ...string) []string {
	if bin == "" {
		_, found, e := findLatexmk(bin)
		if e != nil {
			return nil
		}
		bin = found
	}
	exe := filepath.Join(bin, "kpsewhich")
	if runtime.GOOS == "windows" {
		exe += ".exe"
	}
	var result []string
	for _, variable := range variables {
		cmd := exec.CommandContext(ctx, exe, "-var-value="+variable)
		cmd.Env = commandEnvironment(bin)
		platform.PrepareCommand(cmd)
		if b, e := cmd.Output(); e == nil {
			p := strings.TrimSpace(platform.DecodeOutput(b))
			if filepath.IsAbs(p) {
				result = append(result, filepath.Clean(p))
			}
		}
	}
	return result
}
func localPackageExtension(p string) bool {
	switch strings.ToLower(filepath.Ext(p)) {
	case ".sty", ".cls", ".def", ".cfg", ".bst", ".bbx", ".cbx", ".fd", ".tfm", ".pfb", ".vf", ".map", ".enc", ".mf":
		return true
	}
	return false
}
