package core

type SourceRange struct {
	StartByte   int         `json:"start_byte"`
	EndByte     int         `json:"end_byte"`
	StartLine   int         `json:"start_line"`
	EndLine     int         `json:"end_line"`
	StartColumn int         `json:"start_column"`
	EndColumn   int         `json:"end_column"`
	UTF16       *UTF16Range `json:"utf16,omitempty"`
}

type UTF16Range struct {
	StartOffset int `json:"start_offset"`
	EndOffset   int `json:"end_offset"`
	StartColumn int `json:"start_column"`
	EndColumn   int `json:"end_column"`
}
