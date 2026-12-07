//go:build !windows

package platform

// Launch Services reads the macOS bundle declaration.
func RegisterEditorProtocol(configDir string) error { return nil }
