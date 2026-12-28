import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Flash } from '@/features/account/flash';
import { SubmitButton } from '@/features/account/form-parts';
import { JointShell } from '@/features/automation/joint-shell';
import { buyProduct } from '@/features/shop/actions';
import { findProduct, formatPrice } from '@/features/shop/catalog';
import { getLocale, getMessages } from '@/i18n/server';
import { stripeClient } from '@/server/billing';
import { RequestButton } from '@/features/orders/request-button';
import { readPendingOrders } from '@/server/orders';
import { currentUser } from '@/server/session';
import { readOwned, readParts, shopIsOpen } from '@/server/shop';
import { ButtonLink } from '@/ui/button';
import { cx } from '@/ui/cx';
import { BookOpen, Download, Lock } from '@/ui/icons';

export async function generateMetadata({ params }: PageProps<'/tienda/[id]'>): Promise<Metadata> {
  const product = findProduct((await params).id);
  if (!product) return {};
  const { name, body } = (await getMessages()).shop.products[product.id];
  return { title: name, description: body };
}

export default async function ProductPage({ params, searchParams }: PageProps<'/tienda/[id]'>) {
  const product = findProduct((await params).id);
  if (!product || !shopIsOpen()) notFound();
  const { id, cents, icon: Icon, tone } = product;
  const [{ shop: t }, locale, parts, owned, user, pending] = await Promise.all([
    getMessages(),
    getLocale(),
    readParts(id),
    readOwned(),
    currentUser(),
    readPendingOrders(),
  ]);
  const mine = owned.has(id);
  const page = `/tienda/${id}`;
  const sample = parts.find((part) => part.sample);
  return (
    <JointShell>
      <div className="mt-5 grid items-start gap-8 sm:mt-10 lg:grid-cols-12">
        <section className="flex flex-col gap-5 lg:sticky lg:top-6 lg:col-span-5">
          {!mine && <Flash code={(await searchParams).aviso} />}
          <div className={cx('flex flex-col rounded-box p-6', tone)}>
            <Icon className="size-14" weight="fill" aria-hidden="true" />
            <h1 className="mt-12 font-wide text-4xl leading-none text-balance">
              {t.products[id].name}
            </h1>
            <p className="mt-3 text-base font-medium">{t.products[id].body}</p>
          </div>
          {mine ? (
            <p className="text-lg font-semibold">{t.owned}</p>
          ) : !user ? (
            <ButtonLink href={`/entrar?seguir=${page}`} prefetch={false} className="h-12 text-base">
              {t.signIn(formatPrice(cents, locale))}
            </ButtonLink>
          ) : !stripeClient() ? (
            <RequestButton
              item={`shop:${id}`}
              label={t.buy(formatPrice(cents, locale))}
              pending={pending.has(`shop:${id}`)}
            />
          ) : (
            <form action={buyProduct} className="flex flex-col gap-3">
              <input type="hidden" name="product" value={id} />
              <label className="flex gap-3 text-muted">
                <input
                  type="checkbox"
                  name="consent"
                  value="yes"
                  required
                  className="mt-0.5 size-5 shrink-0 accent-edge"
                />
                {t.consent}
              </label>
              <SubmitButton className="h-12 text-base">
                {t.buy(formatPrice(cents, locale))}
              </SubmitButton>
            </form>
          )}
          {!mine && sample && (
            <ButtonLink href={`${page}/${sample.position}`} prefetch={false} variant="secondary">
              <BookOpen className="size-4" aria-hidden="true" /> {t.readSample}
            </ButtonLink>
          )}
        </section>
        <section className="lg:col-span-7">
          <h2 className="font-wide text-2xl">{t.contents}</h2>
          <ol className="mt-4 flex flex-col gap-2">
            {parts.map(({ position, kind, title, sample: free }) => {
              const row =
                'flex min-h-14 items-center gap-4 rounded-ctl bg-panel px-4 py-3 text-base';
              const file = kind === 'download';
              const content = (
                <>
                  <span className="w-6 shrink-0 font-wide text-lg text-edge tabular-nums">
                    {position}
                  </span>
                  <span className="grow font-medium">{title}</span>
                </>
              );
              if (!mine && !free) {
                return (
                  <li key={position} className={cx(row, 'text-muted')}>
                    {content}
                    <Lock className="size-4 shrink-0" role="img" aria-label={t.locked} />
                  </li>
                );
              }
              return (
                <li key={position}>
                  <Link
                    href={`${page}/${position}${file ? '/descargar' : ''}`}
                    prefetch={false}
                    className={cx(row, 'hover:bg-raised')}
                    {...(file && { download: true })}
                  >
                    {content}
                    <span className="flex shrink-0 items-center gap-1.5 text-sm font-semibold text-edge">
                      {file && <Download className="size-4" aria-hidden="true" />}
                      {file ? t.download : mine ? t.open : t.sample}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ol>
          {locale !== 'es' && <p className="mt-6 text-muted">{t.onlySpanish}</p>}
        </section>
      </div>
    </JointShell>
  );
}
