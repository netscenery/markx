import { useMirror } from '../context';
import type { Section } from '../types';

export function OutlinePanel() {
  const { mirror, activeSectionId, setActiveSectionId } = useMirror();
  if (!mirror) return null;

  const sectionMap = new Map(mirror.sections.map(s => [s.id, s]));
  const roots = mirror.sections.filter(s => !s.parent_id);

  function scrollToSection(id: string) {
    setActiveSectionId(id);
    const el = document.getElementById(`section-${id}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function renderTree(sections: Section[]) {
    return (
      <ul className="space-y-0.5">
        {sections.map(s => {
          const children = s.child_ids
            .map(id => sectionMap.get(id))
            .filter((c): c is Section => c !== undefined);
          const isActive = s.id === activeSectionId;

          return (
            <li key={s.id}>
              <button
                onClick={() => scrollToSection(s.id)}
                className={`w-full text-left px-2 py-1 rounded text-sm truncate transition-colors ${
                  isActive
                    ? 'bg-blue-100 text-blue-900 dark:bg-blue-900/30 dark:text-blue-200 font-medium'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
                style={{ paddingLeft: `${(s.level - 1) * 12 + 8}px` }}
                title={s.title}
              >
                <span className="text-zinc-400 dark:text-zinc-600 mr-1.5 text-xs font-mono">{s.number}</span>
                {s.title || '(untitled)'}
              </button>
              {children.length > 0 && renderTree(children)}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <nav className="p-3">
      <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 px-2">
        Outline
      </h2>
      {renderTree(roots)}
    </nav>
  );
}
