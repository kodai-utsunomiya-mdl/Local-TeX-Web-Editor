package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

type projectDeletion struct {
	Path           string             `json:"path"`
	Name           string             `json:"name"`
	FileCount      int                `json:"fileCount"`
	DirectoryCount int                `json:"directoryCount"`
	Size           int64              `json:"size"`
	Entries        []projectEntryItem `json:"entries"`
	Revision       string             `json:"revision"`
	DraftPaths     []string           `json:"draftPaths"`
	entry          projectEntry
	projects       []string
	draftRevisions map[string]string
}

func projectTreeContains(root, path string) bool {
	if samePath(root, path) {
		return true
	}
	relative, err := filepath.Rel(root, path)
	return err == nil && filepath.IsLocal(relative)
}

// Deletion starts with a path already recorded by the application. Check every
// component again because a previously opened folder may have been replaced.
func validateDeletionRoot(root string) error {
	current := filepath.Clean(root)
	for {
		info, err := os.Lstat(current)
		if err != nil {
			return err
		}
		linked, err := platform.IsReparsePoint(current)
		if err != nil {
			return err
		}
		if linked || info.Mode()&os.ModeSymlink != 0 {
			return fail(http.StatusForbidden, "リンクを経由したフォルダーは削除できません．実際のプロジェクトを開いてから操作してください．")
		}
		if !info.IsDir() {
			return fail(http.StatusBadRequest, "削除するプロジェクトのフォルダーが見つかりません．")
		}
		parent := filepath.Dir(current)
		if samePath(parent, current) {
			return nil
		}
		current = parent
	}
}

func (a *App) protectedProjectDeletionRoot(root string) bool {
	if samePath(root, filepath.Dir(root)) {
		return true
	}
	protected := []string{a.options.ConfigDir}
	if home, err := os.UserHomeDir(); err == nil && home != "" {
		protected = append(protected, home)
	}
	if executable, err := os.Executable(); err == nil && executable != "" {
		protected = append(protected, executable)
	}
	for _, path := range protected {
		if projectTreeContains(root, path) {
			return true
		}
		if canonical, err := filepath.EvalSymlinks(path); err == nil && projectTreeContains(root, canonical) {
			return true
		}
	}
	// App-owned settings below the configuration folder cannot be registered as
	// disposable manuscript folders either.
	if projectTreeContains(a.options.ConfigDir, root) {
		return true
	}
	if canonical, err := filepath.EvalSymlinks(a.options.ConfigDir); err == nil && projectTreeContains(canonical, root) {
		return true
	}
	return false
}

func (a *App) projectDeletionRootLocked(raw string) (string, error) {
	if !filepath.IsAbs(raw) || strings.ContainsRune(raw, '\x00') {
		return "", fail(http.StatusBadRequest, "フォルダーの絶対パスを入力してください．")
	}
	root := ""
	if a.project != nil && samePath(a.project.Root, raw) {
		root = a.project.Root
	} else {
		for _, recent := range a.config.RecentProjects {
			if samePath(recent, raw) {
				root = recent
				break
			}
		}
	}
	if root == "" {
		return "", fail(http.StatusForbidden, "開いているプロジェクトか，最近使ったプロジェクトを選んでください．")
	}
	root = filepath.Clean(root)
	if a.protectedProjectDeletionRoot(root) {
		return "", fail(http.StatusForbidden, "ホーム，設定，アプリのフォルダーを含む場所は削除できません．原稿だけを含むプロジェクトを選んでください．")
	}
	if a.project != nil && !samePath(root, a.project.Root) && (projectTreeContains(root, a.project.Root) || projectTreeContains(a.project.Root, root)) {
		return "", fail(http.StatusConflict, "開いている別のプロジェクトとフォルダーが重なっています．削除するプロジェクトを開いてから操作してください．")
	}
	if err := validateDeletionRoot(root); err != nil {
		return "", err
	}
	return root, nil
}

