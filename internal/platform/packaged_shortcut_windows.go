package platform

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"unsafe"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
)

// A Shell link to the AppsFolder item follows Store updates and uses the app's registered icon.
func packagedShortcut(identity *PackageIdentity, destination string) (ShortcutResult, error) {
	// The package manifest has one Application, with Id="App". Its family is
	// stable across updates and also identifies packages activated by protocol.
	appItem := "shell:AppsFolder\\" + identity.FamilyName + "!App"
	var err error
	var desktop string
	switch destination {
	case "desktop", "remove-desktop":
		desktop, err = knownShortcutFolder(&folderDesktop)
		if err != nil {
			return ShortcutResult{}, err
		}
	case "pin-start", "unpin-start":
	case "start-menu":
		return ShortcutResult{Message: "スタートメニューのアプリ一覧に登録されています。"}, nil
	default:
		return ShortcutResult{}, messages.Errorf("ショートカットの作成先を選んでください．")
	}
	return shellItemAction(appItem, desktop, destination)
}

// An empty destination requests pinning the selected item to Start.
func shellItemShortcut(item, directory string) (ShortcutResult, error) {
	action := "desktop"
	if directory == "" {
		action = "pin-start"
	}
	return shellItemAction(item, directory, action)
}
func shellItemAction(item, directory, action string) (out ShortcutResult, err error) {
	err = withShellShortcut(func(link, persist *nativeCOMObject) error {
		name, e := syscall.UTF16PtrFromString(item)
		if e != nil {
			return e
		}
		var pidl uintptr
		hr, _, _ := shell32.NewProc("SHParseDisplayName").Call(uintptr(unsafe.Pointer(name)), 0, uintptr(unsafe.Pointer(&pidl)), 0, 0)
		if int32(hr) < 0 || pidl == 0 {
			return shortcutCOMError("読み取り", hr)
		}
		defer ole32.NewProc("CoTaskMemFree").Call(pidl)
		if directory == "" {
			if message := requestStartPin(pidl, action == "pin-start"); message != "" {
				out.Message = message
				return nil
			}
			hr, _, _ = shell32.NewProc("SHOpenFolderAndSelectItems").Call(pidl, 0, 0, 0)
			if int32(hr) < 0 {
				return shortcutCOMError("表示", hr)
			}
			if action == "pin-start" {
				out.Message = "開いたウィンドウで、選択されたアプリを右クリックし、「スタートにピン留めする」を選んでください。"
			} else {
				out.Message = "開いたウィンドウで、選択されたアプリを右クリックし、「スタートからピン留めを外す」を選んでください。"
			}
			return nil
		}
		if action == "remove-desktop" {
			var e error
			out, e = removeDesktopLink(directory, []string{shortcutName, "Local TeX Web Editor (Store).lnk"}, func(path string) bool { return shellLinkTargetsItem(path, pidl) })
			return e
		}
		path := filepath.Join(directory, shortcutName)
		// Keep any existing ZIP-edition shortcut or unrelated item untouched.
		for _, filename := range []string{shortcutName, "Local TeX Web Editor (Store).lnk"} {
			path = filepath.Join(directory, filename)
			info, statErr := shortcutRegularFile(path)
			if errors.Is(statErr, os.ErrNotExist) {
				break
			}
			if statErr != nil && !errors.Is(statErr, ErrShortcutConflict) {
				return statErr
			}
			if statErr == nil && info.Size() <= 1<<20 && shellLinkTargetsItem(path, pidl) {
				out = ShortcutResult{Shortcut: path, Message: "このアプリのショートカットはデスクトップにあります。"}
				return nil
			}
			if filename != shortcutName {
				return messages.Errorf("同名の別のショートカットがあります (%s)．%w", path, ErrShortcutConflict)
			}
		}
		if hr = link.call(5, pidl); int32(hr) < 0 {
			return shortcutCOMError("設定", hr)
		} // IShellLinkW::SetIDList
		temp, e := os.CreateTemp(directory, "Local TeX Web Editor-*.lnk")
		if e != nil {
			return e
		}
		stage := temp.Name()
		defer os.Remove(stage)
		if e = temp.Close(); e != nil {
			return e
		}
		wide, e := syscall.UTF16PtrFromString(stage)
		if e != nil {
			return e
		}
		if hr = persist.call(6, uintptr(unsafe.Pointer(wide)), 1); int32(hr) < 0 {
			return shortcutCOMError("保存", hr)
		}
		if e = commitShortcutFile(stage, path, false); e != nil {
			return e
		}
		notifyShellFileChange(path, true)
		out = ShortcutResult{Shortcut: path, Message: "次回からこのショートカットで起動できます．"}
		return nil
	})
	return
}

func shellLinkTargetsItem(path string, expected uintptr) bool {
	same := false
	err := withShellShortcut(func(link, persist *nativeCOMObject) error {
		name, e := syscall.UTF16PtrFromString(path)
		if e != nil {
			return e
		}
		if hr := persist.call(5, uintptr(unsafe.Pointer(name)), 0); int32(hr) < 0 {
			return shortcutCOMError("読み取り", hr)
		}
		var pidl uintptr
		if hr := link.call(4, uintptr(unsafe.Pointer(&pidl))); int32(hr) < 0 || pidl == 0 {
			return shortcutCOMError("読み取り", hr)
		}
		defer ole32.NewProc("CoTaskMemFree").Call(pidl)
		ok, _, _ := shell32.NewProc("ILIsEqual").Call(expected, pidl)
		same = ok != 0
		return nil
	})
	return err == nil && same
}
