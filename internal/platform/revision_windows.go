package platform

import (
	"fmt"
	"os"
	"syscall"
	"unsafe"
)

// Request attributes on the placeholder itself. Opening the data stream of a
// cloud file to hash it would download it merely to show a deletion preview.
func FileChangeStamp(path string, info os.FileInfo) (string, error) {
	name, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return "", err
	}
	const readAttributes = 0x80
	h, err := syscall.CreateFile(name, readAttributes, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE, nil, syscall.OPEN_EXISTING, syscall.FILE_FLAG_OPEN_REPARSE_POINT|syscall.FILE_FLAG_BACKUP_SEMANTICS, 0)
	if err != nil {
		return "", &os.PathError{Op: "read file attributes", Path: path, Err: err}
	}
	defer syscall.CloseHandle(h)
	var id syscall.ByHandleFileInformation
	if err = syscall.GetFileInformationByHandle(h, &id); err != nil {
		return "", err
	}
	if info.IsDir() {
		return fmt.Sprintf("%x:%x:%x", id.VolumeSerialNumber, id.FileIndexHigh, id.FileIndexLow), nil
	}
	var basic struct {
		Creation, Access, Write, Change int64
		Attributes, Padding             uint32
	}
	ok, _, callErr := kernel32.NewProc("GetFileInformationByHandleEx").Call(uintptr(h), 0, uintptr(unsafe.Pointer(&basic)), unsafe.Sizeof(basic))
	if ok == 0 {
		return "", &os.PathError{Op: "read file change time", Path: path, Err: callErr}
	}
	change := basic.Change
	// A cloud provider changes attributes when pinning or hydrating a file.
	// For these placeholders use its logical write time and length.
	if basic.Attributes&syscall.FILE_ATTRIBUTE_REPARSE_POINT != 0 {
		change = basic.Write
	}
	return fmt.Sprintf("%x:%x:%x:%x:%x:%x", id.VolumeSerialNumber, id.FileIndexHigh, id.FileIndexLow, change, id.FileSizeHigh, id.FileSizeLow), nil
}
