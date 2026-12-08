package app

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strings"
)

type TeXProgramStatus struct {
	Name      string   `json:"name"`
	Path      string   `json:"path"`
	Available bool     `json:"available"`
	Packages  []string `json:"packages"`
}

type TeXPackageStatus struct {
	Bin           string             `json:"bin"`
	Manager       string             `json:"manager"`
	Year          int                `json:"year"`
	Repository    string             `json:"repository"`
	Shell         string             `json:"shell"`
	CommandPrefix string             `json:"commandPrefix"`
	Programs      []TeXProgramStatus `json:"programs"`
}

// Read program metadata without starting TeX or the package manager.
func texPackagesStatus(bin string) TeXPackageStatus {
	bin = texPackageBin(bin)
	result := TeXPackageStatus{Bin: bin, Shell: "posix", Programs: []TeXProgramStatus{}}
	managerName, extension := "tlmgr", ""
	if runtime.GOOS == "windows" {
		result.Shell, managerName, extension = "powershell", "tlmgr.bat", ".exe"
	}
	if bin != "" {
		result.Year = texLiveYear(bin)
		manager := filepath.Join(bin, managerName)
		if texProgramExists(manager) {
			result.Manager = manager
			rootBin := bin
			if resolved, err := filepath.EvalSymlinks(bin); err == nil {
				rootBin = resolved
			}
			result.Repository, _ = installedTeXRepository(filepath.Dir(filepath.Dir(rootBin)))
			result.CommandPrefix = texPackageCommand(manager, runtime.GOOS)
		}
	}
	programs := []struct {
		name     string
		packages []string
	}{
		{"latexmk", []string{"latexmk"}},
		{"synctex", []string{"synctex"}},
		{"pdflatex", []string{"latex-bin", "pdftex"}},
		{"lualatex", []string{"latex-bin", "luahbtex", "luaotfload"}},
		{"xelatex", []string{"latex-bin", "xetex"}},
		{"xdvipdfmx", []string{"dvipdfmx"}},
		{"uplatex", []string{"uplatex", "uptex"}},
		{"platex", []string{"platex", "ptex"}},
		{"dvipdfmx", []string{"dvipdfmx"}},
		{"upbibtex", []string{"uptex"}},
		{"bibtex", []string{"bibtex"}},
		{"biber", []string{"biber"}},
	}
	for _, program := range programs {
		status := TeXProgramStatus{Name: program.name, Packages: program.packages}
		if program.name == "synctex" && runtime.GOOS == "windows" {
			status.Packages = append(status.Packages, "synctex.windows")
		}
		if bin != "" {
			status.Path = filepath.Join(bin, program.name+extension)
			status.Available = texProgramExists(status.Path)
		}
		result.Programs = append(result.Programs, status)
	}
	return result
}

func texProgramExists(path string) bool {
	info, err := os.Stat(path)
	return err == nil && info.Mode().IsRegular() && (runtime.GOOS == "windows" || info.Mode()&0111 != 0)
}

func texPackageBin(configured string) string {
	if configured != "" {
		if absolute, err := filepath.Abs(configured); err == nil {
			return absolute
		}
		return configured
	}
	manager := "tlmgr"
	latexmk := "latexmk"
	ext := ""
	if runtime.GOOS == "windows" {
		manager += ".bat"
		latexmk += ".exe"
		ext = ".exe"
	}
	names := []string{latexmk, manager, "kpsewhich" + ext, "pdflatex" + ext, "lualatex" + ext, "xelatex" + ext, "uplatex" + ext, "platex" + ext}
	for _, name := range names {
		if executable, err := exec.LookPath(name); err == nil && filepath.IsAbs(executable) {
			return filepath.Dir(executable)
		}
	}
	var directories []string
	switch runtime.GOOS {
	case "darwin":
		directories = []string{"/Library/TeX/texbin"}
	case "windows":
		drive := os.Getenv("SystemDrive")
		if drive == "" {
			drive = "C:"
		}
		directories, _ = filepath.Glob(filepath.Join(drive+string(filepath.Separator), "texlive", "*", "bin", "windows"))
		sort.Sort(sort.Reverse(sort.StringSlice(directories)))
	}
	for _, bin := range directories {
		for _, name := range names {
			if texProgramExists(filepath.Join(bin, name)) {
				return bin
			}
		}
	}
	return ""
}

// Accept an installation root, its bin directory, or the platform directory.
func selectedTeXBin(path string) (string, error) {
	path = strings.TrimSpace(path)
	if !filepath.IsAbs(path) {
		return "", fail(400, "TeX のインストール先か bin フォルダーの絶対パスを指定してください。")
	}
	candidates := []string{path, filepath.Join(path, "bin")}
	var platforms []string
	switch runtime.GOOS {
	case "windows":
		platforms = []string{"windows", "win32"}
	case "darwin":
		candidates = append(candidates, filepath.Join(path, "texbin"))
		platforms = []string{"universal-darwin"}
		if runtime.GOARCH == "arm64" {
			platforms = append(platforms, "aarch64-darwin", "arm64-darwin")
		} else {
			platforms = append(platforms, "x86_64-darwin")
		}
	case "linux":
		if runtime.GOARCH == "arm64" {
			platforms = []string{"aarch64-linux"}
		} else {
			platforms = []string{"x86_64-linux", "x86_64-linuxmusl"}
		}
	}
	for _, p := range platforms {
		candidates = append(candidates, filepath.Join(path, "bin", p), filepath.Join(path, p))
	}
	extension := ""
	manager := "tlmgr"
	if runtime.GOOS == "windows" {
		extension = ".exe"
		manager += ".bat"
	}
	for _, bin := range candidates {
		for _, file := range []string{manager, "kpsewhich" + extension, "latexmk" + extension, "pdflatex" + extension, "xelatex" + extension, "lualatex" + extension, "uplatex" + extension, "platex" + extension} {
			if texProgramExists(filepath.Join(bin, file)) {
				return filepath.Clean(bin), nil
			}
		}
	}
	return "", fail(400, "このフォルダーに TeX が見つかりません。TeX Live のインストール先か、実行ファイルがある bin フォルダーを選んでください。")
}

func posixLiteral(text string) string {
	return "'" + strings.ReplaceAll(text, "'", "'\"'\"'") + "'"
}

func texPackageCommand(manager, platform string) string {
	if manager == "" {
		return ""
	}
	quote := posixLiteral
	prefix := ""
	if platform == "windows" {
		quote, prefix = powershellLiteral, "& "
	}
	return prefix + quote(manager)
}
