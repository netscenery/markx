// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  commentDocumentKey,
  locateAnchor,
  readComments,
  rebindComments,
  writeComments,
  type SectionComment,
} from './comments';
import type { Section } from '../types';

afterEach(() => localStorage.clear());

function section(patch: Partial<Section> & Pick<Section, 'id' | 'title' | 'title_norm'>): Section {
  return {
    fingerprint: '',
    file: 'doc.md',
    level: 2,
    number: '',
    heading_range: emptyRange(),
    content_range: emptyRange(),
    content_hash: '',
    parent_id: '',
    child_ids: [],
    prev_id: '',
    next_id: '',
    status: 'active',
    ...patch,
  };
}

function emptyRange() {
  return {
    start_byte: 0,
    end_byte: 0,
    start_line: 1,
    end_line: 1,
    start_column: 1,
    end_column: 1,
  };
}

function comment(patch: Partial<SectionComment> = {}): SectionComment {
  return {
    id: 'c1',
    sectionId: 'old',
    body: 'Needs a source',
    createdAt: 1,
    titleNorm: 'second',
    parentTitleNorm: 'title',
    level: 2,
    quote: '',
    prefix: '',
    suffix: '',
    ...patch,
  };
}

describe('section comments', () => {
  it('keeps a comment on the same section and refreshes its title', () => {
    const next = rebindComments(
      [comment({ sectionId: 'sec-1', titleNorm: 'second' })],
      [
        section({ id: 'sec-1', title: 'Renamed', title_norm: 'renamed', parent_id: 'sec-0' }),
        section({ id: 'sec-0', title: 'Title', title_norm: 'title', level: 1 }),
      ],
    );
    expect(next[0].sectionId).toBe('sec-1');
    expect(next[0].titleNorm).toBe('renamed');
  });

  it('rebinds a comment when a reopened document mints a new section id', () => {
    const next = rebindComments(
      [comment()],
      [
        section({ id: 'sec-0', title: 'Title', title_norm: 'title', level: 1 }),
        section({
          id: 'sec-new',
          title: 'Second',
          title_norm: 'second',
          level: 2,
          parent_id: 'sec-0',
        }),
      ],
    );
    expect(next[0].sectionId).toBe('sec-new');
  });

  it('keeps every comment when several belong to one section', () => {
    const sections = [
      section({ id: 'sec-1', title: 'Second', title_norm: 'second', parent_id: 'sec-0' }),
      section({ id: 'sec-0', title: 'Title', title_norm: 'title', level: 1 }),
    ];
    const next = rebindComments(
      [comment({ id: 'c1', sectionId: 'sec-1' }), comment({ id: 'c2', sectionId: 'sec-1' })],
      sections,
    );
    expect(next.map((item) => item.sectionId)).toEqual(['sec-1', 'sec-1']);
  });

  it('leaves a comment in place when two sections share its title', () => {
    const next = rebindComments(
      [comment()],
      [
        section({ id: 'a', title: 'Second', title_norm: 'second', parent_id: 'root' }),
        section({ id: 'b', title: 'Second', title_norm: 'second', parent_id: 'root' }),
        section({ id: 'root', title: 'Title', title_norm: 'title', level: 1 }),
      ],
    );
    expect(next[0].sectionId).toBe('old');
  });

  it('finds one marked passage and uses the surrounding text when it repeats', () => {
    expect(locateAnchor('See the body.', { quote: 'body', prefix: 'the ', suffix: '.' })).toEqual({
      start: 8,
      end: 12,
    });
    expect(
      locateAnchor('body and body', { quote: 'body', prefix: 'and ', suffix: '' }),
    ).toEqual({ start: 9, end: 13 });
    expect(locateAnchor('body and body', { quote: 'body', prefix: '', suffix: '' })).toBeNull();
    expect(locateAnchor('gone', { quote: 'body', prefix: '', suffix: '' })).toBeNull();
  });

  it('keeps a marked passage when an older comment has no quote', () => {
    writeComments('doc', [comment({ quote: undefined as unknown as string })]);
    expect(readComments('doc')[0].quote).toBe('');
  });

  it('stores comments separately for each document path', () => {
    writeComments(commentDocumentKey('/tmp/a.md'), [comment()]);
    writeComments(commentDocumentKey(null), [comment({ id: 'c2', body: 'draft' })]);
    expect(readComments('/tmp/a.md').map((item) => item.body)).toEqual(['Needs a source']);
    expect(readComments('untitled').map((item) => item.body)).toEqual(['draft']);
  });
});
