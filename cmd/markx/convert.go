package main

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"github.com/spf13/cobra"
	"netscenery.com/markx/convert"
	"netscenery.com/markx/core"
)

var (
	convertTo       string
	convertOut      string
	convertBackend  string
	convertNumbered bool
)

var convertCmd = &cobra.Command{
	Use:   "convert <file>",
	Short: "Convert between .md/.mx, export PDF or DOCX, or import .docx",
	Long:  "Convert .md to .mx (adds embedded stable IDs) or .mx to .md (strips markers). Export .md or .mx to .pdf or .docx. Import .docx to .md or .mx with the built-in offline backend, or with Pandoc when --backend pandoc is set.",
	Args:  cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		filePath := args[0]
		if isDOCXPath(filePath) {
			return convertFromDOCX(filePath)
		}
		source, err := os.ReadFile(filePath)
		if err != nil {
			return fmt.Errorf("reading %s: %w", filePath, err)
		}

		switch convertTo {
		case "mx":
			return convertToMX(source, filePath)
		case "md":
			return convertToMD(source, filePath)
		case "pdf", "docx":
			return convertToExport(source, filePath)
		default:
			return fmt.Errorf("unsupported target format: %q (use \"mx\", \"md\", \"pdf\", or \"docx\")", convertTo)
		}
	},
}

var importCmd = &cobra.Command{
	Use:   "import <file.docx>",
	Short: "Import a .docx document to Markdown or .mx",
	Long:  "Import a .docx file to clean structured Markdown (.md) or .mx. The default backend is the built-in offline importer. Pandoc is optional via --backend pandoc or --backend auto.",
	Args:  cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		if convertTo == "" {
			convertTo = "md"
		}
		return convertFromDOCX(args[0])
	},
}

func convertFromDOCX(filePath string) error {
	switch convertTo {
	case "", "md", "mx":
		if convertTo == "" {
			convertTo = "md"
		}
	default:
		return fmt.Errorf("docx import supports --to md or --to mx")
	}
	outPath := convertOut
	if outPath == "" {
		outPath = strings.TrimSuffix(filePath, filepath.Ext(filePath)) + "." + convertTo
	}
	result, err := convert.Import(convert.ImportOptions{
		SourcePath: filePath,
		Format:     convertTo,
		Backend:    convertBackend,
		OutPath:    outPath,
	})
	if err != nil {
		return err
	}
	for _, diag := range result.Diagnostics {
		fmt.Fprintf(os.Stderr, "%s: %s\n", diag.Code, diag.Message)
	}
	fmt.Fprintf(os.Stderr, "Imported %s -> %s (%s backend)\n", filePath, result.Path, result.Backend)
	return nil
}

func isDOCXPath(path string) bool {
	return strings.EqualFold(filepath.Ext(path), ".docx")
}

func convertToMX(source []byte, filePath string) error {
	mirror, err := core.Parse(source, filePath)
	if err != nil {
		return fmt.Errorf("parsing %s: %w", filePath, err)
	}

	mxContent := core.WriteMX(source, mirror)

	outPath := convertOut
	if outPath == "" {
		outPath = strings.TrimSuffix(filePath, filepath.Ext(filePath)) + ".mx"
	}
	if err := os.WriteFile(outPath, mxContent, 0644); err != nil {
		return fmt.Errorf("writing %s: %w", outPath, err)
	}

	fmt.Fprintf(os.Stderr, "Written %s (%d sections with embedded IDs)\n", outPath, len(mirror.Sections))
	return nil
}

func convertToMD(source []byte, filePath string) error {
	clean := core.StripMXMarkers(source)

	outPath := convertOut
	if outPath == "" {
		outPath = strings.TrimSuffix(filePath, filepath.Ext(filePath)) + ".md"
	}
	if err := os.WriteFile(outPath, clean, 0644); err != nil {
		return fmt.Errorf("writing %s: %w", outPath, err)
	}

	fmt.Fprintf(os.Stderr, "Written %s (markers stripped)\n", outPath)
	return nil
}

func convertToExport(source []byte, filePath string) error {
	outPath := convertOut
	if outPath == "" {
		outPath = strings.TrimSuffix(filePath, filepath.Ext(filePath)) + "." + convertTo
	}
	result, err := convert.Export(convert.Options{
		SourcePath: filePath,
		Source:     source,
		Format:     convertTo,
		Backend:    convertBackend,
		Numbered:   convertNumbered,
		OutPath:    outPath,
	})
	if err != nil {
		return err
	}
	for _, diag := range result.Diagnostics {
		fmt.Fprintf(os.Stderr, "%s: %s\n", diag.Code, diag.Message)
	}
	fmt.Fprintf(os.Stderr, "Written %s (%s backend)\n", result.Path, result.Backend)
	return nil
}

func init() {
	convertCmd.Flags().StringVar(&convertTo, "to", "", "target format: \"mx\", \"md\", \"pdf\", or \"docx\" (required)")
	convertCmd.Flags().StringVar(&convertOut, "out", "", "output path (defaults to the source basename with the target extension)")
	convertCmd.Flags().StringVar(&convertBackend, "backend", "builtin", "conversion backend: builtin, pandoc, or auto")
	convertCmd.Flags().BoolVar(&convertNumbered, "numbered", false, "prefix heading numbers in PDF/DOCX export")
	_ = convertCmd.MarkFlagRequired("to")
	rootCmd.AddCommand(convertCmd)

	importCmd.Flags().StringVar(&convertTo, "to", "md", "target format: \"md\" or \"mx\"")
	importCmd.Flags().StringVar(&convertOut, "out", "", "output path (defaults to the source basename with the target extension)")
	importCmd.Flags().StringVar(&convertBackend, "backend", "builtin", "import backend: builtin, pandoc, or auto")
	rootCmd.AddCommand(importCmd)
}
