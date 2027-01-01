package main

import (
	"encoding/json"
	"fmt"
	"os"

	"github.com/spf13/cobra"
	"netscenery.com/markx/core"
)

var (
	editOpsPath    string
	editOutPath    string
	editDiffPath   string
	editMirrorPath string
	editInPlace    bool
)

var editCmd = &cobra.Command{
	Use:   "edit <file>",
	Short: "Apply structured edits and produce draft Markdown",
	Long: `Apply MarkX Editing API operations to Markdown source. By default the draft Markdown is written to stdout.

This command reads operations from a JSON file (--ops) and writes Markdown. For the compact JSON agent edit used by MCP integrations, run:

  markx agent --op edit --path <file>

with the operations JSON array on stdin. outline, read, links, and diagnostics are available as top-level commands that match markx agent --op.`,
	Args: cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		if editOpsPath == "" {
			return fmt.Errorf("--ops is required")
		}

		sourcePath := args[0]
		source, err := os.ReadFile(sourcePath)
		if err != nil {
			return fmt.Errorf("reading %s: %w", sourcePath, err)
		}

		opsData, err := os.ReadFile(editOpsPath)
		if err != nil {
			return fmt.Errorf("reading %s: %w", editOpsPath, err)
		}
		var ops []core.EditOperation
		if err := json.Unmarshal(opsData, &ops); err != nil {
			return fmt.Errorf("parsing edit operations: %w", err)
		}

		draft, err := core.ApplyEdits(source, sourcePath, ops)
		if err != nil {
			return fmt.Errorf("applying edits: %w", err)
		}

		if editDiffPath != "" {
			if err := writeJSON(editDiffPath, draft.Diff); err != nil {
				return err
			}
		}
		if editMirrorPath != "" {
			if err := writeJSON(editMirrorPath, draft.Mirror); err != nil {
				return err
			}
		}

		switch {
		case editInPlace:
			return os.WriteFile(sourcePath, core.PromoteDraft(draft), 0644)
		case editOutPath != "":
			return os.WriteFile(editOutPath, draft.Source, 0644)
		default:
			fmt.Print(draft.Markdown)
			return nil
		}
	},
}

func writeJSON(path string, value interface{}) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return fmt.Errorf("marshaling %s: %w", path, err)
	}
	if err := os.WriteFile(path, data, 0644); err != nil {
		return fmt.Errorf("writing %s: %w", path, err)
	}
	return nil
}

func init() {
	editCmd.Flags().StringVar(&editOpsPath, "ops", "", "JSON file containing an array of edit operations")
	editCmd.Flags().StringVarP(&editOutPath, "out", "o", "", "write draft Markdown to this path")
	editCmd.Flags().StringVar(&editDiffPath, "diff-out", "", "write structured diff JSON to this path")
	editCmd.Flags().StringVar(&editMirrorPath, "mirror-out", "", "write draft Mirror JSON to this path")
	editCmd.Flags().BoolVar(&editInPlace, "in-place", false, "promote draft by writing back to the source file")
	rootCmd.AddCommand(editCmd)
}
