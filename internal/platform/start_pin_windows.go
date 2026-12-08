package platform

import (
	"strings"
	"syscall"
	"unsafe"
)

var shellFolderIID = nativeGUID{0x000214e6, 0, 0, [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}
var contextMenuIID = nativeGUID{0x000214e4, 0, 0, [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}

// Only invoke a Pin verb actually offered by the item's Windows context menu.
// Other shells can present their own menu in Explorer.
func requestStartPin(item uintptr, pin bool) string {
	var folder, menu *nativeCOMObject
	var child uintptr
	hr, _, _ := shell32.NewProc("SHBindToParent").Call(item, uintptr(unsafe.Pointer(&shellFolderIID)), uintptr(unsafe.Pointer(&folder)), uintptr(unsafe.Pointer(&child)))
	if int32(hr) < 0 || folder == nil {
		return ""
	}
	defer folder.call(2)
	owner, _, _ := user32.NewProc("GetForegroundWindow").Call()
	hr = folder.call(10, owner, 1, uintptr(unsafe.Pointer(&child)), uintptr(unsafe.Pointer(&contextMenuIID)), 0, uintptr(unsafe.Pointer(&menu)))
	if int32(hr) < 0 || menu == nil {
		return ""
	}
	defer menu.call(2)
	popup, _, _ := user32.NewProc("CreatePopupMenu").Call()
	if popup == 0 {
		return ""
	}
	defer user32.NewProc("DestroyMenu").Call(popup)
	hr = menu.call(3, popup, 0, 1, 0x7fff, 0)
	if int32(hr) < 0 {
		return ""
	}
	count := int(hr & 0xffff)
	for index := 0; index < count; index++ {
		var buffer [256]uint16
		hr = menu.call(5, uintptr(index), 4, 0, uintptr(unsafe.Pointer(&buffer[0])), uintptr(len(buffer)))
		if int32(hr) < 0 {
			continue
		}
		verb := strings.ToLower(syscall.UTF16ToString(buffer[:]))
		if verb != "pintostartscreen" && verb != "unpinfromstartscreen" {
			continue
		}
		pinned := verb == "unpinfromstartscreen"
		if pinned == pin {
			if pinned {
				return "スタートにピン留めされています。"
			}
			return "スタートにはピン留めされていません。"
		}

		var command struct {
			Size, Mask                          uint32
			Window, Verb, Parameters, Directory uintptr
			Show                                int32
			HotKey                              uint32
			Icon                                uintptr
		}
		command.Size = uint32(unsafe.Sizeof(command))
		command.Window, command.Verb, command.Show = owner, uintptr(index), 1
		hr = menu.call(4, uintptr(unsafe.Pointer(&command)))
		if uint32(hr) == 0x800704c7 {
			return "ピン留めをキャンセルしました。"
		} // HRESULT_FROM_WIN32(ERROR_CANCELLED)
		if int32(hr) >= 0 {
			if pin {
				return "Windows にスタートへのピン留めを要求しました。"
			}
			return "Windows にピン留めの解除を要求しました。"
		}
	}
	return ""
}
