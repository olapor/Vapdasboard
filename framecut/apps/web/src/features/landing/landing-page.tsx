import type { ReactNode } from 'react';
import Link from 'next/link';
import { getMessages } from '@/i18n/server';
import { LanguageSelect } from '@/i18n/language-select';
import { cloudFeatures } from '@/server/cloud';
import { ButtonLink } from '@/ui/button';
import { cx } from '@/ui/cx';
import { Logo } from '@/ui/logo';
import { Screenshot } from './screenshot';

const heading = 'text-2xl font-semibold text-balance font-wide sm:text-3xl';

/** Los códigos ámbar del borde de la película, que el montador usaba para localizar cada corte. */
function EdgeCode({ children }: { children: ReactNode }) {
  return <p className="text-xs font-medium tracking-wide text-edge tabular-nums">{children}</p>;
}

interface RowProps {
  code: string;
  title: string;
  points: readonly string[];
  image: ReactNode;
  flip?: boolean;
}

function Row({ code, title, points, image, flip }: RowProps) {
  return (
    <section className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
      <div className={cx('lg:col-span-5', flip && 'lg:order-2')}>
        <EdgeCode>{code}</EdgeCode>
        <h2 className={cx(heading, 'mt-2')}>{title}</h2>
        <ul className="mt-5 flex flex-col gap-3 text-base text-muted">
          {points.map((point) => (
            <li key={point} className="border-l-2 border-line pl-4">
              {point}
            </li>
          ))}
        </ul>
      </div>
      <div className="lg:col-span-7">{image}</div>
    </section>
  );
}

export async function LandingPage() {
  const t = (await getMessages()).landing;
  const cloud = cloudFeatures();
  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-8">
      <header className="flex h-16 items-center justify-between gap-4">
        <Logo />
        <div className="flex items-center gap-2">
          <ButtonLink href="/" variant="secondary" className="max-sm:hidden">
            {t.open}
          </ButtonLink>
          <LanguageSelect />
        </div>
      </header>

      <main className="flex flex-col gap-20 pt-10 pb-20 sm:gap-28 sm:pt-16">
        <section>
          <h1 className="max-w-4xl text-4xl leading-[1.05] font-bold tracking-tight text-balance font-wide sm:text-6xl">
            {t.title}
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-pretty text-muted">{t.intro}</p>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
            <ButtonLink href="/" className="h-12 px-6 text-base">
              {t.start}
            </ButtonLink>
            <p className="text-muted">{t.startNote}</p>
          </div>
          <figure className="mt-12">
            <Screenshot
              name="editor"
              alt={t.editorAlt}
              width={2720}
              height={1640}
              sizes="(min-width: 80rem) 76rem, 100vw"
              priority
            />
            <figcaption className="mt-2 text-xs font-medium text-edge">{t.capture}</figcaption>
          </figure>
        </section>

        <section>
          <EdgeCode>01</EdgeCode>
          <h2 className={cx(heading, 'mt-2')}>{t.edit.title}</h2>
          <dl className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {t.edit.items.map(({ name, body }) => (
              <div key={name} className="border-t border-line pt-4">
                <dt className="text-base font-semibold">{name}</dt>
                <dd className="mt-1.5 text-base text-muted">{body}</dd>
              </div>
            ))}
          </dl>
        </section>

        <Row
          code="02"
          {...t.export}
          image={
            <Screenshot
              name="exportar"
              alt={t.exportAlt}
              width={1400}
              height={1040}
              sizes="(min-width: 64rem) 44rem, 100vw"
            />
          }
        />

        <Row
          code="03"
          {...t.device}
          flip
          image={
            <Screenshot
              name="movil"
              alt={t.phoneAlt}
              width={780}
              height={1560}
              sizes="18rem"
              className="mx-auto max-w-72"
            />
          }
        />

        <section className="grid gap-10 lg:grid-cols-2">
          <div>
            <EdgeCode>04</EdgeCode>
            <h2 className={cx(heading, 'mt-2')}>{t.needs.title}</h2>
            <ul className="mt-5 flex flex-col gap-3 text-base text-muted">
              {t.needs.points.map((point) => (
                <li key={point} className="border-l-2 border-line pl-4">
                  {point}
                </li>
              ))}
            </ul>
          </div>
          {cloud.accounts && (
            <div>
              <EdgeCode>05</EdgeCode>
              <h2 className={cx(heading, 'mt-2')}>{t.account.title}</h2>
              <p className="mt-5 text-base text-muted">
                {cloud.projects ? t.account.withCloud : t.account.body}
              </p>
              <div className="mt-6 flex flex-wrap gap-2">
                <ButtonLink href="/registro" variant="secondary">
                  {t.account.create}
                </ButtonLink>
                {(cloud.projects || cloud.billing) && (
                  <ButtonLink href="/planes" variant="secondary">
                    {t.account.plans}
                  </ButtonLink>
                )}
              </div>
            </div>
          )}
        </section>

        <section className="flex flex-col items-start gap-6 border-t border-line pt-12">
          <h2 className={heading}>{t.closing}</h2>
          <ButtonLink href="/" className="h-12 px-6 text-base">
            {t.start}
          </ButtonLink>
        </section>
      </main>

      <footer className="flex flex-wrap justify-between gap-4 border-t border-line py-6 text-muted">
        <span>FRAMECUT</span>
        <Link href="/" className="rounded-ctl hover:text-ink">
          {t.open}
        </Link>
      </footer>
    </div>
  );
}
