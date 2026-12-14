import { documentBody } from './document';
import { markdownTree, slugify, type MarkdownNode } from './markdown';
import { materializeHeadingNumbers } from './numbering';

export interface HtmlExportOptions {
  title: string;
  numbered: boolean;
  fontFamily: string;
  fontSize: string;
  lineHeight: string;
  dark: boolean;
}

const blocks = new Set([
  'paragraph',
  'heading',
  'blockquote',
  'code',
  'list',
  'table',
  'thematicBreak',
]);

export function renderDocumentHtml(markdown: string, options: HtmlExportOptions): string {
  const prepared = options.numbered ? materializeHeadingNumbers(markdown) : markdown;
  const tree = markdownTree(documentBody(prepared));
  const title = escapeHtml(options.title.trim() || 'Untitled');
  const color = options.dark ? '#f4f4f5' : '#18181b';
  const background = options.dark ? '#09090b' : '#ffffff';
  const muted = options.dark ? '#27272a' : '#f4f4f5';
  const rule = options.dark ? '#3f3f46' : '#d4d4d8';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
body { margin: 2rem auto; max-width: 42rem; padding: 0 1.25rem; font-family: ${cssValue(options.fontFamily)}; font-size: ${cssValue(options.fontSize)}; line-height: ${cssValue(options.lineHeight)}; color: ${color}; background: ${background}; }
pre, code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
pre { white-space: pre-wrap; padding: 0.75rem 1rem; background: ${muted}; }
table { border-collapse: collapse; width: 100%; }
td, th { border: 1px solid ${rule}; padding: 0.4rem 0.6rem; vertical-align: top; }
img { max-width: 100%; }
blockquote { margin-left: 0; padding-left: 1rem; border-left: 3px solid ${rule}; }
@media print { body { color: #18181b; background: #fff; } pre { background: #f4f4f5; } }
</style>
</head>
<body>
${renderFlow(tree.children ?? [])}
</body>
</html>
`;
}

function renderFlow(nodes: MarkdownNode[]): string {
  return nodes.map((node) => (blocks.has(node.type) ? renderBlock(node) : renderInline(node))).join('');
}

function renderBlock(node: MarkdownNode): string {
  switch (node.type) {
    case 'paragraph':
      return `<p>${renderFlow(node.children ?? [])}</p>`;
    case 'heading': {
      const depth = Math.min(6, Math.max(1, node.depth ?? 1));
      const text = plainText(node);
      const id = slugify(text);
      return `<h${depth}${id ? ` id="${escapeHtml(id)}"` : ''}>${renderFlow(node.children ?? [])}</h${depth}>`;
    }
    case 'blockquote':
      return `<blockquote>${renderFlow(node.children ?? [])}</blockquote>`;
    case 'code': {
      const lang = node.lang && /^[\w-]+$/.test(node.lang) ? ` class="language-${node.lang}"` : '';
      return `<pre><code${lang}>${escapeHtml(node.value ?? '')}</code></pre>`;
    }
    case 'list':
      return renderList(node);
    case 'table':
      return renderTable(node);
    case 'thematicBreak':
      return '<hr>';
    default:
      return renderFlow(node.children ?? []);
  }
}

function renderList(node: MarkdownNode): string {
  const items = node.children ?? [];
  const task = items.some((item) => typeof item.checked === 'boolean');
  const tag = node.ordered ? 'ol' : 'ul';
  const start = node.ordered && node.start && node.start !== 1 ? ` start="${node.start}"` : '';
  return `<${tag}${start}>${items.map((item) => renderListItem(item, task)).join('')}</${tag}>`;
}

function renderListItem(node: MarkdownNode, task: boolean): string {
  const box =
    task && typeof node.checked === 'boolean'
      ? `<input type="checkbox" disabled${node.checked ? ' checked' : ''}> `
      : '';
  return `<li>${box}${renderFlow(node.children ?? [])}</li>`;
}

function renderTable(node: MarkdownNode): string {
  const rows = node.children ?? [];
  return `<table>${rows
    .map((row, index) => {
      const cell = index === 0 ? 'th' : 'td';
      const cells = (row.children ?? [])
        .map((entry, column) => {
          const align = node.align?.[column];
          const style =
            align === 'left' || align === 'center' || align === 'right'
              ? ` style="text-align: ${align}"`
              : '';
          return `<${cell}${style}>${renderFlow(entry.children ?? [])}</${cell}>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('')}</table>`;
}

function renderInline(node: MarkdownNode): string {
  switch (node.type) {
    case 'text':
      return escapeHtml(node.value ?? '');
    case 'strong':
      return `<strong>${renderFlow(node.children ?? [])}</strong>`;
    case 'emphasis':
      return `<em>${renderFlow(node.children ?? [])}</em>`;
    case 'delete':
      return `<del>${renderFlow(node.children ?? [])}</del>`;
    case 'inlineCode':
      return `<code>${escapeHtml(node.value ?? '')}</code>`;
    case 'break':
      return '<br>';
    case 'html':
      return escapeHtml(node.value ?? '');
    case 'link': {
      const href = safeUrl(node.url);
      const title = node.title ? ` title="${escapeHtml(node.title)}"` : '';
      return `<a href="${escapeHtml(href)}"${title}>${renderFlow(node.children ?? [])}</a>`;
    }
    case 'image': {
      const title = node.title ? ` title="${escapeHtml(node.title)}"` : '';
      return `<img src="${escapeHtml(safeUrl(node.url))}" alt="${escapeHtml(node.alt ?? '')}"${title}>`;
    }
    default:
      if (node.value) return escapeHtml(node.value);
      return renderFlow(node.children ?? []);
  }
}

function plainText(node: MarkdownNode): string {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value ?? '';
  return (node.children ?? []).map(plainText).join('');
}

function safeUrl(url: string | undefined): string {
  const value = (url ?? '').trim();
  if (
    value.startsWith('#') ||
    value.startsWith('/') ||
    value.startsWith('./') ||
    value.startsWith('../')
  )
    return value;
  if (/^(https?:|mailto:)/i.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:/i.test(value)) return '';
  return value;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function cssValue(value: string): string {
  return value.replace(/[<>]/g, '');
}
