//go:build linux

package platform

import (
	"os"
	"syscall"
)

func sourceFileStamp(info os.FileInfo, err error) (SourceStamp, bool) {
	if err != nil || !info.Mode().IsRegular() {
		return SourceStamp{}, false
	}
	st, ok := info.Sys().(*syscall.Stat_t)
	if !ok || st.Ino == 0 {
		return SourceStamp{}, false
	}
	return SourceStamp{Volume: uint64(st.Dev), FileID: uint64(st.Ino), ChangeSeconds: int64(st.Ctim.Sec), ChangeFraction: int64(st.Ctim.Nsec), Size: info.Size()}, true
}

func OpenedSourceStamp(file *os.File) (SourceStamp, bool) { return sourceFileStamp(file.Stat()) }
func PathSourceStamp(path string) (SourceStamp, bool)     { return sourceFileStamp(os.Lstat(path)) }
