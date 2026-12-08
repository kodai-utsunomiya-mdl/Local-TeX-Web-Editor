package main

import (
	"encoding/json"
	"os"
	"path/filepath"
	"sync"
	"time"
)

// Record transitions only. The log contains no manuscript paths, text, tokens
// or requests. A missing shutdown entry distinguishes an unplanned process exit.
func lifecycleRecorder(dir, version string) func(string) {
	path := filepath.Join(dir, "runtime-events.jsonl")
	var mu sync.Mutex
	return func(event string) {
		mu.Lock()
		defer mu.Unlock()
		if info, e := os.Stat(path); e == nil && info.Size() >= 32<<10 {
			backup := filepath.Join(dir, "previous-runtime-events.jsonl")
			_ = os.Remove(backup)
			if os.Rename(path, backup) != nil {
				return
			}
		}
		f, e := os.OpenFile(path, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0600)
		if e != nil {
			return
		}
		_ = json.NewEncoder(f).Encode(struct {
			Time           time.Time
			PID            int
			Version, Event string
		}{time.Now().UTC(), os.Getpid(), version, event})
		_ = f.Close()
	}
}
