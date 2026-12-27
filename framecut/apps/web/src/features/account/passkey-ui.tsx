'use client';

import { useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { ScanFace, X } from 'lucide-react';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { iconButtonClass } from '@/ui/icon-button';
import { LogoMark } from '@/ui/logo';
import { signOut } from './actions';
import { useCloudFeatures } from './cloud-features';
import { FormError, SubmitButton } from './form-parts';
import {
  forgetDevice,
  registerPasskey,
  signInWithPasskey,
  useLocked,
  usePasskeyOnDevice,
  usePasskeySupport,
} from './passkey';
import type { PasskeyResult } from './passkey';
import { refreshSession, useAccountSession } from './session-store';

const nothing = () => () => undefined;

/** «Face ID» en un iPhone. En lo demás puede ser la cara, la huella o el PIN. */
function useMethodName(): string {
  const { key } = useMessages().account;
  const apple = useSyncExternalStore(
    nothing,
    () => navigator.userAgent.includes('iPhone'),
    () => true,
  );
  return apple ? 'Face ID' : key.generic;
}

function useAttempt(run: () => Promise<PasskeyResult>, onDone: () => void) {
  const [state, setState] = useState<PasskeyResult & { busy?: boolean }>({});
  const attempt = async () => {
    setState({ busy: true });
    const result = await run();
    setState(result);
    if (!result.error && !result.cancelled) onDone();
  };
  return { ...state, attempt: () => void attempt() };
}

const large = 'h-14 w-full gap-3 text-base pointer-coarse:h-14';

export function PasskeySignIn({ destination }: { destination: string }) {
  const t = useMessages();
  const router = useRouter();
  const method = useMethodName();
  const known = usePasskeyOnDevice();
  const { busy, error, attempt } = useAttempt(signInWithPasskey, () => {
    void refreshSession();
    router.replace(destination);
    router.refresh();
  });
  if (!usePasskeySupport()) return null;
  return (
    <div className="flex flex-col gap-3">
      <Button
        variant={known ? 'primary' : 'secondary'}
        className={large}
        disabled={busy}
        onClick={attempt}
      >
        <ScanFace className="size-6" aria-hidden="true" /> {t.account.key.signIn(method)}
      </Button>
      <FormError code={error} />
    </div>
  );
}

/** Al abrir la aplicación en un dispositivo con llave, antes de enseñar nada. */
export function OpeningLock({ children }: { children: ReactNode }) {
  const { accounts } = useCloudFeatures();
  const path = usePathname();
  const locked = useLocked();
  const entering = /^\/(entrar|registro|recuperar|inicio|planes)/.test(path);
  return accounts && locked && !entering ? <Lock /> : children;
}

function Lock() {
  const t = useMessages();
  const router = useRouter();
  const method = useMethodName();
  const { busy, error, attempt } = useAttempt(signInWithPasskey, () => {
    void refreshSession();
    router.refresh();
  });
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col px-6 pt-10 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="flex grow flex-col items-center justify-center gap-8 text-center">
        <LogoMark className="size-24" />
        <h1 className="text-2xl font-bold font-wide">{t.account.key.lockTitle}</h1>
      </div>
      <div className="flex flex-col gap-3">
        <FormError code={error} />
        <Button className={large} disabled={busy} onClick={attempt}>
          <ScanFace className="size-6" aria-hidden="true" /> {t.account.key.signIn(method)}
        </Button>
        <form action={signOut} onSubmit={forgetDevice}>
          <SubmitButton variant="secondary" className={large}>
            {t.account.key.withPassword}
          </SubmitButton>
        </form>
      </div>
    </main>
  );
}

const DISMISSED = 'framecut-llave-no';

/** Se ofrece una vez, después de haber entrado. Luego queda en la cuenta. */
export function PasskeyOffer() {
  const t = useMessages();
  const method = useMethodName();
  const session = useAccountSession();
  const support = usePasskeySupport();
  const known = usePasskeyOnDevice();
  const [closed, setClosed] = useState(false);
  const dismissed = useSyncExternalStore(
    nothing,
    () => {
      try {
        return localStorage.getItem(DISMISSED) !== null;
      } catch {
        return true;
      }
    },
    () => true,
  );
  const { busy, error, attempt } = useAttempt(registerPasskey, () => setClosed(true));
  if (session.status !== 'signed-in' || !session.passkeys) return null;
  if (!support || known || dismissed || closed) return null;
  return (
    <aside className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-box bg-panel py-2 pr-2 pl-4">
      <ScanFace className="size-6 shrink-0 text-edge" aria-hidden="true" />
      <p className="min-w-0 grow basis-0 text-base font-medium text-balance">
        {t.account.key.offer(method)}
      </p>
      <Button disabled={busy} onClick={attempt}>
        {t.account.key.enable}
      </Button>
      <button
        type="button"
        aria-label={t.close}
        className={iconButtonClass}
        onClick={() => {
          setClosed(true);
          try {
            localStorage.setItem(DISMISSED, '1');
          } catch {
            // Volverá a salir la próxima vez.
          }
        }}
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <FormError code={error} />
    </aside>
  );
}

export function AddPasskey() {
  const t = useMessages();
  const router = useRouter();
  const method = useMethodName();
  const { busy, error, attempt } = useAttempt(registerPasskey, () => router.refresh());
  if (!usePasskeySupport()) return <p className="text-muted">{t.account.key.unsupported}</p>;
  return (
    <>
      <Button variant="secondary" className="self-start" disabled={busy} onClick={attempt}>
        <ScanFace className="size-5" aria-hidden="true" /> {t.account.key.enableNamed(method)}
      </Button>
      <FormError code={error} />
    </>
  );
}
