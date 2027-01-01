package convert

import (
	"bytes"
	"compress/zlib"
	"io"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestBuiltinPDFSelectsCJKOpenTypeOverLatinTTF(t *testing.T) {
	cases := []struct {
		name    string
		cjkFile string
	}{
		{name: "otf", cjkFile: "NotoSansCJK-Regular.otf"},
		{name: "ttc", cjkFile: "NotoSansCJK-Regular.ttc"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			fontDir := t.TempDir()
			copyTestdataFont(t, fontDir, "DejaVuSans.ttf")
			copyTestdataFont(t, fontDir, tc.cjkFile)

			orig := fontSearchOverride
			fontSearchOverride = []string{fontDir}
			t.Cleanup(func() { fontSearchOverride = orig })

			needed := []rune("标题中文段落内容。")
			font, err := loadUnicodeFont(needed)
			if err != nil {
				t.Fatal(err)
			}
			if !font.cff {
				t.Fatalf("selected font %s is not CFF/OpenType", font.name)
			}
			if !strings.Contains(font.name, "NotoSansCJK") {
				t.Fatalf("selected font = %s, want Noto Sans CJK", font.name)
			}
			for _, r := range needed {
				if _, ok := font.cmap[r]; !ok {
					t.Fatalf("selected font missing glyph for %q", r)
				}
			}

			dir := t.TempDir()
			src := filepath.Join(dir, "cjk.md")
			if err := os.WriteFile(src, []byte("# 标题\n\n中文段落内容。\n"), 0644); err != nil {
				t.Fatal(err)
			}
			out := filepath.Join(dir, "cjk.pdf")
			result, err := Export(Options{SourcePath: src, Format: "pdf", Backend: "builtin", OutPath: out})
			if err != nil {
				t.Fatal(err)
			}
			if hasDiag(result.Diagnostics, DiagFontDegraded) {
				t.Fatalf("unexpected font degradation: %#v", result.Diagnostics)
			}
			data, err := os.ReadFile(out)
			if err != nil {
				t.Fatal(err)
			}
			if !bytes.HasPrefix(data, []byte("%PDF-")) {
				t.Fatal("output is not a PDF")
			}
			if !bytes.Contains(data, []byte("/CIDFontType0")) || !bytes.Contains(data, []byte("/OpenType")) {
				t.Fatal("PDF did not embed the CJK OpenType/CFF font")
			}
			decoded := inflatePDFStreams(t, data)
			for _, hex := range []string{"6807", "9898", "4E2D", "6587"} {
				if !strings.Contains(decoded, hex) {
					t.Fatalf("ToUnicode map missing CJK code point %s", hex)
				}
			}
		})
	}
}

func TestDejaVuFixtureDoesNotCoverChinese(t *testing.T) {
	font, err := loadFontFile(filepath.Join("testdata", "DejaVuSans.ttf"), []rune("标题"))
	if err != nil {
		t.Fatal(err)
	}
	if _, ok := font.cmap['标']; ok {
		t.Fatal("Latin fixture unexpectedly contains Chinese glyphs")
	}
}

func copyTestdataFont(t *testing.T, dir, name string) {
	t.Helper()
	src := filepath.Join("testdata", name)
	data, err := os.ReadFile(src)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, name), data, 0644); err != nil {
		t.Fatal(err)
	}
}

func inflatePDFStreams(t *testing.T, data []byte) string {
	t.Helper()
	var out strings.Builder
	out.Write(data)
	rest := data
	for {
		start := bytes.Index(rest, []byte("stream\n"))
		if start < 0 {
			break
		}
		start += len("stream\n")
		end := bytes.Index(rest[start:], []byte("\nendstream"))
		if end < 0 {
			break
		}
		payload := rest[start : start+end]
		if zr, err := zlib.NewReader(bytes.NewReader(payload)); err == nil {
			decoded, _ := io.ReadAll(zr)
			_ = zr.Close()
			out.Write(decoded)
		}
		rest = rest[start+end:]
	}
	return out.String()
}
