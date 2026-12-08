package app

import (
	"errors"
	"net/http"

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
	if len(input) != 1 || (destination != "start-menu" && destination != "desktop" && destination != "pin-start" && destination != "unpin-start" && destination != "remove-desktop") {
		writeError(w, fail(http.StatusBadRequest, "ショートカットの操作を選んでください。"))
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
	result.Message = messages.Text(messages.LanguageFromContext(r.Context()), result.Message)
	writeJSON(w, http.StatusOK, result)
}

func (a *App) dismissInitialSetupHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodPost) {
		return
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.config.ShowInitialSetup {
		config := cloneConfig(a.config)
		config.ShowInitialSetup = false
		if err := a.saveConfig(config); err != nil {
			writeError(w, err)
			return
		}
		a.config = config
	}
	writeJSON(w, http.StatusOK, map[string]bool{"dismissed": true})
}
