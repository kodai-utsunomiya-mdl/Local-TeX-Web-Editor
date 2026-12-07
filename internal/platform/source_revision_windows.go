//go:build windows

package platform

import (
	"os"
	"syscall"
	"unsafe"
)

var fileInfoForRevision = kernel32.NewProc("GetFileInformationByHandleEx")

func sourceHandleStamp(handle syscall.Handle) (SourceStamp, bool) {
	var identity syscall.ByHandleFileInformation
	if syscall.GetFileInformationByHandle(handle, &identity) != nil || identity.FileAttributes&(syscall.FILE_ATTRIBUTE_DIRECTORY|syscall.FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
		return SourceStamp{}, false
	}
	var basic struct {
		Creation, Access, Write, Change int64
		Attributes, Padding             uint32
	}
	ok, _, _ := fileInfoForRevision.Call(uintptr(handle), 0, uintptr(unsafe.Pointer(&basic)), unsafe.Sizeof(basic))
	id := uint64(identity.FileIndexHigh)<<32 | uint64(identity.FileIndexLow)
	if ok == 0 || basic.Change == 0 || id == 0 {
		return SourceStamp{}, false
	}
	return SourceStamp{Volume: uint64(identity.VolumeSerialNumber), FileID: id, ChangeSeconds: basic.Change/10000000 - 11644473600, ChangeFraction: (basic.Change % 10000000) * 100, Size: int64(identity.FileSizeHigh)<<32 | int64(identity.FileSizeLow)}, true
}

func OpenedSourceStamp(file *os.File) (SourceStamp, bool) {
	return sourceHandleStamp(syscall.Handle(file.Fd()))
}

func PathSourceStamp(path string) (SourceStamp, bool) {
	wide, err := syscall.UTF16PtrFromString(path)
	if err != nil {
		return SourceStamp{}, false
	}
	// Read metadata only; never open the target of a final reparse point.
	handle, err := syscall.CreateFile(wide, 0x80, syscall.FILE_SHARE_READ|syscall.FILE_SHARE_WRITE|syscall.FILE_SHARE_DELETE,
		nil, syscall.OPEN_EXISTING, syscall.FILE_FLAG_OPEN_REPARSE_POINT, 0)
	if err != nil {
		return SourceStamp{}, false
	}
	defer syscall.CloseHandle(handle)
	return sourceHandleStamp(handle)
}
