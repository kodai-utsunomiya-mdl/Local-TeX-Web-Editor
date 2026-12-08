package app

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

var packageFileName = regexp.MustCompile("^[A-Za-z0-9][A-Za-z0-9._+-]{0,127}\\.(sty|cls)$")

func texFileOwners(reader io.Reader, name string) ([]string, error) {
	scanner := bufio.NewScanner(reader)
	scanner.Buffer(make([]byte, 64<<10), 1<<20)
	var owners []string
	pkg := ""
	runfiles := false
	for scanner.Scan() {
		line := scanner.Text()
		if strings.HasPrefix(line, "name ") {
			pkg = strings.TrimSpace(line[5:])
			runfiles = false
		}
		if !strings.HasPrefix(line, " ") {
			runfiles = strings.HasPrefix(line, "runfiles ")
			continue
		}
		if runfiles && strings.HasSuffix(line, "/"+name) && texSetupPackageName.MatchString(pkg) {
			owners = append(owners, pkg)
			runfiles = false
		}
	}
	sort.Strings(owners)
	return owners, scanner.Err()
}

func ownersInTeXDatabase(env TeXEnvironment, relative, name string) ([]string, error) {
	path, info, err := entryTreePath(env.Directory, relative)
	if err != nil {
		return nil, err
	}
	if info.IsDir() || info.Size() > 64<<20 {
		return nil, entryChangedError()
	}
	file, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer file.Close()
	now, err := file.Stat()
	if err != nil || !os.SameFile(info, now) {
		return nil, entryChangedError()
	}
	return texFileOwners(io.LimitReader(file, 64<<20), name)
}

func (a *App) searchTeXFile(ctx context.Context, env TeXEnvironment, file, repository string) ([]string, string, error) {
	args := []string{"search", "--global", "--file", "/" + regexp.QuoteMeta(file) + "$"}
	if repository != "" {
		args = append([]string{"--repository", repository}, args...)
	}
	cmd, cleanup, err := texSetupToolCommand(ctx, env.Bin, a.options.ConfigDir, env.Managed, "tlmgr", args...)
	if err != nil {
		return nil, "", err
	}
	defer cleanup()
	cmd.Dir = env.Directory
	platform.PrepareCommand(cmd)
	cmd.Cancel = func() error { return platform.StopProcess(cmd.Process) }
	cmd.WaitDelay = 2 * time.Second
	var stdout, stderr texManagementOutput
	cmd.Stdout, cmd.Stderr = &stdout, &stderr
	err = cmd.Run()
	output := readableLog(stdout.data, true)
	log := output + readableLog(stderr.data, true)
	if ctx.Err() != nil {
		return nil, log, ctx.Err()
	}
	if err != nil || stdout.full || stderr.full {
		return nil, log, messages.Errorf("TeX の配布元からファイルを検索できませんでした: %s", log)
	}
	var owners []string
	pkg := ""
	for _, line := range strings.Split(output, "\n") {
		line = strings.TrimSpace(line)
		if strings.HasSuffix(line, ":") {
			pkg = strings.TrimSuffix(line, ":")
			continue
		}
		if texSetupPackageName.MatchString(pkg) && strings.HasSuffix(line, "/"+file) {
			owners = append(owners, pkg)
			pkg = ""
		}
	}
	sort.Strings(owners)
	return owners, log, nil
}

func (a *App) lookupTeXFile(ctx context.Context, env TeXEnvironment, name string, localOnly bool) ([]string, error) {
	owners, err := ownersInTeXDatabase(env, "tlpkg/texlive.tlpdb", name)
	if err != nil || len(owners) > 0 {
		return owners, err
	}
	// tlmgr caches the main repository database alongside the installed one.
	// Prefer a known file provider from the newest cache; search the selected
	// repository when no cached record supplies the requested filename.
	dir := filepath.Join(env.Directory, "tlpkg")
	entries, err := os.ReadDir(dir)
	if err != nil {
		return nil, err
	}
	newest := ""
	var modified time.Time
	for _, entry := range entries {
		if !strings.HasPrefix(entry.Name(), "texlive.tlpdb.main.") || entry.IsDir() {
			continue
		}
		info, e := entry.Info()
		if e != nil {
			return nil, e
		}
		if info.ModTime().After(modified) {
			newest, modified = entry.Name(), info.ModTime()
		}
	}
	if newest != "" {
		owners, err = ownersInTeXDatabase(env, "tlpkg/"+newest, name)
		if err != nil && !errors.Is(err, os.ErrNotExist) {
			return nil, err
		}
		if len(owners) > 0 {
			return owners, nil
		}
	}
	if localOnly {
		return nil, nil
	}
	owners, log, err := a.searchTeXFile(ctx, env, name, "")
	if err != nil && ctx.Err() == nil {
		repo, e := installedTeXRepository(env.Directory)
		if e == nil {
			if fallback := archivedTeXRepository(repo, log); fallback != "" {
				owners, _, err = a.searchTeXFile(ctx, env, name, fallback)
			}
		}
	}
	return owners, err
}

func (a *App) texPackageLookupHandler(w http.ResponseWriter, r *http.Request) {
	if !requireMethod(w, r, http.MethodGet) {
		return
	}
	name := r.URL.Query().Get("file")
	if !packageFileName.MatchString(name) {
		writeError(w, fail(400, "TeX のスタイルまたはクラスのファイル名を確認してください。"))
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), 75*time.Second)
	defer cancel()
	env, err := a.currentTeXEnvironment(ctx)
	if err != nil {
		writeError(w, err)
		return
	}
	inventory, err := readInstalledTeXPackages(env)
	if err != nil {
		writeError(w, err)
		return
	}
	names, err := a.lookupTeXFile(ctx, env, name, r.URL.Query().Get("local") == "1")
	if err != nil {
		writeError(w, err)
		return
	}
	installed := map[string]bool{}
	for _, p := range inventory.Packages {
		installed[p.Name] = true
	}
	candidates := []map[string]any{}
	for _, p := range names {
		candidates = append(candidates, map[string]any{"name": p, "installed": installed[p]})
	}
	writeJSON(w, 200, map[string]any{"file": name, "candidates": candidates, "environment": env, "directory": env.Directory, "revision": inventory.Revision})
}
