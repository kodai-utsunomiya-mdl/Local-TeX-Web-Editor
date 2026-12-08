package app

import (
	"net/http"
	"os"
	"path/filepath"
	"syscall"
	"testing"
)

func TestProjectDeletionAfterBuildWithReadOnlyFolders(t *testing.T) {
	a, root := testApp(t)
	build := filepath.Join(root, ".local-tex-editor", "build", "output")
	writeTestFile(t, filepath.Join(build, "main.pdf"), []byte("compiled"))
	for dir := build; projectTreeContains(root, dir); dir = filepath.Dir(dir) {
		if err := os.Chmod(dir, 0555); err != nil {
			t.Fatal(err)
		}
	}
	preview := projectDeletionForTest(t, a, root)
	response := apiRequest(a, http.MethodDelete, "/api/project/delete", map[string]string{"path": root, "revision": preview.Revision, "confirmation": preview.Name}, nil)
	_, statErr := os.Stat(root)
	if response.Code != 200 || !os.IsNotExist(statErr) {
		t.Fatalf("delete: %d %s", response.Code, response.Body.String())
	}
}

func TestBusyProjectStaysIntactWhenTheFolderCannotBeDetached(t *testing.T) {
	a, root := testApp(t)
	p, err := syscall.UTF16PtrFromString(root)
	if err != nil {
		t.Fatal(err)
	}
	h, err := syscall.CreateFile(p, syscall.GENERIC_READ, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE, nil, syscall.OPEN_EXISTING, syscall.FILE_FLAG_BACKUP_SEMANTICS, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer syscall.CloseHandle(h)
	preview := projectDeletionForTest(t, a, root)
	response := apiRequest(a, http.MethodDelete, "/api/project/delete", map[string]string{"path": root, "revision": preview.Revision, "confirmation": preview.Name}, nil)
	if response.Code != http.StatusLocked {
		t.Fatalf("locked folder: %d %s", response.Code, response.Body.String())
	}
	if next := projectDeletionForTest(t, a, root); next.Revision != preview.Revision {
		t.Fatal("failed deletion changed project contents")
	}
}

func TestDeletionInventoryDoesNotOpenManuscriptContents(t *testing.T) {
	a, root := testApp(t)
	name := filepath.Join(root, "main.tex")
	path, err := syscall.UTF16PtrFromString(name)
	if err != nil {
		t.Fatal(err)
	}
	h, err := syscall.CreateFile(path, syscall.GENERIC_READ, syscall.FILE_SHARE_DELETE, nil, syscall.OPEN_EXISTING, 0, 0)
	if err != nil {
		t.Fatal(err)
	}
	defer syscall.CloseHandle(h)
	if f, err := os.Open(name); err == nil {
		f.Close()
		t.Fatal("test requires file data reads to be denied")
	}
	first := projectDeletionForTest(t, a, root)
	second := projectDeletionForTest(t, a, root)
	if first.Revision != second.Revision {
		t.Fatal("reviewing metadata changed the revision")
	}
}
