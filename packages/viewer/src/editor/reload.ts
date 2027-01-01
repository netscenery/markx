export type ReloadDecision = 'ignore' | 'apply' | 'prompt' | 'missing';

export interface ReloadInput {
  dirty: boolean;
  incoming: string | null;
  saved: string | null;
  draft: string;
  missing?: boolean;
}

export interface ExternalReloadState {
  status: 'idle' | 'applied' | 'pending' | 'missing';
  path: string | null;
  incoming: string | null;
}

export function decideReload(input: ReloadInput): ReloadDecision {
  if (input.missing || input.incoming === null) return 'missing';
  if (input.incoming === input.draft || input.incoming === input.saved) {
    return 'ignore';
  }
  if (input.dirty) return 'prompt';
  return 'apply';
}

export function idleReloadState(): ExternalReloadState {
  return { status: 'idle', path: null, incoming: null };
}

export function pendingReloadState(
  path: string,
  incoming: string,
): ExternalReloadState {
  return { status: 'pending', path, incoming };
}

export function appliedReloadState(path: string): ExternalReloadState {
  return { status: appliedStatus(), path, incoming: null };
}

export function missingReloadState(path: string): ExternalReloadState {
  return { status: 'missing', path, incoming: null };
}

function appliedStatus(): 'applied' {
  return 'applied';
}

export function shouldWatchPath(path: string | null, mode: string) {
  return mode === 'desktop' && Boolean(path);
}
