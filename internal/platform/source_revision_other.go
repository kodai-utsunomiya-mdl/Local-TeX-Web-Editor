//go:build !windows && !darwin && !linux

package platform

import "os"

func OpenedSourceStamp(*os.File) (SourceStamp, bool) { return SourceStamp{}, false }
func PathSourceStamp(string) (SourceStamp, bool)     { return SourceStamp{}, false }
