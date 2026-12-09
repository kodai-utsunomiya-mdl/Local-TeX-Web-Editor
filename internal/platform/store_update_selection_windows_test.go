package platform

import (
	"context"
	"os"
	"os/exec"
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
	selection := StoreUpdateSelection{reference: &storeUpdateReference{object: &nativeCOMObject{vtable: vtable}}, count: 2}
	// No StoreContext is needed for discovery once the download has completed.
	got, count, err := storeCandidates(context.Background(), nil, StoreUpdateOptions{Action: "install", Selection: &selection})
	if err != nil || got != &downloaded || count != 2 || lookups != 1 {
		t.Fatalf("prepared updates: got %p, count %d, lookups %d, error %v", got, count, lookups, err)
	}
}

func TestStoreCollectionSurvivesTheDownloadingApartment(t *testing.T) {
	// Other tests or libraries may already have initialized COM on this process.
	// Use a fresh process so the stored reference is the only thing keeping
	// the MTA alive after the download apartment shuts down.
	const child = "LOCAL_TEX_TEST_STORE_COLLECTION_LIFETIME"
	if os.Getenv(child) != "1" {
		cmd := exec.Command(os.Args[0], "-test.run=^TestStoreCollectionSurvivesTheDownloadingApartment$")
		cmd.Env = append(os.Environ(), child+"=1")
		if out, err := cmd.CombinedOutput(); err != nil {
			t.Fatalf("Windows collection handoff: %v\\n%s", err, out)
		}
		return
	}
	runtime.LockOSThread()
	defer runtime.UnlockOSThread()
	init := startupCombase.NewProc("RoInitialize")
	uninit := startupCombase.NewProc("RoUninitialize")
	// IMapView<String,IInspectable>, as returned by IMap.GetView.
	viewIID := nativeGUID{0xbb78502a, 0xf79d, 0x54fa, [8]byte{0x92, 0xc9, 0x90, 0xc5, 0x03, 0x9f, 0xdf, 0x7e}}
	ref := func() *storeUpdateReference {
		hr, _, _ := init.Call(0)
		if int32(hr) < 0 {
			t.Fatal(storeWindowsError(hr))
		}
		defer uninit.Call()
		name, free, err := startupHString("Windows.Foundation.Collections.PropertySet")
		if err != nil {
			t.Fatal(err)
		}
		defer free()
		var instance *nativeCOMObject
		hr, _, _ = startupCombase.NewProc("RoActivateInstance").Call(name, uintptr(unsafe.Pointer(&instance)))
		if int32(hr) < 0 || instance == nil {
			t.Fatal(storeWindowsError(hr))
		}
		defer instance.call(2)
		mapIID := nativeGUID{0x1b0d3570, 0x0877, 0x5ec2, [8]byte{0x8a, 0x2c, 0x3b, 0x95, 0x39, 0x50, 0x6a, 0xca}}
		var properties, view *nativeCOMObject
		hr = instance.call(0, uintptr(unsafe.Pointer(&mapIID)), uintptr(unsafe.Pointer(&properties)))
		if int32(hr) < 0 || properties == nil {
			t.Fatal(storeWindowsError(hr))
		}
		defer properties.call(2)
		hr = properties.call(9, uintptr(unsafe.Pointer(&view)))
		if int32(hr) < 0 || view == nil {
			t.Fatal(storeWindowsError(hr))
		}
		defer view.call(2)
		ref, err := agileStoreReference(view, &viewIID)
		if err != nil {
			t.Fatal(err)
		}
		return ref
	}()
	// At this point the originating STA and all its local objects are gone.
	t.Run("install after download returned", func(t *testing.T) {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		hr, _, _ := init.Call(0)
		if int32(hr) < 0 {
			t.Fatal(storeWindowsError(hr))
		}
		defer uninit.Call()
		defer ref.close()
		view, err := resolveStoreReference(ref, &viewIID)
		if err != nil {
			t.Fatal(err)
		}
		defer view.call(2)
		size := uint32(99)
		hr = view.call(7, uintptr(unsafe.Pointer(&size)))
		if int32(hr) < 0 || size != 0 {
			t.Fatalf("collection size after handoff: %d, HRESULT %#x", size, hr)
		}
	})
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
