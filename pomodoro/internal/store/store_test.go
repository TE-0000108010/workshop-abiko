package store_test

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"sync"
	"testing"
	"time"

	"pomodoro/internal/service"
	"pomodoro/internal/session"
	"pomodoro/internal/store"
)

func TestMemoryStore(t *testing.T) {
	testStore(t, store.NewMemory())
}

func TestJSONFileStore(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sessions.json")
	records, err := store.NewJSONFile(path)
	if err != nil {
		t.Fatal(err)
	}
	testStore(t, records)
	reopened, err := store.NewJSONFile(path)
	if err != nil {
		t.Fatal(err)
	}
	testStore(t, reopened)
}

func TestJSONFileStore_ConcurrentWritesSurviveReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sessions.json")
	records, err := store.NewJSONFile(path)
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	now := time.Now().UTC()
	var group sync.WaitGroup
	for _, id := range []string{"first", "second", "third"} {
		group.Go(func() {
			if err := records.Save(ctx, session.Session{ID: id, CompletedAt: now}); err != nil {
				t.Error(err)
			}
		})
	}
	group.Wait()
	reopened, err := store.NewJSONFile(path)
	if err != nil {
		t.Fatal(err)
	}
	entries, err := reopened.List(ctx, now, now.Add(time.Second))
	if err != nil || len(entries) != 3 {
		t.Fatalf("list after reopen = %v, %v; want three records", entries, err)
	}
}

func TestJSONFileStore_InvalidFileAndFailedWrite(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sessions.json")
	if err := os.WriteFile(path, []byte(`{`), 0600); err != nil {
		t.Fatal(err)
	}
	if _, err := store.NewJSONFile(path); err == nil {
		t.Fatal("expected malformed file error")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	records, err := store.NewJSONFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(path, 0700); err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	ctx := context.Background()
	if err := records.Save(ctx, session.Session{ID: "failed", CompletedAt: now}); err == nil {
		t.Fatal("expected replace failure")
	}
	entries, err := records.List(ctx, now, now.Add(time.Second))
	if err != nil || len(entries) != 0 {
		t.Fatalf("list after failed write = %v, %v; want no records", entries, err)
	}
}

func testStore(t *testing.T, records service.Store) {
	t.Helper()
	ctx := context.Background()
	from := time.Date(2026, 12, 11, 0, 0, 0, 0, time.UTC)
	to := from.Add(24 * time.Hour)
	first := session.Session{ID: "first", Type: session.Work, DurationSec: 1500, CompletedAt: from}
	for _, entry := range []session.Session{
		first, first,
		{ID: "before", CompletedAt: from.Add(-time.Nanosecond)},
		{ID: "after", CompletedAt: to},
	} {
		if err := records.Save(ctx, entry); err != nil {
			t.Fatal(err)
		}
	}
	changed := first
	changed.DurationSec++
	if err := records.Save(ctx, changed); !errors.Is(err, session.ErrConflict) {
		t.Fatalf("save conflicting record: %v", err)
	}
	entries, err := records.List(ctx, from, to)
	if err != nil || len(entries) != 1 || entries[0] != first {
		t.Fatalf("list = %v, %v; want initial record only", entries, err)
	}
}
