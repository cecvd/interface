package main

import (
	"errors"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type roundTripFunc func(*http.Request) (*http.Response, error)

func (f roundTripFunc) RoundTrip(r *http.Request) (*http.Response, error) {
	return f(r)
}

func testLogger() *slog.Logger {
	return slog.New(slog.NewJSONHandler(io.Discard, nil))
}

func testStaticFS(t *testing.T) fs.FS {
	t.Helper()
	staticFS, err := fs.Sub(distFS, "dist")
	if err != nil {
		t.Fatalf("fs.Sub(dist) failed: %v", err)
	}
	return staticFS
}

func TestIndexServesEmbeddedReactApp(t *testing.T) {
	h := newHandler(testStaticFS(t), "http://localhost:8100", "http://localhost:8100", http.DefaultClient, testLogger())

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if ct := rec.Header().Get("Content-Type"); !strings.HasPrefix(ct, "text/html") {
		t.Fatalf("Content-Type = %q, want text/html", ct)
	}
	if !strings.Contains(rec.Body.String(), "Edge node status") {
		t.Fatalf("expected embedded React index.html in response")
	}

	missing := httptest.NewRecorder()
	h.ServeHTTP(missing, httptest.NewRequest(http.MethodGet, "/unknown", nil))
	if missing.Code != http.StatusNotFound {
		t.Fatalf("GET /unknown status = %d, want 404", missing.Code)
	}
}

func TestHealth(t *testing.T) {
	h := newHandler(testStaticFS(t), "http://localhost:8100", "http://localhost:8100", http.DefaultClient, testLogger())

	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/health", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if !strings.Contains(rec.Body.String(), `"service":"interface"`) {
		t.Fatalf("unexpected health body: %s", rec.Body.String())
	}
}

func TestStateProxyAndError(t *testing.T) {
	want := `{"edge1":{"url":"http://edge1:8001","alive":true,"report":{"edge_id":"edge1","queue_len":10,"cpu_util":0.4,"ts":1712345678}}}`
	okClient := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "http://controller:8100/state" {
			t.Errorf("upstream URL = %q, want http://controller:8100/state", r.URL.String())
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"application/json"}},
			Body:       io.NopCloser(strings.NewReader(want)),
		}, nil
	})}

	h := newHandler(testStaticFS(t), "http://controller:8100", "http://logger:8300", okClient, testLogger())
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/state", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if rec.Body.String() != want {
		t.Fatalf("body = %s, want %s", rec.Body.String(), want)
	}

	failClient := &http.Client{Transport: roundTripFunc(func(_ *http.Request) (*http.Response, error) {
		return nil, errors.New("connection refused")
	})}
	errHandler := newHandler(testStaticFS(t), "http://controller:8100", "http://logger:8300", failClient, testLogger())
	errRec := httptest.NewRecorder()
	errHandler.ServeHTTP(errRec, httptest.NewRequest(http.MethodGet, "/state", nil))
	if errRec.Code != http.StatusBadGateway {
		t.Fatalf("unreachable upstream status = %d, want 502", errRec.Code)
	}
}

func TestLogsProxyForwardsQueryAndHandlesError(t *testing.T) {
	want := `[{"edge_id":"edge1","level":"WARN","msg":"report rejected","ts":1735634000}]`
	okClient := &http.Client{Transport: roundTripFunc(func(r *http.Request) (*http.Response, error) {
		if r.URL.String() != "http://logger:8300/logs?edge_id=edge1&level=warn&limit=50" {
			t.Errorf("upstream URL = %q, want query forwarded", r.URL.String())
		}
		return &http.Response{
			StatusCode: http.StatusOK,
			Header:     http.Header{"Content-Type": []string{"application/json"}},
			Body:       io.NopCloser(strings.NewReader(want)),
		}, nil
	})}

	h := newHandler(testStaticFS(t), "http://controller:8100", "http://logger:8300", okClient, testLogger())
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/logs?edge_id=edge1&level=warn&limit=50", nil))

	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200", rec.Code)
	}
	if rec.Body.String() != want {
		t.Fatalf("body = %s, want %s", rec.Body.String(), want)
	}

	failClient := &http.Client{Transport: roundTripFunc(func(_ *http.Request) (*http.Response, error) {
		return nil, errors.New("connection refused")
	})}
	errHandler := newHandler(testStaticFS(t), "http://controller:8100", "http://logger:8300", failClient, testLogger())
	errRec := httptest.NewRecorder()
	errHandler.ServeHTTP(errRec, httptest.NewRequest(http.MethodGet, "/logs", nil))
	if errRec.Code != http.StatusBadGateway {
		t.Fatalf("unreachable logs service status = %d, want 502", errRec.Code)
	}
}

func TestParsers(t *testing.T) {
	if p, err := parsePort(""); err != nil || p != defaultPort {
		t.Fatalf("parsePort('') = (%d, %v), want (%d, nil)", p, err, defaultPort)
	}
	if _, err := parsePort("abc"); err == nil {
		t.Fatalf("parsePort('abc') expected error")
	}
	if u, err := parseServiceURL("CONTROLLER_URL", "", defaultControllerURL); err != nil || u != defaultControllerURL {
		t.Fatalf("parseServiceURL('') = (%q, %v), want (%q, nil)", u, err, defaultControllerURL)
	}
	if u, err := parseServiceURL("LOGS_URL", "http://logger:8300/", defaultControllerURL); err != nil || u != "http://logger:8300" {
		t.Fatalf("parseServiceURL valid = (%q, %v)", u, err)
	}
	if _, err := parseServiceURL("LOGS_URL", "ftp://logger:8300", defaultControllerURL); err == nil {
		t.Fatalf("parseServiceURL invalid scheme expected error")
	}
}
