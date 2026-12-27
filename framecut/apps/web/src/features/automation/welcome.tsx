'use client';

import { useEffect, useRef } from 'react';
import { useMessages } from '@/i18n';
import { LanguageSelect } from '@/i18n/language-select';
import { ButtonLink } from '@/ui/button';
import { Logo } from '@/ui/logo';

/** Lo primero que se ve sin haber entrado: el logotipo, con vídeo dentro. */
export function Welcome({ destination }: { destination: string }) {
  const t = useMessages();
  const { welcome } = t.automation;
  const query = `?seguir=${encodeURIComponent(destination)}`;
  const button = 'h-14 w-full text-base pointer-coarse:h-14';
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col gap-8 px-6 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] lg:max-w-6xl lg:flex-row lg:items-center lg:gap-16">
      <div className="flex grow flex-col lg:basis-1/2">
        <div className="flex h-11 items-center justify-between lg:hidden">
          <Logo />
          <LanguageSelect />
        </div>
        <div className="relative -mx-6 mt-6 min-h-64 grow lg:mx-0 lg:mt-0 lg:aspect-square lg:grow-0">
          <Clip src="/ejemplo/mar.mp4" className="cut-a object-[30%_50%]" />
          <Clip src="/ejemplo/atardecer.mp4" className="cut-b object-[64%_50%]" />
        </div>
      </div>
      <div className="flex flex-col gap-6 lg:max-w-md lg:basis-1/2">
        <div className="hidden items-center justify-between lg:flex">
          <Logo />
          <LanguageSelect />
        </div>
        <div>
          <h1 className="text-[2.125rem] leading-[1.05] font-extrabold text-balance font-wide lg:text-5xl">
            {welcome.title}
          </h1>
          <p className="mt-3 text-base text-muted">{welcome.body}</p>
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
      </div>
    </main>
  );
}

/** Adorno sin sonido. Quien ha pedido menos movimiento ve el primer fotograma. */
function Clip({ src, className }: { src: string; className: string }) {
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // En modo de bajo consumo, el iPhone no lo deja: se queda quieto.
    video.current?.play().catch(() => undefined);
  }, []);
  return (
    <video
      ref={video}
      src={src}
      muted
      loop
      playsInline
      preload="auto"
      aria-hidden="true"
      className={`object-cover ${className}`}
    />
  );
}
