import { useState } from 'react';
import { useMirror } from '../context';
import { retargetLinks, slugify } from '../editor/markdown';
import { rankLinkTargets } from '../editor/numbering';
import type { Section } from '../types';

export function LinkPanel() {
  const { mirror, markdown, activeSectionId, setActiveSectionId, setDraft } = useMirror();
  if (!mirror) return null;
  function repair(href: string, sectionId: string) {
    const section = mirror?.sections.find((item) => item.id === sectionId);
    if (!section) return;
    setDraft(retargetLinks(markdown, href, `#${slugify(section.title)}`));
  }

  const sectionTitleById = new Map(mirror.sections.map(s => [s.id, s.title]));
  const outgoingLinks = activeSectionId
    ? mirror.links.filter(link => link.source_section_id === activeSectionId)
    : mirror.links;
  const inboundLinks = activeSectionId
    ? mirror.links.filter(link => link.target?.kind === 'section' && link.target.section_id === activeSectionId)
    : mirror.links.filter(link => link.target?.kind === 'section' && link.target.section_id);
  const brokenLinks = mirror.links.filter(link => isBrokenLink(link));

  return (
    <div className="p-3" aria-label="Links">
      <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 px-2">
        Links
        <span className="ml-2 text-zinc-400 dark:text-zinc-500 font-normal normal-case">{mirror.links.length}</span>
      </h2>
      {mirror.links.length === 0 ? (
        <p className="text-sm text-zinc-400 dark:text-zinc-500 px-2">No links found</p>
      ) : (
        <div className="space-y-4">
          <LinkGroup
            title={activeSectionId ? 'Outgoing from current section' : 'Outgoing'}
            empty="No outgoing links"
            links={outgoingLinks}
            sectionTitleById={sectionTitleById}
            onSectionClick={setActiveSectionId}
          />
          <LinkGroup
            title={activeSectionId ? 'Inbound to current section' : 'Inbound section links'}
            empty="No inbound links"
            links={inboundLinks}
            sectionTitleById={sectionTitleById}
            onSectionClick={setActiveSectionId}
          />
          <LinkGroup
            title="Broken"
            empty="No broken links"
            links={brokenLinks}
            sectionTitleById={sectionTitleById}
            onSectionClick={setActiveSectionId}
            sections={mirror.sections}
            onRepair={repair}
          />
        </div>
      )}
    </div>
  );
}

function LinkGroup({
  empty,
  links,
  onRepair,
  onSectionClick,
  sections,
  sectionTitleById,
  title,
}: {
  empty: string;
  links: Array<{
    id: string;
    text: string;
    href: string;
    source_section_id: string;
    target: { kind: string; section_id?: string; path?: string } | null;
  }>;
  onRepair?: (href: string, sectionId: string) => void;
  onSectionClick: (id: string | null) => void;
  sections?: Section[];
  sectionTitleById: Map<string, string>;
  title: string;
}) {
  return (
    <section>
      <h3 className="mb-1 px-2 text-xs font-medium uppercase tracking-wide text-zinc-400 dark:text-zinc-500">
        {title} <span className="font-normal normal-case">{links.length}</span>
      </h3>
      {links.length === 0 ? (
        <p className="px-2 text-sm text-zinc-400 dark:text-zinc-500">{empty}</p>
      ) : (
        <ul className="space-y-1.5">
          {links.map(link => {
            const targetLabel = describeTarget(link, sectionTitleById);
            const broken = isBrokenLink(link);
            return (
              <li
                key={link.id}
                className={`px-2 py-1.5 rounded text-sm ${
                  broken
                    ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30'
                    : 'text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/60'
                }`}
              >
                <div className="font-medium truncate" title={link.text || link.href}>
                  {link.text || link.href}
                </div>
                <div className="font-mono text-xs opacity-70 truncate" title={link.href}>
                  {link.href}
                </div>
                <button
                  type="button"
                  disabled={!link.target?.section_id}
                  onClick={() => link.target?.section_id && onSectionClick(link.target.section_id)}
                  className="block max-w-full truncate text-left text-xs opacity-70 enabled:hover:underline disabled:cursor-default"
                  title={targetLabel}
                >
                  {targetLabel}
                </button>
                <div className="truncate text-xs opacity-60" title={sectionTitleById.get(link.source_section_id) ?? link.source_section_id}>
                  From: {sectionTitleById.get(link.source_section_id) ?? link.source_section_id}
                </div>
                {broken && onRepair && sections && (
                  <BrokenRepair
                    href={link.href}
                    sections={sections}
                    onRepair={onRepair}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function BrokenRepair({
  href,
  onRepair,
  sections,
}: {
  href: string;
  onRepair: (href: string, sectionId: string) => void;
  sections: Section[];
}) {
  const ranked = rankLinkTargets(href, sections);
  const [sectionId, setSectionId] = useState(ranked[0]?.id ?? '');
  if (ranked.length === 0) return null;
  return (
    <div className="mt-1 flex gap-1">
      <select
        aria-label={`Repair target for ${href}`}
        value={sectionId}
        onChange={(e) => setSectionId(e.target.value)}
        className="min-w-0 flex-1 rounded border border-zinc-300 bg-white text-xs text-zinc-800"
      >
        {ranked.map((section) => (
          <option key={section.id} value={section.id}>
            {section.number ? `${section.number} ` : ''}
            {section.title}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-label={`Repair ${href}`}
        disabled={!sectionId}
        onClick={() => onRepair(href, sectionId)}
        className="rounded border border-zinc-300 px-2 text-xs"
      >
        Repair
      </button>
    </div>
  );
}

function isBrokenLink(link: { href: string; target: { kind: string } | null }) {
  return (link.href.startsWith('#') || link.href.includes('.md#')) && !link.target;
}

function describeTarget(
  link: { target: { kind: string; section_id?: string; path?: string } | null },
  sectionTitleById: Map<string, string>
) {
  if (!link.target) return 'Broken target';
  if (link.target.kind === 'section' && link.target.section_id) {
    return `Section: ${sectionTitleById.get(link.target.section_id) ?? link.target.section_id}`;
  }
  if (link.target.path) return `${link.target.kind}: ${link.target.path}`;
  return link.target.kind;
}
