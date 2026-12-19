package app

import (
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

func identityPath(root string) string {
	p := filepath.Clean(root)
	if runtime.GOOS == "windows" {
		return strings.ToLower(p)
	}
	return p
}
func (a *App) projectDataRoot(root string) string {
	if value, ok := a.dataRoots.Load(identityPath(root)); ok {
		return value.(string)
	}
	return root
}
func (a *App) workspaceIdentity(root string) string { return revision([]byte(a.projectDataRoot(root))) }
func (a *App) loadDataRoots(c configuration) {
	for k, v := range c.DataRoots {
		a.dataRoots.Store(identityPath(k), v)
	}
}
func (a *App) physicalStorageKey(key string) string {
	for _, pre := range []string{"drafts:", "session:"} {
		if strings.HasPrefix(key, pre) {
			return pre + a.projectDataRoot(strings.TrimPrefix(key, pre))
		}
	}
	return key
}

type renameJournal struct {
	From, To, Before string
	After            configuration
}

func configDigest(c configuration) string { data, _ := json.Marshal(c); return revision(data) }
func recoverProjectRename(dir string) error {
	journal := filepath.Join(dir, "project-rename.pending.json")
	if _, err := os.Lstat(journal); errors.Is(err, os.ErrNotExist) {
		return nil
	} else if err != nil {
		return err
	}
	b, e := readCacheFile(journal, 2<<20)
	if errors.Is(e, os.ErrNotExist) {
		return nil
	}
	if e != nil {
		return e
	}
	var change renameJournal
	if e = json.Unmarshal(b, &change); e != nil {
		return e
	}
	current, _, e := readConfig(dir)
	if e != nil {
		return e
	}
	if configDigest(current) == configDigest(change.After) {
		return os.Remove(journal)
	}
	if configDigest(current) != change.Before {
		return errors.New("プロジェクト名の変更中に設定が更新されました．保存先を確認してください．")
	}
	_, old := os.Lstat(change.From)
	after, newErr := os.Lstat(change.To)
	if old == nil && errors.Is(newErr, os.ErrNotExist) {
		return os.Remove(journal)
	}
	if errors.Is(old, os.ErrNotExist) && newErr == nil && after.IsDir() {
		data, e := json.Marshal(change.After)
		if e != nil {
			return e
		}
		if e = writeAtomic(filepath.Join(dir, "settings.json"), data, 0600); e != nil {
			return e
		}
		return os.Remove(journal)
	}
	return errors.New("プロジェクト名の変更前後のフォルダーを確認できません．")
}
func (a *App) renameProjectHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	var input struct{ Path, Name string }
	if e := readJSON(w, r, &input); e != nil {
		writeError(w, e)
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	root := filepath.Clean(input.Path)
	if !filepath.IsAbs(root) || (a.workspaceLocked(root) == nil && !containsProject(a.config.RecentProjects, root)) {
		writeError(w, fail(403, "開いているプロジェクトか，最近使ったプロジェクトを選んでください．"))
		return
	}
	name, e := cleanRelative(input.Name)
	if e != nil || strings.Contains(name, "/") || name != input.Name {
		writeError(w, fail(400, "新しいフォルダー名を一つ入力してください．"))
		return
	}
	if e = validateDeletionRoot(root); e != nil {
		writeError(w, e)
		return
	}
	if a.protectedProjectDeletionRoot(root) {
		writeError(w, fail(403, "このフォルダーの名前は変更できません．"))
		return
	}
	dest := filepath.Join(filepath.Dir(root), name)
	if root == dest || samePath(root, dest) {
		writeError(w, fail(400, "別のフォルダー名を入力してください．"))
		return
	}
	if _, e = os.Lstat(dest); e == nil {
		writeError(w, fail(409, "同名のフォルダーまたはファイルがすでにあります．"))
		return
	} else if !errors.Is(e, os.ErrNotExist) {
		writeError(w, e)
		return
	}
	if a.projectBuildInTreeLocked(root) {
		writeError(w, fail(409, "コンパイルが終了してからプロジェクト名を変更してください．"))
		return
	}
	a.uiMu.Lock()
	defer a.uiMu.Unlock()
	config := cloneConfig(a.config)
	roots := a.deletedProjectRootsLocked(root)
	rebase := func(old string) string { rel, _ := filepath.Rel(root, old); return filepath.Join(dest, rel) }
	for _, old := range roots {
		next := rebase(old)
		if _, exists := config.Projects[next]; exists {
			writeError(w, fail(409, "変更先の名前には別のプロジェクトの設定があります．"))
			return
		}
		config.DataRoots[next] = a.projectDataRoot(old)
		// A later, unrelated project at the vacated path must get fresh storage.
		key, e := randomID()
		if e != nil {
			writeError(w, e)
			return
		}
		config.DataRoots[old] = "project-" + key
		if v, ok := config.Projects[old]; ok {
			config.Projects[next] = v
			delete(config.Projects, old)
		}
	}
	for i, old := range config.RecentProjects {
		if projectTreeContains(root, old) {
			config.RecentProjects[i] = rebase(old)
		}
	}
	journal := filepath.Join(a.options.ConfigDir, "project-rename.pending.json")
	change := renameJournal{root, dest, configDigest(a.config), config}
	data, e := json.Marshal(change)
	if e != nil {
		writeError(w, e)
		return
	}
	if e = writeAtomic(journal, data, 0600); e != nil {
		writeError(w, e)
		return
	}
	if e = platform.MoveWithoutReplace(root, dest); e != nil {
		_ = os.Remove(journal)
		writeError(w, messages.Errorf("プロジェクト名を変更できません: %w", e))
		return
	}
	if e = a.saveConfig(config); e != nil {
		if undo := platform.MoveWithoutReplace(dest, root); undo != nil {
			writeError(w, fmt.Errorf("%w (rollback: %v)", e, undo))
			return
		}
		_ = os.Remove(journal)
		writeError(w, e)
		return
	}
	a.config = config
	a.loadDataRoots(config)
	ws := []*App{a.primary}
	for _, old := range roots {
		if sibling := a.workspaces[old]; sibling != nil {
			delete(a.workspaces, old)
			a.workspaces[rebase(old)] = sibling
			ws = append(ws, sibling)
		}
	}
	for _, workspace := range ws {
		if workspace.project == nil || !projectTreeContains(root, workspace.project.Root) {
			continue
		}
		workspace.project.Root = rebase(workspace.project.Root)
		workspace.listingEpoch++
		workspace.project.ListingRevision = ""
		if workspace.build != nil {
			workspace.build.project.Root = workspace.project.Root
		}
		for _, sync := range workspace.synctexVersions {
			sync.Root = workspace.project.Root
		}
	}
	_ = os.Remove(journal)
	writeJSON(w, 200, map[string]any{"oldRoot": root, "root": dest, "state": a.stateLocked(false, messages.LanguageFromContext(r.Context()))})
}
func containsProject(roots []string, root string) bool {
	for _, p := range roots {
		if samePath(root, p) {
			return true
		}
	}
	return false
}
