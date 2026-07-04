package main

import (
	"encoding/json"
	"fmt"
	"os"
	"strings"

	"github.com/spf13/cobra"
	"netscenery.com/markx/core"
)

var (
	parseOut         string
	parseStore       bool
	parseNoReconcile bool
	parseStoreDir    string
)

var parseCmd = &cobra.Command{
	Use:   "parse <file>",
	Short: "Parse a Markdown file and emit Mirror JSON",
	Args:  cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		filePath := args[0]
		source, err := os.ReadFile(filePath)
		if err != nil {
			return fmt.Errorf("reading %s: %w", filePath, err)
		}

		var opts []core.ParseOption

		if !parseNoReconcile {
			prev, err := core.LoadPrevious(filePath, parseStoreDir)
			if err != nil {
				return fmt.Errorf("loading previous mirror: %w", err)
			}
			if prev != nil {
				opts = append(opts, core.WithPreviousMirror(prev))
				fmt.Fprintf(os.Stderr, "Reconciling against previous mirror\n")
			}
		}

		var mirror *core.MirrorJSON
		if strings.HasSuffix(filePath, ".mx") || core.IsMXFile(source) {
			mirror, err = core.ParseMX(source, filePath, opts...)
		} else {
			mirror, err = core.Parse(source, filePath, opts...)
		}
		if err != nil {
			return fmt.Errorf("parsing %s: %w", filePath, err)
		}

		if parseStore {
			if err := core.Store(mirror, parseStoreDir); err != nil {
				return fmt.Errorf("storing mirror: %w", err)
			}
			fmt.Fprintf(os.Stderr, "Mirror stored to %s/\n", parseStoreDir)
		}

		data, err := json.MarshalIndent(mirror, "", "  ")
		if err != nil {
			return fmt.Errorf("marshaling JSON: %w", err)
		}

		if parseOut != "" {
			if err := os.WriteFile(parseOut, data, 0644); err != nil {
				return fmt.Errorf("writing %s: %w", parseOut, err)
			}
			fmt.Fprintf(os.Stderr, "Mirror JSON written to %s\n", parseOut)
			return nil
		}

		fmt.Println(string(data))
		return nil
	},
}

func init() {
	parseCmd.Flags().StringVarP(&parseOut, "out", "o", "", "output file path (default: stdout)")
	parseCmd.Flags().BoolVar(&parseStore, "store", false, "persist mirror to .markx/ directory")
	parseCmd.Flags().BoolVar(&parseNoReconcile, "no-reconcile", false, "skip reconciliation against previous mirror")
	parseCmd.Flags().StringVar(&parseStoreDir, "store-dir", core.DefaultBaseDir, "storage directory")
	rootCmd.AddCommand(parseCmd)
}
