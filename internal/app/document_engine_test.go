package app

import (
	"os"
	"path/filepath"
	"testing"
)

func TestDocumentEngineHints(t *testing.T) {
	for _, test := range []struct{ source, want string }{
		{"% !TeX TS-program = XeLaTeX\r\n\\documentclass{article}", "xelatex"},
		{"\\documentclass[uplatex,dvipdfmx]{jsbook}", "uplatex"},
		{"\\documentclass[11pt,dvipdfmx]{article}\n\\input{../../preamble/common-uplatex}", "uplatex"},
		{"% example: \\usepackage{pxchfon}\n\\documentclass{article}", "pdflatex"},
		{"% !TeX program = unknown\n\\documentclass{article}", "pdflatex"},
	} {
		path := filepath.Join(t.TempDir(), "paper.tex")
		if err := os.WriteFile(path, []byte(test.source), 0600); err != nil {
			t.Fatal(err)
		}
		if got := documentEngine(path); got != test.want {
			t.Fatalf("%q: got %s, want %s", test.source, got, test.want)
		}
	}
}
