package main

import (
	"context"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"net/http"
	"net/url"
	"os"
	"os/signal"
	"path"
	"strconv"
	"strings"
	"syscall"
	"time"
)

//go:embed all:dist
var distFS embed.FS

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

	controllerURL, err := parseServiceURL("CONTROLLER_URL", os.Getenv("CONTROLLER_URL"), defaultControllerURL)
	if err != nil {
		logger.Error("startup failed", "service", serviceName, "error", err.Error())
		os.Exit(1)
	}

	logsBase := os.Getenv("LOGS_URL")
	if strings.TrimSpace(logsBase) == "" {
		logsBase = controllerURL
	}
	logsURL, err := parseServiceURL("LOGS_URL", logsBase, controllerURL)
	if err != nil {
		logger.Error("startup failed", "service", serviceName, "error", err.Error())
		os.Exit(1)
	}

	staticFS, err := fs.Sub(distFS, "dist")
	if err != nil {
		logger.Error("startup failed", "service", serviceName, "error", err.Error())
		os.Exit(1)
	}

	handler := newHandler(staticFS, controllerURL, logsURL, &http.Client{Timeout: proxyTimeout}, logger)
	srv := &http.Server{
		Addr:              ":" + strconv.Itoa(port),
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
	}

	logger.Info("starting server",
		"service", serviceName,
		"port", port,
		"controller_url", controllerURL,
		"logs_url", logsURL,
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

func newHandler(staticFS fs.FS, controllerURL string, logsURL string, client *http.Client, logger *slog.Logger) http.Handler {
	mux := http.NewServeMux()
	stateEndpoint := strings.TrimRight(controllerURL, "/") + "/state"
	logsEndpoint := strings.TrimRight(logsURL, "/") + "/logs"
	fileServer := http.FileServer(http.FS(staticFS))

	proxyGET := func(target string, label string, w http.ResponseWriter, r *http.Request) {
		if r.URL.RawQuery != "" {
			target = target + "?" + r.URL.RawQuery
		}
		req, err := http.NewRequestWithContext(r.Context(), http.MethodGet, target, nil)
		if err != nil {
			writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "failed to build request"})
			return
		}

		resp, err := client.Do(req)
		if err != nil {
			logger.Warn(label+" unreachable", "url", target, "error", err.Error())
			writeJSON(w, http.StatusBadGateway, map[string]string{"error": label + " unreachable"})
			return
		}
		defer resp.Body.Close()

		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(resp.StatusCode)
		_, _ = io.Copy(w, resp.Body)
	}

	mux.HandleFunc("GET /health", func(w http.ResponseWriter, _ *http.Request) {
		writeJSON(w, http.StatusOK, map[string]string{
			"status":  "ok",
			"service": serviceName,
		})
	})

	mux.HandleFunc("GET /state", func(w http.ResponseWriter, r *http.Request) {
		proxyGET(stateEndpoint, "controller", w, r)
	})

	mux.HandleFunc("GET /logs", func(w http.ResponseWriter, r *http.Request) {
		proxyGET(logsEndpoint, "logs service", w, r)
	})

	mux.HandleFunc("GET /", func(w http.ResponseWriter, r *http.Request) {
		clean := strings.TrimPrefix(path.Clean(r.URL.Path), "/")
		if clean == "" {
			fileServer.ServeHTTP(w, r)
			return
		}
		if info, err := fs.Stat(staticFS, clean); err == nil && !info.IsDir() {
			fileServer.ServeHTTP(w, r)
			return
		}
		http.NotFound(w, r)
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

func parseServiceURL(envName string, raw string, fallback string) (string, error) {
	trimmed := strings.TrimSpace(raw)
	if trimmed == "" {
		return fallback, nil
	}
	parsed, err := url.Parse(trimmed)
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" {
		return "", fmt.Errorf("invalid %s %q: must be an http or https URL with host", envName, trimmed)
	}
	return strings.TrimRight(trimmed, "/"), nil
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
