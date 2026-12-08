package app

import (
	"path"
	"path/filepath"
	"strconv"
	"strings"
)

type manuscriptDependency struct{ root, local, archive string }

// Only literal manuscript inputs are eligible. Additional-files fields,
// recorder entries and the ordinary file APIs stay scoped to the project.
func sharedManuscriptInput(cmd, filename string) bool {
	ext := strings.ToLower(path.Ext(filename))
	switch cmd {
	case "input", "include", "subfile":
		return ext == ".tex" || ext == ".ltx" || ext == ".tikz" || ext == ".pgf"
	case "bibliography", "addbibresource":
		return ext == ".bib"
	case "bibliographystyle":
		return ext == ".bst"
	case "documentclass":
		return ext == ".cls"
	case "usepackage":
		return ext == ".sty"
	case "includegraphics", "includepdf", "markdown":
		if cmd == "includepdf" {
			return ext == ".pdf"
		}
		switch ext {
		case ".pdf", ".png", ".jpg", ".jpeg", ".eps", ".svg", ".webp", ".gif", ".mps", ".tif", ".tiff":
			return true
		}
		return cmd == "markdown" && isMarkdownSource(filename)
	case "lstinputlisting":
		switch ext {
		case ".py", ".c", ".h", ".cpp", ".hpp", ".jl", ".r", ".m", ".java", ".js", ".ts", ".go", ".rs", ".txt", ".csv":
			return true
		}
	}
	return false
}

func findSharedManuscriptInput(root, base, namespace string, link sourceLink, shared map[string]manuscriptDependency) (string, bool) {
	for _, ext := range linkSuffixes(link.Command) {
		relative := path.Clean(path.Join(base, link.Value+ext))
		if !strings.HasPrefix(relative, "../") || !sharedManuscriptInput(link.Command, relative) {
			continue
		}
		if _, ok := shared[relative]; ok {
			return relative, true
		}
		ancestor, local, levels := root, relative, 0
		for strings.HasPrefix(local, "../") {
			parent := filepath.Dir(ancestor)
			if parent == ancestor {
				return "", false
			}
			ancestor, local, levels = parent, strings.TrimPrefix(local, "../"), levels+1
		}
		if _, err := cleanRelative(local); err != nil {
			continue
		}
		_, info, err := entryTreePath(ancestor, local)
		if err != nil || info.IsDir() {
			continue
		}
		shared[relative] = manuscriptDependency{ancestor, local, path.Join(namespace, strconv.Itoa(levels), local)}
		return relative, true
	}
	return "", false
}
