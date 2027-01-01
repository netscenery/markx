// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  activeSectionFromSource,
  captureView,
  pickActiveSection,
  restoreView,
} from './scroll';

describe('active section tracking', () => {
  it('selects the last heading that has crossed the reading offset', () => {
    const headings = [
      { id: 'a', top: 0 },
      { id: 'b', top: 120 },
      { id: 'c', top: 400 },
    ];
    expect(pickActiveSection(headings, 0, 96)).toBe('a');
    expect(pickActiveSection(headings, 40, 96)).toBe('b');
    expect(pickActiveSection(headings, 320, 96)).toBe('c');
    expect(pickActiveSection([], 0)).toBeNull();
  });

  it('tracks the active source heading from scroll position', () => {
    const sections = [
      { id: 'a', heading_range: { start_line: 1 } },
      { id: 'b', heading_range: { start_line: 8 } },
      { id: 'c', heading_range: { start_line: 20 } },
    ];
    expect(activeSectionFromSource(sections, 0, 20)).toBe('a');
    expect(activeSectionFromSource(sections, 160, 20)).toBe('b');
    expect(activeSectionFromSource(sections, 400, 20)).toBe('c');
  });

  it('captures and restores the reading offset for a section', () => {
    const stage = document.createElement('div');
    const heading = document.createElement('h2');
    heading.id = 'section-intro';
    stage.append(heading);
    Object.defineProperty(stage, 'scrollTop', {
      writable: true,
      value: 240,
    });
    stage.getBoundingClientRect = () =>
      ({ top: 80, bottom: 680, left: 0, right: 0, width: 0, height: 600, x: 0, y: 80, toJSON() {} }) as DOMRect;
    heading.getBoundingClientRect = () =>
      ({ top: 140, bottom: 180, left: 0, right: 0, width: 0, height: 40, x: 0, y: 140, toJSON() {} }) as DOMRect;

    const anchor = captureView(stage, 'intro');
    expect(anchor).toEqual({ sectionId: 'intro', offset: 60, scrollTop: 240 });

    heading.getBoundingClientRect = () =>
      ({ top: 220, bottom: 260, left: 0, right: 0, width: 0, height: 40, x: 0, y: 220, toJSON() {} }) as DOMRect;
    restoreView(stage, anchor);
    expect(stage.scrollTop).toBe(320);
  });
});
