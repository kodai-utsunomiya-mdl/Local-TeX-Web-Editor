package app

import (
	"encoding/json"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"testing"
)

func TestSelectExistingPartialTeXFromHome(t *testing.T) {
	a, _ := testApp(t)
	root := t.TempDir()
	name := "pdflatex"
	bin := filepath.Join(root, "bin")
	if runtime.GOOS == "windows" {
		bin = filepath.Join(bin, "windows")
		name += ".exe"
	}
	if err := os.MkdirAll(bin, 0700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(bin, name), []byte("tool"), 0700); err != nil {
		t.Fatal(err)
	}
	r := apiRequest(a, http.MethodPut, "/api/settings", map[string]string{"texDirectory": root}, nil)
	var meta State
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &meta) != nil || !samePath(meta.TexBin, bin) || meta.Synctex != "" || meta.Latexmk != "" {
		t.Fatalf("selected %q, status %d", meta.TexBin, r.Code)
	}
	found := false
	for _, p := range meta.TexPackages.Programs {
		if p.Name == "pdflatex" {
			found = p.Available
		}
	}
	if !found {
		t.Fatal("existing compiler was missed")
	}
	r = apiRequest(a, http.MethodPut, "/api/settings", map[string]string{"texDirectory": t.TempDir()}, nil)
	if r.Code != 400 || !samePath(a.config.TexBin, bin) {
		t.Fatal("invalid folder replaced the selected environment")
	}
}

func TestAutomaticPartialTeXUsesTheSameBinForCapabilities(t *testing.T) {
	a, _ := testApp(t)
	bin := t.TempDir()
	ext := ""
	if runtime.GOOS == "windows" {
		ext = ".exe"
	}
	for _, tool := range []string{"pdflatex", "synctex"} {
		if err := os.WriteFile(filepath.Join(bin, tool+ext), []byte("fixture"), 0700); err != nil {
			t.Fatal(err)
		}
	}
	t.Setenv("PATH", bin)
	t.Setenv("SystemDrive", t.TempDir())
	a.config.TexBin = ""
	r := apiRequest(a, http.MethodGet, "/api/state", nil, nil)
	var state State
	if r.Code != 200 || json.Unmarshal(r.Body.Bytes(), &state) != nil || state.Latexmk != "" || state.Synctex == "" || !samePath(state.TexBin, bin) {
		t.Fatalf("auto-detection returned %q, latexmk %q, synctex %q", state.TexBin, state.Latexmk, state.Synctex)
	}
}
