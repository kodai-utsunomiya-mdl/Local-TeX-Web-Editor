package platform

import (
	"errors"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
	"os"
	"path/filepath"
)

// Recheck the link after moving it aside. A swapped or unrelated file is
// returned to its original name without overwriting a concurrent replacement.
func removeDesktopLink(directory string, names []string, owns func(string) bool) (ShortcutResult, error) {
	for _, name := range names {
		path := filepath.Join(directory, name)
		info, err := shortcutRegularFile(path)
		if errors.Is(err, os.ErrNotExist) || errors.Is(err, ErrShortcutConflict) {
			continue
		}
		if err != nil {
			return ShortcutResult{}, err
		}
		if info.Size() > 1<<20 || !owns(path) {
			continue
		}
		handle, err := os.Open(path)
		if err != nil {
			return ShortcutResult{}, err
		}
		identity, err := handle.Stat()
		_ = handle.Close()
		if err != nil {
			return ShortcutResult{}, err
		}
		if !os.SameFile(identity, info) {
			return ShortcutResult{}, ErrShortcutConflict
		}
		stage, err := os.MkdirTemp(directory, ".local-tex-shortcut-")
		if err != nil {
			return ShortcutResult{}, err
		}
		if dir, e := os.Lstat(stage); e == nil {
			defer RemoveEmptyDirectory(stage, dir)
		}
		staged := filepath.Join(stage, name)
		if err = MoveWithoutReplace(path, staged); err != nil {
			return ShortcutResult{}, err
		}
		now, err := shortcutRegularFile(staged)
		if err == nil && (!os.SameFile(now, identity) || !owns(staged)) {
			err = ErrShortcutConflict
		}
		if err == nil {
			err = os.Remove(staged)
		}
		if err != nil {
			if restore := MoveWithoutReplace(staged, path); restore != nil {
				return ShortcutResult{}, messages.Errorf("ショートカットを元の場所に戻せません。保存先: %s (%v)", staged, restore)
			}
			return ShortcutResult{}, err
		}
		notifyShellChange(path, 0x00000004)
		return ShortcutResult{Message: "デスクトップのショートカットを削除しました。"}, nil
	}
	return ShortcutResult{Message: "デスクトップにこのアプリのショートカットはありません。"}, nil
}
