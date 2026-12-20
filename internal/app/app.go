package app

import (
	"crypto/subtle"
	"encoding/json"
	"errors"
	"io"
	"mime"
	"net"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"time"
	"unicode/utf8"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

const maxTextSize = 8 << 20

type Options struct {
	RestoreOnFirstRequest bool
	ConfigDir             string
	ProjectPath           string
	TexBin                string
	Token                 string
	Version               string
	InstallationError     error
	Shutdown              func()
	RecordLifecycle       func(string)
}

type App struct {
	*appShared
	routes                http.Handler
	inFlight              int
	lastUse               time.Time
	compileSources        sourceRevisionCache // accessed only by the active compilation
	lastLargeScan         time.Time
	listingEpoch          uint64
	project               *Project
	build                 *buildRun
	lastPDF               string
	lastPDFID             string
	lastPDFMain           string
	lastPDFChanged        bool
	lastPDFMarkdownInputs map[string]bool
	pdfVersions           map[string]string
	pdfMains              map[string]string
	pdfOrder              []string
	compiledPDFs          map[string]CompiledPDF
	synctexVersions       map[string]*synctexVersion
}

type appShared struct {
	dataRoots            sync.Map
	defaultWorkspace     *App
	home                 *App
	primary              *App
	workspaces           map[string]*App
	tabProjects          map[string]*App
	editorsMu            sync.Mutex
	connectedEditors     map[string]int
	settingsMu           sync.RWMutex
	settingsResetPending bool
	folderPickerRequests int
	uiMu                 sync.Mutex
	mu                   sync.Mutex
	cacheMu              sync.RWMutex
	shortcutMu           sync.Mutex
	startupMu            sync.Mutex
	startupHooks         *startupHooks
	templateMu           sync.Mutex
	shortcutCreator      func(string) (platform.ShortcutResult, error)
	saveFilePicker       fileSavePicker
	options              Options
	packageIdentity      *platform.PackageIdentity
	config               configuration
	restoreRecentOnce    sync.Once
	recentToRestore      string
	texSetup             *texSetupRun
	texSetupHooks        *texSetupHooks
	texSetupMu           sync.Mutex
	texEnvironment       *TeXEnvironment
	availabilityMu       sync.RWMutex
	address              string
	closed               bool
	shutdownOnce         sync.Once
	workers              sync.WaitGroup
	synctexSlots         chan struct{}
	browserEnd           chan struct{}
	updates              *applicationUpdates
	updateApplying       bool
}

type State struct {
	SettingsGeneration     string                    `json:"settingsGeneration"`
	DraftsGeneration       string                    `json:"draftsGeneration"`
	Version                string                    `json:"version"`
	ExecutablePath         string                    `json:"executablePath"`
	InstallationError      string                    `json:"installationError,omitempty"`
	Platform               string                    `json:"platform"`
	Architecture           string                    `json:"architecture"`
	PackageIdentity        *platform.PackageIdentity `json:"packageIdentity,omitempty"`
	TexBin                 string                    `json:"texBin"`
	TexPackages            TeXPackageStatus          `json:"texPackages"`
	TexSetup               TeXSetupState             `json:"texSetup"`
	Latexmk                string                    `json:"latexmk"`
	ToolError              string                    `json:"toolError,omitempty"`
	Synctex                string                    `json:"synctex"`
	SynctexError           string                    `json:"synctexError,omitempty"`
	SynctexInstallCommands []string                  `json:"synctexInstallCommands"`
	ShowInitialSetup       bool                      `json:"showInitialSetup,omitempty"`
	ShortcutsSupported     bool                      `json:"shortcutsSupported"`
	Project                *Project                  `json:"project"`
	ProjectStatus          *ProjectStatus            `json:"projectStatus"`
	RecentProjects         []string                  `json:"recentProjects"`
	RecentProjectStatuses  []ProjectStatus           `json:"recentProjectStatuses"`
	Build                  *Build                    `json:"build"`
	CompiledPDFs           []CompiledPDF             `json:"compiledPDFs"`
}

type apiError struct {
	status  int
	message *messages.Message
}

func (e *apiError) Error() string { return e.message.Error() }

func (e *apiError) Unwrap() error { return e.message }

func (e *apiError) LocalizedMessage(language string) string {
	return e.message.LocalizedMessage(language)
}

func fail(status int, format string, args ...any) error {
	return &apiError{status, messages.Errorf(format, args...)}
}

func New(options Options) (*App, error) {
	if len(options.Token) < 16 {
		return nil, errors.New("the local API token must contain at least 16 characters")
	}
	if options.ConfigDir == "" {
		directories, err := platform.DefaultConfigDirectories()
		if err != nil {
			return nil, messages.Errorf("設定フォルダーを取得できません: %w", err)
		}
		options.ConfigDir = directories.Directory
	}
	identity, err := platform.CurrentPackageIdentity()
	if err != nil {
		return nil, err
	}
	options.ConfigDir, err = filepath.Abs(options.ConfigDir)
	if err != nil {
		return nil, err
	}
	if err := os.MkdirAll(options.ConfigDir, 0700); err != nil {
		return nil, messages.Errorf("設定フォルダーを作成できません: %w", err)
	}
	if err := recoverSettingsReset(options.ConfigDir); err != nil {
		return nil, err
	}
	shared := &appShared{options: options, packageIdentity: identity, synctexSlots: make(chan struct{}, 2), browserEnd: make(chan struct{}), workspaces: map[string]*App{}, tabProjects: map[string]*App{}}
	a := newProjectWorkspace(shared)
	shared.primary = a
	if err := recoverProjectRename(a.options.ConfigDir); err != nil {
		return nil, err
	}
	if err := a.loadConfig(); err != nil {
		return nil, err
	}
	a.loadDataRoots(a.config)
	a.initApplicationUpdates()
	if options.TexBin != "" {
		a.config.TexBin = options.TexBin
	}
	if options.ProjectPath != "" {
		if err := a.openProjectLocked(options.ProjectPath); err != nil {
			return nil, err
		}
	} else if len(a.config.RecentProjects) > 0 {
		// An unavailable recent folder should still allow the user to open another one.
		if options.RestoreOnFirstRequest {
			a.recentToRestore = a.config.RecentProjects[0]
		} else {
			_ = a.openProjectLocked(a.config.RecentProjects[0])
		}
	}
	return a, nil
}

// SetAddress receives the actual address of the listening loopback socket.
func (a *App) SetAddress(address string) {
	address = strings.TrimPrefix(address, "http://")
	address = strings.TrimSuffix(address, "/")
	a.mu.Lock()
	a.availabilityMu.Lock()
	a.address = strings.ToLower(address)
	a.availabilityMu.Unlock()
	a.mu.Unlock()
}

func (a *App) Close() error {
	if a.updates != nil {
		a.updates.cancel()
		a.updates.mu.Lock()
		if a.updates.attempt != nil {
			a.updates.attempt.timer.Stop()
			a.updates.attempt = nil
		}
		a.updates.mu.Unlock()
	}
	a.mu.Lock()
	setupRunning := a.isTeXSetupRunningLocked()
	var setupDone <-chan struct{}
	if setupRunning {
		setupDone = a.texSetup.done
	}
	a.mu.Unlock()
	a.CloseBrowserSessions()
	platform.CancelFolderPicker()
	platform.CancelSavePicker()
	a.cancelTeXSetup()
	a.stopWorkspaceBuilds()
	if setupDone != nil {
		<-setupDone
	}
	done := make(chan struct{})
	go func() {
		a.workers.Wait()
		if a.updates != nil {
			a.updates.storeSelection.Close()
		}
		close(done)
	}()
	wait := 15 * time.Second
	if setupRunning {
		wait = time.Minute
	}
	select {
	case <-done:
		return nil
	case <-time.After(wait):
		return messages.Errorf("コンパイルの停止を待っています．")
	}
}

func (a *App) Handler() http.Handler {
	return a.authenticate(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/project/opened" {
			a.openedProjectHandler(w, r)
			return
		}
		workspace, err := a.workspaceForRequest(r)
		if err != nil {
			writeError(w, err)
			return
		}
		defer func() { a.mu.Lock(); workspace.inFlight--; a.mu.Unlock() }()
		workspace.routes.ServeHTTP(w, r)
	}))
}

