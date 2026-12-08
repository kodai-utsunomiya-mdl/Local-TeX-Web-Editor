package app

import (
	"errors"
	"net/http"
	"runtime"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

func (a *App) shortcutsHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	var input map[string]string
	if err := readJSON(w, r, &input); err != nil {
		writeError(w, err)
		return
	}
	destination := input["destination"]
	if len(input) != 1 || (destination != "start-menu" && destination != "desktop" && destination != "pin-start" && destination != "dismiss-pin-offer") {
		writeError(w, fail(http.StatusBadRequest, "ショートカットの操作を選んでください。"))
		return
	}
	if destination == "dismiss-pin-offer" {
		if err := a.dismissStartPinOffer(); err != nil {
			writeError(w, err)
			return
		}
		writeJSON(w, http.StatusOK, map[string]bool{"dismissed": true})
		return
	}
	if !a.shortcutMu.TryLock() {
		writeError(w, fail(http.StatusConflict, "ショートカットを作成しています．処理が終わるまでお待ちください．"))
		return
	}
	defer a.shortcutMu.Unlock()
	a.mu.Lock()
	if a.closed {
		a.mu.Unlock()
		writeError(w, fail(http.StatusServiceUnavailable, "アプリを起動し直してください．"))
		return
	}
	a.workers.Add(1)
	create := a.shortcutCreator
	a.mu.Unlock()
	defer a.workers.Done()
	if create == nil {
		create = platform.CreateShortcut
	}
	result, err := create(destination)
	if err != nil {
		switch {
		case errors.Is(err, platform.ErrShortcutsUnsupported):
			err = fail(http.StatusNotImplemented, "%v", err)
		case errors.Is(err, platform.ErrShortcutConflict), errors.Is(err, platform.ErrLocked):
			err = fail(http.StatusConflict, "%v", err)
		}
		writeError(w, err)
		return
	}
	if destination == "pin-start" {
		if err := a.dismissStartPinOffer(); err != nil {
			writeError(w, err)
			return
		}
	}
	result.Message = messages.Text(messages.LanguageFromContext(r.Context()), result.Message)
	writeJSON(w, http.StatusOK, result)
}

func (a *App) dismissStartPinOffer() error {
	a.mu.Lock()
	defer a.mu.Unlock()
	if !a.config.ShowStartPinOffer {
		return nil
	}
	config := cloneConfig(a.config)
	config.ShowStartPinOffer = false
	if err := a.saveConfig(config); err != nil {
		return err
	}
	a.config = config
	return nil
}

func (a *App) canInitializeShortcuts() bool {
	if a.shortcutSetupCheck != nil {
		return a.shortcutSetupCheck(a.options.ConfigDir)
	}
	return runtime.GOOS == "windows" && platform.IsDefaultConfigDirectory(a.options.ConfigDir)
}

// Set up launch shortcuts once for a new Windows installation.
// Saving completion first lets later launches leave deleted shortcuts alone.
func (a *App) InitializeShortcuts() error {
	a.settingsMu.RLock()
	defer a.settingsMu.RUnlock()
	a.shortcutMu.Lock()
	defer a.shortcutMu.Unlock()
	a.mu.Lock()
	if a.closed || !a.config.ShortcutSetupPending || !a.canInitializeShortcuts() {
		a.mu.Unlock()
		return nil
	}
	config := cloneConfig(a.config)
	config.ShortcutSetupPending = false
	if err := a.saveConfig(config); err != nil {
		a.mu.Unlock()
		return messages.Errorf("ショートカットを自動で作成できませんでした．設定から作成してください．%w", err)
	}
	a.config = config
	create := a.shortcutCreator
	a.mu.Unlock()
	if create == nil {
		create = platform.CreateShortcut
	}
	var problems installationErrors
	for _, target := range []struct{ destination, message string }{
		{"start-menu", "スタートメニューにショートカットを作成できませんでした．設定から作成してください．%w"},
		{"desktop", "デスクトップにショートカットを作成できませんでした．設定から作成してください．%w"},
	} {
		if a.packageIdentity != nil && target.destination == "start-menu" {
			continue
		} // The package manifest registers the app in Start.
		if _, err := create(target.destination); err != nil {
			problems = append(problems, messages.Errorf(target.message, err))
		}
	}
	if len(problems) != 0 {
		return problems
	}
	return nil
}

func (a *App) dismissInitialSetupHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.config.ShowInitialSetup || a.config.ShowStartPinOffer {
		config := cloneConfig(a.config)
		config.ShowInitialSetup = false
		config.ShowStartPinOffer = false
		if err := a.saveConfig(config); err != nil {
			writeError(w, err)
			return
		}
		a.config = config
	}
	writeJSON(w, http.StatusOK, map[string]bool{"dismissed": true})
}
