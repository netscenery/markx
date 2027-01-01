import type { Section } from '../types';

export type SectionChangeStatus = 'added' | 'modified' | 'removed';

export interface SectionChange {
  id: string;
  status: SectionChangeStatus;
  title: string;
  previousTitle?: string;
  reasons: string[];
}

export interface SectionChangeSummary {
  added: number;
  modified: number;
  removed: number;
  total: number;
}

export function detectSectionChanges(
  previous: Section[],
  next: Section[],
): SectionChange[] {
  const previousById = new Map(previous.map((section) => [section.id, section]));
  const matchedPrevious = new Set<string>();
  const matchedNext = new Set<string>();
  const pairs: Array<{ before: Section; after: Section }> = [];

  const take = (before: Section | undefined, after: Section) => {
    if (!before || matchedPrevious.has(before.id) || matchedNext.has(after.id)) {
      return false;
    }
    matchedPrevious.add(before.id);
    matchedNext.add(after.id);
    pairs.push({ before, after });
    return true;
  };

  for (const section of next) take(previousById.get(section.id), section);

  const remainingPrevious = () =>
    previous.filter((section) => !matchedPrevious.has(section.id));
  const remainingNext = () => next.filter((section) => !matchedNext.has(section.id));

  matchUnique(remainingPrevious(), remainingNext(), (section) => section.fingerprint, take);
  matchUnique(
    remainingPrevious(),
    remainingNext(),
    (section) => `${parentTitle(section, previous)}|${section.title_norm}`,
    take,
    (section) => `${parentTitle(section, next)}|${section.title_norm}`,
  );
  matchUnique(
    remainingPrevious().filter((section) => section.content_hash),
    remainingNext().filter((section) => section.content_hash),
    (section) => section.content_hash,
    take,
  );

  const changes: SectionChange[] = [];
  for (const { before, after } of pairs) {
    const reasons = changeReasons(before, after);
    if (reasons.length === 0) continue;
    changes.push({
      id: after.id,
      status: 'modified',
      title: after.title || '(untitled)',
      previousTitle: before.title !== after.title ? before.title : undefined,
      reasons,
    });
  }
  for (const section of remainingNext()) {
    changes.push({
      id: section.id,
      status: 'added',
      title: section.title || '(untitled)',
      reasons: ['added'],
    });
  }
  for (const section of remainingPrevious()) {
    changes.push({
      id: section.id,
      status: 'removed',
      title: section.title || '(untitled)',
      reasons: ['removed'],
    });
  }
  return sortChanges(changes, previous, next);
}

export function summarizeSectionChanges(
  changes: SectionChange[],
): SectionChangeSummary {
  const summary = { added: 0, modified: 0, removed: 0, total: changes.length };
  for (const change of changes) summary[change.status] += 1;
  return summary;
}

export function changeLabel(change: SectionChange) {
  if (change.status === 'added') return `Added “${change.title}”`;
  if (change.status === 'removed') return `Removed “${change.title}”`;
  if (change.previousTitle) {
    return `Renamed “${change.previousTitle}” to “${change.title}”`;
  }
  return `Modified “${change.title}”`;
}

function changeReasons(before: Section, after: Section) {
  const reasons: string[] = [];
  if (before.title !== after.title) reasons.push('renamed');
  if (before.content_hash !== after.content_hash) reasons.push('content');
  if (before.level !== after.level) reasons.push('level');
  if (before.parent_id !== after.parent_id) reasons.push('moved');
  if (before.number !== after.number) reasons.push('renumbered');
  return reasons;
}

function matchUnique(
  previous: Section[],
  next: Section[],
  previousKey: (section: Section) => string,
  take: (before: Section | undefined, after: Section) => boolean,
  nextKey: (section: Section) => string = previousKey,
) {
  const previousUnique = uniqueBy(previous, previousKey);
  const nextUnique = uniqueBy(next, nextKey);
  for (const [key, after] of nextUnique) {
    const before = previousUnique.get(key);
    if (before) take(before, after);
  }
}

function uniqueBy(sections: Section[], key: (section: Section) => string) {
  const counts = new Map<string, number>();
  const values = new Map<string, Section>();
  for (const section of sections) {
    const itemKey = key(section);
    if (!itemKey) continue;
    counts.set(itemKey, (counts.get(itemKey) ?? 0) + 1);
    values.set(itemKey, section);
  }
  for (const [itemKey, count] of counts) {
    if (count > 1) values.delete(itemKey);
  }
  return values;
}

function parentTitle(section: Section, sections: Section[]) {
  if (!section.parent_id) return '';
  return sections.find((candidate) => candidate.id === section.parent_id)?.title_norm ?? '';
}

function sortChanges(
  changes: SectionChange[],
  previous: Section[],
  next: Section[],
) {
  const order = new Map<string, number>();
  next.forEach((section, index) => order.set(section.id, index));
  previous.forEach((section, index) => {
    if (!order.has(section.id)) order.set(section.id, next.length + index);
  });
  return [...changes].sort(
    (left, right) => (order.get(left.id) ?? 0) - (order.get(right.id) ?? 0),
  );
}
