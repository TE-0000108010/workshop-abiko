package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"sync"
	"time"

	"pomodoro/internal/session"
)

type JSONFileStore struct {
	mu      sync.Mutex
	path    string
	records map[string]session.Session
}

func NewJSONFile(path string) (*JSONFileStore, error) {
	records := make(map[string]session.Session)
	data, err := os.ReadFile(path)
	if err != nil {
		if !errors.Is(err, os.ErrNotExist) {
			return nil, fmt.Errorf("read session file: %w", err)
		}
		if info, dirErr := os.Stat(filepath.Dir(path)); dirErr != nil {
			return nil, fmt.Errorf("open session directory: %w", dirErr)
		} else if !info.IsDir() {
			return nil, errors.New("session file parent is not a directory")
		}
	} else {
		if err := json.Unmarshal(data, &records); err != nil {
			return nil, fmt.Errorf("decode session file: %w", err)
		}
		if records == nil {
			return nil, errors.New("session file must contain an object")
		}
	}
	return &JSONFileStore{path: path, records: records}, nil
}

func (s *JSONFileStore) Save(ctx context.Context, entry session.Session) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return err
	}
	if found, err := checkDuplicate(s.records, entry); found {
		return err
	}
	s.records[entry.ID] = entry
	if err := s.replaceFile(); err != nil {
		delete(s.records, entry.ID)
		return fmt.Errorf("persist session: %w", err)
	}
	return nil
}

func (s *JSONFileStore) List(ctx context.Context, from, to time.Time) ([]session.Session, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if err := ctx.Err(); err != nil {
		return nil, err
	}
	return listRange(s.records, from, to), nil
}

func (s *JSONFileStore) replaceFile() error {
	file, err := os.CreateTemp(filepath.Dir(s.path), ".pomodoro-*.tmp")
	if err != nil {
		return err
	}
	defer func() {
		_ = file.Close()
		_ = os.Remove(file.Name())
	}()
	if err := json.NewEncoder(file).Encode(s.records); err != nil {
		return err
	}
	if err := file.Sync(); err != nil {
		return err
	}
	if err := file.Close(); err != nil {
		return err
	}
	return os.Rename(file.Name(), s.path)
}
