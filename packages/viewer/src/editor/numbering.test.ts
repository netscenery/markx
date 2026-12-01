import { describe, expect, it } from 'vitest';
import {
  documentBody,
  readHeadingNumbering,
  replaceDocumentBody,
  writeHeadingNumbering,
} from './document';
import { materializeHeadingNumbers, stripGeneratedNumber } from './numbering';
import { retargetLinks } from './markdown';

describe('heading number settings', () => {
  it('stores numbering without changing heading text', () => {
    const source = '# Title\n\n## Background\n';
    const saved = writeHeadingNumbering(source, true);
    expect(saved).toBe(
      '---\nmarkx:\n  heading_numbering: true\n---\n# Title\n\n## Background\n',
    );
    expect(readHeadingNumbering(saved)).toBe(true);
    expect(documentBody(saved)).toBe(source);
    expect(writeHeadingNumbering(saved, false)).toBe(source);
  });

  it('preserves unrelated frontmatter', () => {
    const source = '---\ntitle: Doc\n---\n# Title\n';
    const saved = writeHeadingNumbering(source, true);
    expect(saved).toContain('title: Doc');
    expect(saved).toContain('heading_numbering: true');
    expect(documentBody(saved)).toBe('# Title\n');
    const cleared = writeHeadingNumbering(saved, false);
    expect(cleared).toBe(source);
  });

  it('keeps the setting while the editor body changes', () => {
    const saved = writeHeadingNumbering('# Title\n', true);
    expect(replaceDocumentBody(saved, '# Renamed\n')).toBe(
      '---\nmarkx:\n  heading_numbering: true\n---\n# Renamed\n',
    );
  });
});

describe('numbered Markdown export', () => {
  it.each([
    ['1 Introduction', 'Introduction'],
    ['1.2 Background', 'Background'],
    ['1.2.3. Prior Art', 'Prior Art'],
    ['1.2 1.1 Old Title', 'Old Title'],
    ['2026 Roadmap', '2026 Roadmap'],
    ['RFC 1.2 Compatibility', 'RFC 1.2 Compatibility'],
    ['Version 1.2.3', 'Version 1.2.3'],
  ])('strips only a generated prefix from %s', (title, clean) => {
    expect(stripGeneratedNumber(title)).toBe(clean);
  });

  it('rewrites headings once and repairs anchors', () => {
    const source = [
      '# Title',
      '',
      '## 9.9 Second',
      '',
      '## 1.2 1.1 Old Title',
      '',
      '## 2026 Roadmap',
      '',
      '[Second](#99-second)',
      '',
      '```md',
      '## 1.1 Old Title',
      '```',
      '',
    ].join('\n');
    expect(materializeHeadingNumbers(source)).toBe(
      [
        '# 1 Title',
        '',
        '## 1.1 Second',
        '',
        '## 1.2 Old Title',
        '',
        '## 1.3 2026 Roadmap',
        '',
        '[1.1 Second](#11-second)',
        '',
        '```md',
        '## 1.1 Old Title',
        '```',
        '',
      ].join('\n'),
    );
  });

  it('repairs one broken anchor without changing its label', () => {
    expect(retargetLinks('[gone](#missing) and [gone](#missing)', '#missing', '#alpha')).toBe(
      '[gone](#alpha) and [gone](#alpha)',
    );
  });
});
