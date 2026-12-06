import { recentFileLabel } from './recent';

const STORAGE_KEY = 'markx.recovery';
const MAX_SNAPSHOTS = 10;
const MAX_CHARS = 500_000;

export interface RecoverySnapshot {
  key: string;
  path: string | null;
  markdown: string;
  savedAt: number;
}

export function recoveryKey(path: string | null | undefined) {
  return path ? path : 'untitled';
}

export function recoveryFileLabel(path: string | null, paths: (string | null)[]) {
  if (!path) return 'Untitled';
  return recentFileLabel(
    path,
    paths.filter((item): item is string => !!item),
  );
}

export function readAllRecovery(): RecoverySnapshot[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSnapshot).slice(0, MAX_SNAPSHOTS);
  } catch {
    return [];
  }
}

export function readRecovery(key: string) {
  return readAllRecovery().find((item) => item.key === key) ?? null;
}

export function writeRecovery(snapshot: RecoverySnapshot) {
  if (!isSnapshot(snapshot) || snapshot.markdown.length > MAX_CHARS) return;
  const next = [
    snapshot,
    ...readAllRecovery().filter((item) => item.key !== snapshot.key),
  ].slice(0, MAX_SNAPSHOTS);
  store(next);
}

export function clearRecovery(key: string) {
  store(readAllRecovery().filter((item) => item.key !== key));
}

function store(items: RecoverySnapshot[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Keep the open document usable when local storage is full.
  }
}

function isSnapshot(value: unknown): value is RecoverySnapshot {
  if (!value || typeof value !== 'object') return false;
  const snapshot = value as RecoverySnapshot;
  return (
    typeof snapshot.key === 'string' &&
    (typeof snapshot.path === 'string' || snapshot.path === null) &&
    typeof snapshot.markdown === 'string' &&
    typeof snapshot.savedAt === 'number'
  );
}
