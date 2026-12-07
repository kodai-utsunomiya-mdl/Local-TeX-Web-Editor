package app

import (
	"archive/zip"
	"bytes"
	"context"
	"encoding/json"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

func TestReviewedReferenceMove(t *testing.T) {
	a, root := testApp(t)
	writeTestFile(t, filepath.Join(root, "figures", "old.pdf"), []byte("figure"))
	original := "\\includegraphics[width=2cm]{figures/old}\n% \\includegraphics{figures/old}\n\\verb|\\input{figures/old.pdf}|\n"
	writeTestFile(t, filepath.Join(root, "main.tex"), []byte(original))
	writeTestFile(t, filepath.Join(root, "notes.md"), []byte("![diagram](figures/old.pdf#page=1)\n"))
	h := map[string]string{"X-Project-Root": url.PathEscape(root)}
	apiRequest(a, "GET", "/api/state", nil, nil)
	get := apiRequest(a, "GET", "/api/entry?path=figures%2Fold.pdf", nil, h)
	var entry projectEntry
	if e := json.Unmarshal(get.Body.Bytes(), &entry); e != nil {
		t.Fatal(e)
	}
	body := map[string]any{"path": "figures/old.pdf", "newPath": "figures/new name.pdf"}
	response := apiRequest(a, "POST", "/api/entry/links", body, h)
	var plan moveLinks
	if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &plan) != nil || len(plan.Files) != 2 {
		t.Fatal(response.Body)
	}
	body["revision"] = entry.Revision
	body["linkToken"] = plan.Token
	body["linkFiles"] = []string{"notes.md", "main.tex"}
	writeTestFile(t, filepath.Join(root, "notes.md"), []byte("A new edit\n![diagram](figures/old.pdf#page=1)\n"))
	if v := apiRequest(a, "PATCH", "/api/entry", body, h); v.Code != 409 {
		t.Fatal(v.Code, v.Body)
	}
	response = apiRequest(a, "POST", "/api/entry/links", map[string]any{"path": body["path"], "newPath": body["newPath"]}, h)
	json.Unmarshal(response.Body.Bytes(), &plan)
	body["linkToken"] = plan.Token
	if v := apiRequest(a, "PATCH", "/api/entry", body, h); v.Code != 200 {
		t.Fatal(v.Code, v.Body)
	}
	b, _ := os.ReadFile(filepath.Join(root, "main.tex"))
	if string(b) != strings.Replace(original, "figures/old", "figures/new name", 1) {
		t.Fatal(string(b))
	}
	b, _ = os.ReadFile(filepath.Join(root, "notes.md"))
	if !strings.Contains(string(b), "new%20name.pdf#page=1") {
		t.Fatal(string(b))
	}
}
func TestIndependentProjectsAndRename(t *testing.T) {
	a, first := testApp(t)
	second := filepath.Join(t.TempDir(), "old-project")
	writeTestFile(t, filepath.Join(second, "main.tex"), []byte("second"))
	headers := func(id, root string) map[string]string {
		return map[string]string{"X-Editor-Tab": id, "X-Editor-Workspace": url.PathEscape(root), "X-Project-Root": url.PathEscape(root)}
	}
	h := headers("tab-2222222222222222", first)
	v := apiRequest(a, "POST", "/api/project/open", map[string]string{"path": second}, h)
	var state State
	if v.Code != 200 || json.Unmarshal(v.Body.Bytes(), &state) != nil {
		t.Fatal(v.Body)
	}
	second = state.Project.Root
	key := state.Project.Identity
	h = headers("tab-2222222222222222", second)
	h["X-Editor-Project-ID"] = key
	if v := apiRequest(a, "PUT", "/api/storage", map[string]any{"key": "drafts:" + second, "value": map[string]string{"message": "unsaved"}}, h); v.Code != 200 {
		t.Fatal(v.Body)
	}
	if v := apiRequest(a, "GET", "/api/file?path=main.tex", nil, headers("tab-1111111111111111", first)); v.Code != 200 || strings.Contains(v.Body.String(), "second") {
		t.Fatal(v.Body)
	}
	cache := a.projectCacheDirectory(second)
	hist, e := a.historyDirectory(second, "main.tex", true)
	if e != nil {
		t.Fatal(e)
	}
	writeTestFile(t, filepath.Join(filepath.Dir(second), "taken", "keep"), []byte("existing"))
	if v := apiRequest(a, "POST", "/api/project/rename", map[string]string{"path": second, "name": "taken"}, h); v.Code != 409 {
		t.Fatal(v.Body)
	}
	v = apiRequest(a, "POST", "/api/project/rename", map[string]string{"path": second, "name": "new-project"}, h)
	if v.Code != 200 {
		t.Fatal(v.Body)
	}
	renamed := filepath.Join(filepath.Dir(second), "new-project")
	v = apiRequest(a, "GET", "/api/state", nil, h)
	json.Unmarshal(v.Body.Bytes(), &state)
	if !samePath(state.Project.Root, renamed) || state.Project.Identity != key {
		t.Fatal(state.Project)
	}
	h = headers("tab-2222222222222222", renamed)
	v = apiRequest(a, "GET", "/api/storage?key="+url.QueryEscape("drafts:"+renamed), nil, h)
	if !strings.Contains(v.Body.String(), "unsaved") {
		t.Fatal(v.Body)
	}
	if cache != a.projectCacheDirectory(renamed) {
		t.Fatal("lost PDF cache")
	}
	after, e := a.historyDirectory(renamed, "main.tex", false)
	if e != nil || after != hist {
		t.Fatal(after, e)
	}
	b, e := os.ReadFile(filepath.Join(renamed, "main.tex"))
	if e != nil || string(b) != "second" {
		t.Fatal(e, string(b))
	}
	h = headers("tab-1111111111111111", first)
	v = apiRequest(a, "GET", "/api/state", nil, h)
	json.Unmarshal(v.Body.Bytes(), &state)
	if !samePath(state.Project.Root, first) {
		t.Fatal("first tab changed")
	}
}
func TestManuscriptArchiveIncludesOnlySelectedInputs(t *testing.T) {
	a, root := testApp(t)
	writeTestFile(t, filepath.Join(root, "chapter.tex"), []byte("A\\%B % private remark\n\\verb|% literal|\n"))
	writeTestFile(t, filepath.Join(root, "private.md"), []byte("notes"))
	writeTestFile(t, filepath.Join(root, "main.tex"), []byte("\\documentclass{article}\n\\input{chapter}\n"))
	apiRequest(a, "GET", "/api/state", nil, nil)
	h := map[string]string{"X-Project-Root": url.PathEscape(root)}
	body := map[string]any{"main": "main.tex", "stripComments": true}
	response := apiRequest(a, "POST", "/api/project/manuscript-zip", body, h)
	var plan manuscriptPlan
	if response.Code != 200 || json.Unmarshal(response.Body.Bytes(), &plan) != nil {
		t.Fatal(response.Body)
	}
	body["token"] = plan.Token
	response = apiRequest(a, "POST", "/api/project/manuscript-zip", body, h)
	if response.Code != 200 {
		t.Fatal(response.Body)
	}
	z, e := zip.NewReader(bytes.NewReader(response.Body.Bytes()), int64(response.Body.Len()))
	if e != nil {
		t.Fatal(e)
	}
	if _, e = z.Open("private.md"); e == nil {
		t.Fatal("unrelated file was included")
	}
	if _, e = z.Open("chapter.tex"); e != nil {
		t.Fatal(e)
	}
	p := *a.project
	p.Files, _ = listProjectFiles(root)
	_, e = manuscriptFiles(context.Background(), p, manuscriptInput{Main: "../bad.tex"}, "")
	if e == nil {
		t.Fatal("invalid main")
	}
	if got := ordinaryCommentsRemoved("A\\%B % remove\n\\begin{verbatim}\n% literal\n\\end{verbatim}"); !strings.Contains(got, "\\%B") || strings.Contains(got, "remove") || !strings.Contains(got, "% literal") {
		t.Fatal(got)
	}
}

