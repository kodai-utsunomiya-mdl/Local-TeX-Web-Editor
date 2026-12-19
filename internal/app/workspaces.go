package app

import (
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"time"
)

func newProjectWorkspace(shared *appShared) *App {
	w := &App{appShared: shared, pdfVersions: map[string]string{}, pdfMains: map[string]string{}, compiledPDFs: map[string]CompiledPDF{}, synctexVersions: map[string]*synctexVersion{}}
	w.routes = w.projectRoutes()
	return w
}

func (a *App) bindEditorLocked(id string, w *App) {
	if len(id) >= 16 && len(id) <= 128 {
		a.tabProjects[id] = w
	}
}

func (a *App) workspaceLocked(root string) *App {
	if a.primary.project != nil && samePath(a.primary.project.Root, root) {
		return a.primary
	}
	for _, w := range a.workspaces {
		if w.project != nil && samePath(w.project.Root, root) {
			return w
		}
	}
	return nil
}

func (a *App) openTabProjectLocked(path string) (*App, error) {
	if !filepath.IsAbs(path) {
		return nil, fail(http.StatusBadRequest, "フォルダーの絶対パスを入力してください．")
	}
	root, err := filepath.EvalSymlinks(filepath.Clean(path))
	if err != nil {
		return nil, err
	}
	if w := a.workspaceLocked(root); w != nil {
		return w, nil
	}
	w := a.primary
	if w.project != nil {
		w = newProjectWorkspace(a.appShared)
	}
	if err = w.openProjectLocked(root); err != nil {
		return nil, err
	}
	if w != a.primary {
		a.pruneWorkspacesLocked()
		a.workspaces[w.project.Root] = w
	}
	return w, nil
}

// All windows share the authenticated local server, preferences and update
// coordinator. File lists, builds, previews and in-memory source hashes belong
// to the selected project. A project hint can only restore a previously
// authorized folder; a new one must use the normal open-folder operation.
func (a *App) workspaceForRequest(r *http.Request) (*App, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	tab := r.Header.Get("X-Editor-Tab")
	// Home belongs to one browser tab. It must never inherit the default
	// workspace, its build, or a folder scan from a different tab.
	if tab != "" && r.Header.Get("X-Editor-Home") == "1" {
		if a.home == nil {
			a.home = newProjectWorkspace(a.appShared)
		}
		if r.URL.Path == "/api/state" && r.Method == http.MethodGet {
			a.bindEditorLocked(tab, a.home)
		}
		a.home.inFlight++
		return a.home, nil
	}
	raw := r.Header.Get("X-Editor-Workspace")
	if raw == "" && r.URL.Path != "/api/project/open" {
		raw = r.Header.Get("X-Project-Root")
	}
	w := a.primary
	if a.defaultWorkspace != nil && a.defaultWorkspace.project != nil {
		w = a.defaultWorkspace
	}
	if raw != "" {
		root, err := url.PathUnescape(raw)
		if err != nil {
			return nil, fail(http.StatusBadRequest, "プロジェクトのパスを読み取れません．")
		}
		id := r.Header.Get("X-Editor-Project-ID")
		if id != "" && id != a.workspaceIdentity(root) {
			for p := range a.config.Projects {
				if a.workspaceIdentity(p) == id {
					root = p
					break
				}
			}
		}
		if id != "" && id != a.workspaceIdentity(root) && r.URL.Path != "/api/project/open" {
			return nil, fail(http.StatusConflict, "別の画面でプロジェクトが切り替わりました．編集中の内容を確認してから，この画面を開き直してください．")
		}
		if found := a.workspaceLocked(root); found != nil {
			w = found
		} else if tab != "" && r.URL.Path == "/api/state" && filepath.IsAbs(root) {
			if _, known := a.config.Projects[root]; known {
				if _, err = os.Stat(root); err == nil {
					w, err = a.openTabProjectLocked(root)
					if err != nil {
						return nil, err
					}
				}
			}
		}
	} else if bound := a.tabProjects[tab]; bound != nil {
		w = bound
	}
	// A request issued by the old project can arrive after a successful open.
	// It may read that workspace but must not change the tab selection back.
	if tab != "" && a.tabProjects[tab] == nil && r.URL.Path != "/api/project/open" {
		a.bindEditorLocked(tab, w)
	}
	w.inFlight++
	w.lastUse = time.Now()
	return w, nil
}

func (a *App) anyWorkspaceBuildingLocked() bool {
	if a.primary != nil && a.primary.isRunningLocked() {
		return true
	}
	for _, w := range a.workspaces {
		if w.isRunningLocked() {
			return true
		}
	}
	return false
}

func (a *App) stopWorkspaceBuilds() {
	a.mu.Lock()
	ws := []*App{a.primary}
	for _, w := range a.workspaces {
		ws = append(ws, w)
	}
	a.mu.Unlock()
	for _, w := range ws {
		if w != nil {
			_ = w.stopBuild()
		}
	}
}

// Reopening an idle project restores its saved state and compiled previews.
func (a *App) pruneWorkspacesLocked() {
	if len(a.workspaces) < 8 {
		return
	}
	active := map[*App]bool{}
	for _, w := range a.tabProjects {
		active[w] = true
	}
	var key string
	var oldest time.Time
	for k, w := range a.workspaces {
		if w == a.defaultWorkspace || w.inFlight != 0 || active[w] || w.isRunningLocked() {
			continue
		}
		if key == "" || w.lastUse.Before(oldest) {
			key, oldest = k, w.lastUse
		}
	}
	if key != "" {
		delete(a.workspaces, key)
	}
}
func (a *App) projectBuildInTreeLocked(root string) bool {
	if w := a.primary; w.project != nil && projectTreeContains(root, w.project.Root) && w.isRunningLocked() {
		return true
	}
	for _, w := range a.workspaces {
		if w.project != nil && projectTreeContains(root, w.project.Root) && w.isRunningLocked() {
			return true
		}
	}
	return false
}
