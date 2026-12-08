//go:build windows

package platform

import (
	"errors"
	"os"
	"syscall"
	"unsafe"
)

// RemoveEmptyDirectory also handles Windows' read-only folder attribute, which
// OneDrive can set on an otherwise writable directory. The filesystem still
// enforces permissions, sharing restrictions and the empty-directory check.
func RemoveEmptyDirectory(path string, expected os.FileInfo) error {
	err := os.Remove(path)
	if !errors.Is(err, os.ErrPermission) || expected.Mode().Perm()&0200 != 0 {
		return err
	}
	name, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return err
	}
	const deleteAccess, readAttributes = 0x10000, 0x80
	h, err := syscall.CreateFile(name, deleteAccess|readAttributes,
		syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE,
		nil, syscall.OPEN_EXISTING, syscall.FILE_FLAG_BACKUP_SEMANTICS|syscall.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return &os.PathError{Op: "remove directory", Path: path, Err: err}
	}
	file := os.NewFile(uintptr(h), path)
	defer file.Close()
	current, err := file.Stat()
	if err != nil {
		return err
	}
	if !current.IsDir() || !os.SameFile(expected, current) {
		return &os.PathError{Op: "remove directory", Path: path, Err: os.ErrInvalid}
	}
	const fileDispositionInfoEx = 21
	const deleteFlag, ignoreReadonly = 1, 16
	flags := uint32(deleteFlag | ignoreReadonly)
	ok, _, callErr := kernel32.NewProc("SetFileInformationByHandle").Call(uintptr(h), fileDispositionInfoEx, uintptr(unsafe.Pointer(&flags)), unsafe.Sizeof(flags))
	if ok == 0 {
		return &os.PathError{Op: "remove directory", Path: path, Err: callErr}
	}
	return nil
}