func (a *App) deletedProjectRootsLocked(root string) []string {
	registered := map[string]bool{root: true}
	for _, recent := range a.config.RecentProjects {
		if projectTreeContains(root, recent) {
			registered[recent] = true
		}
	}
	for project := range a.config.Projects {
		if projectTreeContains(root, project) {
			registered[project] = true
		}
	}
	roots := make([]string, 0, len(registered))
	for project := range registered {
		roots = append(roots, project)
	}
	sort.Strings(roots)
	return roots
}

func (a *App) checkedProjectStoragePath(key string) (string, error) {
	path, err := a.storagePath(key)
	if err != nil {
		return "", err
	}
	base, err := filepath.EvalSymlinks(a.options.ConfigDir)
	if err != nil {
		return "", err
	}
	relative, err := filepath.Rel(a.options.ConfigDir, path)
	if err != nil {
		return "", err
	}
	checked, info, err := entryTreePath(base, filepath.ToSlash(relative))
	if err != nil {
		return "", err
	}
	if info.IsDir() {
		return "", fail(http.StatusInternalServerError, "保存した草稿や編集位置のファイルを読み取れません．")
	}
	return checked, nil
}

func projectDraftPaths(value json.RawMessage) ([]string, error) {
	result := []string{}
	if len(value) == 0 || string(value) == "null" {
		return result, nil
	}
	var object map[string]json.RawMessage
	if err := json.Unmarshal(value, &object); err != nil {
		return nil, fail(http.StatusInternalServerError, "保存した草稿のファイル名を読み取れません．草稿を確認してから削除してください．")
	}
	if entries, ok := object["entries"]; ok {
		var drafts []struct {
			Path string `json:"path"`
		}
		if err := json.Unmarshal(entries, &drafts); err != nil {
			return nil, fail(http.StatusInternalServerError, "保存した草稿のファイル名を読み取れません．草稿を確認してから削除してください．")
		}
		for _, draft := range drafts {
			path := strings.ReplaceAll(draft.Path, `\`, "/")
			if path == "" || strings.ContainsRune(path, '\x00') || !filepath.IsLocal(filepath.FromSlash(path)) {
				return nil, fail(http.StatusInternalServerError, "保存した草稿のファイル名を読み取れません．草稿を確認してから削除してください．")
			}
			result = append(result, path)
		}
	} else {
		// Earlier versions stored drafts in an object keyed by the file path.
		for path, data := range object {
			var draft map[string]json.RawMessage
			if json.Unmarshal(data, &draft) == nil && len(draft["content"]) > 0 {
				result = append(result, strings.ReplaceAll(path, `\`, "/"))
			}
		}
	}
	return result, nil
}

// Timestamps and selection offsets belong to the editor session. Rewriting
// these fields alone does not change the drafts the user is about to delete.
func draftDeletionRevision(value json.RawMessage) string {
	var envelope map[string]json.RawMessage
	if len(value) == 0 || string(value) == "null" {
		return revision(nil)
	}
	if json.Unmarshal(value, &envelope) != nil {
		return revision(value)
	}
	var drafts []string
	if raw, ok := envelope["entries"]; ok {
		var entries []map[string]json.RawMessage
		if json.Unmarshal(raw, &entries) != nil {
			return revision(value)
		}
		for _, entry := range entries {
			delete(entry, "updatedAt")
			delete(entry, "selection")
			data, _ := json.Marshal(entry)
			drafts = append(drafts, string(data))
		}
		sort.Strings(drafts)
		if len(drafts) == 0 {
			return revision(nil)
		}
		data, _ := json.Marshal(drafts)
		return revision(data)
	}
	delete(envelope, "updatedAt")
	if len(envelope) == 0 {
		return revision(nil)
	}
	data, _ := json.Marshal(envelope)
	return revision(data)
}

// Callers hold both a.mu and a.uiMu. Draft content is part of the revision, so
// a new draft after the preview requires the same confirmation as a new file.
func (a *App) projectDeletionWithDraftsLocked(root string, entry projectEntry) (projectDeletion, error) {
	var err error
	result := projectDeletion{
		Path: root, Name: filepath.Base(root), FileCount: entry.FileCount, DirectoryCount: entry.DirectoryCount,
		Size: entry.Size, Entries: append([]projectEntryItem{}, entry.Entries...), DraftPaths: []string{},
		entry: entry, projects: a.deletedProjectRootsLocked(root), draftRevisions: map[string]string{},
	}
	hash := sha256.New()
	_, _ = fmt.Fprintf(hash, "%s\x00%s\n", root, entry.Revision)
	paths := map[string]bool{}
	for _, project := range result.projects {
		key := "drafts:" + a.projectDataRoot(project)
		path, pathErr := a.checkedProjectStoragePath(key)
		var value json.RawMessage
		if pathErr == nil {
			value, err = readStoredUIValue(path, key)
			if err != nil {
				return result, err
			}
		} else if !errors.Is(pathErr, os.ErrNotExist) {
			return result, pathErr
		}
		result.draftRevisions[project] = draftDeletionRevision(value)
		_, _ = fmt.Fprintf(hash, "%s\x00%s\n", project, result.draftRevisions[project])
		drafts, err := projectDraftPaths(value)
		if err != nil {
			return result, err
		}
		prefix, err := filepath.Rel(root, project)
		if err != nil {
			return result, err
		}
		for _, draft := range drafts {
			if prefix == "." {
				paths[draft] = true
			} else {
				paths[filepath.ToSlash(prefix)+"/"+draft] = true
			}
		}
	}
	for path := range paths {
		result.DraftPaths = append(result.DraftPaths, path)
	}
	sort.Strings(result.DraftPaths)
	result.Revision = hex.EncodeToString(hash.Sum(nil))
	return result, nil
}

func (a *App) clearDeletedProjectLocked() {
	a.project = nil
	a.build = nil
	a.lastPDF, a.lastPDFID, a.lastPDFMain = "", "", ""
	a.lastPDFChanged = false
	a.lastPDFMarkdownInputs = nil
	a.pdfVersions = make(map[string]string)
	a.pdfMains = make(map[string]string)
	a.pdfOrder = nil
	a.compiledPDFs = make(map[string]CompiledPDF)
	a.synctexVersions = make(map[string]*synctexVersion)
}

func (a *App) removeDeletedProjectCache(root string) error {
	base, err := filepath.EvalSymlinks(a.options.ConfigDir)
	if err != nil {
		return err
	}
	relative, err := filepath.Rel(a.options.ConfigDir, a.projectCacheDirectory(root))
	if err != nil {
		return err
	}
	a.cacheMu.Lock()
	defer a.cacheMu.Unlock()
	// This folder contains replaceable PDF previews and their indexes. Hold the
	// cache writer lock and remove directory entries without reading PDF bytes
	// or comparing timestamps that may change during a preview.
	cachePath, info, err := entryTreePath(base, filepath.ToSlash(relative))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !info.IsDir() {
		return fmt.Errorf("PDF cache is not a directory: %s", cachePath)
	}
	cache, err := os.OpenRoot(cachePath)
	if err != nil {
		return err
	}
	files, err := os.ReadDir(cachePath)
	if err == nil {
		for _, file := range files {
			// A cache is flat. Remove the entry itself, never follow a child link.
			if err = cache.Remove(file.Name()); errors.Is(err, os.ErrNotExist) {
				err = nil
			}
			if err != nil {
				break
			}
		}
	}
	closeErr := cache.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	latest, err := os.Lstat(cachePath)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	if !os.SameFile(info, latest) {
		return fmt.Errorf("PDF cache directory was replaced: %s", cachePath)
	}
	return platform.RemoveEmptyDirectory(cachePath, latest)
}

func (a *App) removeDeletedProjectStateLocked(inspection projectDeletion) error {
	config := cloneConfig(a.config)
	config.RecentProjects = []string{}
	for _, root := range a.config.RecentProjects {
		if !projectTreeContains(inspection.Path, root) {
			config.RecentProjects = append(config.RecentProjects, root)
		}
	}
	for root := range config.Projects {
		if projectTreeContains(inspection.Path, root) {
			delete(config.Projects, root)
		}
	}
	a.config = config
	if w := a.primary; w.project != nil && projectTreeContains(inspection.Path, w.project.Root) {
		w.clearDeletedProjectLocked()
	}
	for key, w := range a.workspaces {
		if projectTreeContains(inspection.Path, key) {
			w.clearDeletedProjectLocked()
			delete(a.workspaces, key)
			for id, bound := range a.tabProjects {
				if bound == w {
					delete(a.tabProjects, id)
				}
			}
		}
	}
	var failures []error
	if err := a.saveConfig(config); err != nil {
		failures = append(failures, err)
	}
	for _, root := range inspection.projects {
		if err := a.removeDeletedProjectCache(root); err != nil {
			failures = append(failures, err)
		}
		for _, prefix := range []string{"drafts:", "session:"} {
			key := prefix + a.projectDataRoot(root)
			path, err := a.checkedProjectStoragePath(key)
			if errors.Is(err, os.ErrNotExist) {
				continue
			}
			if err != nil {
				failures = append(failures, err)
				continue
			}
			if prefix == "drafts:" {
				value, err := readStoredUIValue(path, key)
				if err != nil {
					failures = append(failures, err)
					continue
				}
				if draftDeletionRevision(value) != inspection.draftRevisions[root] {
					failures = append(failures, messages.Errorf("確認後に草稿が変更されたため，その草稿を残しました．"))
					continue
				}
			}
			if err := os.Remove(path); err != nil && !errors.Is(err, os.ErrNotExist) {
				failures = append(failures, err)
			}
		}
	}
	return errors.Join(failures...)
}

// Move the entire confirmed folder before unlinking any files. Until the
// detached tree is verified, it can be put back with all its sources intact.
func detachProjectForDeletion(root string, before projectEntry) (cleanup func() error, err error) {
	stage, err := os.MkdirTemp(filepath.Dir(root), ".local-tex-delete-")
	if err != nil {
		return nil, err
	}
	removeStage := func() error {
		info, err := os.Lstat(stage)
		if err != nil {
			return err
		}
		return platform.RemoveEmptyDirectory(stage, info)
	}
	moved := filepath.Join(stage, filepath.Base(root))
	if err := platform.MoveWithoutReplace(root, moved); err != nil {
		_ = removeStage()
		return nil, fail(http.StatusLocked, "フォルダーを削除できません。使用中のファイルを閉じ、フォルダーのアクセス権を確認してください: %s (%v)", root, err)
	}
	tree, err := inspectProjectTree(context.Background(), moved, nil, false)
	if err == nil && (tree.Revision != before.Revision || tree.ContentRevision != before.ContentRevision) {
		err = entryChangedError()
	}
	if err != nil {
		if undo := platform.MoveWithoutReplace(moved, root); undo != nil {
			return nil, fail(http.StatusConflict, "元の場所にフォルダーを戻せませんでした。原稿は次の場所にあります: %s (%v)", moved, undo)
		}
		_ = removeStage()
		return nil, err
	}
	return func() error {
		if err := removeVerifiedEntry(moved, tree); err != nil {
			return fmt.Errorf("%s: %w", moved, err)
		}
		return removeStage()
	}, nil
}

func (a *App) projectDeleteHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet, http.MethodDelete) {
		return
	}
	var input struct {
		Path         string `json:"path"`
		Revision     string `json:"revision"`
		Confirmation string `json:"confirmation"`
	}
	if r.Method == http.MethodGet {
		input.Path = r.URL.Query().Get("path")
	} else if err := readJSON(w, r, &input); err != nil {
		writeError(w, err)
		return
	}
	a.mu.Lock()
	root, err := a.projectDeletionRootLocked(input.Path)
	a.mu.Unlock()
	if err != nil {
		writeError(w, err)
		return
	}
	stream := r.Method == http.MethodGet && strings.Contains(r.Header.Get("Accept"), "application/x-ndjson")
	var progress func(int, int, int64)
	var encode *json.Encoder
	if stream {
		w.Header().Set("Content-Type", "application/x-ndjson; charset=utf-8")
		encode = json.NewEncoder(w)
		last := time.Time{}
		progress = func(files, folders int, size int64) {
			if time.Since(last) < 250*time.Millisecond {
				return
			}
			last = time.Now()
			_ = encode.Encode(map[string]any{"files": files, "directories": folders, "bytes": size})
			if f, ok := w.(http.Flusher); ok {
				f.Flush()
			}
		}
		progress(0, 0, 0)
	}
	sendError := func(err error) {
		if stream {
			_ = encode.Encode(map[string]any{"error": messages.ErrorText(messages.LanguageFromContext(r.Context()), err)})
			return
		}
		writeError(w, err)
	}
	entry, err := inspectProjectTree(r.Context(), root, progress, r.Method == http.MethodGet)
	if err != nil {
		sendError(err)
		return
	}
	a.mu.Lock()
	a.uiMu.Lock()
	locked := true
	unlock := func() {
		if locked {
			a.uiMu.Unlock()
			a.mu.Unlock()
			locked = false
		}
	}
	defer unlock()
	again, err := a.projectDeletionRootLocked(input.Path)
	if err != nil {
		sendError(err)
		return
	}
	if !samePath(root, again) {
		sendError(entryChangedError())
		return
	}
	if r.Method == http.MethodDelete {
		if input.Confirmation != filepath.Base(root) {
			writeError(w, fail(http.StatusBadRequest, "削除するプロジェクトのフォルダー名を正確に入力してください．"))
			return
		}
		if a.projectBuildInTreeLocked(root) {
			writeError(w, fail(http.StatusConflict, "コンパイルが終了してからプロジェクトを削除してください．"))
			return
		}
	}
	inspection, err := a.projectDeletionWithDraftsLocked(root, entry)
	if err != nil {
		sendError(err)
		return
	}
	if r.Method == http.MethodGet {
		unlock()
		if stream {
			_ = encode.Encode(map[string]any{"result": inspection})
		} else {
			writeJSON(w, http.StatusOK, inspection)
		}
		return
	}
	language := messages.LanguageFromContext(r.Context())
	if input.Revision == "" || input.Revision != inspection.Revision {
		writeJSON(w, http.StatusConflict, map[string]any{
			"error":   messages.Text(language, "プロジェクトの内容や草稿が変更されました．現在の項目を確認してから，もう一度削除してください．"),
			"project": inspection,
		})
		return
	}
	if err := validateDeletionRoot(root); err != nil {
		writeError(w, err)
		return
	}
	cleanup, err := detachProjectForDeletion(root, inspection.entry)
	if err != nil {
		writeError(w, err)
		return
	}
	cleanupErr := a.removeDeletedProjectStateLocked(inspection)
	result := map[string]any{
		"deleted": true, "path": root, "removedProjects": inspection.projects,
		"state": a.stateLocked(false, language),
	}
	if cleanupErr != nil {
		result["warning"] = messages.Text(language, "一部の設定，草稿，PDF の記録を消去できませんでした: %v", cleanupErr)
	}
	unlock()
	if err := cleanup(); err != nil {
		warning, _ := result["warning"].(string)
		result["warning"] = strings.TrimSpace(warning + "\n" + messages.Text(language, "プロジェクトを削除しました。一時フォルダーに残った項目をご確認ください: %v", err))
	}
	writeJSON(w, http.StatusOK, result)
}
