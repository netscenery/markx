import type { JSONContent } from '@tiptap/core';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkStringify from 'remark-stringify';
import remarkGfm from 'remark-gfm';
import type { Root } from 'mdast';

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkStringify, {
    bullet: '-',
    fences: true,
    emphasis: '*',
    strong: '*',
    listItemIndent: 'one',
  });

// Structural subset shared by mdast nodes; unknown nodes retain their source range.
export interface MarkdownNode {
  type: string;
  children?: MarkdownNode[];
  value?: string;
  depth?: number;
  ordered?: boolean;
  start?: number | null;
  checked?: boolean | null;
  lang?: string | null;
  meta?: string | null;
  url?: string;
  title?: string | null;
  alt?: string | null;
  align?: (string | null)[];
  position?: { start: { offset?: number }; end: { offset?: number } };
}

function importNode(node: MarkdownNode): JSONContent {
  const children = () => (node.children ?? []).map(importNode);
  switch (node.type) {
    case 'paragraph':
      return { type: 'paragraph', content: children() };
    case 'heading':
      return {
        type: 'heading',
        attrs: { level: node.depth },
        content: children(),
      };
    case 'text':
      return { type: 'text', text: node.value };
    case 'break':
      return { type: 'hardBreak' };
    case 'thematicBreak':
      return { type: 'horizontalRule' };
    case 'strong':
    case 'emphasis':
    case 'delete': {
      const type = { strong: 'bold', emphasis: 'italic', delete: 'strike' }[
        node.type
      ]!;
      return {
        type: '_inline',
        content: children()
          .flatMap(flattenInline)
          .map((n) => ({ ...n, marks: [...(n.marks ?? []), { type }] })),
      };
    }
    case 'inlineCode':
      return { type: 'text', text: node.value, marks: [{ type: 'code' }] };
    case 'link':
      return {
        type: '_inline',
        content: children()
          .flatMap(flattenInline)
          .map((n) => ({
            ...n,
            marks: [
              ...(n.marks ?? []),
              { type: 'link', attrs: { href: node.url, title: node.title } },
            ],
          })),
      };
    case 'image':
      return {
        type: 'image',
        attrs: { src: node.url, alt: node.alt, title: node.title },
      };
    case 'blockquote':
      return { type: 'blockquote', content: children() };
    case 'code':
      if (node.meta) throw new Error('Preserve code metadata');
      return {
        type: 'codeBlock',
        attrs: { language: node.lang },
        content: node.value ? [{ type: 'text', text: node.value }] : [],
      };
    case 'list': {
      const items = node.children ?? [];
      const task = items.some((n) => typeof n.checked === 'boolean');
      if (
        task &&
        (node.ordered || items.some((n) => typeof n.checked !== 'boolean'))
      )
        throw new Error('Preserve mixed task lists');
      return {
        type: task ? 'taskList' : node.ordered ? 'orderedList' : 'bulletList',
        attrs: node.ordered ? { start: node.start ?? 1 } : undefined,
        content: items.map((n) => ({
          type: task ? 'taskItem' : 'listItem',
          attrs: task ? { checked: n.checked } : undefined,
          content: (n.children ?? []).map(importNode),
        })),
      };
    }
    case 'table':
      return {
        type: 'table',
        content: (node.children ?? []).map((row, index) => ({
          type: 'tableRow',
          content: (row.children ?? []).map((cell, column) => ({
            type: index === 0 ? 'tableHeader' : 'tableCell',
            attrs: { textAlign: node.align?.[column] ?? null },
            content: [
              {
                type: 'paragraph',
                content: (cell.children ?? []).map(importNode),
              },
            ],
          })),
        })),
      };
    default:
      throw new Error(`Preserve ${node.type}`);
  }
}

function flattenInline(node: JSONContent): JSONContent[] {
  return node.type === '_inline'
    ? (node.content ?? []).flatMap(flattenInline)
    : [node];
}

function normalize(node: JSONContent): JSONContent {
  return {
    ...node,
    ...(node.content
      ? {
          content: node.content
            .flatMap(flattenInline)
            .filter((n) => n.type !== 'text' || n.text)
            .map(normalize),
        }
      : {}),
  };
}

export function parseMarkdown(source: string): JSONContent {
  const tree = processor.parse(source);
  const content = tree.children.map((node) => {
    try {
      return normalize(importNode(node as MarkdownNode));
    } catch {
      return {
        type: 'rawMarkdown',
        attrs: {
          source: source.slice(
            node.position?.start.offset,
            node.position?.end.offset,
          ),
        },
      };
    }
  });
  return {
    type: 'doc',
    content: content.length ? content : [{ type: 'paragraph' }],
  };
}

