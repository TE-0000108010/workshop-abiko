package httpapi

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"pomodoro/internal/config"
	"pomodoro/internal/service"
	"pomodoro/internal/store"
)

func TestNewHandler_Static(t *testing.T) {
	static := fstest.MapFS{
		"index.html":    {Data: []byte("<h1>pomodoro</h1>")},
		"css/style.css": {Data: []byte("body { margin: 0; }")},
	}
	h := NewHandler(static, nil, config.Timer{})

	tests := []struct {
		name       string
		method     string
		path       string
		wantStatus int
		wantBody   string
		wantType   string
	}{
		{name: "root serves index.html", method: http.MethodGet, path: "/", wantStatus: http.StatusOK, wantBody: "<h1>pomodoro</h1>", wantType: "text/html"},
		{name: "serves nested stylesheet", method: http.MethodGet, path: "/css/style.css", wantStatus: http.StatusOK, wantBody: "body { margin: 0; }", wantType: "text/css"},
		{name: "unknown file", method: http.MethodGet, path: "/missing.js", wantStatus: http.StatusNotFound},
		{name: "method not allowed", method: http.MethodPost, path: "/", wantStatus: http.StatusMethodNotAllowed},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			h.ServeHTTP(rec, httptest.NewRequest(tt.method, tt.path, nil))

			if rec.Code != tt.wantStatus {
				t.Fatalf("status = %d, want %d", rec.Code, tt.wantStatus)
			}
			if got := rec.Header().Get("Content-Type"); tt.wantType != "" && strings.SplitN(got, ";", 2)[0] != tt.wantType {
				t.Errorf("Content-Type = %q, want media type %q", got, tt.wantType)
			}
			if tt.wantBody != "" && !strings.Contains(rec.Body.String(), tt.wantBody) {
				t.Errorf("body = %q, want to contain %q", rec.Body.String(), tt.wantBody)
			}
		})
	}
}

func TestAPI_RecordsSessionAndReturnsSharedStats(t *testing.T) {
	body, err := os.ReadFile("../../testdata/api/session.json")
	if err != nil {
		t.Fatal(err)
	}
	var fixture struct {
		Record json.RawMessage
		Stats  map[string]int
	}
	if err := json.Unmarshal(body, &fixture); err != nil {
		t.Fatal(err)
	}

	handler := testAPI()
	for i := 0; i < 2; i++ {
		rec := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/api/sessions", bytes.NewReader(fixture.Record))
		request.Header.Set("Content-Type", "application/json")
		handler.ServeHTTP(rec, request)
		if rec.Code != http.StatusCreated {
			t.Fatalf("POST = %d, %s", rec.Code, rec.Body)
		}
	}
	rec := httptest.NewRecorder()
	handler.ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/stats/today", nil))
	var stats map[string]int
	if err := json.Unmarshal(rec.Body.Bytes(), &stats); rec.Code != http.StatusOK || err != nil || !reflect.DeepEqual(stats, fixture.Stats) {
		t.Fatalf("GET = %d, %s; want %v", rec.Code, rec.Body, fixture.Stats)
	}
}

func TestAPI_RejectsInvalidRequests(t *testing.T) {
	const valid = `{"type":"work","durationSec":1500,"completedAt":"2026-12-11T03:00:00Z"}`
	handler := testAPI()
	tests := []struct {
		name, method, path, body string
		want                     int
	}{
		{"wrong method", http.MethodGet, "/api/sessions", "", http.StatusMethodNotAllowed},
		{"unknown route", http.MethodGet, "/api/unknown", "", http.StatusNotFound},
		{"extra JSON value", http.MethodPost, "/api/sessions", valid + `{}`, http.StatusBadRequest},
		{"malformed timestamp", http.MethodPost, "/api/sessions", strings.Replace(valid, "2026", "abc", 1), http.StatusBadRequest},
		{"missing duration", http.MethodPost, "/api/sessions", strings.Replace(valid, `"durationSec":1500,`, "", 1), http.StatusBadRequest},
		{"oversized payload", http.MethodPost, "/api/sessions", valid + strings.Repeat(" ", 4096), http.StatusBadRequest},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			rec := httptest.NewRecorder()
			request := httptest.NewRequest(tt.method, tt.path, strings.NewReader(tt.body))
			request.Header.Set("Content-Type", "application/json")
			handler.ServeHTTP(rec, request)
			if rec.Code != tt.want {
				t.Fatalf("status = %d, want %d: %s", rec.Code, tt.want, rec.Body)
			}
			if tt.want == http.StatusBadRequest {
				var payload map[string]string
				if err := json.Unmarshal(rec.Body.Bytes(), &payload); err != nil || payload["error"] == "" {
					t.Fatalf("invalid error response: %s", rec.Body)
				}
			}
		})
	}
}

func TestAPI_RequiresJSONAndRejectsAnAlteredReplay(t *testing.T) {
	handler := testAPI()
	for _, tt := range []struct {
		contentType string
		body        string
		want        int
	}{
		{"text/plain", `{"id":"replay","type":"work","durationSec":1,"completedAt":"2026-12-11T03:00:00Z"}`, http.StatusUnsupportedMediaType},
		{"application/json; charset=utf-8", `{"id":"replay","type":"work","durationSec":2,"completedAt":"2026-12-11T03:00:00Z"}`, http.StatusCreated},
		{"application/json", `{"id":"replay","type":"work","durationSec":3,"completedAt":"2026-12-11T03:00:00Z"}`, http.StatusConflict},
	} {
		rec := httptest.NewRecorder()
		request := httptest.NewRequest(http.MethodPost, "/api/sessions", strings.NewReader(tt.body))
		request.Header.Set("Content-Type", tt.contentType)
		handler.ServeHTTP(rec, request)
		if rec.Code != tt.want {
			t.Fatalf("status = %d, want %d: %s", rec.Code, tt.want, rec.Body)
		}
	}
}

func testAPI() http.Handler {
	now := func() time.Time { return time.Date(2026, 12, 11, 4, 0, 0, 0, time.UTC) }
	timer := config.Timer{WorkSec: 70, ShortBreakSec: 5, LongBreakSec: 15, WarningSec: 60, CriticalSec: 10, CountdownBeepSec: 3}
	return NewHandler(fstest.MapFS{}, service.New(store.NewMemory(), now, time.FixedZone("JST", 9*60*60)), timer)
}

func TestAPI_ConfigOnlyExposesTimerSettings(t *testing.T) {
	rec := httptest.NewRecorder()
	testAPI().ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/config", nil))
	var settings map[string]int
	want := map[string]int{"workSec": 70, "shortBreakSec": 5, "longBreakSec": 15, "warningSec": 60, "criticalSec": 10, "countdownBeepSec": 3}
	if err := json.Unmarshal(rec.Body.Bytes(), &settings); rec.Code != http.StatusOK || err != nil || !reflect.DeepEqual(settings, want) {
		t.Fatalf("config = %d, %s; want %v", rec.Code, rec.Body, want)
	}
}
