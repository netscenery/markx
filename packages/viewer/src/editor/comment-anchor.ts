import { locateAnchor, type CommentAnchor } from './comments';

const BLOCKS = 'p,h1,h2,h3,h4,h5,h6,li,td,th,pre,blockquote';
const CONTEXT = 24;

interface Piece {
  node: Text;
  start: number;
}

interface FlatText {
  text: string;
  pieces: Piece[];
}

export function sectionIdAt(root: HTMLElement, node: Node) {
  const element = node instanceof Element ? node : node.parentElement;
  if (!element || !root.contains(element)) return null;
  const headings = [...root.querySelectorAll<HTMLElement>('[id^="section-"]')];
  let found: string | null = null;
  for (const heading of headings) {
    if (heading === element || heading.contains(element)) {
      found = heading.id.slice('section-'.length);
      continue;
    }
    const position = heading.compareDocumentPosition(element);
    if (position & Node.DOCUMENT_POSITION_FOLLOWING) {
      found = heading.id.slice('section-'.length);
      continue;
    }
    break;
  }
  return found;
}

export function anchorAround(root: HTMLElement, range: Range) {
  const sectionId = sectionIdAt(root, range.startContainer);
  if (!sectionId || !root.contains(range.endContainer)) return null;
  const bounds = sectionBounds(root, sectionId);
  if (!bounds || !bounds.intersectsNode(range.startContainer)) return null;
  const flat = flatten(bounds);
  const start = offsetInFlat(flat, range.startContainer, range.startOffset);
  const end = offsetInFlat(flat, range.endContainer, range.endOffset);
  if (start < 0 || end <= start) return null;
  const quote = flat.text.slice(start, end);
  if (!quote.trim()) return null;
  return {
    sectionId,
    quote,
    prefix: flat.text.slice(Math.max(0, start - CONTEXT), start),
    suffix: flat.text.slice(end, end + CONTEXT),
  };
}

export function rangeForAnchor(root: HTMLElement, sectionId: string, anchor: CommentAnchor) {
  const bounds = sectionBounds(root, sectionId);
  if (!bounds) return null;
  if (!anchor.quote) return headingRange(root, sectionId);
  const flat = flatten(bounds);
  const found = locateAnchor(flat.text, anchor);
  if (!found) return null;
  return rangeFromOffsets(flat.pieces, found.start, found.end);
}

function sectionBounds(root: HTMLElement, sectionId: string) {
  const heading = root.querySelector<HTMLElement>(`#section-${CSS.escape(sectionId)}`);
  if (!heading) return null;
  const range = root.ownerDocument.createRange();
  range.setStartBefore(heading);
  const headings = [...root.querySelectorAll<HTMLElement>('[id^="section-"]')];
  const next = headings[headings.indexOf(heading) + 1];
  if (next) range.setEndBefore(next);
  else range.setEnd(root, root.childNodes.length);
  return range;
}

function headingRange(root: HTMLElement, sectionId: string) {
  const heading = root.querySelector<HTMLElement>(`#section-${CSS.escape(sectionId)}`);
  if (!heading) return null;
  const range = root.ownerDocument.createRange();
  range.selectNodeContents(heading);
  return range;
}

function flatten(range: Range): FlatText {
  const root =
    range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? (range.commonAncestorContainer as Element)
      : range.commonAncestorContainer.parentElement;
  const pieces: Piece[] = [];
  if (!root) return { text: '', pieces };
  const walker = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let text = '';
  let lastBlock: Element | null = null;
  let current = walker.nextNode();
  while (current) {
    if (current.nodeType === Node.TEXT_NODE && range.intersectsNode(current)) {
      const node = current as Text;
      const block = node.parentElement?.closest(BLOCKS) ?? null;
      if (text && lastBlock && block !== lastBlock && !text.endsWith('\n')) text += '\n';
      lastBlock = block;
      pieces.push({ node, start: text.length });
      text += node.data;
    }
    current = walker.nextNode();
  }
  return { text, pieces };
}

function offsetInFlat(flat: FlatText, container: Node, offset: number) {
  if (container.nodeType === Node.TEXT_NODE) {
    const piece = flat.pieces.find((item) => item.node === container);
    return piece ? piece.start + offset : -1;
  }
  if (container.nodeType !== Node.ELEMENT_NODE) return -1;
  const element = container as Element;
  const child = element.childNodes[offset] ?? null;
  if (child) {
    const piece = flat.pieces.find((item) => child === item.node || child.contains(item.node));
    return piece ? piece.start : -1;
  }
  const inside = flat.pieces.filter((item) => element.contains(item.node));
  const last = inside[inside.length - 1];
  return last ? last.start + last.node.data.length : -1;
}

function rangeFromOffsets(pieces: Piece[], start: number, end: number) {
  const startPiece = [...pieces].reverse().find((piece) => piece.start <= start);
  const endPiece = [...pieces].reverse().find((piece) => piece.start < end);
  if (!startPiece || !endPiece) return null;
  const range = startPiece.node.ownerDocument.createRange();
  range.setStart(startPiece.node, start - startPiece.start);
  range.setEnd(endPiece.node, Math.min(end - endPiece.start, endPiece.node.data.length));
  return range;
}
