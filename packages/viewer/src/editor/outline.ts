import type { Section } from '../types';

export interface OutlineNode {
  section: Section;
  children: OutlineNode[];
}

export function outlineTree(sections: Section[]): OutlineNode[] {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const nodes = new Map<string, OutlineNode>(
    sections.map((section) => [section.id, { section, children: [] }]),
  );
  const roots: OutlineNode[] = [];
  for (const section of sections) {
    const node = nodes.get(section.id)!;
    const parent = section.parent_id ? nodes.get(section.parent_id) : undefined;
    if (parent && byId.has(section.parent_id)) parent.children.push(node);
    else roots.push(node);
  }
  return roots;
}

export function ancestorIds(sections: Section[], id: string): string[] {
  const byId = new Map(sections.map((section) => [section.id, section]));
  const ancestors: string[] = [];
  let current = byId.get(id);
  const seen = new Set<string>();
  while (current?.parent_id && !seen.has(current.parent_id)) {
    seen.add(current.parent_id);
    ancestors.push(current.parent_id);
    current = byId.get(current.parent_id);
  }
  return ancestors;
}

export function visibleOutlineIds(
  sections: Section[],
  collapsed: ReadonlySet<string>,
): string[] {
  const visible: string[] = [];
  const walk = (nodes: OutlineNode[], hidden: boolean) => {
    for (const node of nodes) {
      if (hidden) continue;
      visible.push(node.section.id);
      walk(node.children, collapsed.has(node.section.id));
    }
  };
  walk(outlineTree(sections), false);
  return visible;
}

export function toggleCollapsed(
  collapsed: ReadonlySet<string>,
  id: string,
): Set<string> {
  const next = new Set(collapsed);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function expandAncestors(
  collapsed: ReadonlySet<string>,
  sections: Section[],
  id: string,
): Set<string> {
  const next = new Set(collapsed);
  for (const ancestor of ancestorIds(sections, id)) next.delete(ancestor);
  return next;
}

export function hasOutlineChildren(sections: Section[], id: string): boolean {
  return sections.some((section) => section.parent_id === id);
}
