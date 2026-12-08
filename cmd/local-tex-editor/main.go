package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"net"
	"net/http"
	"os"
	"os/signal"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/app"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/platform"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/internal/updater"
	"github.com/kodai-utsunomiya-mdl/local-tex-editor/web"
)

var version = "development"
var noBrowser bool

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		if !noBrowser {
			platform.ShowError(err.Error())
		}
		os.Exit(1)
	}
}

func run() error {
	if len(os.Args) == 3 && os.Args[1] == "--apply-app-update" {
		noBrowser = true
		return updater.RunInstaller(os.Args[2])
	}
	// A browser activation can only start the editor or wake its saved tab.
	// Do not pass URI text or extra arguments to the flag parser.
	bookmark := false
	if len(os.Args) > 1 && (os.Args[1] == "--from-bookmark" || strings.HasPrefix(strings.ToLower(os.Args[1]), "localtexeditor:") || strings.HasPrefix(strings.ToLower(os.Args[1]), "localtexeditor-store:")) {
		args := os.Args[1:]
		if args[0] == "--from-bookmark" {
			args = args[1:]
		}
		if len(args) != 1 {
			return errors.New("invalid editor activation")
		}
		uri := strings.TrimSuffix(strings.ToLower(args[0]), "/")
		switch uri {
		case "localtexeditor://connect", "localtexeditor-store://connect":
			os.Args = append(os.Args[:1], "--background")
		case "localtexeditor://open", "localtexeditor-store://open":
			os.Args = os.Args[:1]
		default:
			return errors.New("unknown editor activation")
		}
		bookmark = true
	}
	project := flag.String("project", "", "TeX project folder")
	texBin := flag.String("tex-bin", "", "TeX Live executables folder")
	listen := flag.String("listen", "127.0.0.1:0", "loopback address to listen on")
	flag.BoolVar(&noBrowser, "no-browser", false, "do not open a browser automatically")
	background := flag.Bool("background", false, "start for restored browser tabs without opening a window")
	startup := flag.Bool("startup", false, "start at login if enabled, without opening a window")
	readyFile := flag.String("ready-file", "", "write server information to this file")
	configDir := flag.String("config-dir", "", "application settings and cache folder")
	showVersion := flag.Bool("version", false, "show application version")
	flag.Parse()
	if *background || *startup {
		noBrowser = true
	}
	if *showVersion {
		fmt.Println(version)
		return nil
	}
	if *project == "" && flag.NArg() == 1 {
		*project = flag.Arg(0)
	}
	address, err := net.ResolveTCPAddr("tcp", *listen)
	if err != nil || address.IP == nil || !address.IP.IsLoopback() {
		return errors.New("--listen must use a loopback IP address, for example 127.0.0.1:0")
	}
	var importFrom string
	if *configDir == "" {
		directories, err := platform.DefaultConfigDirectories()
		if err != nil {
			return err
		}
		*configDir, importFrom = directories.Directory, directories.ImportFrom
	}
	*configDir, err = filepath.Abs(*configDir)
	if err != nil {
		return err
	}
	if err = os.MkdirAll(*configDir, 0700); err != nil {
		return err
	}
	runContext, stopSignals := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stopSignals()
	releaseInstance, update, err := acquireStartupInstance(runContext, *configDir, *readyFile, noBrowser, platform.OpenBrowser)
	if (*background || *startup) && errors.Is(err, platform.ErrLocked) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("アプリを起動できません: %w", err)
	}
	if releaseInstance == nil {
		return nil
	}
	defer releaseInstance()
	if update != nil {
		defer update.Close()
	}
	if *startup {
		enabled, err := app.StartupEnabled(*configDir)
		if err != nil || !enabled {
			return err
		}
	}
	if importFrom != "" {
		if err := app.ImportLegacySettings(importFrom, *configDir); err != nil {
			return fmt.Errorf("could not import settings from the ZIP version: %w", err)
		}
	}
	connection, err := listenForBrowser(*configDir, address)
	if err != nil {
		return err
	}
	listener := connection.listener
	defer listener.Close()
	token := connection.token
	recordLifecycle := lifecycleRecorder(*configDir, version)
	recordLifecycle("started")
	serving := false
	defer func() {
		if !serving {
			recordLifecycle("startup-failed")
		}
	}()
	quit := make(chan struct{})
	var stopOnce sync.Once
	stop := func() { stopOnce.Do(func() { close(quit) }) }
	application, err := app.New(app.Options{RestoreOnFirstRequest: true, ConfigDir: *configDir, ProjectPath: *project, TexBin: *texBin, Token: token, Version: version, Shutdown: stop, RecordLifecycle: recordLifecycle, InstallationError: connection.notice})
	if err != nil {
		return err
	}
	defer application.Close()
	closeCrashLog := installCrashLog(*configDir)
	defer closeCrashLog()
	host := listener.Addr().String()
	application.SetAddress(host)
	url := "http://" + host + "/"
	mux := http.NewServeMux()
	mux.Handle("/api/", application.Handler())
	mux.Handle("/", staticFiles(host, web.Files()))
	server := &http.Server{Handler: mux, ReadHeaderTimeout: 10 * time.Second, IdleTimeout: 60 * time.Second, MaxHeaderBytes: 16 * 1024}
	ready := map[string]any{"url": url, "token": token, "pid": os.Getpid(), "version": version}
	data, _ := json.Marshal(ready)
	instanceFile := filepath.Join(*configDir, "active.json")
	if err = os.WriteFile(instanceFile, append(data, '\n'), 0600); err != nil {
		return err
	}
	defer os.Remove(instanceFile)
	if *readyFile != "" {
		if err = os.MkdirAll(filepath.Dir(*readyFile), 0700); err != nil {
			return err
		}
		if err = os.WriteFile(*readyFile, append(data, '\n'), 0600); err != nil {
			return err
		}
		defer os.Remove(*readyFile)
	}
	if *readyFile == "" && (!noBrowser || *background || *startup) {
		platform.RegisterCrashRestart(*configDir)
	}
	fmt.Println(string(data))
	serveResult := make(chan error, 1)
	go func() { serveResult <- server.Serve(listener) }()
	application.StartAutomaticUpdates()
	if update != nil {
		if !update.Complete(url + "#token=" + token) {
			return nil
		}
	} else if !noBrowser || (bookmark && connection.notice != nil) {
		if err = platform.OpenBrowser(url + "#token=" + token); err != nil {
			return err
		}
	}
	installationUpdates := []func() error{application.InitializeStartupRegistration, application.InitializeShortcuts}
	if *readyFile == "" && !bookmark {
		installationUpdates = append(installationUpdates, func() error { return platform.RegisterEditorProtocol(*configDir) })
	}
	if !noBrowser {
		installationUpdates = append(installationUpdates, platform.RefreshInstalledShortcuts)
	}
	installationUpdates = append(installationUpdates, func() error { return platform.RefreshStartupRegistration(*configDir) })
	application.StartInstallationUpdate(installationUpdates...)
	serving = true
	select {
	case <-quit:
		recordLifecycle("shutdown")
	case <-runContext.Done():
		recordLifecycle("operating-system-interrupt")
	case err = <-serveResult:
		if !errors.Is(err, http.ErrServerClosed) {
			recordLifecycle("http-listener-failed")
			return err
		}
		recordLifecycle("http-listener-closed")
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	application.CloseBrowserSessions()
	return shutdownServer(ctx, server)
}
