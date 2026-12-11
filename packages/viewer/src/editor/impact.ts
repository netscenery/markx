import type { Link, Section } from '../types';
import type { SectionComment } from './comments';

export interface MoveDestination {
  parentId: string;
  label: string;
}

export interface SectionChange {
  lines: string[];
  blocked: string | null;
}

export function moveDestinations(sections: Section[], sectionId: string): MoveDestination[] {
  const section = sections.find((item) => item.id === sectionId);
  if (!section) return [];
  const destinations: MoveDestination[] = [];
  if (!moveBlock(sections, section, '')) {
    destinations.push({ parentId: '', label: 'Top level' });
  }
  for (const candidate of sections) {
    if (candidate.id === section.id || moveBlock(sections, section, candidate.id)) continue;
    destinations.push({
      parentId: candidate.id,
      label: destinationLabel(candidate, sections),
    });
  }
  return destinations;
}

export function previewDelete(
  sections: Section[],
  links: Link[],
  comments: SectionComment[],
  sectionId: string,
): SectionChange {
  const tree = subtree(sections, sectionId);
  if (tree.length === 0) return { lines: [], blocked: 'Section was not found.' };
  const lines = [`Removes ${joinQuoted(tree.map(sectionTitle))}.`];
  const broken = outsideLinks(links, tree);
  if (broken.length === 0) lines.push('No links from other sections break.');
  else broken.forEach((link) => lines.push(brokenLinkLine(link, sections)));
  lines.push(commentLine(commentsOn(comments, tree), 'delete'));
  return { lines, blocked: null };
}

export function previewMove(
  sections: Section[],
  links: Link[],
  comments: SectionComment[],
  sectionId: string,
  parentId: string,
): SectionChange {
  const section = sections.find((item) => item.id === sectionId);
  if (!section) return { lines: [], blocked: 'Section was not found.' };
  const blocked = moveBlock(sections, section, parentId);
  if (blocked) return { lines: [], blocked };
  const parent = parentId ? sections.find((item) => item.id === parentId) : undefined;
  const nextLevel = parent ? parent.level + 1 : 1;
  const tree = subtree(sections, section.id);
  const sameParent = (section.parent_id || '') === parentId;
  const destination = parent
    ? sameParent
      ? `to the end of ${quote(sectionTitle(parent))}`
      : `under ${quote(sectionTitle(parent))}`
    : 'to the top level';
  const lines = [`Moves ${quote(sectionTitle(section))} ${destination}.`];
  lines.push(
    section.level === nextLevel
      ? `Heading level stays ${section.level}.`
      : `Heading level changes from ${section.level} to ${nextLevel}.`,
  );
  const descendants = tree.slice(1);
  if (descendants.length > 0) {
    const verb = descendants.length === 1 ? 'moves' : 'move';
    lines.push(`${joinQuoted(descendants.map(sectionTitle))} ${verb} with it.`);
  }
  const inbound = outsideLinks(links, tree).length;
  lines.push(
    inbound === 0
      ? 'No inbound links from other sections.'
      : inbound === 1
        ? '1 inbound link stays attached.'
        : `${inbound} inbound links stay attached.`,
  );
  lines.push(commentLine(commentsOn(comments, tree), 'move'));
  return { lines, blocked: null };
}

function moveBlock(sections: Section[], section: Section, parentId: string) {
  if (subtree(sections, section.id).some((item) => item.id === parentId)) {
    return 'A section cannot move under itself.';
  }
  const parent = parentId ? sections.find((item) => item.id === parentId) : undefined;
  if (parentId && !parent) return 'Destination was not found.';
  const nextLevel = parent ? parent.level + 1 : 1;
  if (nextLevel > 6) return 'The heading would go past level 6.';
  const sameParent = (section.parent_id || '') === parentId;
  if (sameParent && lastSibling(sections, section) && nextLevel === section.level) {
    return 'Already at this destination.';
  }
  return null;
}

function subtree(sections: Section[], sectionId: string) {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const root = byId.get(sectionId);
  if (!root) return [];
  const collected: Section[] = [];
  const walk = (section: Section) => {
    collected.push(section);
    for (const childId of section.child_ids) {
      const child = byId.get(childId);
      if (child) walk(child);
    }
  };
  walk(root);
  return collected;
}

function outsideLinks(links: Link[], tree: Section[]) {
  const ids = new Set(tree.map((section) => section.id));
  return links.filter(
    (link) =>
      link.target?.kind === 'section' &&
      !!link.target.section_id &&
      ids.has(link.target.section_id) &&
      !ids.has(link.source_section_id),
  );
}

function commentsOn(comments: SectionComment[], tree: Section[]) {
  const ids = new Set(tree.map((section) => section.id));
  return comments.filter((comment) => ids.has(comment.sectionId)).length;
}

function lastSibling(sections: Section[], section: Section) {
  const family = section.parent_id
    ? (sections.find((item) => item.id === section.parent_id)?.child_ids ?? [])
    : sections.filter((item) => !item.parent_id).map((item) => item.id);
  return family[family.length - 1] === section.id;
}

function destinationLabel(section: Section, sections: Section[]) {
  const title = sectionTitle(section);
  const duplicates = sections.filter((item) => sectionTitle(item) === title).length > 1;
  if (!duplicates) return title;
  const parent = sections.find((item) => item.id === section.parent_id);
  return `${title} in ${parent ? sectionTitle(parent) : 'top level'}`;
}

function brokenLinkLine(link: Link, sections: Section[]) {
  const from = sections.find((section) => section.id === link.source_section_id);
  return `Breaks the link ${quote(link.text || link.href)} in ${quote(from ? sectionTitle(from) : 'another section')}.`;
}

function commentLine(count: number, action: 'delete' | 'move') {
  if (count === 0) return 'No comments are on this section.';
  if (action === 'move') return 'Comments stay on these sections.';
  return count === 1
    ? '1 comment will remain on a removed section.'
    : `${count} comments will remain on a removed section.`;
}

function sectionTitle(section: Section) {
  return section.title || 'untitled';
}

function quote(value: string) {
  return `"${value}"`;
}

function joinQuoted(titles: string[]) {
  const quoted = titles.map(quote);
  if (quoted.length <= 1) return quoted[0] ?? '';
  if (quoted.length === 2) return `${quoted[0]} and ${quoted[1]}`;
  return `${quoted.slice(0, -1).join(', ')}, and ${quoted[quoted.length - 1]}`;
}
