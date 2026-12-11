package config

import (
	"strings"
	"testing"
)

func TestLoadConfig_OverridesSecondsAndKeepsOtherDefaults(t *testing.T) {
	env := map[string]string{
		"POMODORO_ADDR":               "127.0.0.1:9001",
		"POMODORO_DATA_FILE":          "sessions.json",
		"POMODORO_WORK_SEC":           "75",
		"POMODORO_WARNING_SEC":        "30",
		"POMODORO_CRITICAL_SEC":       "5",
		"POMODORO_COUNTDOWN_BEEP_SEC": "2",
	}
	cfg, err := LoadConfig(func(key string) string { return env[key] })
	if err != nil || cfg.Addr != env["POMODORO_ADDR"] || cfg.DataFile != env["POMODORO_DATA_FILE"] ||
		cfg.Timer != (Timer{75, 300, 900, 30, 5, 2}) {
		t.Fatalf("config = %+v, %v", cfg, err)
	}
}

func TestLoadConfig_InvalidValues(t *testing.T) {
	for _, tt := range []struct{ key, value string }{
		{"POMODORO_WORK_SEC", "0"},
		{"POMODORO_SHORT_BREAK_SEC", "86401"},
		{"POMODORO_LONG_BREAK_SEC", "NaN"},
		{"POMODORO_CRITICAL_SEC", "60"},
		{"POMODORO_COUNTDOWN_BEEP_SEC", "11"},
	} {
		_, err := LoadConfig(func(key string) string {
			if key == tt.key {
				return tt.value
			}
			return ""
		})
		if err == nil || !strings.Contains(err.Error(), tt.key) {
			t.Errorf("%s=%s: error = %v", tt.key, tt.value, err)
		}
	}
}
