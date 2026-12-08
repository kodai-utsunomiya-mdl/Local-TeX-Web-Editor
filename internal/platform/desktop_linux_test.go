//go:build linux

package platform

import (
	"context"
	"os"
	"path/filepath"
	"testing"
)

func TestLinuxFileDialogSelectionAndCancel(t *testing.T) {
	dir := t.TempDir()
	t.Setenv("PATH", dir)
	t.Setenv("DISPLAY", ":99")
	script := filepath.Join(dir, "zenity")
	if err := os.WriteFile(script, []byte("#!/bin/sh\nprintf '%s\\n' '/tmp/selected file.tex'\n"), 0700); err != nil {
		t.Fatal(err)
	}
	req := &folderPickRequest{ctx: context.Background()}
	name, err := showNativeSaveDialog(req, "paper.tex")
	if err != nil || name != "/tmp/selected file.tex" {
		t.Fatal(name, err)
	}
	if err = os.WriteFile(script, []byte("#!/bin/sh\nexit 1\n"), 0700); err != nil {
		t.Fatal(err)
	}
	name, err = showNativeFolderDialog(req)
	if err != nil || name != "" {
		t.Fatal(name, err)
	}
}
