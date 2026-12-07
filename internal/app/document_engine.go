package app

import (
	"io"
	"os"
	"regexp"
	"strings"
)

// A project rc or explicit mode takes precedence. Only recognized engine names
// may be selected by a document, never arbitrary compiler commands.
var engineDirective = regexp.MustCompile(`(?im)^[ \t]*%[ \t]*![ \t]*tex[ \t]+(?:ts-)?program[ \t]*=[ \t]*(uplatex|pdflatex|lualatex|xelatex)[ \t]*\r?$`)
var upLaTeXSource = regexp.MustCompile(`(?mi)^[ \t]*\\(?:documentclass\s*\[[^]\r\n]*\buplatex\b|documentclass\s*(?:\[[^]]*\]\s*)?\{(?:ujreport|ujbook|ujarticle)\}|(?:input|include)\s*\{[^}%\r\n]*[-/]uplatex(?:\.tex)?\}|usepackage\s*(?:\[[^]]*\]\s*)?\{[^}%]*\bpxchfon\b)`)

func documentEngine(main string) string {
	file, err := os.Open(main)
	if err != nil {
		return "pdflatex"
	}
	defer file.Close()
	prefix, err := io.ReadAll(io.LimitReader(file, 64<<10))
	if err == nil {
		if match := engineDirective.FindSubmatch(prefix); match != nil {
			return strings.ToLower(string(match[1]))
		}
		if upLaTeXSource.Match(prefix) {
			return "uplatex"
		}
	}
	return "pdflatex"
}
