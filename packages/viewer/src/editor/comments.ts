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
  /** Visible text the comment points at. Empty comments point at the section heading. */
  quote: string;
  prefix: string;
  suffix: string;
}

export interface CommentAnchor {
  quote: string;
  prefix: string;
  suffix: string;
}

export function commentDocumentKey(path: string | null | undefined) {
  return path ? path : 'untitled';
}

export function readComments(key: string): SectionComment[] {
  const store = readStore();
  return (store[key] ?? []).flatMap((value) => {
    const comment = normalizeComment(value);
    return comment ? [comment] : [];
  });
}

export function locateAnchor(text: string, anchor: CommentAnchor) {
  const quote = anchor.quote;
  if (!quote) return null;
  if (anchor.prefix || anchor.suffix) {
    const at = text.indexOf(`${anchor.prefix}${quote}${anchor.suffix}`);
    if (at >= 0) {
      const start = at + anchor.prefix.length;
      return { start, end: start + quote.length };
    }
  }
  const indexes: number[] = [];
  let from = 0;
  while (from <= text.length) {
    const at = text.indexOf(quote, from);
    if (at < 0) break;
    indexes.push(at);
    from = at + Math.max(quote.length, 1);
  }
  if (indexes.length !== 1) return null;
  return { start: indexes[0], end: indexes[0] + quote.length };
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
        comment.level === other.level &&
        comment.quote === other.quote &&
        comment.prefix === other.prefix &&
        comment.suffix === other.suffix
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

function normalizeComment(value: unknown): SectionComment | null {
  if (!value || typeof value !== 'object') return null;
  const comment = value as SectionComment;
  if (
    typeof comment.id !== 'string' ||
    typeof comment.sectionId !== 'string' ||
    typeof comment.body !== 'string' ||
    typeof comment.createdAt !== 'number' ||
    typeof comment.titleNorm !== 'string' ||
    typeof comment.parentTitleNorm !== 'string' ||
    typeof comment.level !== 'number'
  ) {
    return null;
  }
  return {
    ...comment,
    quote: typeof comment.quote === 'string' ? comment.quote : '',
    prefix: typeof comment.prefix === 'string' ? comment.prefix : '',
    suffix: typeof comment.suffix === 'string' ? comment.suffix : '',
  };
}
