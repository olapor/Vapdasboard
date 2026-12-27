import { SocialError } from '@/features/automation/social-client';
import { useMessages } from '@/i18n';
import { Button, ButtonLink } from '@/ui/button';

export const errorCode = (error: unknown) =>
  error instanceof SocialError ? error.code : 'unavailable';

/** Lleva fuera de la aplicación: tiene que ser un enlace normal. */
export function ConnectLink({ label }: { label: string }) {
  return (
    // eslint-disable-next-line @next/next/no-html-link-for-pages
    <a
      href="/api/redes/conectar/youtube?desde=canal"
      className="inline-flex h-9 items-center rounded-ctl bg-raised px-3.5 font-semibold hover:bg-hover pointer-coarse:h-11"
    >
      {label}
    </a>
  );
}

interface ProblemProps {
  code: string;
  /** Lo que se estaba haciendo. */
  doing: 'overview' | 'update' | 'comments' | 'reply';
  onRetry?: () => void;
}

/** Qué ha pasado y cómo salir de ahí. */
export function Problem({ code, doing, onRetry }: ProblemProps) {
  const t = useMessages();
  const c = t.channel;
  const { errors } = t.automation.channels;
  const own: Record<string, string> = {
    social_rejected: c.rejected[doing],
    social_limit: c.limit,
    not_found: c.gone,
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <p role="alert" className="text-danger">
        {own[code] ?? errors[code] ?? errors['unavailable']}
      </p>
      <div className="flex flex-wrap gap-2 empty:hidden">
        {code === 'social_reconnect' && <ConnectLink label={c.reconnectAction} />}
        {code === 'not_authenticated' && (
          <ButtonLink href="/entrar?seguir=/canal" variant="secondary" prefetch={false}>
            {c.signInAction}
          </ButtonLink>
        )}
        {onRetry && (
          <Button variant="secondary" onClick={onRetry}>
            {c.retry}
          </Button>
        )}
      </div>
    </div>
  );
}
