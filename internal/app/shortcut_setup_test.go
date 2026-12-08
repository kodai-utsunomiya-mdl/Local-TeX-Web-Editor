package app

import (
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
	"net/http"
	"path/filepath"
	"testing"
)

func TestDeferringInitialSetupSurvivesRestart(t *testing.T) {
	a, _ := testApp(t)
	a.config.ShowInitialSetup = true
	called := false
	a.shortcutCreator = func(string) (platform.ShortcutResult, error) { called = true; return platform.ShortcutResult{}, nil }
	r := apiRequest(a, http.MethodPost, "/api/initial-setup/dismiss", map[string]any{}, nil)
	if r.Code != 200 {
		t.Fatalf("dismiss: %d %s", r.Code, r.Body)
	}
	if err := a.loadConfig(); err != nil || a.config.ShowInitialSetup || called {
		t.Fatalf("defer changed shortcuts or failed to persist: %v", err)
	}
}

func TestLegacyPendingShortcutsDoNotCreateLinksOnUpgrade(t *testing.T) {
	directory := t.TempDir()
	writeTestFile(t, filepath.Join(directory, "settings.json"), []byte(`{"shortcutSetupPending":true}`))
	a, err := New(Options{ConfigDir: directory, Token: testToken})
	if err != nil {
		t.Fatal(err)
	}
	defer a.Close()
	if a.config.ShowInitialSetup {
		t.Fatal("upgrading an existing profile reopened first launch")
	}
}
