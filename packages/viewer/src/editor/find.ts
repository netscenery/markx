import type { Editor } from '@tiptap/core';
import type { Node as ProseNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { findKey } from './extensions';

export interface TextMatch {
  start: number;
  end: number;
}

export interface DocMatch {
  from: number;
  to: number;
}

export function findMatches(
  text: string,
  query: string,
  matchCase: boolean,
): TextMatch[] {
  if (!query) return [];
  const haystack = matchCase ? text : text.toLowerCase();
  const needle = matchCase ? query : query.toLowerCase();
  const matches: TextMatch[] = [];
  let from = 0;
  while (from <= haystack.length - needle.length) {
    const index = haystack.indexOf(needle, from);
    if (index < 0) break;
    matches.push({ start: index, end: index + needle.length });
    from = index + needle.length;
  }
  return matches;
}

export function replaceMatch(
  text: string,
  match: TextMatch,
  replacement: string,
): string {
  return text.slice(0, match.start) + replacement + text.slice(match.end);
}

export function replaceAllMatches(
  text: string,
  query: string,
  replacement: string,
  matchCase: boolean,
): { text: string; count: number } {
  const matches = findMatches(text, query, matchCase);
  let next = text;
  for (const match of [...matches].reverse())
    next = replaceMatch(next, match, replacement);
  return { text: next, count: matches.length };
}

export function findInDocument(
  doc: ProseNode,
  query: string,
  matchCase: boolean,
): DocMatch[] {
  const indexed = indexDocument(doc);
  return findMatches(indexed.text, query, matchCase).flatMap((match) => {
    const located = contiguous(indexed.map, match.start, match.end);
    return located ? [located] : [];
  });
}

export function applyFind(
  editor: Editor,
  query: string,
  matchCase: boolean,
  index: number,
  reveal: boolean,
) {
  if (editor.isDestroyed) return { count: 0, current: 0 };
  const matches = query ? findInDocument(editor.state.doc, query, matchCase) : [];
  const current = matches.length ? wrapIndex(index, matches.length) : 0;
  const tr = editor.state.tr
    .setMeta(findKey, { matches, current })
    .setMeta('preventUpdate', true)
    .setMeta('addToHistory', false);
  const match = matches[current];
  if (reveal && match)
    tr.setSelection(
      TextSelection.create(editor.state.doc, match.from, match.to),
    ).scrollIntoView();
  editor.view.dispatch(tr);
  return { count: matches.length, current };
}

export function replaceCurrentFind(
  editor: Editor,
  query: string,
  replacement: string,
  matchCase: boolean,
  index: number,
) {
  const matches = findInDocument(editor.state.doc, query, matchCase);
  const match = matches[wrapIndex(index, matches.length)];
  if (!match) return 0;
  editor.view.dispatch(
    editor.state.tr.insertText(replacement, match.from, match.to),
  );
  return 1;
}

export function replaceAllFind(
  editor: Editor,
  query: string,
  replacement: string,
  matchCase: boolean,
) {
  const matches = findInDocument(editor.state.doc, query, matchCase);
  if (!matches.length) return 0;
  let tr = editor.state.tr;
  for (const match of [...matches].reverse())
    tr = tr.insertText(replacement, match.from, match.to);
  editor.view.dispatch(tr);
  return matches.length;
}

function indexDocument(doc: ProseNode) {
  const indexed = { text: '', map: [] as number[] };
  collect(doc, 0, indexed, true);
  return indexed;
}

function collect(
  node: ProseNode,
  pos: number,
  indexed: { text: string; map: number[] },
  isDoc: boolean,
) {
  if (node.isText && node.text) {
    for (let i = 0; i < node.text.length; i++) {
      indexed.text += node.text[i];
      indexed.map.push(pos + i);
    }
    return;
  }
  const origin = isDoc ? pos : pos + 1;
  node.forEach((child, offset) => {
    if (
      child.isBlock &&
      indexed.text.length > 0 &&
      !indexed.text.endsWith('\n')
    ) {
      indexed.text += '\n';
      indexed.map.push(-1);
    }
    collect(child, origin + offset, indexed, false);
  });
}

function contiguous(map: number[], start: number, end: number) {
  const from = map[start];
  if (from == null || from < 0) return null;
  for (let i = start; i < end; i++) {
    if (map[i] !== from + (i - start)) return null;
  }
  return { from, to: from + (end - start) };
}

export function wrapIndex(index: number, length: number) {
  if (!length) return 0;
  return ((index % length) + length) % length;
}
