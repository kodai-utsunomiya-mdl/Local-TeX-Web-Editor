package platform

import (
	"fmt"
	"os"
	"syscall"
)

func FileChangeStamp(_ string, info os.FileInfo) (string, error) {
	stat := info.Sys().(*syscall.Stat_t)
	if info.IsDir() {
		return fmt.Sprintf("%x:%x", stat.Dev, stat.Ino), nil
	}
	return fmt.Sprintf("%x:%x:%d:%d", stat.Dev, stat.Ino, stat.Ctimespec.Sec, stat.Ctimespec.Nsec), nil
}
