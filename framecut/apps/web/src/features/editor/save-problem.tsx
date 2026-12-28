import { useState } from 'react';
import type { ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { MAX_NAME_LENGTH } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { useEditor, useSession } from './session/session-context';

/** Avisos persistentes: los cambios no se están guardando, o pueden dejar de guardarse. */
export function SaveProblem() {
  const t = useMessages();
  const session = useSession();
  const status = useEditor((state) => state.saveStatus);
  const openElsewhere = useEditor((state) => state.openElsewhere);
  if (status === 'conflict') return <Conflict />;
  if (status === 'error') {
    return (
      <Banner text={t.editor.saveFailed}>
        <Button variant="secondary" onClick={() => void session.saveNow()}>
          {t.retry}
        </Button>
      </Banner>
    );
  }
  if (openElsewhere) {
    return (
      <Banner mild text={t.editor.openElsewhere}>
        <Button variant="secondary" onClick={session.dismissOpenElsewhere}>
          {t.editor.understood}
        </Button>
      </Banner>
    );
  }
  return null;
}

/** Otra pestaña ha guardado algo distinto. Lo de aquí se puede conservar aparte. */
function Conflict() {
  const t = useMessages();
  const router = useRouter();
  const session = useSession();
  const [failed, setFailed] = useState(false);
  const saveAsCopy = async () => {
    const { name } = session.store.getState().edit.document;
    const suffix = t.projects.copySuffix;
    try {
      const id = await session.saveAsCopy(name.slice(0, MAX_NAME_LENGTH - suffix.length) + suffix);
      router.push(`/editor/${id}`);
    } catch (error) {
      console.error(error);
      setFailed(true);
    }
  };
  return (
    <Banner text={failed ? t.editor.copyFailed : t.editor.conflict}>
      <Button variant="secondary" onClick={() => void saveAsCopy()}>
        {t.editor.saveAsCopy}
      </Button>
      <Button variant="secondary" onClick={() => window.location.reload()}>
        {t.editor.loadSaved}
      </Button>
    </Banner>
  );
}

interface BannerProps {
  text: string;
  /** Un aviso, no un fallo. */
  mild?: boolean;
  children: ReactNode;
}

function Banner({ text, mild = false, children }: BannerProps) {
  return (
    <div
      role={mild ? 'status' : 'alert'}
      className={cx(
        'flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 font-medium',
        mild ? 'bg-raised' : 'bg-danger-fill',
      )}
    >
      <p className="grow basis-64">{text}</p>
      {children}
    </div>
  );
}