func (a *App) projectRoutes() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("/api/state", a.stateHandler)
	mux.HandleFunc("/api/session", a.browserSessionHandler)
	a.registerUpdateHandlers(mux)
	mux.HandleFunc("/api/project/open", a.openHandler)
	mux.HandleFunc("/api/project/bibliographies", a.bibliographiesHandler)
	mux.HandleFunc("/api/project/recent", a.recentProjectHandler)
	mux.HandleFunc("/api/project/delete", a.projectDeleteHandler)
	mux.HandleFunc("/api/project/rename", a.renameProjectHandler)
	mux.HandleFunc("/api/project/pick", a.pickHandler)
	mux.HandleFunc("/api/project/import", a.projectImportHandler)
	mux.HandleFunc("/api/project/download", a.projectDownloadHandler)
	mux.HandleFunc("/api/project/manuscript-zip", a.manuscriptZipHandler)
	mux.HandleFunc("/api/project/save-as", a.projectSaveAsHandler)
	mux.HandleFunc("/api/settings", a.settingsHandler)
	mux.HandleFunc("/api/settings/reset", a.settingsResetHandler)
	mux.HandleFunc("/api/tex/setup", a.texSetupHandler)
	mux.HandleFunc("/api/tex/setup/stop", a.texSetupStopHandler)
	mux.HandleFunc("/api/tex/setup/pick", a.texSetupPickHandler)
	mux.HandleFunc("/api/tex/setup/delete", a.texSetupDeleteHandler)
	mux.HandleFunc("/api/tex/setup/uninstaller", a.texSetupUninstallerHandler)
	mux.HandleFunc("/api/tex/packages", a.texPackagesHandler)
	mux.HandleFunc("/api/tex/packages/lookup", a.texPackageLookupHandler)
	mux.HandleFunc("/api/tex/packages/remove-preview", a.texPackageRemovalPreviewHandler)
	mux.HandleFunc("/api/tex/packages/manager", a.texPackageManagerHandler)
	mux.HandleFunc("/api/initial-setup/dismiss", a.dismissInitialSetupHandler)
	mux.HandleFunc("/api/shortcuts", a.shortcutsHandler)
	mux.HandleFunc("/api/startup", a.startupHandler)
	mux.HandleFunc("/api/startup/settings", a.startupSettingsHandler)
	mux.HandleFunc("/api/storage", a.storageHandler)
	mux.HandleFunc("/api/file", a.fileHandler)
	mux.HandleFunc("/api/file/download", a.fileDownloadHandler)
	mux.HandleFunc("/api/file/save-as", a.fileSaveAsHandler)
	mux.HandleFunc("/api/entry", a.entryHandler)
	mux.HandleFunc("/api/entry/links", a.moveLinksHandler)
	mux.HandleFunc("/api/project/search", a.projectSearchHandler)
	mux.HandleFunc("/api/project/replace", a.projectReplaceHandler)
	mux.HandleFunc("/api/history", a.historyHandler)
	mux.HandleFunc("/api/history/settings", a.historySettingsHandler)
	mux.HandleFunc("/api/assets/import", a.assetImportHandler)
	mux.HandleFunc("/api/files/import", a.fileImportHandler)
	mux.HandleFunc("/api/templates", a.templatesHandler)
	mux.HandleFunc("/api/templates/files", a.fileTemplateHandler)
	mux.HandleFunc("/api/templates/from-zip", a.templateArchiveHandler)
	mux.HandleFunc("/api/templates/preview", a.templatePreviewHandler)
	mux.HandleFunc("/api/templates/source", a.templateSourceHandler)
	mux.HandleFunc("/api/templates/create-project", a.templateProjectHandler)
	mux.HandleFunc("/api/asset", a.assetHandler)
	mux.HandleFunc("/api/build", a.buildHandler)
	mux.HandleFunc("/api/build/stop", a.stopHandler)
	mux.HandleFunc("/api/pdf", a.pdfHandler)
	mux.HandleFunc("/api/pdf/delete", a.compiledPDFDeleteHandler)
	mux.HandleFunc("/api/synctex/forward", a.forwardSyncHandler)
	mux.HandleFunc("/api/synctex/inverse", a.inverseSyncHandler)
	mux.HandleFunc("/api/shutdown", a.shutdownHandler)
	mux.HandleFunc("/", func(w http.ResponseWriter, _ *http.Request) {
		writeError(w, fail(http.StatusNotFound, "API が見つかりません．"))
	})
	return mux
}

