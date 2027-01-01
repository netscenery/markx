package convert

import (
	"encoding/binary"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"unicode"
)

type pdfFont struct {
	name       string
	data       []byte
	unitsPerEm uint16
	ascent     int16
	descent    int16
	numGlyphs  uint16
	cmap       map[rune]uint16
	advances   []uint16
	missing    []rune
}

func needsUnicodeFont(runes []rune) bool {
	for _, r := range runes {
		if r > 255 || (r > 126 && r < 160) {
			return true
		}
		if r > 127 {
			return true
		}
	}
	return false
}

func loadUnicodeFont(needed []rune) (*pdfFont, error) {
	var best *pdfFont
	bestScore := -1
	for _, path := range candidateFontPaths() {
		font, err := loadFontFile(path)
		if err != nil {
			continue
		}
		score := 0
		for _, r := range needed {
			if r <= 32 {
				continue
			}
			if _, ok := font.cmap[r]; ok {
				score++
			}
		}
		if score > bestScore {
			best = font
			bestScore = score
		}
		if coversAll(font, needed) {
			return font, nil
		}
	}
	if best != nil {
		return best, nil
	}
	return nil, fmt.Errorf("no embeddable TrueType font found for Unicode text")
}

func coversAll(font *pdfFont, needed []rune) bool {
	for _, r := range needed {
		if unicode.IsSpace(r) || r < 32 {
			continue
		}
		if _, ok := font.cmap[r]; !ok {
			return false
		}
	}
	return true
}

func candidateFontPaths() []string {
	var paths []string
	add := func(items ...string) { paths = append(paths, items...) }
	switch runtime.GOOS {
	case "darwin":
		add(
			"/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
			"/Library/Fonts/Arial Unicode.ttf",
			"/System/Library/Fonts/PingFang.ttc",
			"/System/Library/Fonts/STHeiti Light.ttc",
			"/System/Library/Fonts/Hiragino Sans GB.ttc",
			"/Library/Fonts/NotoSansCJKsc-Regular.otf",
		)
	case "windows":
		windir := os.Getenv("WINDIR")
		if windir == "" {
			windir = `C:\Windows`
		}
		fonts := filepath.Join(windir, "Fonts")
		add(
			filepath.Join(fonts, "arialuni.ttf"),
			filepath.Join(fonts, "msyh.ttc"),
			filepath.Join(fonts, "msyh.ttf"),
			filepath.Join(fonts, "simsun.ttc"),
			filepath.Join(fonts, "seguiemj.ttf"),
			filepath.Join(fonts, "arial.ttf"),
		)
	}
	add(
		"/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf",
		"/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
		"/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
		"/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
		"/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
		"/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
		"/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
	)
	var extra []string
	for _, root := range []string{"/usr/share/fonts", "/usr/local/share/fonts"} {
		_ = filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			ext := strings.ToLower(filepath.Ext(path))
			if ext == ".ttf" || ext == ".ttc" {
				extra = append(extra, path)
			}
			return nil
		})
	}
	paths = append(paths, extra...)
	seen := map[string]bool{}
	var out []string
	for _, path := range paths {
		if path == "" || seen[path] {
			continue
		}
		if _, err := os.Stat(path); err != nil {
			continue
		}
		seen[path] = true
		out = append(out, path)
	}
	return out
}

func loadFontFile(path string) (*pdfFont, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(data) >= 4 && string(data[:4]) == "ttcf" {
		return loadTTC(path, data)
	}
	return parseTTF(path, data)
}

func loadTTC(path string, data []byte) (*pdfFont, error) {
	if len(data) < 12 {
		return nil, fmt.Errorf("truncated TTC")
	}
	num := int(binary.BigEndian.Uint32(data[8:12]))
	var best *pdfFont
	for i := 0; i < num; i++ {
		offPos := 12 + i*4
		if offPos+4 > len(data) {
			break
		}
		offset := int(binary.BigEndian.Uint32(data[offPos : offPos+4]))
		extracted, err := extractSFNT(data, offset)
		if err != nil {
			continue
		}
		font, err := parseTTF(path, extracted)
		if err != nil {
			continue
		}
		if best == nil || len(font.cmap) > len(best.cmap) {
			best = font
		}
	}
	if best == nil {
		return nil, fmt.Errorf("no usable font in TTC %s", path)
	}
	return best, nil
}

