'use client';

import { useMessages } from '@/i18n';
import { LanguageSelect } from '@/i18n/language-select';
import { ButtonLink } from '@/ui/button';
import { JointLogo } from './brand';
import { RecipePreview } from './recipe-preview';

/** Lo primero que se ve sin haber entrado. */
export function Welcome({ destination }: { destination: string }) {
  const t = useMessages();
  const { welcome, previewWords } = t.automation;
  const query = `?seguir=${encodeURIComponent(destination)}`;
  const button = 'h-14 w-full rounded-full text-base pointer-coarse:h-14';
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-8 px-6 py-10 text-center">
      <JointLogo />
      <div className="w-full max-w-60">
        <RecipePreview preset="clips" words={previewWords} />
      </div>
      <div>
        <h1 className="text-3xl font-bold text-balance font-wide">{welcome.title}</h1>
        <p className="mt-3 text-base text-balance text-muted">{welcome.body}</p>
      </div>
      <div className="flex w-full flex-col gap-3">
        <ButtonLink href={`/registro${query}`} prefetch={false} className={button}>
          {t.account.signUp}
        </ButtonLink>
        <ButtonLink
          href={`/entrar${query}`}
          prefetch={false}
          variant="secondary"
          className={button}
        >
          {welcome.signIn}
        </ButtonLink>
      </div>
      <p className="text-balance text-muted">{welcome.safe}</p>
      <LanguageSelect />
    </main>
  );
}
