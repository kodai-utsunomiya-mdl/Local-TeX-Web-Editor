package app

import (
	"context"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"unicode/utf8"
)

type bibliographyFile struct {
	Path    string `json:"path"`
	Content string `json:"content"`
}

type bibliographyListing struct {
	Revision  string             `json:"revision"`
	Files     []bibliographyFile `json:"files,omitempty"`
	Unchanged bool               `json:"unchanged,omitempty"`
}

// Follow literal declarations in saved TeX sources. Return only linked external
// BibTeX databases. Project editing and file management keep their usual root.
func externalBibliographies(ctx context.Context, root string, sources []string, known string) (bibliographyListing, error) {
	paths := make(map[string]os.FileInfo)
	visited := make(map[string]bool)
	var size int64
	for _, source := range sources {
		if !strings.EqualFold(filepath.Ext(source), ".tex") {
			continue
		}
		_, main, err := projectFilePath(root, source, false)
		if err != nil {
			continue
		}
		queue := []string{main}
		for len(queue) > 0 {
			if err := ctx.Err(); err != nil {
				return bibliographyListing{}, err
			}
			file := queue[0]
			queue = queue[1:]
			if visited[file] {
				continue
			}
			visited[file] = true
			data, err := readBytes(file)
			if err != nil {
				continue
			}
			for _, link := range sourceLinks(file, string(data)) {
				ext := ".tex"
				switch link.Command {
				case "bibliography", "addbibresource":
					ext = ".bib"
				case "input", "include", "subfile":
				default:
					continue
				}
				name := filepath.FromSlash(link.Value)
				if filepath.Ext(name) == "" {
					name += ext
				}
				if !strings.EqualFold(filepath.Ext(name), ext) || !filepath.IsLocal(filepath.Base(name)) {
					continue
				}
				for _, base := range []string{filepath.Dir(main), filepath.Dir(file)} {
					path := filepath.Join(base, name)
					local, err := filepath.Rel(root, path)
					if err != nil {
						continue
					}
					inside := filepath.IsLocal(local)
					if ext == ".tex" && !inside {
						continue
					}
					real, err := filepath.EvalSymlinks(path)
					if err != nil || !samePath(real, path) {
						continue
					}
					info, err := os.Stat(real)
					if err != nil || !info.Mode().IsRegular() || info.Size() > maxTextSize {
						continue
					}
					if ext == ".tex" {
						if !visited[real] {
							queue = append(queue, real)
						}
					} else if !inside {
						if _, ok := paths[real]; !ok {
							size += info.Size()
							if size > 64<<20 {
								return bibliographyListing{}, fail(413, "参照した文献データベースの合計が 64 MiB を超えています．")
							}
							paths[real] = info
						}
					}
					break
				}
			}
		}
	}
	keys := make([]string, 0, len(paths))
	for path := range paths {
		keys = append(keys, path)
	}
	sort.Strings(keys)
	var signature strings.Builder
	for _, path := range keys {
		fmt.Fprintf(&signature, "%s%c%d:%d\\n", path, 0, paths[path].Size(), paths[path].ModTime().UnixNano())
	}
	result := bibliographyListing{Revision: revision([]byte(signature.String()))}
	if result.Revision == known {
		result.Unchanged = true
		return result, nil
	}
	for _, path := range keys {
		if err := ctx.Err(); err != nil {
			return bibliographyListing{}, err
		}
		data, err := readBytes(path)
		if err != nil {
			return bibliographyListing{}, err
		}
		if !utf8.Valid(data) {
			continue
		}
		rel, _ := filepath.Rel(root, path)
		result.Files = append(result.Files, bibliographyFile{filepath.ToSlash(rel), string(data)})
	}
	return result, nil
}

func (a *App) bibliographiesHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet) {
		return
	}
	a.mu.Lock()
	err := a.checkProjectLocked(r.Header.Get("X-Project-Root"))
	var root string
	if err == nil && a.project == nil {
		err = fail(409, "原稿フォルダーを開いてください．")
	}
	if err == nil {
		root = a.project.Root
	}
	a.mu.Unlock()
	if err != nil {
		writeError(w, err)
		return
	}
	q := r.URL.Query()
	listing, err := externalBibliographies(r.Context(), root, q["source"], q.Get("revision"))
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, listing)
}
