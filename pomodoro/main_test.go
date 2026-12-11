package main

import (
	"bufio"
	"context"
	"errors"
	"io"
	"net"
	"net/http"
	"strings"
	"testing"
	"time"
)

func TestRun_ServesAndShutsDown(t *testing.T) {
	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()

	pr, pw := io.Pipe()
	defer pr.Close()
	getenv := addressEnv("127.0.0.1:0")

	done := make(chan error, 1)
	go func() {
		done <- run(ctx, nil, getenv, pw)
		pw.Close()
	}()

	// 起動ログから実際に割り当てられたアドレスを取得する
	scanner := bufio.NewScanner(pr)
	if !scanner.Scan() {
		t.Fatalf("no startup log: %v", scanner.Err())
	}
	url := strings.TrimPrefix(scanner.Text(), "listening on ")
	go io.Copy(io.Discard, pr)

	client := &http.Client{Timeout: 5 * time.Second}
	resp, err := client.Get(url + "/")
	if err != nil {
		t.Fatalf("GET /: %v", err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("status = %d, want %d", resp.StatusCode, http.StatusOK)
	}

	cancel()
	select {
	case err := <-done:
		if err != nil {
			t.Fatalf("run returned error: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("run did not return after context cancel")
	}
}

func TestRun_InvalidAddr(t *testing.T) {
	var opErr *net.OpError
	if err := run(context.Background(), nil, addressEnv("invalid-addr"), io.Discard); !errors.As(err, &opErr) || opErr.Op != "listen" {
		t.Fatalf("run error = %v, want a listen error for the invalid address", err)
	}
}

func TestRun_OccupiedPort(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	defer listener.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	err = run(ctx, nil, addressEnv(listener.Addr().String()), io.Discard)

	var opErr *net.OpError
	if !errors.As(err, &opErr) || opErr.Op != "listen" {
		t.Fatalf("run error = %v, want a listen error for the occupied address", err)
	}
}

func addressEnv(addr string) func(string) string {
	return func(key string) string {
		if key == "POMODORO_ADDR" {
			return addr
		}
		return ""
	}
}
