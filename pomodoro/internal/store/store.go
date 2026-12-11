package store

import (
	"time"

	"pomodoro/internal/session"
)

func checkDuplicate(records map[string]session.Session, entry session.Session) (bool, error) {
	existing, found := records[entry.ID]
	if !found {
		return false, nil
	}
	if existing.Type != entry.Type || existing.DurationSec != entry.DurationSec || !existing.CompletedAt.Equal(entry.CompletedAt) {
		return true, session.ErrConflict
	}
	return true, nil
}

func listRange(records map[string]session.Session, from, to time.Time) []session.Session {
	var entries []session.Session
	for _, entry := range records {
		if !entry.CompletedAt.Before(from) && entry.CompletedAt.Before(to) {
			entries = append(entries, entry)
		}
	}
	return entries
}
