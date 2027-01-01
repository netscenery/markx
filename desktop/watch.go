package main

import (
	"crypto/sha256"
	"encoding/hex"
	"os"
	"path/filepath"
	"sync"
	"time"
)

const (
	watchInterval = 400 * time.Millisecond
	watchDebounce = 150 * time.Millisecond
	eventChanged  = "markx:file-changed"
	eventMissing  = "markx:file-missing"
)

type diskWatcher struct {
	interval time.Duration
	debounce time.Duration
	emit     func(event, path string)

	mu      sync.Mutex
	path    string
	hash    string
	missing bool
	stop    chan struct{}
	wg      sync.WaitGroup
}

func newDiskWatcher(interval, debounce time.Duration, emit func(event, path string)) *diskWatcher {
	if interval <= 0 {
		interval = watchInterval
	}
	if debounce <= 0 {
		debounce = watchDebounce
	}
	return &diskWatcher{interval: interval, debounce: debounce, emit: emit}
}

func (w *diskWatcher) Watch(path string) error {
	abs, err := filepath.Abs(path)
	if err != nil {
		return err
	}
	data, err := os.ReadFile(abs)
	if err != nil {
		return err
	}
	w.Stop()
	w.mu.Lock()
	w.path = abs
	w.hash = hashBytes(data)
	w.missing = false
	w.stop = make(chan struct{})
	stop := w.stop
	w.mu.Unlock()
	w.wg.Add(1)
	go w.loop(abs, stop)
	return nil
}

func (w *diskWatcher) Stop() {
	w.mu.Lock()
	stop := w.stop
	w.stop = nil
	w.path = ""
	w.hash = ""
	w.missing = false
	w.mu.Unlock()
	if stop != nil {
		close(stop)
		w.wg.Wait()
	}
}

func (w *diskWatcher) NoteWrite(path string, content []byte) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.path == "" || w.path != abs {
		return
	}
	w.hash = hashBytes(content)
	w.missing = false
}

func (w *diskWatcher) CurrentPath() string {
	w.mu.Lock()
	defer w.mu.Unlock()
	return w.path
}

func (w *diskWatcher) loop(path string, stop chan struct{}) {
	defer w.wg.Done()
	ticker := time.NewTicker(w.interval)
	defer ticker.Stop()
	var pendingSince time.Time
	for {
		select {
		case <-stop:
			return
		case <-ticker.C:
			w.poll(path, &pendingSince)
		}
	}
}

func (w *diskWatcher) poll(path string, pendingSince *time.Time) {
	data, err := os.ReadFile(path)
	now := time.Now()
	if err != nil {
		w.mu.Lock()
		alreadyMissing := w.missing
		current := w.path
		w.mu.Unlock()
		if current != path || alreadyMissing {
			return
		}
		if pendingSince.IsZero() {
			*pendingSince = now
			return
		}
		if now.Sub(*pendingSince) < w.debounce {
			return
		}
		w.mu.Lock()
		if w.path == path && !w.missing {
			w.missing = true
			w.mu.Unlock()
			w.emit(eventMissing, path)
			*pendingSince = time.Time{}
			return
		}
		w.mu.Unlock()
		return
	}

	nextHash := hashBytes(data)
	w.mu.Lock()
	same := w.hash == nextHash && !w.missing
	current := w.path
	w.mu.Unlock()
	if current != path {
		return
	}
	if same {
		*pendingSince = time.Time{}
		return
	}
	if pendingSince.IsZero() {
		*pendingSince = now
		return
	}
	if now.Sub(*pendingSince) < w.debounce {
		return
	}

	latest, err := os.ReadFile(path)
	if err != nil {
		return
	}
	latestHash := hashBytes(latest)
	w.mu.Lock()
	if w.path != path {
		w.mu.Unlock()
		return
	}
	if w.hash == latestHash && !w.missing {
		w.mu.Unlock()
		*pendingSince = time.Time{}
		return
	}
	w.hash = latestHash
	w.missing = false
	w.mu.Unlock()
	w.emit(eventChanged, path)
	*pendingSince = time.Time{}
}

func hashBytes(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}
