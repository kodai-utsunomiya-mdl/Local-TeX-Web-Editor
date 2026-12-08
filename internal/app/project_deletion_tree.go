package app

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
)

// Inventory only metadata: reading an online-only file can hydrate it. A new
// inventory is compared with the confirmed one before removing any contents.
func inspectProjectTree(ctx context.Context, root string, progress func(int, int, int64), preview bool) (projectEntry, error) {
	_, info, err := entryTreePath(root, "")
	if err != nil {
		return projectEntry{}, err
	}
	tree := projectEntry{Directory: true, info: info, metadataOnly: true}
	hash := sha256.New()
	rootID, err := platform.FileChangeStamp(root, info)
	if err != nil {
		return tree, err
	}
	fmt.Fprintln(hash, rootID)
	err = filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if preview && path != root && errors.Is(err, os.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		if err = ctx.Err(); err != nil {
			return err
		}
		if path == root {
			return nil
		}
		meta, err := entry.Info()
		if preview && errors.Is(err, os.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		linked, err := platform.IsTraversalLink(path, meta)
		if preview && errors.Is(err, os.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		if linked || meta.Mode()&os.ModeSymlink != 0 {
			return fail(403, "リンクを経由したファイルは開けません．実際の原稿フォルダーを選んでください．")
		}
		relative, err := filepath.Rel(root, path)
		if err != nil {
			return err
		}
		item := projectEntryItem{Path: filepath.ToSlash(relative), Directory: meta.IsDir(), info: meta}
		if !meta.IsDir() {
			regular, err := platform.IsRegularFile(path, meta)
			if preview && errors.Is(err, os.ErrNotExist) {
				return nil
			}
			if err != nil {
				return err
			}
			if !regular {
				return fail(400, "通常のファイルを選んでください．")
			}
		}
		item.ContentRevision, err = platform.FileChangeStamp(path, meta)
		if preview && errors.Is(err, os.ErrNotExist) {
			return nil
		}
		if err != nil {
			return err
		}
		if meta.IsDir() {
			tree.DirectoryCount++
		} else {
			tree.FileCount++
			item.Size = meta.Size()
			tree.Size += item.Size
		}
		fmt.Fprintf(hash, "%s\x00%t\x00%s\n", item.Path, item.Directory, item.ContentRevision)
		tree.Entries = append(tree.Entries, item)
		if progress != nil {
			progress(tree.FileCount, tree.DirectoryCount, tree.Size)
		}
		return nil
	})
	if err != nil {
		return tree, err
	}
	_, now, err := entryTreePath(root, "")
	if err != nil {
		return tree, err
	}
	currentID, err := platform.FileChangeStamp(root, now)
	if err != nil {
		return tree, err
	}
	if currentID != rootID {
		return tree, fail(409, "確認中に対象のフォルダーが置き換わりました: %s", root)
	}
	tree.ContentRevision = rootID
	tree.Revision = hex.EncodeToString(hash.Sum(nil))
	tree.Empty = len(tree.Entries) == 0
	return tree, nil
}
