export interface DocumentParts {
  yaml: string | null;
  body: string;
}

const frontmatterPattern = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;

export function splitDocument(source: string): DocumentParts {
  const match = source.match(frontmatterPattern);
  if (!match) return { yaml: null, body: source };
  return { yaml: match[1], body: source.slice(match[0].length) };
}

export function documentBody(source: string): string {
  return splitDocument(source).body;
}

export function readHeadingNumbering(source: string): boolean {
  const { yaml } = splitDocument(source);
  if (yaml == null) return false;
  let inMarkx = false;
  for (const line of yaml.split(/\r?\n/)) {
    if (/^markx:\s*$/.test(line)) {
      inMarkx = true;
      continue;
    }
    if (inMarkx && line.trim() !== '' && !/^[ \t]/.test(line)) inMarkx = false;
    if (inMarkx && /^[ \t]+heading_numbering:\s*true\s*$/.test(line)) return true;
  }
  return false;
}

export function writeHeadingNumbering(source: string, enabled: boolean): string {
  const { yaml, body } = splitDocument(source);
  const next = updateMarkx(yaml, enabled);
  if (next == null) return body;
  return `---\n${next}\n---\n${body}`;
}

export function replaceDocumentBody(source: string, body: string): string {
  const { yaml } = splitDocument(source);
  if (yaml == null) return body;
  return `---\n${yaml}\n---\n${body}`;
}

function updateMarkx(yaml: string | null, enabled: boolean): string | null {
  const lines = yaml == null ? [] : yaml.split(/\r?\n/);
  const start = lines.findIndex((line) => /^markx:\s*$/.test(line));
  let end = start;
  if (start >= 0) {
    end = start + 1;
    while (
      end < lines.length &&
      (lines[end].trim() === '' || /^[ \t]/.test(lines[end]))
    )
      end++;
  }
  const kept = (start >= 0 ? lines.slice(start + 1, end) : []).filter(
    (line) => !/^[ \t]+heading_numbering\s*:/.test(line),
  );
  if (enabled) kept.push('  heading_numbering: true');
  const block = kept.some((line) => line.trim() !== '')
    ? ['markx:', ...kept]
    : [];
  const next =
    start >= 0
      ? [...lines.slice(0, start), ...block, ...lines.slice(end)]
      : enabled
        ? [...lines, ...(lines.length ? [''] : []), ...block]
        : lines;
  while (next.length > 0 && next[next.length - 1].trim() === '') next.pop();
  if (!next.some((line) => line.trim() !== '')) return null;
  return next.join('\n');
}
