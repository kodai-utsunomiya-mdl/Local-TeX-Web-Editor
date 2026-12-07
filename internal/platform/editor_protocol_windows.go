//go:build windows

package platform

import (
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

// Store packages declare the protocol in AppxManifest.xml. Portable copies
// register for the current user on launch, including after the app is moved.
func RegisterEditorProtocol(configDir string) error {
	if !startupConfigSupported(configDir) {
		return nil
	}
	identity, err := CurrentPackageIdentity()
	if err != nil || identity != nil {
		return err
	}
	exe, err := os.Executable()
	if err != nil {
		return err
	}
	const key = `HKCU\Software\Classes\localtexeditor`
	reg := filepath.Join(os.Getenv("SystemRoot"), "System32", "reg.exe")
	run := func(args ...string) ([]byte, error) {
		cmd := exec.Command(reg, args...)
		PrepareCommand(cmd)
		return cmd.CombinedOutput()
	}
	value := "\"" + exe + "\" --from-bookmark \"%1\""
	subkey := key + `\shell\open\command`
	if output, queryErr := run("query", subkey, "/ve"); queryErr == nil && strings.Contains(string(output), value) {
		if _, queryErr = run("query", key, "/v", "URL Protocol"); queryErr == nil {
			return nil
		}
	}
	for _, args := range [][]string{
		{"add", key, "/ve", "/d", "URL:Local TeX Web Editor", "/f"},
		{"add", key, "/v", "URL Protocol", "/t", "REG_SZ", "/d", "", "/f"},
		{"add", subkey, "/ve", "/d", value, "/f"},
	} {
		if _, err := run(args...); err != nil {
			return err
		}
	}
	return nil
}
