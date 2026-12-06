const STORAGE_KEY = 'markx.recent-files';
const LIMIT = 10;

export function readRecentFiles(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isReusablePath).slice(0, LIMIT);
  } catch {
    return [];
  }
}

export function rememberRecentFile(path: string): string[] | null {
  if (!isReusablePath(path)) return null;
  const next = [path, ...readRecentFiles().filter((item) => item !== path)].slice(0, LIMIT);
  writeRecentFiles(next);
  return next;
}

export function forgetRecentFile(path: string): string[] {
  const next = readRecentFiles().filter((item) => item !== path);
  writeRecentFiles(next);
  return next;
}

export function recentFileLabel(path: string, all: string[]): string {
  const base = fileName(path);
  const duplicate = all.filter((item) => fileName(item) === base).length > 1;
  if (!duplicate) return base;
  const parts = path.split(/[/\\]/).filter(Boolean);
  return parts.slice(-2).join('/');
}

export function samePaths(left: string[], right: string[]) {
  return left.length === right.length && left.every((item, index) => item === right[index]);
}

export function publishRecentFiles(paths: string[]) {
  const setRecent = window.go?.main?.App?.SetRecentFiles;
  if (!setRecent) return;
  void setRecent(paths);
}

function writeRecentFiles(paths: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(paths));
  } catch {
    // The in-memory list still updates when storage is unavailable.
  }
}

function isReusablePath(path: unknown): path is string {
  return typeof path === 'string' && (path.includes('/') || path.includes('\\'));
}

function fileName(path: string) {
  return path.split(/[/\\]/).filter(Boolean).pop() ?? path;
}
