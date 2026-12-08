package platform

import (
	"crypto/sha256"
	"encoding/binary"
	"fmt"
	"io"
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
	stamp := fmt.Sprintf("%x:%x:%x:%x:%x:%x", id.VolumeSerialNumber, id.FileIndexHigh, id.FileIndexLow, change, id.FileSizeHigh, id.FileSizeLow)
	// Cloud pin/recall events may also advance the per-file USN.
	const recallAttributes = 0x1000 | 0x40000 | 0x400000
	if basic.Attributes&(syscall.FILE_ATTRIBUTE_REPARSE_POINT|recallAttributes) != 0 {
		return stamp, nil
	}
	const readFileUSN = 0x000900eb
	var record [1024]byte
	var received uint32
	if err := syscall.DeviceIoControl(h, readFileUSN, nil, 0, &record[0], uint32(len(record)), &received, nil); err == nil && received >= 32 && binary.LittleEndian.Uint16(record[4:6]) == 2 {
		return fmt.Sprintf("%s:%x", stamp, binary.LittleEndian.Uint64(record[24:32])), nil
	}
	// Volumes without a change journal can timestamp successive writes identically.
	// Never recall offline data. A sharing denial still permits metadata review.
	const openNoRecall = 0x00100000
	dataHandle, e := syscall.CreateFile(name, syscall.GENERIC_READ, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE, nil, syscall.OPEN_EXISTING, syscall.FILE_FLAG_OPEN_REPARSE_POINT|openNoRecall, 0)
	if e != nil {
		return stamp, nil
	}
	f := os.NewFile(uintptr(dataHandle), path)
	defer f.Close()
	var dataInfo syscall.ByHandleFileInformation
	if e = syscall.GetFileInformationByHandle(dataHandle, &dataInfo); e != nil {
		return "", e
	}
	if dataInfo.FileAttributes&(syscall.FILE_ATTRIBUTE_REPARSE_POINT|recallAttributes) != 0 {
		return stamp, nil
	}
	digest := sha256.New()
	if _, e = io.Copy(digest, f); e != nil {
		return "", e
	}
	return fmt.Sprintf("%s:%x", stamp, digest.Sum(nil)), nil
}
