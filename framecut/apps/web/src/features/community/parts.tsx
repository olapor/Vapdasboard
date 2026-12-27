import type { ReactNode, Ref } from 'react';
import { useMessages } from '@/i18n';
import { NICHE_IDS } from '@/features/automation/ideas';
import type { NicheId } from '@/features/automation/ideas';
import { Button, ButtonLink } from '@/ui/button';
import { Field } from '@/ui/field';
import { Progress } from '@/ui/progress';
import { imageUrl } from './community-client';
import type { Option, Poll, Votes } from './types';

export function Loading() {
  return <p className="text-base text-muted">{useMessages().community.loading}</p>;
}

export function ErrorText({ code }: { code: string | undefined }) {
  const { errors } = useMessages().community;
  if (code === undefined) return null;
  return (
    <p role="alert" className="text-danger">
      {errors[code] ?? errors['unavailable']}
    </p>
  );
}

/** No se ha podido cargar. Con la sesión caducada, repetirlo no serviría de nada. */
export function LoadFailed({ code, onRetry }: { code: string; onRetry: () => void }) {
  const t = useMessages();
  return (
    <div className="flex flex-col items-start gap-3">
      <ErrorText code={code} />
      {code === 'not_authenticated' ? (
        <SignIn />
      ) : (
        <Button variant="secondary" onClick={onRetry}>
          {t.retry}
        </Button>
      )}
    </div>
  );
}

export function SignIn() {
  return (
    <ButtonLink href="/entrar?seguir=/comunidad" prefetch={false}>
      {useMessages().community.signInAction}
    </ButtonLink>
  );
}

export function Empty({
  title,
  titleRef,
  children,
  action,
}: {
  title: string;
  /** Para llevar ahí el foco. */
  titleRef?: Ref<HTMLHeadingElement>;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-box bg-panel p-6 sm:p-10">
      <h2 ref={titleRef} tabIndex={-1} className="font-wide text-lg font-semibold outline-none">
        {title}
      </h2>
      <p className="max-w-prose text-base text-muted">{children}</p>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function Rules() {
  const c = useMessages().community;
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex list-disc flex-col gap-1 pl-5 text-base">
        {c.rules.map((rule) => (
          <li key={rule}>{rule}</li>
        ))}
      </ul>
      <p className="text-muted">{c.rulesNote}</p>
    </div>
  );
}

interface NicheSelectProps {
  value: NicheId | undefined;
  onChange: (niche: NicheId | undefined) => void;
  /** Texto de la opción vacía. */
  none: string;
  /** Hay que elegir uno. */
  required?: boolean;
}

export function NicheSelect({ value, onChange, none, required = false }: NicheSelectProps) {
  const t = useMessages();
  return (
    <Field label={t.community.niche}>
      {(id) => (
        <select
          id={id}
          className="field"
          required={required}
          value={value ?? ''}
          onChange={(event) => onChange(NICHE_IDS.find((niche) => niche === event.target.value))}
        >
          <option value="" disabled={required}>
            {none}
          </option>
          {NICHE_IDS.map((niche) => (
            <option key={niche} value={niche}>
              {t.automation.niches[niche].name}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}

/** Nombre de un nicho que puede venir de otra versión. */
export function useNicheName() {
  const { niches } = useMessages().automation;
  return (niche: string) =>
    Object.hasOwn(niches, niche) ? niches[niche as NicheId].name : undefined;
}

/** Lo que se compara: el título, escrito por una persona y siempre como texto, o la miniatura. */
export function OptionContent({ poll, option }: { poll: Poll; option: Option }) {
  const c = useMessages().community;
  const title = option === 'a' ? poll.optionA : poll.optionB;
  return (
    <>
      <span className="text-muted">{c.option[option]}</span>
      {poll.kind === 'titles' ? (
        <span className="min-w-0 text-base font-semibold wrap-anywhere sm:text-lg">{title}</span>
      ) : (
        // La sirve esta misma web ya reducida, y solo a quien ha entrado: el optimizador no puede pedirla.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={imageUrl(poll.id, option)}
          alt=""
          draggable={false}
          className="max-h-96 w-full rounded-ctl bg-well object-contain"
        />
      )}
    </>
  );
}

export const percentages = ({ a, b }: Votes): Votes => {
  const first = a + b === 0 ? 0 : Math.round((100 * a) / (a + b));
  return { a: first, b: a + b === 0 ? 0 : 100 - first };
};

export const optionCard =
  'flex min-h-32 min-w-0 flex-col items-start gap-2 rounded-box bg-raised p-3 text-left sm:p-4';

export function OptionResult({
  poll,
  option,
  percent,
  mine = false,
}: {
  poll: Poll;
  option: Option;
  percent: number;
  mine?: boolean;
}) {
  const c = useMessages().community;
  const text = `${percent} %`;
  return (
    <div className={`${optionCard} ${mine ? 'outline-2 outline-edge' : ''}`}>
      <OptionContent poll={poll} option={option} />
      <div className="mt-auto flex w-full flex-col gap-1.5">
        <span className="font-wide text-2xl font-semibold tabular-nums">{text}</span>
        <Progress label={c.option[option]} value={percent / 100} text={text} />
      </div>
    </div>
  );
}
