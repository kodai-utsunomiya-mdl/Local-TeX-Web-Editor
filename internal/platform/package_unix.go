//go:build !windows

package platform

func RegisterCrashRestart(configDir string) {}

func CurrentPackageIdentity() (*PackageIdentity, error) { return nil, nil }

func DefaultConfigDirectories() (ConfigDirectories, error) {
	return unpackagedConfigDirectories()
}
