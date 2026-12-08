package app

import (
	"strings"
	"testing"
)

func TestTeXLookupResolvesTheOwningPackageByRuntimeFilename(t *testing.T) {
	db := "name algorithms\nrunfiles size=2\n texmf-dist/tex/latex/algorithms/algorithmic.sty\n\nname similar\nrunfiles size=1\n texmf-dist/tex/latex/similar/myalgorithmic.sty\ndocfiles size=1\n texmf-dist/doc/algorithmic.sty\n"
	owners, err := texFileOwners(strings.NewReader(db), "algorithmic.sty")
	if err != nil || len(owners) != 1 || owners[0] != "algorithms" {
		t.Fatalf("owners %v %v", owners, err)
	}
}
