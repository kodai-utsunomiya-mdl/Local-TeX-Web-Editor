//go:build !linux && !windows && !darwin

package platform

import (
	"fmt"
	"os"
)

func FileChangeStamp(_ string, info os.FileInfo) (string, error) {
	return fmt.Sprintf("%d:%d", info.Size(), info.ModTime().UnixNano()), nil
}
