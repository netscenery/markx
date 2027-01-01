import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useMirror } from '../context';
import {
  expandAncestors,
  outlineTree,
  toggleCollapsed,
  type OutlineNode,
} from '../editor/outline';
import { requestSectionJump } from '../editor/scroll';
import type { SectionChange } from '../editor/changes';

export function OutlinePanel() {
  const {
    mirror,
    documentSession,
    activeSectionId,
    setActiveSectionId,
    showHeadingNumbers,
    sectionChanges,
  } = useMirror();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

  useEffect(() => {
    setCollapsed(new Set());
  }, [documentSession]);

  useEffect(() => {
    if (!mirror || !activeSectionId) return;
    setCollapsed((current) => {
      const next = expandAncestors(current, mirror.sections, activeSectionId);
      return next.size === current.size ? current : next;
    });
  }, [activeSectionId, mirror]);

  const changeById = useMemo(() => {
    const map = new Map<string, SectionChange>();
    for (const change of sectionChanges) map.set(change.id, change);
    return map;
  }, [sectionChanges]);

  if (!mirror) return null;

  const tree = outlineTree(mirror.sections);
  const docTitle = tree.length === 1 ? tree[0] : null;
  const topLevel = docTitle ? docTitle.children : tree;

  function jump(id: string) {
    setActiveSectionId(id);
    requestSectionJump(id);
  }

  function toggle(id: string) {
    setCollapsed((current) => toggleCollapsed(current, id));
  }

  return (
    <nav aria-label="Outline" className="markx-outline p-3">
      <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 px-2">
        Outline
      </h2>
      {docTitle && (
        <OutlineRow
          node={docTitle}
          depth={0}
          activeSectionId={activeSectionId}
          collapsed={collapsed}
          change={changeById.get(docTitle.section.id)}
          showHeadingNumbers={showHeadingNumbers}
          onJump={jump}
          onToggle={toggle}
          titleClass="font-medium"
        />
      )}
      <OutlineList
        nodes={topLevel}
        depth={docTitle ? 1 : 0}
        activeSectionId={activeSectionId}
        collapsed={collapsed}
        changeById={changeById}
        showHeadingNumbers={showHeadingNumbers}
        onJump={jump}
        onToggle={toggle}
      />
    </nav>
  );
}

function OutlineList({
  nodes,
  depth,
  activeSectionId,
  collapsed,
  changeById,
  showHeadingNumbers,
  onJump,
  onToggle,
}: {
  nodes: OutlineNode[];
  depth: number;
  activeSectionId: string | null;
  collapsed: ReadonlySet<string>;
  changeById: Map<string, SectionChange>;
  showHeadingNumbers: boolean;
  onJump: (id: string) => void;
  onToggle: (id: string) => void;
}) {
  if (nodes.length === 0) return null;
  return (
    <ul className="space-y-0.5">
      {nodes.map((node) => (
        <li key={node.section.id}>
          <OutlineRow
            node={node}
            depth={depth}
            activeSectionId={activeSectionId}
            collapsed={collapsed}
            change={changeById.get(node.section.id)}
            showHeadingNumbers={showHeadingNumbers}
            onJump={onJump}
            onToggle={onToggle}
          />
          {!collapsed.has(node.section.id) && (
            <OutlineList
              nodes={node.children}
              depth={depth + 1}
              activeSectionId={activeSectionId}
              collapsed={collapsed}
              changeById={changeById}
              showHeadingNumbers={showHeadingNumbers}
              onJump={onJump}
              onToggle={onToggle}
            />
          )}
        </li>
      ))}
    </ul>
  );
}

function OutlineRow({
  node,
  depth,
  activeSectionId,
  collapsed,
  change,
  showHeadingNumbers,
  onJump,
  onToggle,
  titleClass = '',
}: {
  node: OutlineNode;
  depth: number;
  activeSectionId: string | null;
  collapsed: ReadonlySet<string>;
  change?: SectionChange;
  showHeadingNumbers: boolean;
  onJump: (id: string) => void;
  onToggle: (id: string) => void;
  titleClass?: string;
}) {
  const section = node.section;
  const isActive = section.id === activeSectionId;
  const hasChildren = node.children.length > 0;
  const isCollapsed = collapsed.has(section.id);
  const label = `${showHeadingNumbers && section.number ? `${section.number} ` : ''}${section.title || '(untitled)'}`;

  return (
    <div
      className={`markx-outline-row${isActive ? ' is-active' : ''}${change ? ` is-${change.status}` : ''}`}
      style={{ paddingLeft: `${depth * 12}px` }}
    >
      {hasChildren ? (
        <button
          type="button"
          className="markx-outline-toggle"
          aria-label={isCollapsed ? `Expand ${section.title || 'untitled'}` : `Collapse ${section.title || 'untitled'}`}
          aria-expanded={!isCollapsed}
          onClick={() => onToggle(section.id)}
        >
          {isCollapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
        </button>
      ) : (
        <span className="markx-outline-toggle-spacer" aria-hidden="true" />
      )}
      <button
        type="button"
        onClick={() => onJump(section.id)}
        className={`markx-outline-link ${titleClass}`}
        title={section.title}
        aria-current={isActive ? 'true' : undefined}
      >
        {label}
      </button>
      {change && (
        <span className={`markx-outline-change is-${change.status}`}>
          {change.status === 'added' ? '+' : change.status === 'removed' ? '−' : '•'}
        </span>
      )}
    </div>
  );
}
