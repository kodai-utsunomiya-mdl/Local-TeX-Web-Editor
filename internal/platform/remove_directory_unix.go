//go:build !windows

package platform

import "os"

func RemoveEmptyDirectory(path string, _ os.FileInfo) error { return os.Remove(path) }
