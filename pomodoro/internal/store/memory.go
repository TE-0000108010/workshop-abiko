package store

import (
	"context"
	"sync"
	"time"

	"pomodoro/internal/session"
)

type MemoryStore struct {
	mu      sync.Mutex
	records map[string]session.Session
}

func NewMemory() *MemoryStore {
	return &MemoryStore{records: make(map[string]session.Session)}
}

func (s *MemoryStore) Save(ctx context.Context, entry session.Session) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	if found, err := checkDuplicate(s.records, entry); found {
		return err
	}
	s.records[entry.ID] = entry
	return nil
}

func (s *MemoryStore) List(ctx context.Context, from, to time.Time) ([]session.Session, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return listRange(s.records, from, to), nil
}
