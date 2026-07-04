package core

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"time"
)

const (
	DefaultBaseDir = ".markx"
	documentsDir   = "documents"
	indexFile      = "index.json"
)

type Index struct {
	Documents map[string]IndexEntry `json:"documents"`
}

type IndexEntry struct {
	Path       string `json:"path"`
	LastParsed string `json:"last_parsed"`
}

func Store(mirror *MirrorJSON, baseDir string) error {
	docsDir := filepath.Join(baseDir, documentsDir)
	if err := os.MkdirAll(docsDir, 0755); err != nil {
		return fmt.Errorf("creating storage dir: %w", err)
	}

	data, err := json.MarshalIndent(mirror, "", "  ")
	if err != nil {
		return fmt.Errorf("marshaling mirror: %w", err)
	}

	mirrorPath := filepath.Join(docsDir, mirror.Document.ID+".mirror.json")
	if err := os.WriteFile(mirrorPath, data, 0644); err != nil {
		return fmt.Errorf("writing mirror: %w", err)
	}

	return updateIndex(baseDir, mirror.Document.ID, mirror.Document.Path)
}

func LoadPrevious(docPath string, baseDir string) (*MirrorJSON, error) {
	docID := DeriveDocID(docPath)
	mirrorPath := filepath.Join(baseDir, documentsDir, docID+".mirror.json")

	data, err := os.ReadFile(mirrorPath)
	if err != nil {
		if os.IsNotExist(err) {
			return nil, nil
		}
		return nil, fmt.Errorf("reading mirror: %w", err)
	}

	var mirror MirrorJSON
	if err := json.Unmarshal(data, &mirror); err != nil {
		return nil, fmt.Errorf("unmarshaling mirror: %w", err)
	}
	return &mirror, nil
}

func updateIndex(baseDir string, docID string, docPath string) error {
	indexPath := filepath.Join(baseDir, indexFile)

	idx := &Index{Documents: make(map[string]IndexEntry)}

	if data, err := os.ReadFile(indexPath); err == nil {
		_ = json.Unmarshal(data, idx)
	}

	idx.Documents[docID] = IndexEntry{
		Path:       docPath,
		LastParsed: time.Now().UTC().Format(time.RFC3339),
	}

	data, err := json.MarshalIndent(idx, "", "  ")
	if err != nil {
		return fmt.Errorf("marshaling index: %w", err)
	}
	return os.WriteFile(indexPath, data, 0644)
}
