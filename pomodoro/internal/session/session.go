package session

import (
	"errors"
	"time"
)

const Work = "work"

var ErrConflict = errors.New("session ID already exists with different data")

type Session struct {
	ID          string    `json:"id,omitempty"`
	Type        string    `json:"type"`
	DurationSec int       `json:"durationSec"`
	CompletedAt time.Time `json:"completedAt"`
}

type DailyStats struct {
	CompletedCount int   `json:"completedCount"`
	FocusSeconds   int64 `json:"focusSeconds"`
}

func DayRange(now time.Time, loc *time.Location) (time.Time, time.Time) {
	year, month, day := now.In(loc).Date()
	start := time.Date(year, month, day, 0, 0, 0, 0, loc)
	return start, start.AddDate(0, 0, 1)
}

func Summarize(sessions []Session) DailyStats {
	var stats DailyStats
	for _, entry := range sessions {
		if entry.Type == Work {
			stats.CompletedCount++
			stats.FocusSeconds += int64(entry.DurationSec)
		}
	}
	return stats
}