func (a *App) authenticate(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		language := messages.Language(r.Header.Get("Accept-Language"))
		w.Header().Set("Content-Language", language)
		w.Header().Add("Vary", "Accept-Language")
		r = r.WithContext(messages.WithLanguage(r.Context(), language))
		w.Header().Set("Cache-Control", "no-store")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		a.availabilityMu.RLock()
		address, closed := a.address, a.closed
		a.availabilityMu.RUnlock()
		if address == "" || closed {
			writeError(w, fail(http.StatusServiceUnavailable, "アプリを起動し直してください．"))
			return
		}
		remote, _, err := net.SplitHostPort(r.RemoteAddr)
		if err != nil || net.ParseIP(remote) == nil || !net.ParseIP(remote).IsLoopback() || !strings.EqualFold(r.Host, address) {
			writeError(w, fail(http.StatusForbidden, "この接続からは利用できません．起動時に開いた画面を使用してください．"))
			return
		}
		if origin := r.Header.Get("Origin"); origin != "" && origin != "http://"+address {
			writeError(w, fail(http.StatusForbidden, "編集画面と異なるサイトからの接続です．"))
			return
		}
		if r.Header.Get("Sec-Fetch-Site") == "cross-site" {
			writeError(w, fail(http.StatusForbidden, "編集画面から操作してください．"))
			return
		}
		token := r.Header.Get("X-Local-Token")
		if subtle.ConstantTimeCompare([]byte(token), []byte(a.options.Token)) != 1 {
			writeError(w, fail(http.StatusUnauthorized, "接続情報が一致しません．アプリを起動したときの URL を開き直してください．"))
			return
		}
		if r.URL.Path == "/api/instance" {
			if !requireMethod(w, r, http.MethodGet) {
				return
			}
			writeJSON(w, 200, map[string]any{"version": a.options.Version, "otherEditors": a.otherEditorsLocked(r.URL.Query().Get("clientId"))})
			return
		}
		// The connection probe needs neither a workspace nor settings. In
		// particular, a slow filesystem must not make the HTTP host look dead.
		if r.URL.Path == "/api/health" && r.Method == http.MethodGet {
			w.Header().Set("Cache-Control", "no-store")
			w.Header().Set("X-Local-TeX-Health", "1")
			w.WriteHeader(http.StatusNoContent)
			return
		}
		if r.URL.Path != "/api/instance" && r.URL.Path != "/api/session" {
			a.restoreRecentOnce.Do(func() {
				if a.recentToRestore == "" {
					return
				}
				a.mu.Lock()
				defer a.mu.Unlock()
				if a.project == nil && r.URL.Path != "/api/project/open" {
					_ = a.openProjectLocked(a.recentToRestore)
				}
			})
		}
		a.serveSettingsRequest(next, w, r)
	})
}

