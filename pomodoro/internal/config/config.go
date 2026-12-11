package config

import (
	"fmt"
	"strconv"
)

type Timer struct {
	WorkSec          int `json:"workSec"`
	ShortBreakSec    int `json:"shortBreakSec"`
	LongBreakSec     int `json:"longBreakSec"`
	WarningSec       int `json:"warningSec"`
	CriticalSec      int `json:"criticalSec"`
	CountdownBeepSec int `json:"countdownBeepSec"`
}

type Config struct {
	Addr     string
	DataFile string
	Timer    Timer
}

func LoadConfig(getenv func(string) string) (Config, error) {
	cfg := Config{
		Addr:     getenv("POMODORO_ADDR"),
		DataFile: getenv("POMODORO_DATA_FILE"),
		Timer:    Timer{1500, 300, 900, 60, 10, 3},
	}
	if cfg.Addr == "" {
		cfg.Addr = ":8080"
	}
	for _, field := range []struct {
		name string
		dest *int
		max  int
	}{
		{"POMODORO_WORK_SEC", &cfg.Timer.WorkSec, 86400},
		{"POMODORO_SHORT_BREAK_SEC", &cfg.Timer.ShortBreakSec, 86400},
		{"POMODORO_LONG_BREAK_SEC", &cfg.Timer.LongBreakSec, 86400},
		{"POMODORO_WARNING_SEC", &cfg.Timer.WarningSec, 86400},
		{"POMODORO_CRITICAL_SEC", &cfg.Timer.CriticalSec, 86400},
		{"POMODORO_COUNTDOWN_BEEP_SEC", &cfg.Timer.CountdownBeepSec, 60},
	} {
		if raw := getenv(field.name); raw != "" {
			value, err := strconv.Atoi(raw)
			if err != nil || value < 1 || value > field.max {
				return Config{}, fmt.Errorf("%s must be an integer from 1 to %d", field.name, field.max)
			}
			*field.dest = value
		}
	}
	if cfg.Timer.CountdownBeepSec > cfg.Timer.CriticalSec || cfg.Timer.CriticalSec >= cfg.Timer.WarningSec {
		return Config{}, fmt.Errorf("thresholds must satisfy POMODORO_COUNTDOWN_BEEP_SEC <= POMODORO_CRITICAL_SEC < POMODORO_WARNING_SEC")
	}
	return cfg, nil
}
