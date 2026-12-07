package app

import (
	"testing"
	"time"
)

func TestLargeListingChangesInvalidateOnlyTheFileInventory(t *testing.T) {
	p := Project{Root: "root", Files: []ProjectFile{{Path: "main.tex", Kind: "text", Size: 10}}, Directories: []string{"figures"}, DirectoryModifiedAt: map[string]time.Time{}}
	original := projectListingRevision(&p)
	p.Mode = "uplatex"
	if original != projectListingRevision(&p) {
		t.Fatal("compile settings do not change the inventory")
	}
	p.Files[0].ModifiedAt = time.Unix(5, 0)
	changed := projectListingRevision(&p)
	if original == changed {
		t.Fatal("external edit must change the inventory revision")
	}
	p.DirectoryModifiedAt["figures"] = time.Unix(6, 0)
	if changed == projectListingRevision(&p) {
		t.Fatal("directory change must invalidate the inventory")
	}
}
