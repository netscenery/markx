import { writeHeadingNumbering, splitDocument } from './document';
import {
  markdownTree,
  rewriteSectionLinks,
  slugify,
  type MarkdownNode,
} from './markdown';

const generatedNumber = /^(\d{1,2}(?:\.\d{1,2})*)\.?(?:\s+([\s\S]*))?$/;

export function stripGeneratedNumber(title: string): string {
  let current = title.trim();
  while (true) {
    const match = current.match(generatedNumber);
    if (!match) return current;
    current = (match[2] ?? '').trim();
  }
}

export function materializeHeadingNumbers(source: string): string {
  const cleanSettings = writeHeadingNumbering(source, false);
  const { yaml, body } = splitDocument(cleanSettings);
  const numbered = materializeBody(body);
  if (yaml == null) return numbered;
  return `---\n${yaml}\n---\n${numbered}`;
}

export function rankLinkTargets<T extends { title: string }>(
  href: string,
  sections: T[],
): T[] {
  const anchor = href.replace(/^#/, '').toLowerCase();
  return [...sections].sort(
    (a, b) =>
      anchorScore(b.title, anchor) - anchorScore(a.title, anchor) ||
      a.title.localeCompare(b.title),
  );
}

function anchorScore(title: string, anchor: string) {
  const slug = slugify(title);
  if (anchor && slug === anchor) return 3;
  if (anchor && (slug.includes(anchor) || anchor.includes(slug))) return 2;
  return 0;
}

function materializeBody(body: string): string {
  const headings = headingEdits(body);
  let next = body;
  for (const heading of [...headings].reverse()) {
    if (heading.replacement == null) continue;
    next =
      next.slice(0, heading.start) +
      heading.replacement +
      next.slice(heading.end);
  }
  const targets = new Map<
    string,
    { href: string; title: string; previousTitle: string; aliases?: string[] }
  >();
  for (const heading of headings) {
    if (heading.replacement == null || heading.oldSlug === heading.newSlug)
      continue;
    const value = {
      href: `#${heading.newSlug}`,
      title: heading.newTitle,
      previousTitle: heading.oldTitle,
      aliases: heading.clean === heading.oldTitle ? undefined : [heading.clean],
    };
    targets.set(`#${heading.oldSlug}`, value);
    if (heading.cleanSlug !== heading.oldSlug)
      targets.set(`#${heading.cleanSlug}`, {
        ...value,
        previousTitle: heading.clean,
        aliases: [heading.oldTitle],
      });
  }
  return targets.size ? rewriteSectionLinks(next, targets) : next;
}

function headingEdits(body: string) {
  const nodes = (markdownTree(body).children ?? []).filter(
    (node) => node.type === 'heading',
  );
  const prepared = nodes.map((node) => {
    const oldTitle = plainText(node).trim();
    const clean = stripGeneratedNumber(oldTitle);
    return { node, oldTitle, clean, depth: node.depth ?? 1 };
  });
  const numbers = assignNumbers(prepared.map((heading) => heading.depth));
  return prepared.map((heading, index) => {
    const number = numbers[index];
    const newTitle = heading.clean ? `${number} ${heading.clean}` : number;
    const start = heading.node.position?.start.offset;
    const end = heading.node.position?.end.offset;
    return {
      oldTitle: heading.oldTitle,
      clean: heading.clean,
      newTitle,
      oldSlug: slugify(heading.oldTitle),
      cleanSlug: slugify(heading.clean),
      newSlug: slugify(newTitle),
      start: start ?? 0,
      end: end ?? 0,
      replacement:
        start == null || end == null
          ? null
          : rewriteAtx(body.slice(start, end), heading.depth, newTitle),
    };
  });
}

function assignNumbers(depths: number[]) {
  const numbers: string[] = [];
  const stack: { depth: number; number: string }[] = [];
  const counters = new Map<string, number>();
  for (const depth of depths) {
    while (stack.length > 0 && stack[stack.length - 1].depth >= depth)
      stack.pop();
    const parent = stack.at(-1)?.number ?? '';
    const count = (counters.get(parent) ?? 0) + 1;
    counters.set(parent, count);
    const number = parent ? `${parent}.${count}` : String(count);
    numbers.push(number);
    stack.push({ depth, number });
  }
  return numbers;
}

function plainText(node: MarkdownNode): string {
  if (node.type === 'text' || node.type === 'inlineCode') return node.value ?? '';
  return (node.children ?? []).map(plainText).join('');
}

function rewriteAtx(raw: string, depth: number, title: string) {
  const newline = raw.indexOf('\n');
  const line = newline === -1 ? raw : raw.slice(0, newline);
  const rest = newline === -1 ? '' : raw.slice(newline);
  const marker = line.match(/^(#{1,6})([ \t]+)/);
  if (!marker || marker[1].length !== depth) return null;
  const closing = line.match(/[ \t]+#+\s*$/);
  return `${marker[1]} ${title}${closing?.[0] ?? ''}${rest}`;
}
