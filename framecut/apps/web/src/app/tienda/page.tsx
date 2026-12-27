import type { Metadata } from 'next';
import Link from 'next/link';
import { JointShell } from '@/features/automation/joint-shell';
import { formatPrice, PRODUCTS } from '@/features/shop/catalog';
import { getLocale, getMessages } from '@/i18n/server';
import { readOwned, readParts, shopIsOpen } from '@/server/shop';
import { cx } from '@/ui/cx';

export async function generateMetadata(): Promise<Metadata> {
  const { shop } = await getMessages();
  return { title: shop.title, description: shop.intro };
}

export default async function ShopPage() {
  const [{ shop: t }, locale] = await Promise.all([getMessages(), getLocale()]);
  if (!shopIsOpen())
    return (
      <JointShell title={t.title} intro={t.unavailable}>
        {null}
      </JointShell>
    );
  const [parts, owned] = await Promise.all([readParts(), readOwned()]);
  return (
    <JointShell title={t.title} intro={t.intro}>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
        {PRODUCTS.map(({ id, kind, cents, icon: Icon, tone }, index) => {
          const own = parts.filter((part) => part.product_id === id);
          const downloads = own.filter((part) => part.kind === 'download').length;
          return (
            // Los dos cursos, más grandes.
            <li key={id} className={index < 2 ? 'lg:col-span-3' : 'lg:col-span-2'}>
              <Link
                href={`/tienda/${id}`}
                prefetch={false}
                className={cx(
                  'flex h-full min-h-64 flex-col rounded-box p-5 transition duration-200 hover:-translate-y-1 active:scale-99 sm:p-6',
                  tone,
                )}
              >
                <span className="flex items-start justify-between gap-3">
                  <Icon className="size-10" weight="fill" aria-hidden="true" />
                  <span className="font-wide text-2xl tabular-nums">
                    {owned.has(id) ? t.owned : formatPrice(cents, locale)}
                  </span>
                </span>
                <span className="mt-auto pt-8 text-sm font-semibold">
                  {t.kinds[kind]}
                  {' · '}
                  {downloads > 0 ? t.downloads(downloads) : t.lessons(own.length)}
                </span>
                <h2 className="mt-1 font-wide text-2xl leading-tight text-balance">
                  {t.products[id].name}
                </h2>
                <span className="mt-2 text-base leading-snug font-medium">
                  {t.products[id].body}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {locale !== 'es' && <p className="mt-6 text-muted">{t.onlySpanish}</p>}
    </JointShell>
  );
}