func extractSFNT(data []byte, offset int) ([]byte, error) {
	if offset < 0 || offset+12 > len(data) {
		return nil, fmt.Errorf("bad sfnt offset")
	}
	numTables := int(binary.BigEndian.Uint16(data[offset+4 : offset+6]))
	type table struct {
		tag                   string
		checksum, off, length uint32
	}
	tables := make([]table, 0, numTables)
	for i := 0; i < numTables; i++ {
		p := offset + 12 + i*16
		if p+16 > len(data) {
			return nil, fmt.Errorf("truncated table directory")
		}
		tables = append(tables, table{
			tag:      string(data[p : p+4]),
			checksum: binary.BigEndian.Uint32(data[p+4 : p+8]),
			off:      binary.BigEndian.Uint32(data[p+8 : p+12]),
			length:   binary.BigEndian.Uint32(data[p+12 : p+16]),
		})
	}
	headerSize := 12 + numTables*16
	out := make([]byte, headerSize)
	copy(out, data[offset:offset+12])
	cursor := headerSize
	for i, tbl := range tables {
		start := int(tbl.off)
		end := start + int(tbl.length)
		if start < 0 || end > len(data) {
			return nil, fmt.Errorf("table %s out of range", tbl.tag)
		}
		padded := (int(tbl.length) + 3) &^ 3
		chunk := make([]byte, padded)
		copy(chunk, data[start:end])
		entry := 12 + i*16
		copy(out[entry:entry+4], tbl.tag)
		binary.BigEndian.PutUint32(out[entry+4:entry+8], tbl.checksum)
		binary.BigEndian.PutUint32(out[entry+8:entry+12], uint32(cursor))
		binary.BigEndian.PutUint32(out[entry+12:entry+16], tbl.length)
		out = append(out, chunk...)
		cursor += padded
	}
	return out, nil
}

func parseTTF(name string, data []byte) (*pdfFont, error) {
	if len(data) < 12 {
		return nil, fmt.Errorf("truncated font")
	}
	scaler := binary.BigEndian.Uint32(data[:4])
	if scaler != 0x00010000 && string(data[:4]) != "true" {
		return nil, fmt.Errorf("unsupported font scaler")
	}
	tables := map[string][]byte{}
	numTables := int(binary.BigEndian.Uint16(data[4:6]))
	for i := 0; i < numTables; i++ {
		p := 12 + i*16
		if p+16 > len(data) {
			return nil, fmt.Errorf("truncated table directory")
		}
		tag := string(data[p : p+4])
		off := int(binary.BigEndian.Uint32(data[p+8 : p+12]))
		length := int(binary.BigEndian.Uint32(data[p+12 : p+16]))
		if off < 0 || off+length > len(data) {
			return nil, fmt.Errorf("table %s out of range", tag)
		}
		tables[tag] = data[off : off+length]
	}
	if _, ok := tables["glyf"]; !ok {
		return nil, fmt.Errorf("CFF/OpenType fonts are not embedded")
	}
	head := tables["head"]
	hhea := tables["hhea"]
	maxp := tables["maxp"]
	hmtx := tables["hmtx"]
	cmapTable := tables["cmap"]
	if len(head) < 54 || len(hhea) < 36 || len(maxp) < 6 || len(hmtx) < 4 || len(cmapTable) < 4 {
		return nil, fmt.Errorf("missing required TrueType tables")
	}
	font := &pdfFont{
		name:       name,
		data:       data,
		unitsPerEm: binary.BigEndian.Uint16(head[18:20]),
		ascent:     int16(binary.BigEndian.Uint16(hhea[4:6])),
		descent:    int16(binary.BigEndian.Uint16(hhea[6:8])),
		numGlyphs:  binary.BigEndian.Uint16(maxp[4:6]),
		cmap:       map[rune]uint16{},
	}
	if font.unitsPerEm == 0 {
		font.unitsPerEm = 1000
	}
	numMetrics := int(binary.BigEndian.Uint16(hhea[34:36]))
	font.advances = make([]uint16, font.numGlyphs)
	for i := 0; i < int(font.numGlyphs); i++ {
		metricIndex := i
		if metricIndex >= numMetrics {
			metricIndex = numMetrics - 1
		}
		off := metricIndex * 4
		if off+2 <= len(hmtx) {
			font.advances[i] = binary.BigEndian.Uint16(hmtx[off : off+2])
		}
	}
	if err := parseCmap(cmapTable, font.cmap); err != nil {
		return nil, err
	}
	return font, nil
}

