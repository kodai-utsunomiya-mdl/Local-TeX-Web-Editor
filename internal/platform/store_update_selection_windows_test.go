package platform

import (
	"context"
	"fmt"
	"runtime"
	"syscall"
	"testing"
	"unsafe"
)

func TestStoreInstallUsesThePreviouslyDownloadedSelection(t *testing.T) {
	var downloaded nativeCOMObject
	var lookups int
	vtable := &[29]uintptr{3: syscall.NewCallback(func(_ uintptr, iid *nativeGUID, out **nativeCOMObject) uintptr {
		if *iid != iidStoreUpdateIterable {
			return 0x80004002
		}
		lookups++
		*out = &downloaded
		return 0
	})}
	selection := StoreUpdateSelection{reference: &nativeCOMObject{vtable: vtable}, count: 2}
	// No StoreContext is needed for discovery once the download has completed.
	got, count, err := storeCandidates(context.Background(), nil, StoreUpdateOptions{Action: "install", Selection: &selection})
	if err != nil || got != &downloaded || count != 2 || lookups != 1 {
		t.Fatalf("prepared updates: got %p, count %d, lookups %d, error %v", got, count, lookups, err)
	}
}

func TestWinRTUpdateReferenceWorksAcrossApartments(t *testing.T) {
	// Exercise the same Windows marshaling API without contacting the Store.
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	initialize := startupCombase.NewProc("RoInitialize")
	uninitialize := startupCombase.NewProc("RoUninitialize")
	hr, _, _ := initialize.Call(0)
	if int32(hr) < 0 {
		t.Fatal(storeWindowsError(hr))
	}
	defer uninitialize.Call()
	name, free, err := startupHString("Windows.Foundation.Collections.PropertySet")
	if err != nil {
		t.Fatal(err)
	}
	defer free()
	iid := nativeGUID{0x00000035, 0, 0, [8]byte{0xc0, 0, 0, 0, 0, 0, 0, 0x46}}
	var factory *nativeCOMObject
	hr, _, _ = startupCombase.NewProc("RoGetActivationFactory").Call(name, uintptr(unsafe.Pointer(&iid)), uintptr(unsafe.Pointer(&factory)))
	if int32(hr) < 0 || factory == nil {
		t.Fatal(storeWindowsError(hr))
	}
	ref, err := agileStoreReference(factory, &iid)
	factory.call(2)
	if err != nil {
		t.Fatal(err)
	}
	defer ref.call(2)
	done := make(chan error, 1)
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		result, _, _ := initialize.Call(1)
		if int32(result) < 0 {
			done <- storeWindowsError(result)
			return
		}
		defer uninitialize.Call()
		resolved, err := resolveStoreReference(ref, &iid)
		if err == nil {
			var instance *nativeCOMObject
			result = resolved.call(6, uintptr(unsafe.Pointer(&instance)))
			resolved.call(2)
			if int32(result) < 0 || instance == nil {
				err = fmt.Errorf("ActivateInstance: HRESULT %#x", result)
			} else {
				instance.call(2)
			}
		}
		done <- err
	}()
	if err := <-done; err != nil {
		t.Fatal(err)
	}
}

func TestStoreRestartRegistrationAllowsPatchesBeforeInstallation(t *testing.T) {
	dir := t.TempDir()
	if err := registerAppRestart(dir, true); err != nil {
		t.Fatal(err)
	}
	defer kernel32.NewProc("UnregisterApplicationRestart").Call()
	handle, err := syscall.GetCurrentProcess()
	if err != nil {
		t.Fatal(err)
	}
	var buffer [1024]uint16
	n := uint32(len(buffer))
	var flags uint32
	hr, _, _ := kernel32.NewProc("GetApplicationRestartSettings").Call(uintptr(handle), uintptr(unsafe.Pointer(&buffer[0])), uintptr(unsafe.Pointer(&n)), uintptr(unsafe.Pointer(&flags)))
	expected, err := storeRestartArguments(dir)
	if int32(hr) < 0 || err != nil || flags != 8 || syscall.UTF16ToString(buffer[:]) != expected {
		t.Fatalf("restart settings: HRESULT %#x, flags %#x, command %q, error %v", hr, flags, syscall.UTF16ToString(buffer[:]), err)
	}
}
