'use client';

import { useRouter } from 'next/navigation';
import { useLocale, useMessages } from '.';
import { LOCALE_COOKIE, LOCALES, MESSAGES } from './locale';

export function LanguageSelect() {
  const router = useRouter();
  const locale = useLocale();
  const t = useMessages();
  return (
    <select
      aria-label={t.language}
      value={locale}
      onChange={(event) => {
        document.cookie = `${LOCALE_COOKIE}=${event.target.value}; path=/; max-age=31536000; samesite=lax`;
        // El servidor vuelve a componer la página en el idioma nuevo, sin perder el estado.
        router.refresh();
      }}
      className="field w-auto"
    >
      {LOCALES.map((id) => (
        <option key={id} value={id} lang={id}>
          {MESSAGES[id].languageName}
        </option>
      ))}
    </select>
  );
}
