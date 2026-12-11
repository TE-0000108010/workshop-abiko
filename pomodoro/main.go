// Pomodoro timer app
package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"
	_ "time/tzdata"

	"pomodoro/internal/config"
	"pomodoro/internal/httpapi"
	"pomodoro/internal/service"
	"pomodoro/internal/store"
	"pomodoro/web"
)

const shutdownTimeout = 5 * time.Second

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()

	if err := run(ctx, os.Args[1:], os.Getenv, os.Stdout); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

// run は依存を組み立ててサーバーを起動し、ctx がキャンセルされると安全に停止する。
func run(ctx context.Context, _ []string, getenv func(string) string, out io.Writer) error {
	cfg, err := config.LoadConfig(getenv)
	if err != nil {
		return err
	}
	location, err := time.LoadLocation("Asia/Tokyo")
	if err != nil {
		return fmt.Errorf("load Asia/Tokyo: %w", err)
	}
	var records service.Store
	if cfg.DataFile != "" {
		records, err = store.NewJSONFile(cfg.DataFile)
		if err != nil {
			return err
		}
	} else {
		records = store.NewMemory()
	}
	stats := service.New(records, time.Now, location)

	ln, err := net.Listen("tcp", cfg.Addr)
	if err != nil {
		return fmt.Errorf("listen %s: %w", cfg.Addr, err)
	}

	srv := &http.Server{
		Handler:           httpapi.NewHandler(web.Static(), stats, cfg.Timer),
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       10 * time.Second,
	}

	serveErr := make(chan error, 1)
	go func() { serveErr <- srv.Serve(ln) }()
	fmt.Fprintf(out, "listening on http://%s\n", ln.Addr())

	select {
	case err := <-serveErr:
		return fmt.Errorf("serve: %w", err)
	case <-ctx.Done():
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
	defer cancel()
	if err := srv.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("shutdown: %w", err)
	}
	if err := <-serveErr; !errors.Is(err, http.ErrServerClosed) {
		return fmt.Errorf("serve: %w", err)
	}
	fmt.Fprintln(out, "server stopped")
	return nil
}
