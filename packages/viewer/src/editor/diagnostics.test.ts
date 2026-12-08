import { describe, expect, it } from 'vitest';
import { applyDiagnosticFix } from './diagnostics';

describe('diagnostic fixes', () => {
  it('replaces a byte range without splitting characters', () => {
    const markdown = '你好 world';
    const start = new TextEncoder().encode('你好 ').length;
    const end = new TextEncoder().encode(markdown).length;
    expect(
      applyDiagnosticFix(markdown, {
        label: 'Replace',
        range: {
          start_byte: start,
          end_byte: end,
          start_line: 1,
          end_line: 1,
          start_column: 1,
          end_column: 1,
        },
        replacement: '文档',
      }),
    ).toBe('你好 文档');
  });
});
