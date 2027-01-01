export interface HeadingPosition {
  id: string;
  top: number;
}

export interface ViewAnchor {
  sectionId: string | null;
  offset: number;
  scrollTop: number;
}

export const SECTION_SCROLL_OFFSET = 140;

export function sectionDomId(sectionId: string) {
  return `section-${sectionId}`;
}

export function pickActiveSection(
  headings: HeadingPosition[],
  viewportTop: number,
  offset = SECTION_SCROLL_OFFSET,
): string | null {
  if (headings.length === 0) return null;
  const threshold = viewportTop + offset;
  let active = headings[0].id;
  for (const heading of headings) {
    if (heading.top <= threshold) active = heading.id;
    else break;
  }
  return active;
}

export function headingPositions(
  root: ParentNode,
  originTop = 0,
): HeadingPosition[] {
  return [...root.querySelectorAll<HTMLElement>('[id^="section-"]')].map(
    (element) => ({
      id: element.id.slice('section-'.length),
      top: element.getBoundingClientRect().top - originTop,
    }),
  );
}

export function activeSectionFromRoot(
  root: ParentNode,
  viewportTop: number,
  originTop = 0,
  offset = SECTION_SCROLL_OFFSET,
): string | null {
  return pickActiveSection(
    headingPositions(root, originTop),
    viewportTop,
    offset,
  );
}

export function captureView(
  stage: HTMLElement,
  sectionId: string | null,
): ViewAnchor {
  const heading = sectionId
    ? stage.querySelector<HTMLElement>(`#${CSS.escape(sectionDomId(sectionId))}`)
    : null;
  const offset = heading
    ? heading.getBoundingClientRect().top - stage.getBoundingClientRect().top
    : 0;
  return {
    sectionId,
    offset,
    scrollTop: stage.scrollTop,
  };
}

export function restoreView(stage: HTMLElement, anchor: ViewAnchor) {
  if (anchor.sectionId) {
    const heading = stage.querySelector<HTMLElement>(
      `#${CSS.escape(sectionDomId(anchor.sectionId))}`,
    );
    if (heading) {
      const delta =
        heading.getBoundingClientRect().top -
        stage.getBoundingClientRect().top -
        anchor.offset;
      stage.scrollTop += delta;
      return;
    }
  }
  stage.scrollTop = anchor.scrollTop;
}

export function jumpToSection(sectionId: string) {
  const heading = document.getElementById(sectionDomId(sectionId));
  heading?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return Boolean(heading);
}

export function requestSectionJump(sectionId: string) {
  window.dispatchEvent(
    new CustomEvent('markx:jump-section', { detail: sectionId }),
  );
}

export function sourceLineForSection(
  markdown: string,
  startLine: number,
): number {
  const lines = markdown.split('\n');
  return Math.max(1, Math.min(startLine, lines.length));
}

export function scrollSourceToLine(
  field: HTMLTextAreaElement,
  line: number,
  lineHeight = 20,
) {
  field.scrollTop = Math.max(0, (line - 3) * lineHeight);
  const lines = field.value.split('\n');
  let offset = 0;
  for (let index = 0; index < line - 1 && index < lines.length; index++) {
    offset += lines[index].length + 1;
  }
  field.setSelectionRange(offset, offset);
}

export function activeSectionFromSource(
  sections: { id: string; heading_range: { start_line: number } }[],
  scrollTop: number,
  lineHeight = 20,
): string | null {
  if (sections.length === 0) return null;
  const line = Math.max(1, Math.floor(scrollTop / lineHeight) + 1);
  let active = sections[0].id;
  for (const section of sections) {
    if (section.heading_range.start_line <= line) active = section.id;
    else break;
  }
  return active;
}
