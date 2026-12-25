import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { useEditor, useSession } from './session/session-context';

/** Aviso persistente cuando los cambios no se están guardando. */
export function SaveProblem() {
  const t = useMessages();
  const session = useSession();
  const status = useEditor((state) => state.saveStatus);
  if (status !== 'error' && status !== 'conflict') return null;
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-danger-fill px-4 py-2 font-medium"
    >
      {status === 'conflict' ? (
        <>
          <p className="grow basis-64">{t.editor.conflict}</p>
          <Button variant="secondary" onClick={() => window.location.reload()}>
            {t.editor.loadSaved}
          </Button>
        </>
      ) : (
        <>
          <p className="grow basis-64">{t.editor.saveFailed}</p>
          <Button variant="secondary" onClick={() => void session.saveNow()}>
            {t.retry}
          </Button>
        </>
      )}
    </div>
  );
}
