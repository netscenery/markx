import { useMirror } from '../context';

export function ReloadBanner() {
  const {
    externalReload,
    acceptExternalReload,
    keepLocalEdits,
    reloadFromDisk,
  } = useMirror();

  if (externalReload.status === 'pending') {
    return (
      <div className="markx-reload-banner" role="status">
        <p>
          This file changed on disk. Your unsaved edits are still here.
        </p>
        <div className="markx-reload-actions">
          <button type="button" onClick={() => void acceptExternalReload()}>
            Reload from disk
          </button>
          <button type="button" onClick={keepLocalEdits}>
            Keep my edits
          </button>
        </div>
      </div>
    );
  }

  if (externalReload.status === 'missing') {
    return (
      <div className="markx-reload-banner is-missing" role="status">
        <p>This file is no longer on disk. The open document was left unchanged.</p>
        <div className="markx-reload-actions">
          <button type="button" onClick={() => void reloadFromDisk()}>
            Try again
          </button>
          <button type="button" onClick={keepLocalEdits}>
            Dismiss
          </button>
        </div>
      </div>
    );
  }

  if (externalReload.status === 'applied') {
    return (
      <div className="markx-reload-banner is-applied" role="status">
        <p>Reloaded the latest version from disk.</p>
        <div className="markx-reload-actions">
          <button type="button" onClick={keepLocalEdits}>
            Dismiss
          </button>
        </div>
      </div>
    );
  }

  return null;
}
