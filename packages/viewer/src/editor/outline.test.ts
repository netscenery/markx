import { describe, expect, it } from 'vitest';
import {
  ancestorIds,
  expandAncestors,
  hasOutlineChildren,
  outlineTree,
  toggleCollapsed,
  visibleOutlineIds,
} from './outline';
import type { Section } from '../types';

function section(
  patch: Partial<Section> & Pick<Section, 'id' | 'title'>,
): Section {
  return {
    fingerprint: patch.id,
    file: 'doc.md',
    level: 1,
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

const sections = [
  section({ id: 'doc', title: 'Doc', child_ids: ['one', 'two'] }),
  section({
    id: 'one',
    title: 'One',
    level: 2,
    parent_id: 'doc',
    child_ids: ['child'],
  }),
  section({ id: 'child', title: 'Child', level: 3, parent_id: 'one' }),
  section({ id: 'two', title: 'Two', level: 2, parent_id: 'doc' }),
];

describe('collapsible outline', () => {
  it('builds a nested heading tree', () => {
    const tree = outlineTree(sections);
    expect(tree).toHaveLength(1);
    expect(tree[0].children.map((node) => node.section.id)).toEqual([
      'one',
      'two',
    ]);
    expect(tree[0].children[0].children[0].section.id).toBe('child');
  });

  it('hides nested headings when a parent is collapsed', () => {
    expect(visibleOutlineIds(sections, new Set())).toEqual([
      'doc',
      'one',
      'child',
      'two',
    ]);
    expect(visibleOutlineIds(sections, new Set(['one']))).toEqual([
      'doc',
      'one',
      'two',
    ]);
    expect(visibleOutlineIds(sections, new Set(['doc']))).toEqual(['doc']);
  });

  it('toggles collapse state and expands ancestors of the active section', () => {
    const collapsed = toggleCollapsed(new Set(['one']), 'two');
    expect([...collapsed].sort()).toEqual(['one', 'two']);
    expect([...toggleCollapsed(collapsed, 'one')]).toEqual(['two']);
    expect(ancestorIds(sections, 'child')).toEqual(['one', 'doc']);
    expect([...expandAncestors(new Set(['one', 'doc', 'two']), sections, 'child')]).toEqual([
      'two',
    ]);
    expect(hasOutlineChildren(sections, 'one')).toBe(true);
    expect(hasOutlineChildren(sections, 'two')).toBe(false);
  });
});
