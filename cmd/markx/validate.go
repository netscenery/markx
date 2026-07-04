package main

import (
	"fmt"
	"os"

	"github.com/spf13/cobra"
	"netscenery.com/markx/core"
)

var validateCmd = &cobra.Command{
	Use:   "validate <file>",
	Short: "Run diagnostics on a Markdown file",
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

		if len(mirror.Diagnostics) == 0 {
			fmt.Println("No issues found.")
			return nil
		}

		hasErrors := false
		for _, d := range mirror.Diagnostics {
			icon := "warning"
			if d.Severity == core.SeverityError {
				icon = "error"
				hasErrors = true
			}
			fmt.Printf("[%s] %s:%d:%d %s (%s)\n",
				icon,
				mirror.Document.Path,
				d.Range.StartLine,
				d.Range.StartColumn,
				d.Message,
				d.Code,
			)
		}

		fmt.Printf("\n%d issue(s) found.\n", len(mirror.Diagnostics))

		if hasErrors {
			os.Exit(1)
		}
		return nil
	},
}

func init() {
	rootCmd.AddCommand(validateCmd)
}
