import { useEffect, useRef, useCallback, createElement } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useMirror } from '../context';
import type { Section } from '../types';

export function MarkdownRenderer() {
  const { mirror, markdown, setActiveSectionId } = useMirror();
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

  return (
    <div ref={containerRef} className="prose prose-zinc dark:prose-invert max-w-none px-8 py-6">
      {roots.map(s => renderSection(s, sectionMap, markdown))}
    </div>
  );
}

function renderSection(
  section: Section,
  sectionMap: Map<string, Section>,
  markdown: string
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
    <div key={section.id} id={`section-${section.id}`} className="group relative">
      <SectionMeta section={section} />
      {createElement(headingTag, null, section.title)}
      {content && (
        <ReactMarkdown remarkPlugins={[remarkGfm]}>{content}</ReactMarkdown>
      )}
      {children.map(c => renderSection(c, sectionMap, markdown))}
    </div>
  );
}

function SectionMeta({ section }: { section: Section }) {
  return (
    <div className="absolute right-0 top-0 opacity-0 group-hover:opacity-100 transition-opacity z-10">
      <div className="bg-zinc-800 text-zinc-200 dark:bg-zinc-700 rounded-lg px-3 py-2 text-xs font-mono shadow-lg whitespace-nowrap">
        <div><span className="text-zinc-400">id:</span> {section.id}</div>
        <div><span className="text-zinc-400">fp:</span> {section.fingerprint}</div>
        <div><span className="text-zinc-400">hash:</span> {section.content_hash.slice(0, 20)}…</div>
        <div><span className="text-zinc-400">level:</span> {section.level}</div>
      </div>
    </div>
  );
}
