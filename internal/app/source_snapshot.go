package app

import (
	"crypto/sha256"
	"encoding/hex"
	"io"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

type sourceDigest struct {
	stamp    platform.SourceStamp
	reusable bool
	digest   string
}
type sourceRevisionCache struct {
	mu      sync.Mutex
	root    string
	entries map[string]sourceDigest
}

func snapshotSourceRevisions(root string) map[string]string {
	var cache sourceRevisionCache
	return cache.snapshot(root, "")
}

func (cache *sourceRevisionCache) snapshot(root, main string) map[string]string {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	files, err := listProjectFiles(root)
	result := make(map[string]string)
	if err != nil {
		return result
	}
	if cache.root != root {
		cache.root, cache.entries = root, nil
	}
	// Prioritize the selected manuscript when a large project reaches the
	// source-byte budget. The remaining files keep their normal listing order.
	for i := range files {
		if files[i].Path == main {
			first := files[i]
			copy(files[1:i+1], files[:i])
			files[0] = first
			break
		}
	}
	remaining := int64(128 << 20)
	selected := make([]ProjectFile, 0, len(files))
	for _, f := range files {
		if f.Kind != "text" || f.Size > maxTextSize || f.Size > remaining {
			continue
		}
		remaining -= f.Size
		selected = append(selected, f)
	}
	values := make([]sourceDigest, len(selected))
	var workers sync.WaitGroup
	jobs := make(chan int)
	for n := 0; n < min(8, len(selected)); n++ {
		workers.Add(1)
		go func() {
			defer workers.Done()
			buffer := make([]byte, 64<<10)
			for index := range jobs {
				f := selected[index]
				absolute := filepath.Join(root, filepath.FromSlash(f.Path))
				old := cache.entries[f.Path]
				if old.reusable {
					if stamp, ok := platform.PathSourceStamp(absolute); ok && stamp == old.stamp {
						values[index] = old
						continue
					}
				}
				values[index] = readSourceDigest(root, f.Path, buffer)
			}
		}()
	}
	for i := range selected {
		jobs <- i
	}
	close(jobs)
	workers.Wait()
	next := make(map[string]sourceDigest, len(selected))
	for i, f := range selected {
		if v := values[i]; v.digest != "" {
			result[f.Path] = v.digest
			if v.reusable {
				next[f.Path] = v
			}
		}
	}
	cache.entries = next
	return result
}

func readSourceDigest(root, relative string, buffer []byte) sourceDigest {
	_, path, err := projectFilePath(root, relative, false)
	if err != nil {
		return sourceDigest{}
	}
	f, err := os.Open(path)
	if err != nil {
		return sourceDigest{}
	}
	defer f.Close()
	info, err := f.Stat()
	if err != nil || info.Size() > maxTextSize {
		return sourceDigest{}
	}
	regular, err := platform.IsRegularFile(path, info)
	if err != nil || !regular {
		return sourceDigest{}
	}
	started := time.Now()
	first, reliable := platform.OpenedSourceStamp(f)
	hash := sha256.New()
	size, err := io.CopyBuffer(hash, io.LimitReader(f, maxTextSize+1), buffer)
	if err != nil || size > maxTextSize {
		return sourceDigest{}
	}
	next, ok := platform.OpenedSourceStamp(f)
	return sourceDigest{stamp: next, reusable: reliable && ok && first == next && size == next.Size && first.Settled(started), digest: hex.EncodeToString(hash.Sum(nil))}
}

func (cache *sourceRevisionCache) verifiedStamps(root string, sources map[string]string) map[string]platform.SourceStamp {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	if cache.root != root {
		return nil
	}
	result := make(map[string]platform.SourceStamp)
	for path, digest := range cache.entries {
		if digest.reusable && digest.digest == sources[path] {
			result[path] = digest.stamp
		}
	}
	return result
}
