import { useMirror } from '../context';
import { recoveryFileLabel, type RecoverySnapshot } from '../editor/recovery';

export function RecoveryChoices({ items }: { items: RecoverySnapshot[] }) {
  const { restoreRecovery, discardRecovery } = useMirror();
  if (items.length === 0) return null;
  const paths = items.map((item) => item.path);
  return (
    <div className="flex flex-col gap-2">
      {items.map((item) => {
        const label = recoveryFileLabel(item.path, paths);
        return (
          <div key={item.key} className="flex flex-wrap items-center gap-2 text-sm">
            <button
              type="button"
              className="rounded border border-zinc-300 px-2 py-1"
              onClick={() => {
                void restoreRecovery(item.key);
              }}
            >
              Restore unsaved changes to {label}
            </button>
            <button
              type="button"
              className="rounded border border-zinc-300 px-2 py-1"
              onClick={() => discardRecovery(item.key)}
            >
              Discard unsaved changes to {label}
            </button>
          </div>
        );
      })}
    </div>
  );
}
