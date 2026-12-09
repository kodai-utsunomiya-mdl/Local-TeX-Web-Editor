package app

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"time"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

// Each editor tab observes the application through an authenticated stream.
// Tabs may freeze or be discarded while the user works elsewhere. Ending a
// stream only releases that request; Quit or an OS exit ends the application.
func (a *App) otherEditorsLocked(current string) int {
	a.editorsMu.Lock()
	defer a.editorsMu.Unlock()
	count := len(a.connectedEditors)
	if a.connectedEditors[current] > 0 {
		count--
	}
	return count
}

func (a *App) browserSessionHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet) {
		return
	}
	if _, ok := w.(http.Flusher); !ok {
		writeError(w, fail(http.StatusInternalServerError, "ブラウザとの接続を開始できません．"))
		return
	}
	a.mu.Lock()
	if a.closed {
		a.mu.Unlock()
		writeError(w, fail(http.StatusServiceUnavailable, "アプリを起動し直してください．"))
		return
	}
	id := r.URL.Query().Get("clientId")
	if len(id) >= 16 && len(id) <= 128 {
		a.editorsMu.Lock()
		if a.connectedEditors == nil {
			a.connectedEditors = make(map[string]int)
		}
		a.connectedEditors[id]++
		a.editorsMu.Unlock()
		defer func() {
			a.mu.Lock()
			defer a.mu.Unlock()
			a.editorsMu.Lock()
			defer a.editorsMu.Unlock()
			a.connectedEditors[id]--
			if a.connectedEditors[id] == 0 {
				delete(a.connectedEditors, id)
				delete(a.tabProjects, id)
			}
		}()
	}
	end := a.browserEnd
	a.mu.Unlock()
	client := a.registerUpdateBrowser(r.URL.Query().Get("clientId"))
	defer a.unregisterUpdateBrowser(client)
	var events <-chan updateEvent
	if client != nil {
		events = client.events
	}

	w.Header().Set("Content-Type", "text/event-stream; charset=utf-8")
	w.Header().Set("X-Accel-Buffering", "no")
	controller := http.NewResponseController(w)
	writeComment := func(comment string) bool {
		if err := controller.SetWriteDeadline(time.Now().Add(5 * time.Second)); err != nil && !errors.Is(err, http.ErrNotSupported) {
			return false
		}
		if _, err := io.WriteString(w, ": "+comment+"\n\n"); err != nil {
			return false
		}
		if err := controller.Flush(); err != nil {
			return false
		}
		_ = controller.SetWriteDeadline(time.Time{})
		return true
	}
	if !writeComment("connected") {
		return
	}
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-r.Context().Done():
			return
		case <-end:
			return
		case event := <-events:
			event.Message = messages.Text(messages.LanguageFromContext(r.Context()), event.Message)
			data, err := json.Marshal(event)
			if err != nil {
				return
			}
			_ = controller.SetWriteDeadline(time.Now().Add(5 * time.Second))
			if _, err := w.Write(append(append([]byte("data: "), data...), []byte("\n\n")...)); err != nil {
				return
			}
			if err := controller.Flush(); err != nil {
				return
			}
			_ = controller.SetWriteDeadline(time.Time{})
		case <-ticker.C:
			if !writeComment("keepalive") {
				return
			}
		}
	}
}

// CloseBrowserSessions ends the open responses before http.Server.Shutdown
// waits for handlers. The application no longer accepts requests after this.
func (a *App) CloseBrowserSessions() {
	a.mu.Lock()
	a.closeBrowserSessionsLocked()
	a.mu.Unlock()
}

func (a *App) closeBrowserSessionsLocked() {
	a.availabilityMu.Lock()
	a.closed = true
	a.availabilityMu.Unlock()
	if a.browserEnd != nil {
		close(a.browserEnd)
		a.browserEnd = nil
	}
}

func (a *App) requestShutdown() {
	a.shutdownOnce.Do(func() {
		a.CloseBrowserSessions()
		platform.CancelFolderPicker()
		platform.CancelSavePicker()
		a.cancelTeXSetup()
		_ = a.stopBuild()
		if a.options.Shutdown != nil {
			a.options.Shutdown()
		}
	})
}
