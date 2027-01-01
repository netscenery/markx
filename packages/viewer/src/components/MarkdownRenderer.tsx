import { useEffect, useRef, useCallback, createElement, useState, isValidElement } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import mermaid from 'mermaid';
import { useMirror } from '../context';
import type { Section } from '../types';

mermaid.initialize({ startOnLoad: false, theme: 'default' });

let mermaidCounter = 0;

const markdownComponents = {
  code({ className, children }: { className?: string; children?: React.ReactNode }) {
    if (className === 'language-mermaid') {
      return <MermaidBlock chart={String(children).trimEnd()} />;
    }
    return <code className={className}>{children}</code>;
  },
  pre({ children }: { children?: React.ReactNode }) {
    const child = children as React.ReactElement;
    if (isValidElement(child) && child.type !== 'code') {
      return <>{children}</>;
    }
    return <pre>{children}</pre>;
  },
};

export function MermaidBlock({ chart }: { chart: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setSvg(null);
    const id = `mermaid-${++mermaidCounter}`;
    mermaid.render(id, chart).then(
      (result) => { if (!cancelled) setSvg(result.svg); },
      (err) => { if (!cancelled) setError(String(err)); }
    );
    return () => { cancelled = true; };
  }, [chart]);

  if (error) {
    return (
      <pre className="text-red-600 text-sm bg-red-50 dark:bg-red-950 p-4 rounded">
        <code>{chart}</code>
        <div className="mt-2 text-xs text-red-400">{error}</div>
      </pre>
    );
  }
  if (!svg) return null;
  return <div ref={containerRef} className="markx-mermaid my-4" dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function MarkdownRenderer({ showHeadingNumbers = false }: { showHeadingNumbers?: boolean }) {
  const { mirror, markdown, activeSectionId, setActiveSectionId } = useMirror();
  const containerRef = useRef<HTMLDivElement>(null);

  const sectionMap = mirror
    ? new Map(mirror.sections.map(s => [s.id, s]))
    : new Map<string, Section>();

  const handleIntersect = useCallback(
    (entries: IntersectionObserverEntry[]) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          const id = entry.target.id.replace('section-', '');
          setActiveSectionId(id);
          break;
        }
      }
    },
    [setActiveSectionId]
  );

  useEffect(() => {
    if (!containerRef.current || !mirror) return;
    const observer = new IntersectionObserver(handleIntersect, {
      rootMargin: '-20% 0px -70% 0px',
    });
    const sectionEls = containerRef.current.querySelectorAll('[id^="section-"]');
    sectionEls.forEach(el => observer.observe(el));
    return () => observer.disconnect();
  }, [mirror, handleIntersect]);

  if (!mirror) return null;

  const roots = mirror.sections.filter(s => !s.parent_id);
  const firstSectionLine = roots.length > 0
    ? Math.min(...roots.map(s => s.heading_range.start_line))
    : null;
  const preHeadingContent = firstSectionLine && firstSectionLine > 1
    ? markdown.split('\n').slice(0, firstSectionLine - 1).join('\n').trim()
    : '';

  return (
    <div ref={containerRef} className={`markx-preview prose prose-zinc dark:prose-invert max-w-none px-8 py-6 ${showHeadingNumbers ? 'markx-numbered-headings' : ''}`}>
      {roots.length === 0 && renderMarkdown(markdown)}
      {preHeadingContent && renderMarkdown(preHeadingContent)}
      {roots.map(s => renderSection(s, sectionMap, markdown, activeSectionId, setActiveSectionId, showHeadingNumbers))}
    </div>
  );
}

function renderMarkdown(content: string) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={markdownComponents}
    >{content}</ReactMarkdown>
  );
}

function renderSection(
  section: Section,
  sectionMap: Map<string, Section>,
  markdown: string,
  activeSectionId: string | null,
  setActiveSectionId: (id: string | null) => void,
  showHeadingNumbers: boolean
) {
  const lines = markdown.split('\n');
  const contentStart = section.heading_range.end_line;
  const children = section.child_ids
    .map(id => sectionMap.get(id))
    .filter((c): c is Section => c !== undefined);

  let contentEnd: number;
  if (children.length > 0) {
    contentEnd = children[0].heading_range.start_line - 1;
  } else {
    const nextSection = section.next_id ? sectionMap.get(section.next_id) : undefined;
    contentEnd = nextSection
      ? nextSection.heading_range.start_line - 1
      : section.content_range.end_line;
  }

  const contentLines = lines.slice(contentStart, contentEnd);
  const content = contentLines.join('\n').trim();

  const headingTag = `h${Math.min(section.level, 6)}`;

  return (
    <div
      key={section.id}
      id={`section-${section.id}`}
      onClick={e => {
        e.stopPropagation();
        setActiveSectionId(section.id);
      }}
      className={`rounded px-2 -mx-2 transition-colors ${
        activeSectionId === section.id ? 'bg-blue-50 dark:bg-blue-950/20' : ''
      }`}
    >
      {createElement(headingTag, null, section.title)}
      {content && renderMarkdown(content)}
      {children.map(c => renderSection(c, sectionMap, markdown, activeSectionId, setActiveSectionId, showHeadingNumbers))}
    </div>
  );
}