func requireMethod(w http.ResponseWriter, r *http.Request, methods ...string) bool {
	for _, method := range methods {
		if r.Method == method {
			return true
		}
	}
	w.Header().Set("Allow", strings.Join(methods, ", "))
	writeError(w, fail(http.StatusMethodNotAllowed, "この操作は受け付けていません．"))
	return false
}

func readJSON(w http.ResponseWriter, r *http.Request, target any) error {
	mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
	if err != nil || mediaType != "application/json" {
		return fail(http.StatusUnsupportedMediaType, "JSON 形式で送信してください．")
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 2*maxTextSize))
	if err != nil {
		return fail(http.StatusRequestEntityTooLarge, "送信するテキストが大きすぎます．")
	}
	if !utf8.Valid(body) {
		return fail(http.StatusBadRequest, "UTF-8 のテキストを送信してください．")
	}
	if err := json.Unmarshal(body, target); err != nil {
		return fail(http.StatusBadRequest, "送信内容を読み取れません: %v", err)
	}
	return nil
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(value)
}

func writeError(w http.ResponseWriter, err error) {
	status := http.StatusInternalServerError
	var known *apiError
	if errors.As(err, &known) {
		status = known.status
	} else if errors.Is(err, os.ErrNotExist) {
		status = http.StatusNotFound
	} else if errors.Is(err, os.ErrPermission) {
		status = http.StatusForbidden
	}
	writeJSON(w, status, map[string]string{"error": messages.ErrorText(w.Header().Get("Content-Language"), err)})
}

