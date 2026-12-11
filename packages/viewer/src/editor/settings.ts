const STORAGE_KEY = 'markx.settings';

export interface WorkspaceSettings {
  numberNewDocuments: boolean;
  openInEditMode: boolean;
}

export function readWorkspaceSettings(): WorkspaceSettings {
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}') as Partial<WorkspaceSettings>;
    return {
      numberNewDocuments: parsed.numberNewDocuments === true,
      openInEditMode: parsed.openInEditMode === true,
    };
  } catch {
    return { numberNewDocuments: false, openInEditMode: false };
  }
}

export function writeWorkspaceSettings(settings: WorkspaceSettings) {
  const next = {
    numberNewDocuments: settings.numberNewDocuments === true,
    openInEditMode: settings.openInEditMode === true,
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The in-memory choice still applies when storage is full.
  }
  return next;
}

export function showSettings() {
  window.dispatchEvent(new Event('markx:show-settings'));
}
