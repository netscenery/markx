import type { Diagnostic, Link, Section } from '../types';
import type { SectionComment } from './comments';

const diagnosticLabels: Record<string, [string, string]> = {
  broken_link: ['broken link', 'broken links'],
  duplicate_heading: ['duplicate heading', 'duplicate headings'],
  hard_coded_section_number: ['hard-coded section number', 'hard-coded section numbers'],
  missing_heading_text: ['empty heading', 'empty headings'],
  unstable_anchor: ['unstable anchor', 'unstable anchors'],
  heading_level_jump: ['heading level jump', 'heading level jumps'],
  link_label_out_of_sync: ['stale link label', 'stale link labels'],
  orphan_footnote: ['orphan footnote', 'orphan footnotes'],
  unsupported_markdown: ['unsupported Markdown block', 'unsupported Markdown blocks'],
};

export interface TargetChange {
  linkId: string;
  text: string;
  sourceSectionId: string;
  sourceTitle: string;
  targetSectionId: string;
  targetTitle: string;
}

export interface QualityReport {
  total: number;
  lines: string[];
  changes: TargetChange[];
}

export function sectionContentHashes(sections: Section[]) {
  return Object.fromEntries(sections.map((section) => [section.id, section.content_hash]));
}

export function changedReferenceTargets(
  sections: Section[],
  links: Link[],
  baseline: Record<string, string>,
): TargetChange[] {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const seen = new Set<string>();
  const changes: TargetChange[] = [];
  for (const link of links) {
    if (!link.href.startsWith('#')) continue;
    const targetId = link.target?.kind === 'section' ? link.target.section_id : undefined;
    if (!targetId || !Object.prototype.hasOwnProperty.call(baseline, targetId)) continue;
    const target = byId.get(targetId);
    if (!target || baseline[targetId] === target.content_hash) continue;
    const key = `${link.source_section_id}\n${targetId}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const source = byId.get(link.source_section_id);
    changes.push({
      linkId: link.id,
      text: link.text || link.href,
      sourceSectionId: link.source_section_id,
      sourceTitle: source?.title || 'untitled',
      targetSectionId: targetId,
      targetTitle: target.title || 'untitled',
    });
  }
  return changes;
}

export function targetChangeMessage(change: TargetChange) {
  return `Link "${change.text}" in "${change.sourceTitle}" points at "${change.targetTitle}", whose content changed.`;
}

export function qualityReport(
  diagnostics: Diagnostic[],
  sections: Section[],
  links: Link[],
  comments: SectionComment[],
  baseline: Record<string, string>,
): QualityReport {
  const counts = new Map<string, number>();
  for (const diagnostic of diagnostics) {
    const label = diagnosticLabels[diagnostic.code]?.[0] ?? diagnostic.code.replaceAll('_', ' ');
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  const changes = changedReferenceTargets(sections, links, baseline);
  if (changes.length > 0) counts.set('changed reference', changes.length);
  const present = new Set(sections.map((section) => section.id));
  const orphans = comments.filter((comment) => !present.has(comment.sectionId)).length;
  if (orphans > 0) counts.set('comment on a removed section', orphans);
  const lines = [...counts].map(([label, count]) => {
    const pair = Object.values(diagnosticLabels).find((item) => item[0] === label);
    const extra =
      label === 'changed reference'
        ? ['changed reference', 'changed references']
        : label === 'comment on a removed section'
          ? ['comment on a removed section', 'comments on a removed section']
          : pair;
    return `${count} ${count === 1 || !extra ? label : extra[1]}`;
  });
  return {
    total: [...counts.values()].reduce((sum, count) => sum + count, 0),
    lines,
    changes,
  };
}
