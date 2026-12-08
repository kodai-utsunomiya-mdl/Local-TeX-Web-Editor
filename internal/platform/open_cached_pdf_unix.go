//go:build !windows

package platform

import "os"

func OpenCachedPDF(path string) (*os.File, error) { return os.Open(path) }
