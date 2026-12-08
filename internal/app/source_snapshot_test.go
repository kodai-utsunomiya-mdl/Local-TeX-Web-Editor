package app

import (
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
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

func TestCachedPDFSourceWithLegacyRecordAndRestoredModificationTime(t *testing.T) {
	root := t.TempDir()
	name := "main.tex"
	path := filepath.Join(root, name)
	writeTestFile(t, path, []byte("one"))
	original, err := os.Stat(path)
	if err != nil {
		t.Fatal(err)
	}
	expected := map[string]string{name: revision([]byte("one"))}
	sizes := map[string]int64{name: 3}
	different := func(stamps map[string]platform.SourceStamp) bool {
		return cachedSourcesChanged(root, expected, stamps, sizes, make(map[string]cachedSourceRevision))
	}
	if different(nil) {
		t.Fatal("legacy cache did not recognize the source")
	}
	stamp, ok := platform.PathSourceStamp(path)
	if !ok {
		t.Skip("filesystem does not supply change time and identity")
	}
	stamps := map[string]platform.SourceStamp{name: stamp}
	if different(stamps) {
		t.Fatal("unchanged source was marked stale")
	}
	writeTestFile(t, path, []byte("two"))
	if err = os.Chtimes(path, original.ModTime(), original.ModTime()); err != nil {
		t.Fatal(err)
	}
	if !different(stamps) {
		t.Fatal("new content with the same size and modification time was missed")
	}
}