function exportNode(node: JSONContent): MarkdownNode {
  const children = () => (node.content ?? []).map(exportNode);
  switch (node.type) {
    case 'paragraph':
      return { type: 'paragraph', children: children() };
    case 'heading':
      return {
        type: 'heading',
        depth: node.attrs?.level,
        children: children(),
      };
    case 'text': {
      let result: MarkdownNode = { type: 'text', value: node.text ?? '' };
      for (const mark of node.marks ?? []) {
        if (mark.type === 'code')
          result = { type: 'inlineCode', value: node.text ?? '' };
        else if (mark.type === 'link')
          result = {
            type: 'link',
            url: mark.attrs?.href,
            title: mark.attrs?.title,
            children: [result],
          };
        else {
          const type = { bold: 'strong', italic: 'emphasis', strike: 'delete' }[
            mark.type
          ];
          if (!type) throw new Error(`Unsupported mark: ${mark.type}`);
          result = { type, children: [result] };
        }
      }
      return result;
    }
    case 'image':
      return {
        type: 'image',
        url: node.attrs?.src,
        alt: node.attrs?.alt,
        title: node.attrs?.title,
      };
    case 'hardBreak':
      return { type: 'break' };
    case 'horizontalRule':
      return { type: 'thematicBreak' };
    case 'blockquote':
      return { type: 'blockquote', children: children() };
    case 'codeBlock':
      return {
        type: 'code',
        lang: node.attrs?.language,
        value: (node.content ?? []).map((n) => n.text ?? '').join(''),
      };
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
      return {
        type: 'list',
        ordered: node.type === 'orderedList',
        start: node.attrs?.start ?? 1,
        children: children(),
      };
    case 'listItem':
    case 'taskItem':
      return {
        type: 'listItem',
        checked: node.type === 'taskItem' ? node.attrs?.checked : null,
        children: children(),
      };
    case 'table':
      return {
        type: 'table',
        align: (node.content?.[0]?.content ?? []).map(
          (n) => n.attrs?.textAlign ?? null,
        ),
        children: children(),
      };
    case 'tableRow':
      return { type: 'tableRow', children: children() };
    case 'tableHeader':
    case 'tableCell':
      return {
        type: 'tableCell',
        children: (node.content ?? [])
          .flatMap((n) => n.content ?? [])
          .map(exportNode),
      };
    case 'rawMarkdown':
      return { type: 'html', value: node.attrs?.source ?? '' };
    default:
      throw new Error(`Unsupported editor node: ${node.type}`);
  }
}

export function serializeMarkdown(doc: JSONContent): string {
  const tree = { type: 'root', children: (doc.content ?? []).map(exportNode) };
  return processor.stringify(tree as unknown as Root);
}

export function markdownTree(source: string): MarkdownNode {
  return processor.parse(source) as unknown as MarkdownNode;
}

export function slugify(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function retargetLinks(
  source: string,
  fromHref: string,
  toHref: string,
): string {
  if (fromHref === toHref) return source;
  return rewriteLinks(source, (node) =>
    node.url === fromHref ? { ...node, url: toHref } : null,
  );
}

export function rewriteSectionLinks(
  source: string,
  targets: Map<
    string,
    { href: string; title: string; previousTitle: string; aliases?: string[] }
  >,
): string {
  return rewriteLinks(source, (node) => {
    const target = targets.get(node.url ?? '');
    if (!target) return null;
    const label = node.children?.[0];
    const automatic =
      node.children?.length === 1 &&
      label?.type === 'text' &&
      (label.value === target.previousTitle ||
        target.aliases?.includes(label.value ?? ''));
    return {
      ...node,
      url: target.href,
      children: automatic
        ? [{ type: 'text', value: target.title }]
        : node.children,
    };
  });
}

function rewriteLinks(
  source: string,
  update: (node: MarkdownNode) => MarkdownNode | null,
): string {
  const tree = processor.parse(source);
  const edits: { start: number; end: number; value: string }[] = [];
  function visit(node: MarkdownNode) {
    const updated = node.type === 'link' ? update(node) : null;
    if (
      updated &&
      node.position?.start.offset !== undefined &&
      node.position.end.offset !== undefined
    ) {
      const value = processor
        .stringify({
          type: 'root',
          children: [{ type: 'paragraph', children: [updated] }],
        } as unknown as Root)
        .trimEnd();
      edits.push({
        start: node.position.start.offset,
        end: node.position.end.offset,
        value,
      });
      return;
    }
    node.children?.forEach(visit);
  }
  visit(tree as MarkdownNode);
  for (const edit of edits.reverse())
    source = source.slice(0, edit.start) + edit.value + source.slice(edit.end);
  return source;
}
