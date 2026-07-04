package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"
	"netscenery.com/markx/core"
)

var convertTo string

var convertCmd = &cobra.Command{
	Use:   "convert <file>",
	Short: "Convert between .md and .mx formats",
	Long:  "Convert .md to .mx (adds embedded stable IDs) or .mx to .md (strips markers).",
	Args:  cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		filePath := args[0]
		source, err := os.ReadFile(filePath)
		if err != nil {
			return fmt.Errorf("reading %s: %w", filePath, err)
		}

		switch convertTo {
		case "mx":
			return convertToMX(source, filePath)
		case "md":
			return convertToMD(source, filePath)
		default:
			return fmt.Errorf("unsupported target format: %q (use \"mx\" or \"md\")", convertTo)
		}
	},
}

func convertToMX(source []byte, filePath string) error {
	mirror, err := core.Parse(source, filePath)
	if err != nil {
		return fmt.Errorf("parsing %s: %w", filePath, err)
	}

	mxContent := core.WriteMX(source, mirror)

	outPath := strings.TrimSuffix(filePath, filepath.Ext(filePath)) + ".mx"
	if err := os.WriteFile(outPath, mxContent, 0644); err != nil {
		return fmt.Errorf("writing %s: %w", outPath, err)
	}

	fmt.Fprintf(os.Stderr, "Written %s (%d sections with embedded IDs)\n", outPath, len(mirror.Sections))
	return nil
}

func convertToMD(source []byte, filePath string) error {
	clean := core.StripMXMarkers(source)

	outPath := strings.TrimSuffix(filePath, filepath.Ext(filePath)) + ".md"
	if err := os.WriteFile(outPath, clean, 0644); err != nil {
		return fmt.Errorf("writing %s: %w", outPath, err)
	}

	fmt.Fprintf(os.Stderr, "Written %s (markers stripped)\n", outPath)
	return nil
}

func init() {
	convertCmd.Flags().StringVar(&convertTo, "to", "", "target format: \"mx\" or \"md\" (required)")
	_ = convertCmd.MarkFlagRequired("to")
	rootCmd.AddCommand(convertCmd)
}
