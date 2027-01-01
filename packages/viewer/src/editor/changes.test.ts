import { describe, expect, it } from 'vitest';
import {
  changeLabel,
  detectSectionChanges,
  summarizeSectionChanges,
} from './changes';
import type { Section } from '../types';

function section(
  patch: Partial<Section> & Pick<Section, 'id' | 'title'>,
): Section {
  return {
    fingerprint: patch.fingerprint ?? patch.id,
    file: 'doc.md',
    level: 2,
    number: '1',
    title_norm: (patch.title_norm ?? patch.title).toLowerCase(),
    heading_range: range(),
    content_range: range(),
    content_hash: patch.content_hash ?? `hash-${patch.id}`,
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

describe('structured change detection', () => {
  it('reports added, modified, and removed sections', () => {
    const previous = [
      section({ id: 'keep', title: 'Keep', content_hash: 'a' }),
      section({ id: 'edit', title: 'Edit', content_hash: 'b' }),
      section({ id: 'gone', title: 'Gone', content_hash: 'c' }),
    ];
    const next = [
      section({ id: 'keep', title: 'Keep', content_hash: 'a' }),
      section({ id: 'edit', title: 'Edit', content_hash: 'changed' }),
      section({ id: 'new', title: 'New', content_hash: 'd' }),
    ];
    const changes = detectSectionChanges(previous, next);
    expect(changes).toEqual([
      {
        id: 'edit',
        status: 'modified',
        title: 'Edit',
        previousTitle: undefined,
        reasons: ['content'],
      },
      {
        id: 'new',
        status: 'added',
        title: 'New',
        reasons: ['added'],
      },
      {
        id: 'gone',
        status: 'removed',
        title: 'Gone',
        reasons: ['removed'],
      },
    ]);
    expect(summarizeSectionChanges(changes)).toEqual({
      added: 1,
      modified: 1,
      removed: 1,
      total: 3,
    });
  });

  it('matches a renamed heading by parent and title when the id changes', () => {
    const previous = [
      section({
        id: 'old',
        title: 'Architecture',
        title_norm: 'architecture',
        fingerprint: 'fp-old',
        content_hash: 'same',
      }),
    ];
    const next = [
      section({
        id: 'new',
        title: 'Architecture',
        title_norm: 'architecture',
        fingerprint: 'fp-new',
        content_hash: 'same',
      }),
    ];
    expect(detectSectionChanges(previous, next)).toEqual([]);
  });

  it('labels a rename as a modification', () => {
    const previous = [section({ id: 'sec', title: 'Old', content_hash: 'a' })];
    const next = [
      section({
        id: 'sec',
        title: 'New',
        title_norm: 'new',
        content_hash: 'a',
      }),
    ];
    const [change] = detectSectionChanges(previous, next);
    expect(change.status).toBe('modified');
    expect(change.reasons).toContain('renamed');
    expect(changeLabel(change)).toBe('Renamed “Old” to “New”');
  });
});
