import type { Section } from '../types';

const STORAGE_KEY = 'markx.comments';

export interface SectionComment {
  id: string;
  sectionId: string;
  body: string;
  createdAt: number;
  titleNorm: string;
  parentTitleNorm: string;
  level: number;
}

export function commentDocumentKey(path: string | null | undefined) {
  return path ? path : 'untitled';
}

export function readComments(key: string): SectionComment[] {
  const store = readStore();
  return (store[key] ?? []).filter(isComment);
}

export function writeComments(key: string, comments: SectionComment[]) {
  const store = readStore();
  if (comments.length === 0) delete store[key];
  else store[key] = comments;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
  } catch {
    // Comments remain in memory when storage is full.
  }
}

export function rebindComments(
  comments: SectionComment[],
  sections: Section[],
): SectionComment[] {
  const byId = new Map(sections.map((section) => [section.id, section]));
  return comments.map((comment) => {
    const current = byId.get(comment.sectionId);
    if (current) return locate(comment, current, sections);
    const matches = sections.filter(
      (section) =>
        section.title_norm === comment.titleNorm &&
        section.level === comment.level &&
        parentTitleNorm(section, sections) === comment.parentTitleNorm,
    );
    if (matches.length !== 1) return comment;
    return locate({ ...comment, sectionId: matches[0].id }, matches[0], sections);
  });
}

export function commentLocator(section: Section, sections: Section[]) {
  return {
    titleNorm: section.title_norm,
    parentTitleNorm: parentTitleNorm(section, sections),
    level: section.level,
  };
}

export function sameComments(left: SectionComment[], right: SectionComment[]) {
  return (
    left.length === right.length &&
    left.every((comment, index) => {
      const other = right[index];
      return (
        comment.id === other.id &&
        comment.sectionId === other.sectionId &&
        comment.body === other.body &&
        comment.titleNorm === other.titleNorm &&
        comment.parentTitleNorm === other.parentTitleNorm &&
        comment.level === other.level
      );
    })
  );
}

function locate(
  comment: SectionComment,
  section: Section,
  sections: Section[],
): SectionComment {
  const locator = commentLocator(section, sections);
  return { ...comment, sectionId: section.id, ...locator };
}

function parentTitleNorm(section: Section, sections: Section[]) {
  if (!section.parent_id) return '';
  return sections.find((candidate) => candidate.id === section.parent_id)?.title_norm ?? '';
}

function readStore(): Record<string, SectionComment[]> {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, SectionComment[]>;
  } catch {
    return {};
  }
}

function isComment(value: unknown): value is SectionComment {
  if (!value || typeof value !== 'object') return false;
  const comment = value as SectionComment;
  return (
    typeof comment.id === 'string' &&
    typeof comment.sectionId === 'string' &&
    typeof comment.body === 'string' &&
    typeof comment.createdAt === 'number' &&
    typeof comment.titleNorm === 'string' &&
    typeof comment.parentTitleNorm === 'string' &&
    typeof comment.level === 'number'
  );
}
