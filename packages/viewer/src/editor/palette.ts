export interface PaletteCommand {
  id: string;
  title: string;
  group: string;
  keywords?: string;
}

export function filterCommands<T extends PaletteCommand>(commands: T[], query: string): T[] {
  const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return commands;
  return commands.filter((command) => {
    const haystack = `${command.title} ${command.group} ${command.keywords ?? ''}`.toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
}

export function runWorkspaceCommand(name: string) {
  window.dispatchEvent(new CustomEvent('markx:command', { detail: name }));
}
