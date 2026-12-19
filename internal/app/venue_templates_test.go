package app

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"testing"
)

func TestPublisherTemplateUsesVerifiedCacheAndRecoversFromCorruption(t *testing.T) {
	var archive bytes.Buffer
	writer := zip.NewWriter(&archive)
	file, err := writer.Create("edition/paper.tex")
	if err != nil {
		t.Fatal(err)
	}
	if _, err = file.Write([]byte("manuscript")); err != nil {
		t.Fatal(err)
	}
	if err = writer.Close(); err != nil {
		t.Fatal(err)
	}
	available := true
	calls := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if !available {
			w.Write([]byte("changed edition"))
			return
		}
		w.Write(archive.Bytes())
	}))
	defer server.Close()
	v := venueTemplate{ID: "test", Name: "Test", Main: "paper.tex", Prefix: "edition/", Files: []string{"paper.tex"}, URL: server.URL, SHA256: fmt.Sprintf("%x", sha256.Sum256(archive.Bytes()))}
	dir := t.TempDir()
	check := func() {
		t.Helper()
		item, err := v.load(context.Background(), "en", dir)
		if err != nil || string(item.Files["paper.tex"]) != "manuscript" {
			t.Fatalf("created project = %v, %v", item.Files, err)
		}
	}
	check()
	available = false
	check()
	if calls != 1 {
		t.Fatalf("cached template triggered %d requests", calls)
	}
	cache := filepath.Join(dir, "publisher-templates", v.SHA256+".zip")
	if err := os.WriteFile(cache, []byte("incomplete"), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := v.load(context.Background(), "en", dir); err == nil {
		t.Fatal("accepted changed download")
	}
	available = true
	check()
}

func TestDefaultTeXInstallationIncludesPublisherPackages(t *testing.T) {
	packages := baseTeXSetupPackages()
	for _, name := range []string{"forloop", "todonotes", "revtex", "inconsolata", "silence", "textcase", "xargs", "grfext", "times", "helvetic", "courier", "cm-super"} {
		if !slices.Contains(packages, name) {
			t.Errorf("missing %s in install plan", name)
		}
	}
}
