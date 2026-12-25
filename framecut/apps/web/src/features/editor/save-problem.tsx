import { Button } from '@/ui/button';
import { useEditor, useSession } from './session/session-context';

/** Aviso persistente cuando los cambios no se están guardando. */
export function SaveProblem() {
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
          <p className="grow basis-64">
            Este proyecto cambió o se eliminó en otra pestaña. Lo que edites aquí no se guardará.
          </p>
          <Button variant="secondary" onClick={() => window.location.reload()}>
            Cargar la versión guardada
          </Button>
        </>
      ) : (
        <>
          <p className="grow basis-64">
            Tus últimos cambios no se han podido guardar. Libera espacio y vuelve a intentarlo.
          </p>
          <Button variant="secondary" onClick={() => void session.saveNow()}>
            Reintentar
          </Button>
        </>
      )}
    </div>
  );
}
