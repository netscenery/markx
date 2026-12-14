import { describe, expect, it } from 'vitest';
import { renderDocumentHtml, type HtmlExportOptions } from './html';

const options: HtmlExportOptions = {
  title: 'Notes',
  numbered: false,
  fontFamily: 'Georgia, serif',
  fontSize: '1rem',
  lineHeight: '1.75',
  dark: false,
};

describe('html export', () => {
  it('writes a standalone document and escapes raw markup', () => {
    const html = renderDocumentHtml('# Title\n\nBody <script>alert(1)</script>\n', options);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<title>Notes</title>');
    expect(html).toContain('<h1 id="title">Title</h1>');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert');
    expect(html).toContain('font-family: Georgia, serif');
  });

  it('materializes heading numbers and leaves frontmatter out of the page', () => {
    const html = renderDocumentHtml(
      '---\nmarkx:\n  heading_numbering: true\n---\n# Title\n\n## Second\n',
      { ...options, numbered: true },
    );
    expect(html).toContain('>1 Title<');
    expect(html).toContain('>1.1 Second<');
    expect(html).not.toContain('heading_numbering');
  });

  it('keeps lists, code, and safe links', () => {
    const html = renderDocumentHtml(
      '- [x] Done\n\n```js\nconst a = 1;\n```\n\n[Go](https://example.com)\n\n[Bad](javascript:alert(1))\n',
      options,
    );
    expect(html).toContain('<input type="checkbox" disabled checked>');
    expect(html).toContain('language-js');
    expect(html).toContain('const a = 1;');
    expect(html).toContain('href="https://example.com"');
    expect(html).not.toContain('javascript:');
  });
});
