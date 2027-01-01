package convert

import (
	"bytes"
	"fmt"
	"image"
	_ "image/gif"
	_ "image/jpeg"
	_ "image/png"
	"net/url"
	"os"
	"path/filepath"
	"strings"
)

func loadLocalImage(baseDir, href string) ([]byte, string, string, int, int, error) {
	href = strings.TrimSpace(href)
	if href == "" {
		return nil, "", "", 0, 0, fmt.Errorf("empty image path")
	}
	if strings.HasPrefix(href, "http://") || strings.HasPrefix(href, "https://") || strings.HasPrefix(href, "data:") {
		return nil, "", "", 0, 0, fmt.Errorf("remote image %s is not embedded by the built-in exporter", href)
	}
	if u, err := url.PathUnescape(href); err == nil {
		href = u
	}
	href = strings.TrimPrefix(href, "file://")
	path := href
	if !filepath.IsAbs(path) {
		if baseDir == "" {
			return nil, "", "", 0, 0, fmt.Errorf("missing local image %s", href)
		}
		path = filepath.Join(baseDir, path)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, path, "", 0, 0, fmt.Errorf("missing local image %s", href)
	}
	mime := imageMIME(path, data)
	if mime == "" {
		return nil, path, "", 0, 0, fmt.Errorf("unsupported image type for %s", href)
	}
	cfg, _, err := image.DecodeConfig(bytes.NewReader(data))
	w, h := 0, 0
	if err == nil {
		w, h = cfg.Width, cfg.Height
	}
	return data, path, mime, w, h, nil
}

func imageMIME(path string, data []byte) string {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".png":
		return "image/png"
	case ".jpg", ".jpeg":
		return "image/jpeg"
	case ".gif":
		return "image/gif"
	}
	if len(data) >= 8 && bytes.Equal(data[:8], []byte{0x89, 'P', 'N', 'G', 0x0d, 0x0a, 0x1a, 0x0a}) {
		return "image/png"
	}
	if len(data) >= 3 && data[0] == 0xff && data[1] == 0xd8 && data[2] == 0xff {
		return "image/jpeg"
	}
	if len(data) >= 6 && (bytes.Equal(data[:6], []byte("GIF87a")) || bytes.Equal(data[:6], []byte("GIF89a"))) {
		return "image/gif"
	}
	return ""
}

func isMissing(err error) bool {
	return err != nil && strings.Contains(err.Error(), "missing local image")
}
