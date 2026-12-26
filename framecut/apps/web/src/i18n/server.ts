import { cookies, headers } from 'next/headers';
import { LOCALE_COOKIE, MESSAGES, resolveLocale } from './locale';

export async function getLocale() {
  const [cookieStore, headerStore] = await Promise.all([cookies(), headers()]);
  return resolveLocale(cookieStore.get(LOCALE_COOKIE)?.value, headerStore.get('accept-language'));
}

export async function getMessages() {
  return MESSAGES[await getLocale()];
}
