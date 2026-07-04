package main

import (
	"encoding/json"
	"fmt"
	"os"

	"github.com/spf13/cobra"
	"netscenery.com/markx/core"
)

var diffCmd = &cobra.Command{
	Use:   "diff <old.mirror.json> <new.mirror.json>",
	Short: "Show structural differences between two Mirror JSON files",
	Args:  cobra.ExactArgs(2),
	RunE: func(cmd *cobra.Command, args []string) error {
		oldData, err := os.ReadFile(args[0])
		if err != nil {
			return fmt.Errorf("reading %s: %w", args[0], err)
		}
		newData, err := os.ReadFile(args[1])
		if err != nil {
			return fmt.Errorf("reading %s: %w", args[1], err)
		}

		var oldMirror, newMirror core.MirrorJSON
		if err := json.Unmarshal(oldData, &oldMirror); err != nil {
			return fmt.Errorf("parsing %s: %w", args[0], err)
		}
		if err := json.Unmarshal(newData, &newMirror); err != nil {
			return fmt.Errorf("parsing %s: %w", args[1], err)
		}

		result := core.Diff(&oldMirror, &newMirror)

		data, err := json.MarshalIndent(result, "", "  ")
		if err != nil {
			return fmt.Errorf("marshaling diff: %w", err)
		}
		fmt.Println(string(data))
		return nil
	},
}

func init() {
	rootCmd.AddCommand(diffCmd)
}
