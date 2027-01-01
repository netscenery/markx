package main

import (
	"fmt"
	"os"

	"github.com/spf13/cobra"
)

// resolveAliasPath accepts a positional file argument, --path, or both when
// they name the same file. Existing CLI commands use a positional path, while
// `markx agent` uses --path, so the aliases accept either form.
func resolveAliasPath(args []string, pathFlag string) (string, error) {
	switch {
	case len(args) == 1 && pathFlag != "":
		if args[0] != pathFlag {
			return "", fmt.Errorf("provide the file as a positional argument or --path, not both")
		}
		return args[0], nil
	case len(args) == 1:
		return args[0], nil
	case pathFlag != "":
		return pathFlag, nil
	default:
		return "", fmt.Errorf("file path is required (positional argument or --path)")
	}
}

func newAgentAliasCmd(op, short, long string) *cobra.Command {
	var pathFlag string
	var sectionID string
	cmd := &cobra.Command{
		Use:   op + " [file]",
		Short: short,
		Long:  long,
		Args:  cobra.MaximumNArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			path, err := resolveAliasPath(args, pathFlag)
			if err != nil {
				return err
			}
			return executeAgent(op, path, sectionID, "", false, false, os.Stdin)
		},
	}
	cmd.Flags().StringVar(&pathFlag, "path", "", "target Markdown file (alternative to the positional argument)")
	if op == "read" {
		cmd.Flags().StringVar(&sectionID, "section", "", "section id to read (omit to read the whole file)")
	}
	return cmd
}

func init() {
	rootCmd.AddCommand(
		newAgentAliasCmd(
			"outline",
			"Emit a compact JSON document outline",
			"Print the same compact JSON as `markx agent --op outline`. Pass the Markdown file as a positional argument or with --path.",
		),
		newAgentAliasCmd(
			"read",
			"Emit compact JSON for one section or the whole file",
			"Print the same compact JSON as `markx agent --op read`. Pass the Markdown file as a positional argument or with --path. Use --section to read one section by id.",
		),
		newAgentAliasCmd(
			"links",
			"Emit compact JSON for document links",
			"Print the same compact JSON as `markx agent --op links`. Pass the Markdown file as a positional argument or with --path.",
		),
		newAgentAliasCmd(
			"diagnostics",
			"Emit compact JSON for structural diagnostics",
			"Print the same compact JSON as `markx agent --op diagnostics`. Pass the Markdown file as a positional argument or with --path.",
		),
	)
}
