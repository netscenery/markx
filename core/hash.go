package core

import (
	"crypto/sha256"
	"encoding/hex"
)

func ContentHash(data []byte) string {
	hash := sha256.Sum256(data)
	return "sha256:" + hex.EncodeToString(hash[:])
}
