package main

import (
	"os"
	"path/filepath"
	"runtime/debug"
)

// Keep the most recent fatal runtime report across clean launches. The
// runtime writes directly to this descriptor even if a goroutine panics.
func installCrashLog(dir string) func() {
	noop := func() {}
	path := filepath.Join(dir, "runtime-crash.log")
	if info, err := os.Lstat(path); err == nil {
		if !info.Mode().IsRegular() {
			return noop
		}
		if info.Size() > 0 {
			if err := os.Rename(path, filepath.Join(dir, "previous-runtime-crash.log")); err != nil {
				return noop
			}
		}
	}
	file, err := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
	if err != nil {
		return noop
	}
	defer file.Close()
	if err := debug.SetCrashOutput(file, debug.CrashOptions{}); err != nil {
		return noop
	}
	return func() { _ = debug.SetCrashOutput(nil, debug.CrashOptions{}) }
}
