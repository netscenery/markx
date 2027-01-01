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
	cff        bool
	bbox       [4]int
	cidByGID   []uint16
}

// fontSearchOverride, when set, replaces the system font search. Tests use it
// to pin discovery to a fixture directory.
var fontSearchOverride []string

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
		font, err := loadFontFile(path, needed)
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
	return nil, fmt.Errorf("no embeddable OpenType or TrueType font found for Unicode text")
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
	if len(fontSearchOverride) > 0 {
		return collectFontFiles(fontSearchOverride, nil)
	}
	var paths []string
	add := func(items ...string) { paths = append(paths, items...) }
	switch runtime.GOOS {
	case "darwin":
		add(
			"/System/Library/Fonts/PingFang.ttc",
			"/System/Library/Fonts/Hiragino Sans GB.ttc",
			"/System/Library/Fonts/STHeiti Light.ttc",
			"/System/Library/Fonts/Supplemental/Songti.ttc",
			"/System/Library/Fonts/Supplemental/Arial Unicode.ttf",
			"/Library/Fonts/Arial Unicode.ttf",
			"/Library/Fonts/NotoSansCJKsc-Regular.otf",
			"/Library/Fonts/NotoSansCJK-Regular.ttc",
		)
	case "windows":
		windir := os.Getenv("WINDIR")
		if windir == "" {
			windir = `C:\Windows`
		}
		fonts := filepath.Join(windir, "Fonts")
		add(
			filepath.Join(fonts, "msyh.ttc"),
			filepath.Join(fonts, "msyh.ttf"),
			filepath.Join(fonts, "msyhbd.ttc"),
			filepath.Join(fonts, "simsun.ttc"),
			filepath.Join(fonts, "simhei.ttf"),
			filepath.Join(fonts, "msjh.ttc"),
			filepath.Join(fonts, "mingliu.ttc"),
			filepath.Join(fonts, "malgun.ttf"),
			filepath.Join(fonts, "yugothm.ttc"),
			filepath.Join(fonts, "arialuni.ttf"),
			filepath.Join(fonts, "arial.ttf"),
		)
	}
	add(
		"/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
		"/usr/share/fonts/opentype/noto/NotoSansCJKsc-Regular.otf",
		"/usr/share/fonts/opentype/noto/NotoSansCJKtc-Regular.otf",
		"/usr/share/fonts/opentype/noto/NotoSansCJKjp-Regular.otf",
		"/usr/share/fonts/opentype/noto/NotoSansCJKkr-Regular.otf",
		"/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
		"/usr/share/fonts/noto-cjk/NotoSansCJK-Regular.ttc",
		"/usr/share/fonts/google-noto-cjk/NotoSansCJK-Regular.ttc",
		"/usr/share/fonts/opentype/source-han-sans/SourceHanSansSC-Regular.otf",
		"/usr/share/fonts/adobe-source-han-sans/SourceHanSansSC-Regular.otf",
		"/usr/share/fonts/truetype/droid/DroidSansFallbackFull.ttf",
		"/usr/share/fonts/truetype/wqy/wqy-microhei.ttc",
		"/usr/share/fonts/truetype/wqy/wqy-zenhei.ttc",
		"/usr/share/fonts/truetype/arphic/uming.ttc",
		"/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
		"/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
		"/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
	)
	roots := []string{"/usr/share/fonts", "/usr/local/share/fonts"}
	if home, err := os.UserHomeDir(); err == nil {
		roots = append(roots, filepath.Join(home, ".fonts"), filepath.Join(home, ".local/share/fonts"), filepath.Join(home, "Library/Fonts"))
	}
	return collectFontFiles(roots, paths)
}

func collectFontFiles(roots, preferred []string) []string {
	seen := map[string]bool{}
	var out []string
	addPath := func(path string) {
		if path == "" || seen[path] {
			return
		}
		if _, err := os.Stat(path); err != nil {
			return
		}
		seen[path] = true
		out = append(out, path)
	}
	for _, path := range preferred {
		addPath(path)
	}
	for _, root := range roots {
		info, err := os.Stat(root)
		if err != nil {
			continue
		}
		if !info.IsDir() {
			if isFontFile(root) {
				addPath(root)
			}
			continue
		}
		_ = filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
			if err != nil || d.IsDir() {
				return nil
			}
			if isFontFile(path) {
				addPath(path)
			}
			return nil
		})
	}
	return out
}

func isFontFile(path string) bool {
	switch strings.ToLower(filepath.Ext(path)) {
	case ".ttf", ".ttc", ".otf", ".otc":
		return true
	default:
		return false
	}
}

func loadFontFile(path string, needed []rune) (*pdfFont, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	if len(data) >= 4 && string(data[:4]) == "ttcf" {
		return loadTTC(path, data, needed)
	}
	return parseSFNT(path, data)
}

