package app

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestDeclaredExternalBibliographies(t *testing.T) {
	parent := t.TempDir()
	root := filepath.Join(parent, "project")
	if err := os.MkdirAll(filepath.Join(root, "chapters"), 0700); err != nil {
		t.Fatal(err)
	}
	writeTestFile(t, filepath.Join(root, "main.tex"), []byte(`\input{chapters/intro}
% \bibliography{../unrelated}
\bibliography{../shared,local}
`))
	writeTestFile(t, filepath.Join(root, "chapters", "intro.tex"), []byte(`\addbibresource[location=local]{../extra.bib}`))
	for _, name := range []string{"shared", "extra", "unrelated"} {
		writeTestFile(t, filepath.Join(parent, name+".bib"), []byte("@book{"+name+",title={A title}}"))
	}
	writeTestFile(t, filepath.Join(root, "local.bib"), []byte("@book{local,title={Local title}}"))
	// Projects use their resolved paths; Windows temp directories can use 8.3 aliases.
	root, err := filepath.EvalSymlinks(root)
	if err != nil {
		t.Fatal(err)
	}
	list, err := externalBibliographies(context.Background(), root, []string{"main.tex", "../bogus.tex"}, "")
	if err != nil || len(list.Files) != 2 || list.Files[0].Path != "../extra.bib" || list.Files[1].Path != "../shared.bib" {
		t.Fatalf("listing: %#v, %v", list, err)
	}
	again, err := externalBibliographies(context.Background(), root, []string{"main.tex"}, list.Revision)
	if err != nil || !again.Unchanged || len(again.Files) != 0 {
		t.Fatalf("unchanged: %#v, %v", again, err)
	}
}
