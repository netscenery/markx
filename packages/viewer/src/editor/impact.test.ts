import { describe, expect, it } from 'vitest';
import { moveDestinations, previewDelete, previewMove } from './impact';
import type { SectionComment } from './comments';
import type { Link, Section } from '../types';

function section(patch: Partial<Section> & Pick<Section, 'id' | 'title'>): Section {
  return {
    fingerprint: '',
    file: 'doc.md',
    level: 2,
    number: '',
    title_norm: patch.title.toLowerCase(),
    heading_range: range(),
    content_range: range(),
    content_hash: '',
    parent_id: '',
    child_ids: [],
    prev_id: '',
    next_id: '',
    status: 'active',
    ...patch,
  };
}

function range() {
  return {
    start_byte: 0,
    end_byte: 0,
    start_line: 1,
    end_line: 1,
    start_column: 1,
    end_column: 1,
  };
}

function link(patch: Partial<Link> & Pick<Link, 'source_section_id' | 'text'>): Link {
  return {
    id: patch.text,
    source_block_id: '',
    range: range(),
    href: '#second',
    target: { kind: 'section', section_id: 'second' },
    kind: 'internal',
    status: 'active',
    ...patch,
  };
}

const sections = [
  section({ id: 'title', title: 'Title', level: 1, child_ids: ['kept', 'second'] }),
  section({ id: 'kept', title: 'Kept', parent_id: 'title' }),
  section({ id: 'second', title: 'Second', parent_id: 'title', child_ids: ['child'] }),
  section({ id: 'child', title: 'Child', level: 3, parent_id: 'second' }),
];

describe('section impact', () => {
  it('lists the sections and outside links a delete removes', () => {
    const preview = previewDelete(
      sections,
      [
        link({ source_section_id: 'kept', text: 'Second' }),
        link({
          source_section_id: 'second',
          text: 'Child',
          target: { kind: 'section', section_id: 'child' },
        }),
      ],
      [{ sectionId: 'child' } as SectionComment],
      'second',
    );
    expect(preview.blocked).toBeNull();
    expect(preview.lines).toEqual([
      'Removes "Second" and "Child".',
      'Breaks the link "Second" in "Kept".',
      '1 comment will remain on a removed section.',
    ]);
  });

  it('offers a move under another section and keeps links attached', () => {
    expect(moveDestinations(sections, 'second').map((item) => item.label)).toEqual([
      'Top level',
      'Kept',
    ]);
    const preview = previewMove(sections, [link({ source_section_id: 'kept', text: 'Second' })], [], 'second', 'kept');
    expect(preview.lines).toContain('Moves "Second" under "Kept".');
    expect(preview.lines).toContain('Heading level changes from 2 to 3.');
    expect(preview.lines).toContain('"Child" moves with it.');
    expect(preview.lines).toContain('1 inbound link stays attached.');
  });

  it('refuses a move under the section itself', () => {
    expect(previewMove(sections, [], [], 'second', 'child').blocked).toBe(
      'A section cannot move under itself.',
    );
  });
});
