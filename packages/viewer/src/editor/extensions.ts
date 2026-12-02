import { Extension, Node } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Image from '@tiptap/extension-image';
import CodeBlock from '@tiptap/extension-code-block';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { CodeBlockView } from './CodeBlockView';
import { redo, undo } from '@tiptap/pm/history';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Section } from '../types';

export const structureKey = new PluginKey<{
  sections: Section[];
  numbered: boolean;
}>('markxStructure');

type FindState = {
  matches: { from: number; to: number }[];
  current: number;
};

export const findKey = new PluginKey<FindState>('markxFind');

const FindHighlight = Extension.create({
  name: 'findHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: findKey,
        state: {
          init: (): FindState => ({ matches: [], current: 0 }),
          apply(tr, previous): FindState {
            const meta = tr.getMeta(findKey);
            if (meta) return meta;
            if (!tr.docChanged) return previous;
            return {
              current: previous.current,
              matches: previous.matches.map((match) => ({
                from: tr.mapping.map(match.from, 1),
                to: tr.mapping.map(match.to, -1),
              })),
            };
          },
        },
        props: {
          decorations(state) {
            const data = findKey.getState(state);
            if (!data?.matches.length) return DecorationSet.empty;
            const marks = data.matches.flatMap((match, index) => {
              if (
                match.from < 0 ||
                match.to > state.doc.content.size ||
                match.from >= match.to
              )
                return [];
              const start = state.doc.resolve(match.from);
              const end = state.doc.resolve(match.to);
              if (!start.parent.inlineContent || start.start() !== end.start())
                return [];
              return [
                Decoration.inline(match.from, match.to, {
                  class:
                    index === data.current
                      ? 'markx-find-current'
                      : 'markx-find-match',
                }),
              ];
            });
            return DecorationSet.create(state.doc, marks);
          },
        },
      }),
    ];
  },
});

const Structure = Extension.create({
  name: 'markxStructure',
  addGlobalAttributes: () => [
    {
      types: ['heading'],
      attributes: { sectionId: { default: null, rendered: false } },
    },
  ],
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: structureKey,
        state: {
          init: () => ({ sections: [], numbered: false }),
          apply: (tr, previous) => tr.getMeta(structureKey) ?? previous,
        },
        props: {
          decorations(state) {
            const data = structureKey.getState(state)!;
            const decorations: Decoration[] = [];
            let index = 0;
            state.doc.forEach((node, pos) => {
              if (node.type.name !== 'heading') return;
              const candidate = data.sections[index++];
              const section =
                data.sections.find((s) => s.id === node.attrs.sectionId) ??
                (candidate?.title === node.textContent &&
                candidate.level === node.attrs.level
                  ? candidate
                  : undefined);
              if (!section) return;
              decorations.push(
                Decoration.node(pos, pos + node.nodeSize, {
                  id: `section-${section.id}`,
                  'data-number': data.numbered ? section.number : '',
                }),
              );
            });
            return DecorationSet.create(state.doc, decorations);
          },
        },
      }),
    ];
  },
});

const RawMarkdown = Node.create({
  name: 'rawMarkdown',
  group: 'block',
  atom: true,
  addAttributes: () => ({ source: { default: '' } }),
  parseHTML: () => [
    {
      tag: 'pre[data-raw-markdown]',
      getAttrs: (el) => ({ source: el.textContent ?? '' }),
    },
  ],
  renderHTML: ({ node }) => [
    'pre',
    {
      'data-raw-markdown': '',
      title: 'Preserved Markdown: edit in Source mode',
      class: 'markx-raw',
    },
    ['code', {}, node.attrs.source],
  ],
});

const TableAlignment = Extension.create({
  name: 'tableAlignment',
  addGlobalAttributes: () => [
    {
      types: ['tableCell', 'tableHeader'],
      attributes: {
        textAlign: {
          default: null,
          parseHTML: (el) => el.style.textAlign || null,
          renderHTML: (attrs) =>
            attrs.textAlign ? { style: `text-align: ${attrs.textAlign}` } : {},
        },
      },
    },
  ],
});

const HeadingEnter = Extension.create({
  name: 'headingEnter',
  priority: 1100,
  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state, view } = this.editor;
        const { $from, empty } = state.selection;
        if (
          !empty ||
          $from.parent.type.name !== 'heading' ||
          $from.parentOffset !== 0 ||
          !$from.parent.content.size
        )
          return false;
        const pos = $from.before();
        const tr = state.tr.insert(
          pos,
          $from.parent.type.create({ level: $from.parent.attrs.level }),
        );
        view.dispatch(
          tr
            .setSelection(TextSelection.create(tr.doc, pos + 1))
            .scrollIntoView(),
        );
        return true;
      },
    };
  },
});

const SystemHistory = Extension.create({
  name: 'systemHistory',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          handleDOMEvents: {
            beforeinput(view, event) {
              if (
                !(event instanceof InputEvent) ||
                (event.inputType !== 'historyUndo' &&
                  event.inputType !== 'historyRedo')
              )
                return false;
              event.preventDefault();
              const apply = event.inputType === 'historyUndo' ? undo : redo;
              apply(view.state, view.dispatch);
              return true;
            },
          },
        },
      }),
    ];
  },
});

export function editorExtensions() {
  return [
    StarterKit.configure({
      underline: false,
      codeBlock: false,
      link: { openOnClick: false },
      trailingNode: false,
    }),
    CodeBlock.extend({
      addNodeView: () => ReactNodeViewRenderer(CodeBlockView),
    }),
    TableKit,
    TableAlignment,
    TaskList,
    TaskItem.configure({ nested: true }),
    Image.configure({ inline: true }),
    RawMarkdown,
    Structure,
    HeadingEnter,
    SystemHistory,
    FindHighlight,
  ];
}
