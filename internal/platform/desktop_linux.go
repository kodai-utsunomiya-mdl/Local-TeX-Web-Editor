//go:build linux

package platform

import (
	"fmt"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/messages"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

func OpenBrowser(url string) error {
	cmd := exec.Command("xdg-open", url)
	if err := cmd.Start(); err != nil {
		return err
	}
	go cmd.Wait()
	return nil
}
func ShowError(message string) {
	fmt.Fprintln(os.Stderr, message)
	if os.Getenv("DISPLAY") != "" || os.Getenv("WAYLAND_DISPLAY") != "" {
		if p, err := exec.LookPath("zenity"); err == nil {
			_ = exec.Command(p, "--error", "--no-markup", "--text", message).Run()
		}
	}
}
func linuxFileDialog(req *folderPickRequest, directory bool, name string) (string, error) {
	program, args, err := linuxDialogCommand(directory, name)
	if err != nil {
		return "", err
	}
	out, err := exec.CommandContext(req.ctx, program, args...).Output()
	if req.ctx.Err() != nil {
		return "", req.ctx.Err()
	}
	if exit, ok := err.(*exec.ExitError); ok && exit.ExitCode() == 1 {
		return "", nil
	}
	if err != nil {
		return "", err
	}
	result := strings.TrimRight(string(out), "\r\n")
	if result == "" {
		return "", nil
	}
	if !filepath.IsAbs(result) {
		return "", messages.Errorf("選択したファイルの絶対パスを確認できません。")
	}
	return result, nil
}
func linuxDialogCommand(directory bool, name string) (string, []string, error) {
	if os.Getenv("DISPLAY") != "" || os.Getenv("WAYLAND_DISPLAY") != "" {
		if p, e := exec.LookPath("zenity"); e == nil {
			args := []string{"--file-selection"}
			if directory {
				args = append(args, "--directory")
			} else {
				args = append(args, "--save", "--confirm-overwrite", "--filename="+name)
			}
			return p, args, nil
		}
		if p, e := exec.LookPath("kdialog"); e == nil {
			if directory {
				return p, []string{"--getexistingdirectory", "."}, nil
			}
			return p, []string{"--getsavefilename", name}, nil
		}
	}
	if directory {
		return "", nil, messages.Errorf("フォルダーのパスを入力してください。Linux で選択画面を使うには Zenity または KDialog が必要です。")
	}
	return "", nil, messages.Errorf("「ダウンロード」で保存できます。Linux で保存先を選択するには Zenity または KDialog が必要です。")
}
func showNativeFolderDialog(req *folderPickRequest) (string, error) {
	return linuxFileDialog(req, true, "")
}
func showNativeSaveDialog(req *folderPickRequest, name string) (string, error) {
	return linuxFileDialog(req, false, name)
}
