package app

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	_ "embed"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sync"
	"time"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
)

//go:embed venue_templates.json
var venueCatalog []byte

type venueTemplate struct {
	ID, Name, Main, EN, JA, URL, SHA256, Prefix string
	Files                                       []string
	Bytes                                       int
}

var venueTemplates = sync.OnceValue(func() []venueTemplate {
	var venues []venueTemplate
	if err := json.Unmarshal(venueCatalog, &venues); err != nil {
		panic(err)
	}
	return venues
})

func (v venueTemplate) metadata(language string) projectTemplate {
	description := v.JA + "。初回は公式配布元から取得します。"
	if language == "en" {
		description = v.EN + ". Downloaded from the publisher on first use."
	}
	return projectTemplate{ID: v.ID, Name: v.Name, Description: description, Main: v.Main,
		Mode: defaultCompileMode, Builtin: true, DocumentLanguage: "en", FileCount: len(v.Files), Bytes: v.Bytes}
}

func (a *App) loadProjectTemplate(ctx context.Context, id string) (templateContents, error) {
	language := messages.LanguageFromContext(ctx)
	for _, venue := range venueTemplates() {
		if venue.ID == id {
			return venue.load(ctx, language, a.options.ConfigDir)
		}
	}
	a.templateMu.Lock()
	defer a.templateMu.Unlock()
	return a.readTemplateLocked(id, language)
}

func (v venueTemplate) matches(data []byte) bool {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:]) == v.SHA256
}

func (v venueTemplate) load(ctx context.Context, language, configDir string) (templateContents, error) {
	item := templateContents{projectTemplate: v.metadata(language), Files: make(map[string][]byte, len(v.Files))}
	cache := filepath.Join(configDir, "publisher-templates", v.SHA256+".zip")
	data, err := readBytes(cache)
	if err != nil || !v.matches(data) {
		request, err := http.NewRequestWithContext(ctx, http.MethodGet, v.URL, nil)
		if err != nil {
			return item, err
		}
		client := http.Client{Timeout: 60 * time.Second}
		response, err := client.Do(request)
		if err != nil {
			return item, fail(502, "公式テンプレートを取得できません。接続を確認してもう一度お試しください: %s", v.URL)
		}
		defer response.Body.Close()
		if response.StatusCode != http.StatusOK {
			return item, fail(502, "公式テンプレートの配布元が HTTP %d を返しました: %s", response.StatusCode, v.URL)
		}
		data, err = io.ReadAll(io.LimitReader(response.Body, maxImportedAsset+1))
		if err != nil || len(data) > maxImportedAsset || !v.matches(data) {
			return item, fail(502, "公式テンプレートの内容を確認できません。配布元をご確認ください: %s", v.URL)
		}
		if err := os.MkdirAll(filepath.Dir(cache), 0700); err != nil {
			return item, err
		}
		if err := writeAtomic(cache, data, 0600); err != nil {
			return item, err
		}
	}
	archive, err := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if err != nil {
		return item, err
	}
	for _, name := range v.Files {
		f, err := archive.Open(v.Prefix + name)
		if err != nil {
			return item, fmt.Errorf("%s: %w", v.Name, err)
		}
		content, err := io.ReadAll(io.LimitReader(f, maxImportedAsset+1))
		f.Close()
		if err != nil {
			return item, err
		}
		if len(content) > maxImportedAsset {
			return item, fail(413, "テンプレートの容量が上限を超えています。")
		}
		item.Files[name] = content
	}
	return item, nil
}