func (a *App) stateLocked(refresh bool, language ...string) State {
	selected := "ja"
	if len(language) > 0 {
		selected = language[0]
	}
	status := a.refreshProjectStatusLocked(refresh, selected)
	return a.stateSnapshotLocked(selected, "", status, recentProjectStatuses(a.config.RecentProjects, status, selected))
}

func (a *App) stateSnapshotLocked(selected, known string, projectStatus *ProjectStatus, recent []ProjectStatus) State {
	executable, _ := os.Executable()
	if executable != "" {
		executable, _ = filepath.Abs(executable)
	}
	result := State{
		SettingsGeneration: a.config.SettingsGeneration, DraftsGeneration: a.config.DraftsGeneration,
		Version: a.options.Version, Platform: runtime.GOOS, Architecture: runtime.GOARCH,
		PackageIdentity: a.packageIdentity,
		ExecutablePath:  executable, InstallationError: messages.ErrorText(selected, a.options.InstallationError),
		ShortcutsSupported: runtime.GOOS == "windows",
		ShowInitialSetup:   a.config.ShowInitialSetup,
		TexBin:             a.config.TexBin, RecentProjects: append([]string{}, a.config.RecentProjects...),
		TexSetup: a.texSetupSnapshotLocked(selected),
		Build:    a.buildSnapshotLocked(selected), CompiledPDFs: a.compiledPDFSnapshotLocked(),
		ProjectStatus: projectStatus, RecentProjectStatuses: recent,
	}
	if a.project != nil {
		if len(a.project.Files) > 500 && a.project.ListingRevision == "" {
			a.project.ListingRevision = projectListingRevision(a.project)
		}
		copy := *a.project
		copy.Identity = a.workspaceIdentity(copy.Root)
		if known != "" && known == copy.ListingRevision {
			copy.ListingUnchanged = true
			copy.Files, copy.Directories, copy.DirectoryModifiedAt = nil, nil, nil
		} else {
			copy.Files = append([]ProjectFile{}, copy.Files...)
			copy.Directories = append([]string{}, copy.Directories...)
			copy.DirectoryModifiedAt = make(map[string]time.Time, len(a.project.DirectoryModifiedAt))
			for path, modifiedAt := range a.project.DirectoryModifiedAt {
				copy.DirectoryModifiedAt[path] = modifiedAt
			}
		}
		result.Project = &copy
	}
	tool, bin, err := findLatexmk(a.config.TexBin)
	result.Latexmk = tool
	result.Synctex, result.SynctexError, result.SynctexInstallCommands = synctexStatus(bin, selected)
	if a.config.TexBin == "" && bin != "" {
		result.TexBin = bin
	}
	result.TexPackages = texPackagesStatus(result.TexBin)
	if err != nil {
		result.ToolError = messages.ErrorText(selected, err)
	}
	return result
}

