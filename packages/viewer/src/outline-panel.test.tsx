// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MirrorProvider, useMirror } from './context';
import { OutlinePanel } from './components/OutlinePanel';
import type { MirrorJSON, Section } from './types';

vi.mock('./api', () => ({
  getServerInfo: vi.fn(async () => ({ mode: 'static' })),
  parseContent: vi.fn(async (content: string) => ({
    mirror: outlineMirror(),
    markdown: content,
  })),
  saveMarkdown: vi.fn(),
  parseFile: vi.fn(),
  watchFile: vi.fn(),
  stopWatch: vi.fn(),
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function section(
  patch: Partial<Section> & Pick<Section, 'id' | 'title'>,
): Section {
  return {
    fingerprint: patch.id,
    file: 'doc.md',
    level: 1,
    number: '',
    title_norm: patch.title.toLowerCase(),
    heading_range: {
      start_byte: 0,
      end_byte: 0,
      start_line: 1,
      end_line: 1,
      start_column: 1,
      end_column: 1,
    },
    content_range: {
      start_byte: 0,
      end_byte: 0,
      start_line: 1,
      end_line: 1,
      start_column: 1,
      end_column: 1,
    },
    content_hash: '',
    parent_id: '',
    child_ids: [],
    prev_id: '',
    next_id: '',
    status: 'active',
    ...patch,
  };
}

function outlineMirror(): MirrorJSON {
  return {
    document: { path: 'doc.md', title: 'Doc' },
    sections: [
      section({ id: 'doc', title: 'Doc', child_ids: ['one'] }),
      section({
        id: 'one',
        title: 'One',
        level: 2,
        parent_id: 'doc',
        child_ids: ['child'],
      }),
      section({
        id: 'child',
        title: 'Child',
        level: 3,
        parent_id: 'one',
      }),
    ],
    blocks: [],
    links: [],
    diagnostics: [],
  } as unknown as MirrorJSON;
}

function Harness() {
  const { loadMirror } = useMirror();
  return (
    <>
      <button
        type="button"
        onClick={() =>
          loadMirror(
            outlineMirror(),
            '# Doc\n\n## One\n\n### Child\n',
            'doc.md',
          )
        }
      >
        Load
      </button>
      <OutlinePanel />
    </>
  );
}

it('collapses nested outline headings and jumps on click', async () => {
  const jump = vi.fn();
  window.addEventListener('markx:jump-section', jump);
  render(
    <MirrorProvider>
      <Harness />
    </MirrorProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Load' }));
  expect(await screen.findByRole('button', { name: 'Child' })).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Collapse One' }));
  expect(screen.queryByRole('button', { name: 'Child' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Expand One' }));
  fireEvent.click(screen.getByRole('button', { name: 'Child' }));
  expect(jump).toHaveBeenCalled();
  window.removeEventListener('markx:jump-section', jump);
});
