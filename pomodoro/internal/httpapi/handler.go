// Package httpapi は HTTP のルーティングとハンドラを提供する。
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"io/fs"
	"log"
	"mime"
	"net/http"
	"strings"

	"pomodoro/internal/config"
	"pomodoro/internal/service"
	"pomodoro/internal/session"
)

type StatsService interface {
	RecordSession(context.Context, session.Session) error
	TodayStats(context.Context) (session.DailyStats, error)
}

// NewHandler はアプリケーション全体のルーティングを持つ http.Handler を返す。
func NewHandler(static fs.FS, stats StatsService, timer config.Timer) http.Handler {
	mux := http.NewServeMux()
	mux.Handle("GET /", http.FileServerFS(static))

	api := http.NewServeMux()
	api.HandleFunc("GET /api/config", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, timer)
	})
	api.HandleFunc("POST /api/sessions", func(w http.ResponseWriter, r *http.Request) {
		mediaType, _, err := mime.ParseMediaType(r.Header.Get("Content-Type"))
		if err != nil || mediaType != "application/json" {
			writeJSON(w, http.StatusUnsupportedMediaType, map[string]string{"error": "Content-Type には application/json を指定してください。"})
			return
		}
		var entry session.Session
		decoder := json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096))
		decoder.DisallowUnknownFields()
		if err := decoder.Decode(&entry); err != nil {
			writeError(w, service.ErrInvalidInput)
			return
		}
		if err := decoder.Decode(new(json.RawMessage)); !errors.Is(err, io.EOF) {
			writeError(w, service.ErrInvalidInput)
			return
		}
		if err := stats.RecordSession(r.Context(), entry); err != nil {
			writeError(w, err)
			return
		}
		w.WriteHeader(http.StatusCreated)
	})
	api.HandleFunc("GET /api/stats/today", func(w http.ResponseWriter, r *http.Request) {
		result, err := stats.TodayStats(r.Context())
		if err != nil {
			writeError(w, err)
			return
		}
		w.Header().Set("Cache-Control", "no-store")
		writeJSON(w, http.StatusOK, result)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api" || strings.HasPrefix(r.URL.Path, "/api/") {
			api.ServeHTTP(w, r)
			return
		}
		mux.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, value any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(value); err != nil {
		log.Printf("write JSON response: %v", err)
	}
}

func writeError(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, service.ErrInvalidInput):
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "入力されたセッションが不正です。"})
	case errors.Is(err, session.ErrConflict):
		writeJSON(w, http.StatusConflict, map[string]string{"error": "同じ ID で異なるセッションが登録済みです。"})
	default:
		log.Printf("pomodoro API: %v", err)
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": "サーバーでエラーが発生しました。"})
	}
}