// Multiple tabs poll independently. A large project needs one directory walk
// per interval; explicit refreshes and smaller projects are immediate.
func (a *App) refreshListingForRequest(r *http.Request) bool {
	if a.project == nil || len(a.project.Files) <= 500 {
		return true
	}
	if r.URL.Query().Get("refresh") != "1" && time.Since(a.lastLargeScan) < 10*time.Second {
		return false
	}
	a.lastLargeScan = time.Now()
	return true
}

func (a *App) stateHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet) {
		return
	}
	// A cloud folder or disconnected drive can stall a directory walk. Do
	// not serialize other tabs, autosaves or build polls behind that walk.
	lang := messages.LanguageFromContext(r.Context())
	a.mu.Lock()
	active := a.project
	var snapshot *Project
	if active != nil {
		copy := *active
		snapshot = &copy
	}
	recent := append([]string(nil), a.config.RecentProjects...)
	refresh := a.refreshListingForRequest(r)
	epoch := a.listingEpoch
	a.mu.Unlock()

	status := scanProject(snapshot, refresh, lang)
	var statuses []ProjectStatus
	if r.Header.Get("X-Editor-Background") != "1" || active == nil {
		statuses = recentProjectStatuses(recent, status, lang)
	}
	if r.Context().Err() != nil {
		return
	}
	a.mu.Lock()
	// Discard results that predate a save, rename, deletion or another scan.
	if active != a.project || (active != nil && active.Root != snapshot.Root) || epoch != a.listingEpoch {
		status = nil
		statuses = nil
	} else if active != nil && (refresh || status.Status != "available") {
		active.Files, active.Directories = snapshot.Files, snapshot.Directories
		active.DirectoryModifiedAt, active.ListingRevision = snapshot.DirectoryModifiedAt, snapshot.ListingRevision
		a.listingEpoch++
	}
	state := a.stateSnapshotLocked(lang, r.URL.Query().Get("listing"), status, statuses)
	a.mu.Unlock()
	writeJSON(w, http.StatusOK, state)
}

// After a lost response the browser still sends its former workspace hint.
// Read only the project already selected by this tab's successful open.
func (a *App) openedProjectHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet) {
		return
	}
	a.mu.Lock()
	target := a.tabProjects[r.Header.Get("X-Editor-Tab")]
	var state State
	if target != nil && target.project != nil && samePath(target.project.Root, r.URL.Query().Get("path")) {
		state = target.stateLocked(false, messages.LanguageFromContext(r.Context()))
	}
	a.mu.Unlock()
	writeJSON(w, http.StatusOK, state)
}

func (a *App) openHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	var input struct {
		Path   string `json:"path"`
		NewTab bool   `json:"newTab"`
	}
	if err := readJSON(w, r, &input); err != nil {
		writeError(w, err)
		return
	}
	a.mu.Lock()
	if a.isRunningLocked() && !(input.NewTab && r.Header.Get("X-Editor-Tab") != "") {
		a.mu.Unlock()
		writeError(w, fail(http.StatusConflict, "コンパイルが終わるか，停止してから別のプロジェクトを開いてください．"))
		return
	}
	target := a
	var err error
	if r.Header.Get("X-Editor-Tab") != "" || len(a.tabProjects) > 0 || a != a.primary {
		target, err = a.openTabProjectLocked(input.Path)
	} else {
		err = a.openProjectLocked(input.Path)
	}
	var state State
	if err == nil {
		if !input.NewTab {
			a.defaultWorkspace = target
			a.bindEditorLocked(r.Header.Get("X-Editor-Tab"), target)
		}
		state = target.stateLocked(false, messages.LanguageFromContext(r.Context()))
	}
	a.mu.Unlock()
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, state)
}

