const STORAGE_KEY = 'markx.settings';

export type ThemeSetting = 'system' | 'light' | 'dark';
export type DocumentFont = 'sans' | 'serif' | 'mono';
export type DocumentTextSize = 'small' | 'medium' | 'large';

export interface WorkspaceSettings {
  numberNewDocuments: boolean;
  openInEditMode: boolean;
  theme: ThemeSetting;
  documentFont: DocumentFont;
  documentTextSize: DocumentTextSize;
}

const THEMES: readonly ThemeSetting[] = ['system', 'light', 'dark'];
const FONTS: readonly DocumentFont[] = ['sans', 'serif', 'mono'];
const SIZES: readonly DocumentTextSize[] = ['small', 'medium', 'large'];

export const DOCUMENT_FONTS: Record<DocumentFont, string> = {
  sans: 'ui-sans-serif, system-ui, sans-serif',
  serif: 'ui-serif, Georgia, Cambria, "Times New Roman", Times, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
};

export const DOCUMENT_TEXT: Record<DocumentTextSize, { size: string; leading: string }> = {
  small: { size: '0.9375rem', leading: '1.65' },
  medium: { size: '1rem', leading: '1.75' },
  large: { size: '1.25rem', leading: '1.7' },
};

function choice<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

export function defaultWorkspaceSettings(): WorkspaceSettings {
  return {
    numberNewDocuments: false,
    openInEditMode: false,
    theme: 'system',
    documentFont: 'sans',
    documentTextSize: 'medium',
  };
}

export function normalizeWorkspaceSettings(parsed: Partial<WorkspaceSettings>): WorkspaceSettings {
  return {
    numberNewDocuments: parsed.numberNewDocuments === true,
    openInEditMode: parsed.openInEditMode === true,
    theme: choice(parsed.theme, THEMES, 'system'),
    documentFont: choice(parsed.documentFont, FONTS, 'sans'),
    documentTextSize: choice(parsed.documentTextSize, SIZES, 'medium'),
  };
}

export function readWorkspaceSettings(): WorkspaceSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<WorkspaceSettings>;
    return normalizeWorkspaceSettings(parsed);
  } catch {
    return defaultWorkspaceSettings();
  }
}

export function writeWorkspaceSettings(settings: WorkspaceSettings) {
  const next = normalizeWorkspaceSettings(settings);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The in-memory choice still applies when storage is full.
  }
  return next;
}

export function resolvedTheme(theme: ThemeSetting, systemDark: boolean): 'light' | 'dark' {
  if (theme === 'system') return systemDark ? 'dark' : 'light';
  return theme;
}

export function applyAppearance(settings: WorkspaceSettings, systemDark: boolean) {
  const root = document.documentElement;
  const mode = resolvedTheme(settings.theme, systemDark);
  const type = DOCUMENT_TEXT[settings.documentTextSize];
  root.classList.toggle('dark', mode === 'dark');
  root.dataset.theme = mode;
  root.dataset.documentFont = settings.documentFont;
  root.dataset.documentTextSize = settings.documentTextSize;
  root.style.colorScheme = mode;
  root.style.setProperty('--markx-font-family', DOCUMENT_FONTS[settings.documentFont]);
  root.style.setProperty('--markx-font-size', type.size);
  root.style.setProperty('--markx-line-height', type.leading);
}

export function systemPrefersDark() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

export function showSettings() {
  window.dispatchEvent(new Event('markx:show-settings'));
}
