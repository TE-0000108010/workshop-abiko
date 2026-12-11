package web

import (
	"io/fs"
	"testing"
)

func TestStatic_ContainsIndex(t *testing.T) {
	if _, err := fs.Stat(Static(), "index.html"); err != nil {
		t.Fatalf("index.html is not embedded: %v", err)
	}
}
