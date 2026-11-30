import { lazy, Suspense } from 'react';
import {
  NodeViewContent,
  NodeViewWrapper,
  type NodeViewProps,
} from '@tiptap/react';

const Mermaid = lazy(async () => ({
  default: (await import('../components/MarkdownRenderer')).MermaidBlock,
}));

export function CodeBlockView({ node, editor }: NodeViewProps) {
  const diagram = node.attrs.language === 'mermaid';
  return (
    <NodeViewWrapper>
      <pre hidden={diagram && !editor.isEditable}>
        <NodeViewContent<'code'> as="code" />
      </pre>
      {diagram && (
        <div contentEditable={false}>
          <Suspense fallback={null}>
            <Mermaid chart={node.textContent} />
          </Suspense>
        </div>
      )}
    </NodeViewWrapper>
  );
}
