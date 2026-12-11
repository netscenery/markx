import { describe, expect, it } from 'vitest';
import { changedReferenceTargets, qualityReport, targetChangeMessage } from './review';
import type { SectionComment } from './comments';
import type { Diagnostic, Link, Section } from '../types';

function section(id: string, hash: string): Section {
  return {
    id,
    fingerprint: '',
    file: 'doc.md',
    level: 2,
    number: '',
    title: id,
    title_norm: id,
    heading_range: range(),
    content_range: range(),
    content_hash: hash,
    parent_id: '',
    child_ids: [],
    prev_id: '',
    next_id: '',
    status: 'active',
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

function link(target: string): Link {
  return {
    id: `link-${target}`,
    source_block_id: '',
    source_section_id: 'kept',
    range: range(),
    text: 'Second',
    href: '#second',
    target: { kind: 'section', section_id: target },
    kind: 'internal',
    status: 'active',
  };
}

function diagnostic(code: string): Diagnostic {
  return {
    id: code,
    severity: 'warning',
    code,
    message: code,
    range: range(),
    status: 'open',
  };
}

describe('reference targets and quality', () => {
  const sections = [section('kept', 'same'), section('second', 'new')];

  it('warns only when a saved target hash changes', () => {
    expect(changedReferenceTargets(sections, [link('second')], { second: 'new' })).toEqual([]);
    const changes = changedReferenceTargets(sections, [link('second'), link('second')], {
      second: 'old',
    });
    expect(changes).toHaveLength(1);
    expect(targetChangeMessage(changes[0])).toBe(
      'Link "Second" in "kept" points at "second", whose content changed.',
    );
    expect(changedReferenceTargets(sections, [link('second')], {})).toEqual([]);
  });

  it('counts structural issues, changed targets, and orphan comments', () => {
    const report = qualityReport(
      [diagnostic('broken_link'), diagnostic('broken_link'), diagnostic('heading_level_jump')],
      sections,
      [link('second')],
      [{ sectionId: 'gone' } as SectionComment],
      { second: 'old' },
    );
    expect(report.total).toBe(5);
    expect(report.lines).toEqual([
      '2 broken links',
      '1 heading level jump',
      '1 changed reference',
      '1 comment on a removed section',
    ]);
  });
});
