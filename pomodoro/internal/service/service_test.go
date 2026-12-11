package service_test

import (
	"context"
	"errors"
	"testing"
	"time"

	"pomodoro/internal/service"
	"pomodoro/internal/session"
	"pomodoro/internal/store"
)

func TestTodayStats_UsesClockAndTokyoDates(t *testing.T) {
	ctx := context.Background()
	now := time.Date(2026, 12, 11, 15, 10, 0, 0, time.UTC)
	svc := service.New(store.NewMemory(), func() time.Time { return now }, time.FixedZone("JST", 9*60*60))
	for _, at := range []time.Time{now.Add(-11 * time.Minute), now.Add(-10 * time.Minute), now} {
		if err := svc.RecordSession(ctx, session.Session{Type: session.Work, DurationSec: 1500, CompletedAt: at}); err != nil {
			t.Fatal(err)
		}
	}
	if err := svc.RecordSession(ctx, session.Session{Type: "shortBreak", DurationSec: 300, CompletedAt: now}); !errors.Is(err, service.ErrInvalidInput) {
		t.Fatalf("record break error = %v, want invalid session", err)
	}
	stats, err := svc.TodayStats(ctx)
	if err != nil || stats.CompletedCount != 2 || stats.FocusSeconds != 3000 {
		t.Fatalf("stats = %+v, %v; want two work sessions", stats, err)
	}
}