func (a *App) settingsHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPut) {
		return
	}
	var input struct {
		TeXDirectory *string `json:"texDirectory"`
		TexBin       *string `json:"texBin"`
		Main         *string `json:"main"`
		Mode         *string `json:"mode"`
	}
	if err := readJSON(w, r, &input); err != nil {
		writeError(w, err)
		return
	}
	if input.TeXDirectory != nil {
		if input.TexBin != nil {
			writeError(w, fail(400, "TeX のフォルダーは 1 つ選んでください。"))
			return
		}
		bin, err := selectedTeXBin(*input.TeXDirectory)
		if err != nil {
			writeError(w, err)
			return
		}
		input.TexBin = &bin
	}
	a.mu.Lock()
	err := a.checkProjectLocked(r.Header.Get("X-Project-Root"), true)
	if err == nil {
		err = a.updateSettingsLocked(input.TexBin, input.Main, input.Mode)
	}
	var state State
	if err == nil {
		state = a.stateLocked(false, messages.LanguageFromContext(r.Context()))
	}
	a.mu.Unlock()
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, state)
}

func (a *App) fileHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet, http.MethodPut) {
		return
	}
	var input FileDocument
	if r.Method == http.MethodPut {
		if err := readJSON(w, r, &input); err != nil {
			writeError(w, err)
			return
		}
	} else {
		input.Path = r.URL.Query().Get("path")
	}
	a.mu.Lock()
	var document FileDocument
	err := a.checkProjectLocked(r.Header.Get("X-Project-Root"), r.Method == http.MethodGet)
	if err != nil {
		// The request belongs to a different project opened in another tab.
	} else if a.project == nil {
		err = fail(http.StatusBadRequest, "原稿フォルダーを開いてください．")
	} else if r.Method == http.MethodGet {
		project, root := a.project, a.project.Root
		a.mu.Unlock()
		if _, err = inspectProjectFolder(root); err == nil {
			document, err = readDocument(root, input.Path)
		}
		a.mu.Lock()
		if project != a.project || project.Root != root {
			err = fail(http.StatusConflict, "別の画面でプロジェクトが切り替わりました．編集中の内容を確認してから，この画面を開き直してください．")
		}
	} else {
		document, err = a.saveDocumentWithHistoryLocked(input, messages.LanguageFromContext(r.Context()))
		if err == nil {
			if document.Revision != input.Revision {
				a.noteSavedSourceLocked(document.Path)
			}
			a.updateSavedEntryLocked(&document)
		}
	}
	a.mu.Unlock()
	if err != nil {
		writeError(w, err)
		return
	}
	writeJSON(w, http.StatusOK, document)
}

func (a *App) buildHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet, http.MethodPost) {
		return
	}
	if r.Method == http.MethodPost {
		var input struct {
			Main string `json:"main"`
		}
		if r.ContentLength != 0 {
			if err := readJSON(w, r, &input); err != nil {
				writeError(w, err)
				return
			}
		}
		build, err := a.startBuild(r.Header.Get("X-Project-Root"), input.Main)
		if err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, http.StatusAccepted, build)
		return
	}
	a.mu.Lock()
	if err := a.checkProjectLocked(r.Header.Get("X-Project-Root"), true); err != nil {
		a.mu.Unlock()
		writeError(w, err)
		return
	}
	build := a.buildSnapshotLocked(messages.LanguageFromContext(r.Context()))
	a.mu.Unlock()
	writeJSON(w, http.StatusOK, build)
}

