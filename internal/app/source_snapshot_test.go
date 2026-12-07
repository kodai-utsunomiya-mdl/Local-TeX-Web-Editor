package app

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestSourceDigestAfterExternalEditsAndReplacement(t *testing.T) {
	root := t.TempDir()
	path := filepath.Join(root, "main.tex")
	writeTestFile(t, path, []byte("aaaa"))
	oldTime := time.Now().Add(-time.Hour).Truncate(time.Second)
	if err := os.Chtimes(path, oldTime, oldTime); err != nil {
		t.Fatal(err)
	}
	var cache sourceRevisionCache
	check := func(want string) {
		t.Helper()
		got := cache.snapshot(root, "main.tex")
		if got["main.tex"] != revision([]byte(want)) {
			t.Fatalf("wrong revision for %s", want)
		}
	}
	check("aaaa")
	check("aaaa")
	writeTestFile(t, path, []byte("bbbb"))
	if err := os.Chtimes(path, oldTime, oldTime); err != nil {
		t.Fatal(err)
	}
	check("bbbb")
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	writeTestFile(t, path, []byte("cccc"))
	if err := os.Chtimes(path, oldTime, oldTime); err != nil {
		t.Fatal(err)
	}
	check("cccc")
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if _, ok := cache.snapshot(root, "main.tex")["main.tex"]; ok {
		t.Fatal("deleted file remained in snapshot")
	}
}
