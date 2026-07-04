package main

import (
	"fmt"
	"os"
	"strings"

	"github.com/spf13/cobra"
	"netscenery.com/markx/core"
)

var inspectCmd = &cobra.Command{
	Use:   "inspect <file>",
	Short: "Show a human-readable document structure summary",
	Args:  cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		filePath := args[0]
		source, err := os.ReadFile(filePath)
		if err != nil {
			return fmt.Errorf("reading %s: %w", filePath, err)
		}

		mirror, err := core.Parse(source, filePath)
		if err != nil {
			return fmt.Errorf("parsing %s: %w", filePath, err)
		}

		printInspect(mirror)
		return nil
	},
}

func printInspect(m *core.MirrorJSON) {
	fmt.Printf("Document: %s\n", m.Document.Title)
	fmt.Printf("  Path: %s\n", m.Document.Path)
	fmt.Printf("  Size: %d bytes\n", m.Document.Size)
	fmt.Printf("  Hash: %s\n", m.Document.ContentHash)
	fmt.Println()

	if len(m.Sections) > 0 {
		fmt.Println("Sections:")
		for _, s := range m.Sections {
			indent := strings.Repeat("  ", s.Level)
			fmt.Printf("%s%s %s\n", indent, s.Number, s.Title)
		}
		fmt.Println()
	}

	blockCounts := make(map[string]int)
	countBlocks(m.Blocks, blockCounts)
	if len(blockCounts) > 0 {
		fmt.Println("Blocks:")
		for t, c := range blockCounts {
			fmt.Printf("  %s: %d\n", t, c)
		}
		fmt.Println()
	}

	if len(m.Links) > 0 {
		internal, external, broken := 0, 0, 0
		for _, l := range m.Links {
			if l.Target == nil {
				broken++
			} else if l.Target.Kind == core.TargetKindExternal {
				external++
			} else {
				internal++
			}
		}
		fmt.Printf("Links: %d total (%d internal, %d external, %d broken)\n", len(m.Links), internal, external, broken)
		fmt.Println()
	}

	if len(m.Diagnostics) > 0 {
		errors, warnings, infos := 0, 0, 0
		for _, d := range m.Diagnostics {
			switch d.Severity {
			case core.SeverityError:
				errors++
			case core.SeverityWarning:
				warnings++
			case core.SeverityInfo:
				infos++
			}
		}
		fmt.Printf("Diagnostics: %d errors, %d warnings, %d info\n", errors, warnings, infos)
	}
}

func countBlocks(blocks []core.Block, counts map[string]int) {
	for _, b := range blocks {
		counts[b.Type]++
		countBlocks(b.Children, counts)
	}
}

func init() {
	rootCmd.AddCommand(inspectCmd)
}
