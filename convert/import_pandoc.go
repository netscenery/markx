package convert

import (
	"bytes"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
)

// PandocImportArgs builds a pandoc argv for .docx import without invoking a shell.
func PandocImportArgs(inputPath, outputPath, mediaDir string) []string {
	return []string{
		"--from", "docx",
		"--to", "gfm",
		"--wrap=none",
		"--extract-media", mediaDir,
		"--output", outputPath,
		inputPath,
	}
}

func importPandoc(source []byte, sourcePath, assetsDir string) (string, ImportSummary, []Diagnostic, error) {
	pandocPath, ok := FindPandoc()
	if !ok {
		return "", ImportSummary{}, nil, fmt.Errorf("pandoc was requested but was not found on PATH; install Pandoc or use --backend builtin")
	}

	tmpDir, err := os.MkdirTemp("", "markx-pandoc-import-*")
	if err != nil {
		return "", ImportSummary{}, nil, err
	}
	defer os.RemoveAll(tmpDir)

	inputPath := filepath.Join(tmpDir, "input.docx")
	if sourcePath != "" && sourcePath != "untitled.docx" {
		if data, err := os.ReadFile(sourcePath); err == nil && len(data) > 0 {
			source = data
		}
	}
	if err := os.WriteFile(inputPath, source, 0644); err != nil {
		return "", ImportSummary{}, nil, err
	}
	outputPath := filepath.Join(tmpDir, "output.md")
	mediaDir := filepath.Join(tmpDir, "media-extract")

	args := PandocImportArgs(inputPath, outputPath, mediaDir)
	cmd := exec.Command(pandocPath, args...)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		msg := strings.TrimSpace(stderr.String())
		if msg == "" {
			msg = err.Error()
		}
		return "", ImportSummary{}, nil, fmt.Errorf("pandoc import failed: %s", msg)
	}
	data, err := os.ReadFile(outputPath)
	if err != nil {
		return "", ImportSummary{}, nil, fmt.Errorf("reading pandoc output: %w", err)
	}
	markdown := string(data)
	var diags []Diagnostic
	if msg := strings.TrimSpace(stderr.String()); msg != "" {
		for _, line := range strings.Split(msg, "\n") {
			line = strings.TrimSpace(line)
			if line == "" {
				continue
			}
			diags = append(diags, warn(DiagPandocWarning, line, sourcePath))
		}
	}

	rewritten, images, extra, err := relocatePandocMedia(markdown, mediaDir, assetsDir)
	if err != nil {
		return "", ImportSummary{}, diags, err
	}
	diags = append(diags, extra...)
	summary := countMarkdownSummary(rewritten)
	if images > summary.Images {
		summary.Images = images
	}
	return rewritten, summary, diags, nil
}

func relocatePandocMedia(markdown, mediaDir, assetsDir string) (string, int, []Diagnostic, error) {
	if _, err := os.Stat(mediaDir); err != nil {
		return markdown, 0, nil, nil
	}
	if err := os.MkdirAll(assetsDir, 0755); err != nil {
		return "", 0, nil, err
	}
	copied := 0
	var diags []Diagnostic
	err := filepath.Walk(mediaDir, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		if info.IsDir() {
			return nil
		}
		name := sanitizeMediaName(info.Name())
		dest := filepath.Join(assetsDir, name)
		if err := copyFile(path, dest); err != nil {
			diags = append(diags, warn(DiagMissingMedia, err.Error(), path))
			return nil
		}
		copied++
		return nil
	})
	if err != nil {
		return "", 0, diags, err
	}
	if copied == 0 {
		_ = os.Remove(assetsDir)
		return markdown, 0, diags, nil
	}

	relAssets := filepath.Base(assetsDir)
	markdown = rewriteMediaLinks(markdown, mediaDir, relAssets)
	return markdown, copied, diags, nil
}

func rewriteMediaLinks(markdown, mediaDir, relAssets string) string {
	// Pandoc emits paths under the extract-media directory, often with a media/ child.
	patterns := []string{
		regexp.QuoteMeta(filepath.ToSlash(mediaDir)),
		regexp.QuoteMeta(mediaDir),
		regexp.QuoteMeta(filepath.Base(mediaDir)),
	}
	for _, prefix := range patterns {
		re := regexp.MustCompile(`(!?\[[^\]]*\]\()` + prefix + `/+(?:media/)?([^)]+)\)`)
		markdown = re.ReplaceAllString(markdown, `${1}`+relAssets+`/${2})`)
	}
	reMedia := regexp.MustCompile(`(!?\[[^\]]*\]\()(?:\./)?media/([^)]+)\)`)
	markdown = reMedia.ReplaceAllString(markdown, `${1}`+relAssets+`/${2})`)
	return markdown
}

func copyFile(src, dest string) error {
	in, err := os.Open(src)
	if err != nil {
		return err
	}
	defer in.Close()
	if err := os.MkdirAll(filepath.Dir(dest), 0755); err != nil {
		return err
	}
	out, err := os.Create(dest)
	if err != nil {
		return err
	}
	defer out.Close()
	_, err = io.Copy(out, in)
	return err
}