func TestManuscriptZIPRecognizesRelocatableTeX(t *testing.T) {
	temp := t.TempDir()
	install := filepath.Join(temp, "TeX installation", "TinyTeX")
	bin := filepath.Join(install, "bin", "windows")
	if err := os.MkdirAll(bin, 0700); err != nil {
		t.Fatal(err)
	}
	distConfig := filepath.Join(install, "texmf-dist", "web2c", "texmf.cnf")
	class := filepath.Join(install, "texmf-dist", "tex", "latex", "base", "article.cls")
	format := filepath.Join(install, "texmf-var", "web2c", "euptex", "uplatex.fmt")
	config := filepath.Join(install, "texmf.cnf")
	inputs := []string{distConfig, class, format, config}
	for _, input := range inputs {
		writeTestFile(t, input, []byte("installed"))
	}
	root := filepath.Join(temp, "extracted")
	stem := filepath.Join(root, "build", "main")
	recorder := func(files []string) {
		var lines strings.Builder
		for _, file := range files {
			lines.WriteString("INPUT " + filepath.ToSlash(file) + "\n")
		}
		writeTestFile(t, stem+".fls", []byte(lines.String()))
	}
	recorder(inputs)
	bins := []string{bin}
	if short, err := platform.ShortPath(bin); err == nil && !samePath(short, bin) {
		bins = append(bins, short)
	}
	for _, selectedBin := range bins {
		if err := checkManuscriptInputs(context.Background(), root, root, stem, selectedBin); err != nil {
			t.Fatalf("checking archive with TeX at %s: %v", selectedBin, err)
		}
	}
	for _, outside := range []string{filepath.Join(temp, "original", "paper.tex"), filepath.Join(install, "texmf-local", "private.sty")} {
		writeTestFile(t, outside, []byte("outside the ZIP"))
		recorder(append(inputs, outside))
		if err := checkManuscriptInputs(context.Background(), root, root, stem, bin); err == nil {
			t.Fatalf("accepted %s", outside)
		}
	}
}
