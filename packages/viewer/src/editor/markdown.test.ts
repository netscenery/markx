import { describe, expect, it } from 'vitest';
import {
  parseMarkdown,
  serializeMarkdown,
  rewriteSectionLinks,
} from './markdown';

describe('Markdown adapter', () => {
  const fixtures = [
    '# Title\n\n## Second\n\n### Third\n\n#### Fourth\n\n##### Fifth\n\n###### Sixth\n',
    '中文正文 English **bold** *italic* ~~strike~~ `inline` [link](#title).\n',
    '- one\n  - nested\n    1. deeper\n- two\n',
    '3. three\n4. four\n',
    '- [x] done\n- [ ] pending\n',
    '> quote\n>\n> - list\n> - more\n',
    '```mermaid\ngraph TD\n  A --> B\n```\n',
    '```js\nconst text = "```";\n```\n',
    '| Left | Right |\n| :--- | ---: |\n| a | **b** |\n',
    '![image](image.png "caption")\n',
    'line one\nline two\n\nline three\\\nhard break\n',
    'a'.repeat(5000),
  ];
  it.each(fixtures)('round trips %s', (source) => {
    const doc = parseMarkdown(source);
    expect(parseMarkdown(serializeMarkdown(doc))).toEqual(doc);
    expect(doc.content?.some((n) => n.type === 'rawMarkdown')).toBe(false);
  });
  it.each([
    '<!-- secret comment -->',
    '<div class="custom">HTML</div>',
    '[ref]: https://example.com "reference"',
    '```js {lineNumbers}\nconst a = 1\n```',
    'text[^1]\n\n[^1]: Footnote',
  ])('preserves unsupported source: %s', (source) => {
    const result = serializeMarkdown(parseMarkdown(source));
    expect(result.trimEnd()).toBe(source);
  });
  it('preserves literal Markdown punctuation', () => {
    const doc = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          content: [{ type: 'text', text: '# *literal* [brackets] `code`' }],
        },
      ],
    };
    expect(parseMarkdown(serializeMarkdown(doc))).toEqual(doc);
  });
  it('repairs actual links without changing code, comments or custom labels', () => {
    const source =
      '[Old](#old) [custom label](#old)\n\n`[Old](#old)`\n\n```md\n[Old](#old)\n```\n\n<!-- [Old](#old) -->\n';
    const result = rewriteSectionLinks(
      source,
      new Map([['#old', { href: '#new', previousTitle: 'Old', title: 'New' }]]),
    );
    expect(result).toBe(
      source.replace(
        '[Old](#old) [custom label](#old)',
        '[New](#new) [custom label](#new)',
      ),
    );
  });
});
