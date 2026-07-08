package main

import (
	"context"
	"encoding/json"
	"fmt"
	"os"
	"strings"

	"github.com/spf13/cobra"
	"netscenery.com/markx/core"
)

var (
	semanticOutPath       string
	semanticLink          bool
	semanticDriftFrom     string
	semanticMaxCandidates int
)

var semanticCmd = &cobra.Command{
	Use:   "semantic <file>",
	Short: "Analyze optional semantic references",
	Long:  "Build a semantic reference graph from a Markdown file. The base parser remains deterministic; semantic linking is explicit and optional.",
	Args:  cobra.ExactArgs(1),
	RunE: func(cmd *cobra.Command, args []string) error {
		sourcePath := args[0]
		source, err := os.ReadFile(sourcePath)
		if err != nil {
			return fmt.Errorf("reading %s: %w", sourcePath, err)
		}

		var mirror *core.MirrorJSON
		semanticSource := source
		if strings.HasSuffix(sourcePath, ".mx") || core.IsMXFile(source) {
			mirror, err = core.ParseMX(source, sourcePath)
			semanticSource = core.StripMXMarkers(source)
		} else {
			mirror, err = core.Parse(source, sourcePath)
		}
		if err != nil {
			return fmt.Errorf("parsing %s: %w", sourcePath, err)
		}

		if semanticDriftFrom != "" {
			graphData, err := os.ReadFile(semanticDriftFrom)
			if err != nil {
				return fmt.Errorf("reading %s: %w", semanticDriftFrom, err)
			}
			var graph core.SemanticGraph
			if err := json.Unmarshal(graphData, &graph); err != nil {
				return fmt.Errorf("parsing semantic graph: %w", err)
			}
			return writeSemanticOutput(core.VerifySemanticDrift(&graph, mirror))
		}

		var linker core.SemanticLinker
		if semanticLink {
			linker = core.HeuristicSemanticLinker{}
		}
		graph, err := core.BuildSemanticGraph(context.Background(), semanticSource, mirror, core.SemanticOptions{
			Linker:        linker,
			MaxCandidates: semanticMaxCandidates,
		})
		if err != nil {
			return fmt.Errorf("building semantic graph: %w", err)
		}
		return writeSemanticOutput(graph)
	},
}

func writeSemanticOutput(value interface{}) error {
	data, err := json.MarshalIndent(value, "", "  ")
	if err != nil {
		return fmt.Errorf("marshaling semantic output: %w", err)
	}
	if semanticOutPath != "" {
		if err := os.WriteFile(semanticOutPath, data, 0644); err != nil {
			return fmt.Errorf("writing %s: %w", semanticOutPath, err)
		}
		return nil
	}
	fmt.Println(string(data))
	return nil
}

func init() {
	semanticCmd.Flags().StringVarP(&semanticOutPath, "out", "o", "", "write JSON output to this path")
	semanticCmd.Flags().BoolVar(&semanticLink, "link", false, "apply the built-in heuristic linker")
	semanticCmd.Flags().StringVar(&semanticDriftFrom, "drift-from", "", "verify drift from a previous semantic graph JSON")
	semanticCmd.Flags().IntVar(&semanticMaxCandidates, "max-candidates", 5, "maximum candidates per semantic reference")
	rootCmd.AddCommand(semanticCmd)
}
