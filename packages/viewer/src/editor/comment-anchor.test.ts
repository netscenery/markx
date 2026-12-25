// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { anchorAround, rangeForAnchor, sectionIdAt } from './comment-anchor';

function editor(html: string) {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
}

describe('comment anchors', () => {
  it('attributes a paragraph to the heading above it', () => {
    const root = editor('<h2 id="section-a">Title</h2><p>Body text</p><h2 id="section-b">Next</h2>');
    const paragraph = root.querySelector('p')!;
    expect(sectionIdAt(root, paragraph)).toBe('a');
    expect(sectionIdAt(root, root.querySelector('#section-b')!)).toBe('b');
  });

  it('records the selected words and finds them again', () => {
    const root = editor('<h2 id="section-a">Title</h2><p>See the body here.</p>');
    const text = root.querySelector('p')!.firstChild!;
    const range = document.createRange();
    range.setStart(text, 8);
    range.setEnd(text, 12);
    const anchor = anchorAround(root, range);
    expect(anchor).toMatchObject({ sectionId: 'a', quote: 'body' });
    const found = rangeForAnchor(root, 'a', anchor!);
    expect(found?.toString()).toBe('body');
  });

  it('returns no range when the marked words are gone', () => {
    const root = editor('<h2 id="section-a">Title</h2><p>Other text.</p>');
    expect(rangeForAnchor(root, 'a', { quote: 'body', prefix: 'the ', suffix: '' })).toBeNull();
  });

  it('points a section comment at the heading', () => {
    const root = editor('<h2 id="section-a">Title</h2><p>Body</p>');
    expect(rangeForAnchor(root, 'a', { quote: '', prefix: '', suffix: '' })?.toString()).toBe('Title');
  });
});
