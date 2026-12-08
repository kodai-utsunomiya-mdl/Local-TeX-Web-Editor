package app

import (
	"context"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"sync"
	"testing"
	"time"
)

type pausedInventory struct {
	*httptest.ResponseRecorder
	started, release chan struct{}
	once             sync.Once
}

func (p *pausedInventory) Flush() { p.once.Do(func() { close(p.started); <-p.release }) }

func TestProjectInventoryLeavesOtherRequestsAvailableAndHonorsCancellation(t *testing.T) {
	a, root := testApp(t)
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	r := httptest.NewRequest("GET", "http://127.0.0.1:8765/api/project/delete?path="+url.QueryEscape(root), nil).WithContext(ctx)
	r.RemoteAddr = "127.0.0.1:43210"
	r.Header.Set("X-Local-Token", testToken)
	r.Header.Set("Accept", "application/x-ndjson")
	w := &pausedInventory{ResponseRecorder: httptest.NewRecorder(), started: make(chan struct{}), release: make(chan struct{})}
	done := make(chan struct{})
	go func() { a.Handler().ServeHTTP(w, r); close(done) }()
	select {
	case <-w.started:
	case <-time.After(3 * time.Second):
		t.Fatal("preview did not begin")
	}
	instance := make(chan int, 1)
	go func() { instance <- apiRequest(a, http.MethodGet, "/api/instance", nil, nil).Code }()
	select {
	case code := <-instance:
		if code != 200 {
			t.Error(code)
		}
	case <-time.After(time.Second):
		t.Error("preview blocked the instance")
	}
	cancel()
	close(w.release)
	<-done
	if strings.Contains(w.Body.String(), "\"result\"") {
		t.Fatal("cancelled inventory was delivered as confirmed")
	}
}

func TestConnectionProbeWorksWhileProjectStateIsBusy(t *testing.T) {
	a, _ := testApp(t)
	a.mu.Lock()
	done := make(chan int, 1)
	go func() { done <- apiRequest(a, "GET", "/api/health", nil, nil).Code }()
	select {
	case code := <-done:
		if code != 204 {
			t.Error(code)
		}
	case <-time.After(time.Second):
		t.Error("health probe waited on project state")
	}
	a.mu.Unlock()
}
