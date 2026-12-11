import { describe, expect, it } from 'vitest';
import { filterCommands, type PaletteCommand } from './palette';

const commands: PaletteCommand[] = [
  { id: 'source', title: 'Show source Markdown', group: 'View', keywords: 'source markdown' },
  { id: 'second', title: 'Go to Second', group: 'Go', keywords: 'section' },
  { id: 'find', title: 'Find', group: 'Edit' },
];

describe('command palette filtering', () => {
  it('returns every command for an empty query', () => {
    expect(filterCommands(commands, '  ').map((command) => command.id)).toEqual([
      'source',
      'second',
      'find',
    ]);
  });

  it('keeps commands that contain every word', () => {
    expect(filterCommands(commands, 'source').map((command) => command.id)).toEqual(['source']);
    expect(filterCommands(commands, 'go second').map((command) => command.id)).toEqual(['second']);
    expect(filterCommands(commands, 'export pdf')).toEqual([]);
  });
});