func loadTTC(path string, data []byte, needed []rune) (*pdfFont, error) {
	if len(data) < 12 {
		return nil, fmt.Errorf("truncated TTC")
	}
	num := int(binary.BigEndian.Uint32(data[8:12]))
	var best *pdfFont
	bestScore := -1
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
		font, err := parseSFNT(path, extracted)
		if err != nil {
			continue
		}
		score := coverageScore(font, needed)
		if best == nil || score > bestScore || (score == bestScore && len(font.cmap) > len(best.cmap)) {
			best = font
			bestScore = score
		}
	}
	if best == nil {
		return nil, fmt.Errorf("no usable font in TTC %s", path)
	}
	return best, nil
}

func coverageScore(font *pdfFont, needed []rune) int {
	if len(needed) == 0 {
		return len(font.cmap)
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
	return score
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
	return parseSFNT(name, data)
}

func parseSFNT(name string, data []byte) (*pdfFont, error) {
	if len(data) < 12 {
		return nil, fmt.Errorf("truncated font")
	}
	scaler := binary.BigEndian.Uint32(data[:4])
	tag := string(data[:4])
	if scaler != 0x00010000 && tag != "true" && tag != "OTTO" {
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
	_, hasGlyf := tables["glyf"]
	cffTable, hasCFF := tables["CFF "]
	if !hasGlyf && !hasCFF {
		return nil, fmt.Errorf("font has neither glyf nor CFF outlines")
	}
	head := tables["head"]
	hhea := tables["hhea"]
	maxp := tables["maxp"]
	hmtx := tables["hmtx"]
	cmapTable := tables["cmap"]
	if len(head) < 54 || len(hhea) < 36 || len(maxp) < 6 || len(hmtx) < 4 || len(cmapTable) < 4 {
		return nil, fmt.Errorf("missing required OpenType tables")
	}
	font := &pdfFont{
		name:       name,
		data:       data,
		unitsPerEm: binary.BigEndian.Uint16(head[18:20]),
		ascent:     int16(binary.BigEndian.Uint16(hhea[4:6])),
		descent:    int16(binary.BigEndian.Uint16(hhea[6:8])),
		numGlyphs:  binary.BigEndian.Uint16(maxp[4:6]),
		cmap:       map[rune]uint16{},
		cff:        !hasGlyf && hasCFF,
		bbox: [4]int{
			int(int16(binary.BigEndian.Uint16(head[36:38]))),
			int(int16(binary.BigEndian.Uint16(head[38:40]))),
			int(int16(binary.BigEndian.Uint16(head[40:42]))),
			int(int16(binary.BigEndian.Uint16(head[42:44]))),
		},
	}
	if font.cff {
		if cidByGID, err := parseCFFCharset(cffTable, font.numGlyphs); err == nil {
			font.cidByGID = cidByGID
		}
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

func (f *pdfFont) cidForGID(gid uint16) uint16 {
	if f != nil && int(gid) < len(f.cidByGID) {
		return f.cidByGID[gid]
	}
	return gid
}

func (f *pdfFont) cid(r rune) uint16 {
	return f.cidForGID(f.glyph(r))
}

func (f *pdfFont) cidAdvances() []uint16 {
	if f == nil {
		return nil
	}
	if len(f.cidByGID) == 0 {
		return f.advances
	}
	maxCID := 0
	for _, cid := range f.cidByGID {
		if int(cid) > maxCID {
			maxCID = int(cid)
		}
	}
	out := make([]uint16, maxCID+1)
	for gid, adv := range f.advances {
		cid := f.cidForGID(uint16(gid))
		if int(cid) < len(out) {
			out[cid] = adv
		}
	}
	return out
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

func parseCFFCharset(data []byte, numGlyphs uint16) ([]uint16, error) {
	if len(data) < 4 {
		return nil, fmt.Errorf("truncated CFF")
	}
	hdrSize := int(data[2])
	if hdrSize < 4 || hdrSize > len(data) {
		return nil, fmt.Errorf("bad CFF header")
	}
	pos := hdrSize
	_, pos, err := readCFFIndex(data, pos)
	if err != nil {
		return nil, err
	}
	topIndex, pos, err := readCFFIndex(data, pos)
	if err != nil {
		return nil, err
	}
	if len(topIndex) == 0 {
		return nil, fmt.Errorf("missing CFF Top DICT")
	}
	dicts := parseCFFDict(topIndex[0])
	cidByGID := make([]uint16, numGlyphs)
	for i := range cidByGID {
		cidByGID[i] = uint16(i)
	}
	if _, cidKeyed := dicts[1230]; !cidKeyed {
		// Name-keyed CFF uses glyph IDs directly.
		return cidByGID, nil
	}
	charsetOff := 0
	if vals := dicts[15]; len(vals) > 0 {
		charsetOff = vals[0]
	}
	if charsetOff <= 2 {
		return cidByGID, nil
	}
	if charsetOff < 0 || charsetOff >= len(data) {
		return nil, fmt.Errorf("CFF charset out of range")
	}
	format := data[charsetOff]
	p := charsetOff + 1
	gid := 1
	switch format {
	case 0:
		for gid < int(numGlyphs) {
			if p+2 > len(data) {
				return nil, fmt.Errorf("truncated CFF charset format 0")
			}
			cidByGID[gid] = binary.BigEndian.Uint16(data[p : p+2])
			p += 2
			gid++
		}
	case 1, 2:
		for gid < int(numGlyphs) {
			if p+2 > len(data) {
				return nil, fmt.Errorf("truncated CFF charset range")
			}
			first := int(binary.BigEndian.Uint16(data[p : p+2]))
			p += 2
			var nLeft int
			if format == 1 {
				if p >= len(data) {
					return nil, fmt.Errorf("truncated CFF charset format 1")
				}
				nLeft = int(data[p])
				p++
			} else {
				if p+2 > len(data) {
					return nil, fmt.Errorf("truncated CFF charset format 2")
				}
				nLeft = int(binary.BigEndian.Uint16(data[p : p+2]))
				p += 2
			}
			for i := 0; i <= nLeft && gid < int(numGlyphs); i++ {
				cidByGID[gid] = uint16(first + i)
				gid++
			}
		}
	default:
		return nil, fmt.Errorf("unsupported CFF charset format %d", format)
	}
	return cidByGID, nil
}

func readCFFIndex(data []byte, pos int) ([][]byte, int, error) {
	if pos+2 > len(data) {
		return nil, pos, fmt.Errorf("truncated CFF INDEX")
	}
	count := int(binary.BigEndian.Uint16(data[pos : pos+2]))
	pos += 2
	if count == 0 {
		return nil, pos, nil
	}
	if pos >= len(data) {
		return nil, pos, fmt.Errorf("truncated CFF INDEX offSize")
	}
	offSize := int(data[pos])
	pos++
	if offSize < 1 || offSize > 4 {
		return nil, pos, fmt.Errorf("bad CFF INDEX offSize")
	}
	need := (count + 1) * offSize
	if pos+need > len(data) {
		return nil, pos, fmt.Errorf("truncated CFF INDEX offsets")
	}
	offsets := make([]int, count+1)
	for i := 0; i <= count; i++ {
		offsets[i] = readCFFOffset(data[pos:pos+offSize], offSize)
		pos += offSize
	}
	base := pos - 1
	items := make([][]byte, count)
	for i := 0; i < count; i++ {
		start := base + offsets[i]
		end := base + offsets[i+1]
		if start < 0 || end > len(data) || start > end {
			return nil, pos, fmt.Errorf("CFF INDEX item out of range")
		}
		items[i] = data[start:end]
	}
	end := base + offsets[count]
	if end < pos {
		end = pos
	}
	return items, end, nil
}

func readCFFOffset(b []byte, offSize int) int {
	n := 0
	for i := 0; i < offSize; i++ {
		n = (n << 8) | int(b[i])
	}
	return n
}

func parseCFFDict(data []byte) map[int][]int {
	out := map[int][]int{}
	var operands []int
	i := 0
	for i < len(data) {
		b0 := data[i]
		switch {
		case b0 <= 21:
			op := int(b0)
			i++
			if b0 == 12 {
				if i >= len(data) {
					return out
				}
				op = 1200 + int(data[i])
				i++
			}
			out[op] = append([]int(nil), operands...)
			operands = operands[:0]
		case b0 == 28:
			if i+2 >= len(data) {
				return out
			}
			operands = append(operands, int(int16(binary.BigEndian.Uint16(data[i+1:i+3]))))
			i += 3
		case b0 == 29:
			if i+4 >= len(data) {
				return out
			}
			operands = append(operands, int(int32(binary.BigEndian.Uint32(data[i+1:i+5]))))
			i += 5
		case b0 == 30:
			i++
			for i < len(data) {
				nibble := data[i]
				i++
				if nibble&0x0f == 0x0f || nibble>>4 == 0x0f {
					break
				}
			}
			operands = append(operands, 0)
		case b0 >= 32 && b0 <= 246:
			operands = append(operands, int(b0)-139)
			i++
		case b0 >= 247 && b0 <= 250:
			if i+1 >= len(data) {
				return out
			}
			operands = append(operands, (int(b0)-247)*256+int(data[i+1])+108)
			i += 2
		case b0 >= 251 && b0 <= 254:
			if i+1 >= len(data) {
				return out
			}
			operands = append(operands, -(int(b0)-251)*256-int(data[i+1])-108)
			i += 2
		default:
			i++
		}
	}
	return out
}
