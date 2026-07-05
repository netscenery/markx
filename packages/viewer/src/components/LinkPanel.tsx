import { useMirror } from '../context';

export function LinkPanel() {
  const { mirror } = useMirror();
  if (!mirror) return null;

  const sectionTitleById = new Map(mirror.sections.map(s => [s.id, s.title]));

  return (
    <div className="p-3">
      <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 px-2">
        Links
        <span className="ml-2 text-zinc-400 dark:text-zinc-500 font-normal normal-case">{mirror.links.length}</span>
      </h2>
      {mirror.links.length === 0 ? (
        <p className="text-sm text-zinc-400 dark:text-zinc-500 px-2">No links found</p>
      ) : (
        <ul className="space-y-1.5">
          {mirror.links.map(link => {
            const targetLabel = describeTarget(link, sectionTitleById);
            const broken = link.href.startsWith('#') && !link.target;
            return (
              <li
                key={link.id}
                className={`px-2 py-1.5 rounded text-sm ${
                  broken
                    ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30'
                    : 'text-zinc-600 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800/60'
                }`}
              >
                <div className="font-medium truncate" title={link.text || link.href}>
                  {link.text || link.href}
                </div>
                <div className="font-mono text-xs opacity-70 truncate" title={link.href}>
                  {link.href}
                </div>
                <div className="text-xs opacity-70 truncate" title={targetLabel}>
                  {targetLabel}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function describeTarget(
  link: { target: { kind: string; section_id?: string; path?: string } | null },
  sectionTitleById: Map<string, string>
) {
  if (!link.target) return 'Broken target';
  if (link.target.kind === 'section' && link.target.section_id) {
    return `Section: ${sectionTitleById.get(link.target.section_id) ?? link.target.section_id}`;
  }
  if (link.target.path) return `${link.target.kind}: ${link.target.path}`;
  return link.target.kind;
}
