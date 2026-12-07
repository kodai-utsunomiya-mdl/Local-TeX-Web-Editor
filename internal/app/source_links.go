package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"path"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

type sourceLink struct {
	Start, End     int
	Value, Command string
}
type linkEdit struct {
	Start  int    `json:"-"`
	End    int    `json:"-"`
	Line   int    `json:"line"`
	Before string `json:"before"`
	After  string `json:"after"`
}
type linkFile struct {
	Path     string     `json:"path"`
	NewPath  string     `json:"newPath"`
	Revision string     `json:"revision"`
	Edits    []linkEdit `json:"edits"`
	content  string
}
type moveLinks struct {
	Unreadable []string   `json:"unreadable,omitempty"`
	Token      string     `json:"token"`
	Files      []linkFile `json:"files"`
}

var texLinkRE = regexp.MustCompile(`\\(includegraphics|input|include|subfile|bibliography|addbibresource|bibliographystyle|lstinputlisting|includepdf|usepackage|documentclass)\*?\s*(?:\[[^\]]*\]\s*)*\{([^{}]*)\}`)
var mdLinkRE = regexp.MustCompile(`!?\[[^\]\n]*\]\(\s*(?:<([^>\n]+)>|([^()\s]+))(?:\s+["'][^)\n]*["'])?\s*\)`)
var markdownDefinition = regexp.MustCompile(`(?m)^ {0,3}\[[^\]\n]+\]:[ \t]*(?:<([^>\n]+)>|([^ \t\r\n]+))`)
var plainInput = regexp.MustCompile(`\\input[ \t]+([^\s{}%\\]+)`)
var literalBegin = regexp.MustCompile(`^\\begin\{(verbatim\*?|lstlisting|minted|comment)\}`)

