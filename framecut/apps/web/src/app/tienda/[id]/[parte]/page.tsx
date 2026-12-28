import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { JointShell } from '@/features/automation/joint-shell';
import { getMessages } from '@/i18n/server';
import { openPart, readOwned } from '@/server/shop';
import { ButtonLink } from '@/ui/button';

export const metadata: Metadata = { robots: { index: false } };

export default async function LessonPage({ params }: PageProps<'/tienda/[id]/[parte]'>) {
  const { id, parte } = await params;
  const opened = await openPart(id, parte);
  const page = `/tienda/${encodeURIComponent(id)}`;
  if (!opened || opened.part.kind === 'download') redirect(page);
  const { part, body, parts } = opened;
  const mine = (await readOwned()).has(id);
  const t = (await getMessages()).shop;
  const reachable = parts.filter(({ kind, sample }) => kind === 'lesson' && (mine || sample));
  const at = reachable.findIndex(({ position }) => position === part.position);
  const [previous, next] = [reachable[at - 1], reachable[at + 1]];
  return (
    <JointShell>
      <article lang="es" className="mx-auto mt-6 w-full max-w-2xl sm:mt-12">
        <ButtonLink href={page} prefetch={false} variant="secondary">
          {t.back}
        </ButtonLink>
        <h1 className="mt-8 font-wide text-4xl leading-none text-balance sm:text-5xl">
          {part.title}
        </h1>
        {/* Contenido propio, escrito en la base de datos por el servidor: nunca de un usuario. */}
        <div className="lesson" dangerouslySetInnerHTML={{ __html: body }} />
        <nav className="mt-12 flex flex-wrap justify-between gap-2 border-t border-line pt-6">
          {previous && (
            <ButtonLink
              href={`${page}/${previous.position}`}
              prefetch={false}
              variant="secondary"
              className="h-auto min-h-11 whitespace-normal"
            >
              {t.previous}
            </ButtonLink>
          )}
          <ButtonLink
            href={next ? `${page}/${next.position}` : page}
            prefetch={false}
            className="ml-auto h-auto min-h-11 whitespace-normal"
          >
            {next ? `${t.next}: ${next.title}` : t.back}
          </ButtonLink>
        </nav>
      </article>
    </JointShell>
  );
}
