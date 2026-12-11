package service

import (
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"regexp"
	"time"

	"pomodoro/internal/session"
)

var (
	ErrInvalidInput = errors.New("invalid session")
	validID         = regexp.MustCompile(`^[A-Za-z0-9_-]{1,128}$`)
)

type Store interface {
	Save(ctx context.Context, entry session.Session) error
	List(ctx context.Context, from, to time.Time) ([]session.Session, error)
}

type Service struct {
	store Store
	now   func() time.Time
	loc   *time.Location
}

func New(store Store, now func() time.Time, loc *time.Location) *Service {
	return &Service{store: store, now: now, loc: loc}
}

func (s *Service) RecordSession(ctx context.Context, entry session.Session) error {
	if entry.Type != session.Work || entry.DurationSec <= 0 || entry.DurationSec > 86400 || entry.CompletedAt.IsZero() {
		return fmt.Errorf("%w: work type, duration of 1–86400 seconds and completedAt are required", ErrInvalidInput)
	}
	if entry.ID == "" {
		entry.ID = rand.Text()
	} else if !validID.MatchString(entry.ID) {
		return fmt.Errorf("%w: invalid id", ErrInvalidInput)
	}
	return s.store.Save(ctx, entry)
}

func (s *Service) TodayStats(ctx context.Context) (session.DailyStats, error) {
	from, to := session.DayRange(s.now(), s.loc)
	entries, err := s.store.List(ctx, from, to)
	if err != nil {
		return session.DailyStats{}, fmt.Errorf("list today's sessions: %w", err)
	}
	return session.Summarize(entries), nil
}
