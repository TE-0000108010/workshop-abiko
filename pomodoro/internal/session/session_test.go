package session

import (
	"testing"
	"time"
)

func TestDayRange_TokyoMidnight(t *testing.T) {
	loc := time.FixedZone("JST", 9*60*60)
	for _, day := range []int{10, 11} {
		midnight := time.Date(2026, 12, day, 15, 0, 0, 0, time.UTC)
		start, end := DayRange(midnight.Add(-time.Nanosecond), loc)
		if !start.Equal(midnight.Add(-24*time.Hour)) || !end.Equal(midnight) {
			t.Fatalf("day range = [%v, %v), want the day before %v", start, end, midnight)
		}
		start, _ = DayRange(midnight, loc)
		if !start.Equal(midnight) {
			t.Fatalf("start = %v, want %v", start, midnight)
		}
	}
}

func TestSummarize_OnlyCountsWork(t *testing.T) {
	entries := []Session{{Type: Work, DurationSec: 1500}, {Type: "shortBreak", DurationSec: 300}, {Type: Work, DurationSec: 600}}
	if got := Summarize(entries); got != (DailyStats{CompletedCount: 2, FocusSeconds: 2100}) {
		t.Fatalf("unexpected stats: %+v", got)
	}
}