func (a *App) stopHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	if err := a.stopBuild(r.Header.Get("X-Project-Root")); err != nil {
		writeError(w, err)
		return
	}
	a.mu.Lock()
	build := a.buildSnapshotLocked(messages.LanguageFromContext(r.Context()))
	a.mu.Unlock()
	writeJSON(w, http.StatusOK, build)
}

func (a *App) pdfHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet, http.MethodHead) {
		return
	}
	a.mu.Lock()
	if err := a.checkProjectLocked(r.Header.Get("X-Project-Root"), true); err != nil {
		a.mu.Unlock()
		writeError(w, err)
		return
	}
	path, buildID := a.lastPDF, a.lastPDFID
	if requested := r.URL.Query().Get("build"); requested != "" && requested != buildID {
		path, buildID = a.pdfVersions[requested], requested
		if path == "" {
			a.mu.Unlock()
			writeError(w, fail(http.StatusGone, "表示していた PDF はキャッシュから削除されました。最新の PDF を開き直してください．"))
			return
		}
	}
	a.mu.Unlock()
	if path == "" {
		writeError(w, fail(http.StatusNotFound, "PDF はまだ生成されていません．コンパイルのログを確認してください．"))
		return
	}
	file, err := platform.OpenCachedPDF(path)
	if err != nil {
		writeError(w, messages.Errorf("PDF を開けません: %w", err))
		return
	}
	defer file.Close()
	info, err := file.Stat()
	if err != nil {
		writeError(w, err)
		return
	}
	w.Header().Set("Content-Type", "application/pdf")
	w.Header().Set("Content-Disposition", "inline; filename=\"document.pdf\"")
	w.Header().Set("ETag", `"`+buildID+`"`)
	http.ServeContent(w, r, "document.pdf", info.ModTime(), file)
}

func (a *App) shutdownHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	var input struct {
		ClientID string `json:"clientId"`
		AllTabs  bool   `json:"allTabs"`
	}
	if r.ContentLength != 0 {
		if err := readJSON(w, r, &input); err != nil {
			writeError(w, err)
			return
		}
	}
	a.mu.Lock()
	if input.ClientID != "" && !input.AllTabs {
		if others := a.otherEditorsLocked(input.ClientID); others > 0 {
			a.mu.Unlock()
			writeJSON(w, http.StatusOK, map[string]any{"ok": false, "otherEditors": others})
			return
		}
	}
	if a.isTeXSetupRunningLocked() {
		if !a.texSetup.state.Cancelable {
			a.mu.Unlock()
			writeError(w, fail(http.StatusConflict, "TeX の操作が終わるまでお待ちください．OS の画面が開いている場合は，その画面で操作してください．"))
			return
		}
		a.texSetup.state.Status = "cancelling"
		a.texSetup.cancel()
	}
	a.mu.Unlock()
	a.stopWorkspaceBuilds()
	writeJSON(w, http.StatusOK, map[string]bool{"ok": true})
	if a.options.RecordLifecycle != nil {
		var event string
		switch {
		case input.ClientID == "":
			event = "quit-requested-api"
		case input.AllTabs:
			event = "quit-requested-all-tabs"
		default:
			event = "quit-requested-last-tab"
		}
		a.options.RecordLifecycle(event)
	}
	go func() {
		time.Sleep(100 * time.Millisecond)
		a.requestShutdown()
	}()
}

func (a *App) checkProjectLocked(expected string, allowUnavailable ...bool) error {
	if expected != "" {
		path, err := url.PathUnescape(expected)
		if err != nil {
			return fail(http.StatusBadRequest, "プロジェクトのパスを読み取れません．")
		}
		if a.project == nil || !samePath(a.project.Root, path) {
			return fail(http.StatusConflict, "別の画面でプロジェクトが切り替わりました．編集中の内容を確認してから，この画面を開き直してください．")
		}
	}
	if a.project != nil && !(len(allowUnavailable) > 0 && allowUnavailable[0]) {
		_, err := inspectProjectFolder(a.project.Root)
		return err
	}
	return nil
}
