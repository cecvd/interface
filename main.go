package main

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"
	"time"
)

//go:embed index.html
var indexHTML []byte

const (
	serviceName          = "interface"
	defaultPort          = 8200
	defaultControllerURL = "http://localhost:8100"
	proxyTimeout         = 3 * time.Second
	shutdownTimeout      = 10 * time.Second
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: slog.LevelInfo}))
	slog.SetDefault(logger)

	port, err := parsePort(os.Getenv("PORT"))
	if err != nil {
		logger.Error("startup failed", "service", serviceName, "error", err.Error())
		os.Exit(1)
	}

	controllerURL, err := parseControllerURL(os.Getenv("CONTROLLER_URL"))
	if err != nil {
		logger.Error("startup failed", "service", serviceName, "error", err.Error())
		os.Exit(1)
	}

	handler := newHandler(controllerURL, &http.Client{Timeout: proxyTimeout}, logger)
	srv := &http.Server{
		Addr:              ":" + strconv.Itoa(port),
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	logger.Info("starting server",
		"service", serviceName,
		"port", port,
		"controller_url", controllerURL,
	)

	errCh := make(chan error, 1)
	go func() {
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			errCh <- err
		}
		close(errCh)
	}()

	sigCtx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	select {
	case err := <-errCh:
		if err != nil {
			logger.Error("server error", "service", serviceName, "error", err.Error())
			os.Exit(1)
		}
	case <-sigCtx.Done():
		logger.Info("shutting down gracefully", "service", serviceName)
		ctx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
		defer cancel()
		if err := srv.Shutdown(ctx); err != nil {
			logger.Error("graceful shutdown failed", "service", serviceName, "error", err.Error())
			os.Exit(1)
		}
		logger.Info("server stopped", "service", serviceName)
	}
}

func newHandler(controllerURL string, client *http.Client, logger *slog.Logger) http.Handler {
	mux := http.NewServeMux()
	stateEndpoint := strings.TrimRight(controllerURL, "/") + "/state"

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/" {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write(indexHTML)
	})

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{
			"status":  "ok",
			"service": serviceName,
		})
	})

	mux.HandleFunc("GET /state", func(w http.ResponseWriter, r *http.Request) {
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, stateEndpoint, nil)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to build request"})
			return
		}

		resp, err := client.Do(req)
		if err != nil {
			logger.Warn("controller unreachable", "url", stateEndpoint, "error", err.Error())
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": "controller unreachable"})
			return
		}
		defer resp.Body.Close()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, resp.Body)
	})

	return mux
}

func parsePort(raw string) (int, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return defaultPort, nil
	}
	port, err := strconv.Atoi(trimmed)
	if err != nil || port < 1 || port > 65535 {
		return 0, errors.New("PORT must be an integer between 1 and 65535")
	}
	return port, nil
}

func parseControllerURL(raw string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return defaultControllerURL, nil
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return "", fmt.Errorf("invalid CONTROLLER_URL %q: must be an http or https URL with host", trimmed)
	}
	return strings.TrimRight(trimmed, "/"), nil
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