func maskedSource(source string, markdown bool) string {
	data := []byte(source)
	blank := func(a, b int) {
		for i := a; i < b; i++ {
			if data[i] != '\n' && data[i] != '\r' {
				data[i] = ' '
			}
		}
	}
	if markdown {
		for _, re := range []*regexp.Regexp{markdownFences, markdownCode} {
			for _, m := range re.FindAllStringIndex(string(data), -1) {
				blank(m[0], m[1])
			}
		}
		return string(data)
	}
	for i := 0; i < len(data); {
		if data[i] == '%' {
			end := strings.IndexByte(source[i:], '\n')
			if end < 0 {
				end = len(data) - i
			}
			blank(i, i+end)
			i += end
			continue
		}
		if data[i] != '\\' {
			i++
			continue
		}
		if end := literalURLEnd(source, i); end > i {
			blank(i, end)
			i = end
			continue
		}
		if m := literalBegin.FindStringSubmatch(source[i:]); m != nil {
			closing := "\\end{" + m[1] + "}"
			end := strings.Index(source[i+len(m[0]):], closing)
			if end < 0 {
				blank(i, len(data))
				break
			}
			end += i + len(m[0]) + len(closing)
			blank(i, end)
			i = end
			continue
		}
		if strings.HasPrefix(source[i:], "\\verb") {
			q := i + 5
			if q < len(data) && data[q] == '*' {
				q++
			}
			if q < len(data) && !asciiLetter(data[q]) && data[q] != '\n' {
				end := strings.IndexByte(source[q+1:], data[q])
				line := strings.IndexByte(source[q+1:], '\n')
				if end >= 0 && (line < 0 || end < line) {
					end += q + 2
					blank(i, end)
					i = end
					continue
				}
			}
		}
		if i+1 < len(data) && !asciiLetter(data[i+1]) {
			i += 2
		} else {
			i++
		}
	}
	return string(data)
}
func asciiLetter(c byte) bool { return c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' }

var markdownFences = regexp.MustCompile("(?ms)^ {0,3}(?:\x60{3,}[^\\n]*\\n.*?^ {0,3}\x60{3,}[ \\t]*$|~{3,}[^\\n]*\\n.*?^ {0,3}~{3,}[ \\t]*$)")
var markdownCode = regexp.MustCompile("\x60+[^\x60\\n]*\x60+")

func linkSourceFile(s string) bool {
	switch strings.ToLower(path.Ext(s)) {
	case ".tex", ".ltx", ".sty", ".cls", ".md", ".markdown":
		return true
	}
	return false
}
func sourceLinks(file, src string) []sourceLink {
	md := isMarkdownSource(file)
	mask := maskedSource(src, md)
	var out []sourceLink
	add := func(a, b int, cmd string) {
		for a < b && strings.ContainsRune(" \t\r\n", rune(src[a])) {
			a++
		}
		for b > a && strings.ContainsRune(" \t\r\n", rune(src[b-1])) {
			b--
		}
		if a >= b {
			return
		}
		s := src[a:b]
		if strings.ContainsAny(s, "\\$#{}\r\n") || strings.Contains(s, ":") || strings.HasPrefix(s, "/") {
			return
		}
		out = append(out, sourceLink{a, b, s, cmd})
	}
	if md {
		matches := append(mdLinkRE.FindAllStringSubmatchIndex(mask, -1), markdownDefinition.FindAllStringSubmatchIndex(mask, -1)...)
		sort.Slice(matches, func(i, j int) bool { return matches[i][0] < matches[j][0] })
		end := 0
		for _, m := range matches {
			if m[0] < end {
				continue
			}
			end = m[1]
			a, b := m[2], m[3]
			if a < 0 {
				a, b = m[4], m[5]
			}
			if h := strings.IndexAny(src[a:b], "?#"); h >= 0 {
				b = a + h
			}
			add(a, b, "markdown")
		}
		return out
	}
	for _, m := range texLinkRE.FindAllStringSubmatchIndex(mask, -1) {
		cmd := mask[m[2]:m[3]]
		a, b := m[4], m[5]
		if cmd == "bibliography" || cmd == "usepackage" {
			for _, v := range strings.Split(mask[a:b], ",") {
				add(a, a+len(v), cmd)
				a += len(v) + 1
			}
		} else {
			add(a, b, cmd)
		}
	}
	for _, m := range plainInput.FindAllStringSubmatchIndex(mask, -1) {
		add(m[2], m[3], "input")
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Start < out[j].Start })
	return out
}
func linkSuffixes(cmd string) []string {
	switch cmd {
	case "includegraphics":
		return []string{"", ".pdf", ".png", ".jpg", ".jpeg", ".eps"}
	case "includepdf":
		return []string{"", ".pdf"}
	case "input", "include", "subfile":
		return []string{"", ".tex"}
	case "bibliography", "addbibresource":
		return []string{"", ".bib"}
	case "bibliographystyle":
		return []string{"", ".bst"}
	case "documentclass":
		return []string{"", ".cls"}
	case "usepackage":
		return []string{"", ".sty"}
	}
	return []string{""}
}
func linkTarget(link sourceLink, base string, known map[string]bool) (string, bool) {
	value := link.Value
	if link.Command == "markdown" {
		var err error
		value, err = url.PathUnescape(value)
		if err != nil {
			return "", false
		}
	}
	for _, suffix := range linkSuffixes(link.Command) {
		p := path.Clean(path.Join(base, value+suffix))
		if known[p] {
			return p, true
		}
	}
	return "", false
}
func markdownLinkPath(value string) string {
	parts := strings.Split(value, "/")
	for i, part := range parts {
		parts[i] = url.PathEscape(part)
	}
	return strings.Join(parts, "/")
}
func relLink(base, target, original string) string {
	r, err := filepath.Rel(filepath.FromSlash(base), filepath.FromSlash(target))
	if err != nil {
		return original
	}
	r = filepath.ToSlash(r)
	if strings.HasPrefix(original, "./") && !strings.HasPrefix(r, ".") {
		r = "./" + r
	}
	return r
}
func planMoveLinks(ctx context.Context, root, from, to string, files []ProjectFile) (moveLinks, error) {
	result := moveLinks{Files: []linkFile{}}
	known := map[string]bool{}
	for _, f := range files {
		known[f.Path] = true
	}
	moved := func(p string) string {
		if p == from {
			return to
		}
		if strings.HasPrefix(p, from+"/") {
			return to + p[len(from):]
		}
		return p
	}
	for _, f := range files {
		if err := ctx.Err(); err != nil {
			return result, err
		}
		if !linkSourceFile(f.Path) || f.Size > maxTextSize {
			continue
		}
		doc, e := readDocument(root, f.Path)
		if e != nil {
			result.Unreadable = append(result.Unreadable, f.Path)
			continue
		}
		row := linkFile{Path: f.Path, NewPath: moved(f.Path), Revision: doc.Revision, content: doc.Content}
		line, offset := 1, 0
		for _, l := range sourceLinks(f.Path, doc.Content) {
			bases := []string{path.Dir(f.Path)}
			if !isMarkdownSource(f.Path) {
				for b := path.Dir(f.Path); b != "."; {
					b = path.Dir(b)
					bases = append(bases, b)
				}
			}
			dest, replacement := "", ""
			ambiguous := false
			for _, base := range bases {
				target, ok := linkTarget(l, base, known)
				if !ok {
					continue
				}
				newTarget, newBase := moved(target), moved(base)
				if base == path.Dir(f.Path) {
					newBase = path.Dir(row.NewPath)
				}
				next := l.Value
				if newTarget != target || newBase != base {
					next = relLink(newBase, newTarget, l.Value)
					if l.Command == "markdown" {
						next = markdownLinkPath(next)
					}
					if path.Ext(l.Value) == "" && path.Ext(target) != "" && path.Ext(target) == path.Ext(newTarget) {
						next = strings.TrimSuffix(next, path.Ext(target))
					}
				}
				if dest != "" && (dest != target || replacement != next) {
					ambiguous = true
					break
				}
				dest, replacement = target, next
			}
			if ambiguous || dest == "" || replacement == l.Value {
				continue
			}
			line += strings.Count(doc.Content[offset:l.Start], "\n")
			offset = l.Start
			row.Edits = append(row.Edits, linkEdit{l.Start, l.End, line, l.Value, replacement})
		}
		if len(row.Edits) > 0 {
			result.Files = append(result.Files, row)
		}
	}
	data, _ := json.Marshal(result.Files)
	h := sha256.New()
	fmt.Fprintln(h, from, to)
	h.Write(data)
	result.Token = hex.EncodeToString(h.Sum(nil))
	return result, nil
}
func (a *App) moveLinksHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	var in struct{ Path, NewPath string }
	if e := readJSON(w, r, &in); e != nil {
		writeError(w, e)
		return
	}
	a.mu.Lock()
	e := a.checkProjectLocked(r.Header.Get("X-Project-Root"))
	var p Project
	if a.project != nil {
		p = *a.project
	}
	a.mu.Unlock()
	if e != nil {
		writeError(w, e)
		return
	}
	if p.Root == "" {
		writeError(w, fail(400, "原稿フォルダーを開いてください．"))
		return
	}
	from, e := cleanRelative(in.Path)
	if e == nil {
		_, e = cleanRelative(in.NewPath)
	}
	if e != nil {
		writeError(w, e)
		return
	}
	plan, e := planMoveLinks(r.Context(), p.Root, from, in.NewPath, p.Files)
	if e != nil {
		writeError(w, e)
		return
	}
	writeJSON(w, 200, plan)
}
func rewrittenLinks(s string, edits []linkEdit) string {
	var b strings.Builder
	at := 0
	for _, e := range edits {
		b.WriteString(s[at:e.Start])
		b.WriteString(e.After)
		at = e.End
	}
	b.WriteString(s[at:])
	return b.String()
}
func (a *App) applyMoveLinks(root string, plan moveLinks, selected []string, language string) (func() error, error) {
	available := make(map[string]bool, len(plan.Files))
	for _, row := range plan.Files {
		available[row.Path] = true
	}
	wanted := make(map[string]bool, len(selected))
	for _, p := range selected {
		if !available[p] {
			return nil, fail(409, "更新する参照を確認し直してください．")
		}
		wanted[p] = true
	}
	var saved []FileDocument
	undo := func() error {
		var first error
		for i := len(saved) - 1; i >= 0; i-- {
			if _, e := saveDocument(root, saved[i]); e != nil && first == nil {
				first = e
			}
		}
		return first
	}
	for _, row := range plan.Files {
		if !wanted[row.Path] {
			continue
		}
		out, e := a.saveDocumentWithHistoryLocked(FileDocument{Path: row.Path, Revision: row.Revision, Content: rewrittenLinks(row.content, row.Edits)}, language)
		if e != nil {
			if u := undo(); u != nil {
				return nil, fmt.Errorf("%w (rollback: %v)", e, u)
			}
			return nil, e
		}
		saved = append(saved, FileDocument{Path: row.Path, Revision: out.Revision, Content: row.content})
	}
	return undo, nil
}
