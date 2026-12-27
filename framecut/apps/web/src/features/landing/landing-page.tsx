import type { ReactNode } from 'react';
import Link from 'next/link';
import { getMessages } from '@/i18n/server';
import { LanguageSelect } from '@/i18n/language-select';
import { cloudFeatures } from '@/server/cloud';
import { ButtonLink } from '@/ui/button';
import { cx } from '@/ui/cx';
import {
  AudioLines,
  Blend,
  Captions,
  Check,
  Clapperboard,
  Gauge,
  SlidersHorizontal,
} from '@/ui/icons';
import { Logo } from '@/ui/logo';
import { Screenshot } from './screenshot';

const heading = 'font-wide text-3xl leading-tight text-balance sm:text-5xl';

/** Cada función lleva el color que tiene en el editor. */
const LOOKS = [
  { icon: Captions, tone: 'bg-track-text text-on-text-clip' },
  { icon: Clapperboard, tone: 'bg-track-video text-[#04142e]' },
  { icon: Blend, tone: 'bg-cutting text-[#03262c]' },
  { icon: AudioLines, tone: 'bg-track-audio text-[#032417]' },
  { icon: Gauge, tone: 'bg-look text-[#1a0a3d]' },
  { icon: SlidersHorizontal, tone: 'bg-raised text-ink' },
];

interface RowProps {
  title: string;
  points: readonly string[];
  image: ReactNode;
  flip?: boolean;
}

function Row({ title, points, image, flip }: RowProps) {
  return (
    <section className="grid items-center gap-8 lg:grid-cols-12 lg:gap-12">
      <div className={cx('lg:col-span-5', flip && 'lg:order-2')}>
        <h2 className={heading}>{title}</h2>
        <Points items={points} />
      </div>
      <div className="lg:col-span-7">{image}</div>
    </section>
  );
}

function Points({ items }: { items: readonly string[] }) {
  return (
    <ul className="mt-6 flex flex-col gap-3 text-base text-muted">
      {items.map((item) => (
        <li key={item} className="flex gap-3">
          <Check className="mt-0.5 size-5 shrink-0 text-edge" aria-hidden="true" />
          {item}
        </li>
      ))}
    </ul>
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
          <h1 className="max-w-4xl font-wide text-4xl leading-[1.05] font-bold tracking-tight text-balance sm:text-6xl">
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
          </figure>
        </section>

        <section>
          <h2 className={heading}>{t.edit.title}</h2>
          <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {t.edit.items.map(({ name, body }, index) => {
              const { icon: Icon = Check, tone = '' } = LOOKS[index] ?? {};
              return (
                <li key={name} className={cx('flex flex-col rounded-box p-5 sm:p-6', tone)}>
                  <Icon className="size-9" weight="fill" aria-hidden="true" />
                  <h3 className="mt-10 text-lg leading-tight font-bold">{name}</h3>
                  <p className="mt-2 text-base leading-snug font-medium">{body}</p>
                </li>
              );
            })}
          </ul>
        </section>

        <Row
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
            <h2 className={heading}>{t.needs.title}</h2>
            <Points items={t.needs.points} />
          </div>
          {cloud.accounts && (
            <div>
              <h2 className={heading}>{t.account.title}</h2>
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
        <span>framecut</span>
        <Link href="/" className="rounded-ctl hover:text-ink">
          {t.open}
        </Link>
      </footer>
    </div>
  );
}