func parseCmap(data []byte, out map[rune]uint16) error {
	if len(data) < 4 {
		return fmt.Errorf("truncated cmap")
	}
	num := int(binary.BigEndian.Uint16(data[2:4]))
	type rec struct{ platform, encoding, offset int }
	var records []rec
	for i := 0; i < num; i++ {
		p := 4 + i*8
		if p+8 > len(data) {
			break
		}
		records = append(records, rec{
			platform: int(binary.BigEndian.Uint16(data[p : p+2])),
			encoding: int(binary.BigEndian.Uint16(data[p+2 : p+4])),
			offset:   int(binary.BigEndian.Uint32(data[p+4 : p+8])),
		})
	}
	prefer := func(platform, encoding int) int {
		switch {
		case platform == 3 && encoding == 10:
			return 0
		case platform == 0 && encoding >= 4:
			return 1
		case platform == 3 && encoding == 1:
			return 2
		case platform == 0:
			return 3
		default:
			return 9
		}
	}
	best := 99
	bestOff := -1
	for _, r := range records {
		score := prefer(r.platform, r.encoding)
		if score < best {
			best = score
			bestOff = r.offset
		}
	}
	if bestOff < 0 || bestOff+2 > len(data) {
		return fmt.Errorf("no usable cmap")
	}
	format := binary.BigEndian.Uint16(data[bestOff : bestOff+2])
	switch format {
	case 4:
		return parseCmap4(data[bestOff:], out)
	case 12:
		return parseCmap12(data[bestOff:], out)
	default:
		// Try any format 12 or 4 table.
		for _, r := range records {
			if r.offset+2 > len(data) {
				continue
			}
			f := binary.BigEndian.Uint16(data[r.offset : r.offset+2])
			if f == 12 {
				return parseCmap12(data[r.offset:], out)
			}
		}
		for _, r := range records {
			if r.offset+2 > len(data) {
				continue
			}
			f := binary.BigEndian.Uint16(data[r.offset : r.offset+2])
			if f == 4 {
				return parseCmap4(data[r.offset:], out)
			}
		}
		return fmt.Errorf("unsupported cmap format %d", format)
	}
}

func parseCmap4(data []byte, out map[rune]uint16) error {
	if len(data) < 14 {
		return fmt.Errorf("truncated cmap format 4")
	}
	segCount := int(binary.BigEndian.Uint16(data[6:8])) / 2
	endOff := 14
	startOff := endOff + 2 + segCount*2
	deltaOff := startOff + segCount*2
	rangeOff := deltaOff + segCount*2
	if rangeOff+segCount*2 > len(data) {
		return fmt.Errorf("truncated cmap format 4 segments")
	}
	for i := 0; i < segCount; i++ {
		end := binary.BigEndian.Uint16(data[endOff+i*2 : endOff+i*2+2])
		start := binary.BigEndian.Uint16(data[startOff+i*2 : startOff+i*2+2])
		delta := binary.BigEndian.Uint16(data[deltaOff+i*2 : deltaOff+i*2+2])
		rangeOffset := binary.BigEndian.Uint16(data[rangeOff+i*2 : rangeOff+i*2+2])
		for c := start; c <= end; c++ {
			var glyph uint16
			if rangeOffset == 0 {
				glyph = c + delta
			} else {
				idx := rangeOff + i*2 + int(rangeOffset) + int(c-start)*2
				if idx+2 > len(data) {
					continue
				}
				glyph = binary.BigEndian.Uint16(data[idx : idx+2])
				if glyph != 0 {
					glyph += delta
				}
			}
			if glyph != 0 {
				out[rune(c)] = glyph
			}
			if c == 0xFFFF {
				break
			}
		}
	}
	return nil
}

func parseCmap12(data []byte, out map[rune]uint16) error {
	if len(data) < 16 {
		return fmt.Errorf("truncated cmap format 12")
	}
	nGroups := int(binary.BigEndian.Uint32(data[12:16]))
	for i := 0; i < nGroups; i++ {
		p := 16 + i*12
		if p+12 > len(data) {
			break
		}
		start := binary.BigEndian.Uint32(data[p : p+4])
		end := binary.BigEndian.Uint32(data[p+4 : p+8])
		startGlyph := binary.BigEndian.Uint32(data[p+8 : p+12])
		for c := start; c <= end; c++ {
			out[rune(c)] = uint16(startGlyph + (c - start))
		}
	}
	return nil
}

func (f *pdfFont) glyph(r rune) uint16 {
	if f == nil {
		return 0
	}
	if g, ok := f.cmap[r]; ok {
		return g
	}
	return 0
}

func (f *pdfFont) width(r rune, fontSize float64) float64 {
	if f == nil {
		return fontSize * 0.5
	}
	g := f.glyph(r)
	adv := uint16(f.unitsPerEm / 2)
	if int(g) < len(f.advances) {
		adv = f.advances[g]
	}
	return float64(adv) * fontSize / float64(f.unitsPerEm)
}
