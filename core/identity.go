package core

import (
	"crypto/sha256"
	"encoding/base32"
	"encoding/hex"
	"fmt"
	"strings"
	"unicode"
)

func Fingerprint(headingPath string, level int, siblingIndex int) string {
	input := fmt.Sprintf("%s|%d|%d", headingPath, level, siblingIndex)
	hash := sha256.Sum256([]byte(input))
	return hex.EncodeToString(hash[:8])
}

func DeriveID(prefix, docPath, headingPath string, siblingIndex int) string {
	input := fmt.Sprintf("%s/%s#%d", docPath, headingPath, siblingIndex)
	hash := sha256.Sum256([]byte(input))
	encoded := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(hash[:])
	return prefix + strings.ToLower(encoded[:20])
}

func DeriveBlockID(docPath, sectionID, blockType string, position int) string {
	input := fmt.Sprintf("%s/%s/%s#%d", docPath, sectionID, blockType, position)
	hash := sha256.Sum256([]byte(input))
	encoded := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(hash[:])
	return "blk_" + strings.ToLower(encoded[:20])
}

func DeriveLinkID(docPath, blockID, href string, position int) string {
	input := fmt.Sprintf("%s/%s/%s#%d", docPath, blockID, href, position)
	hash := sha256.Sum256([]byte(input))
	encoded := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(hash[:])
	return "lnk_" + strings.ToLower(encoded[:20])
}

func DeriveDiagID(docPath, code string, startByte int) string {
	input := fmt.Sprintf("%s/%s#%d", docPath, code, startByte)
	hash := sha256.Sum256([]byte(input))
	encoded := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(hash[:])
	return "diag_" + strings.ToLower(encoded[:20])
}

func DeriveSemanticRefID(docPath, blockID string, startByte int) string {
	input := fmt.Sprintf("%s/%s#%d", docPath, blockID, startByte)
	hash := sha256.Sum256([]byte(input))
	encoded := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(hash[:])
	return "sref_" + strings.ToLower(encoded[:20])
}

func DeriveDocID(docPath string) string {
	hash := sha256.Sum256([]byte(docPath))
	encoded := base32.StdEncoding.WithPadding(base32.NoPadding).EncodeToString(hash[:])
	return "doc_" + strings.ToLower(encoded[:20])
}

func BuildHeadingPath(parentPath, title string) string {
	if parentPath == "" {
		return title
	}
	return parentPath + "/" + title
}

func NormalizeTitle(title string) string {
	return strings.ToLower(strings.TrimSpace(title))
}

func Slugify(text string) string {
	var b strings.Builder
	prevDash := false
	for _, r := range strings.ToLower(strings.TrimSpace(text)) {
		switch {
		case unicode.IsLetter(r) || unicode.IsDigit(r):
			b.WriteRune(r)
			prevDash = false
		case r == ' ' || r == '-' || r == '_':
			if !prevDash && b.Len() > 0 {
				b.WriteRune('-')
				prevDash = true
			}
		}
	}
	s := b.String()
	return strings.TrimRight(s, "-")
}
