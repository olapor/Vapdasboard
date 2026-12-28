'use server';

import { redirect } from 'next/navigation';
import { getLocale, getMessages } from '@/i18n/server';
import { readStripeCustomer, stripeClient } from '@/server/billing';
import { requireAccounts } from '@/server/cloud';
import { serverDatabase } from '@/server/maintenance';
import { currentUser } from '@/server/session';
import { readOwned } from '@/server/shop';
import { CURRENCY, findProduct } from './catalog';

export async function buyProduct(form: FormData): Promise<void> {
  const product = findProduct(form.get('product'));
  const stripe = stripeClient();
  if (!product || !stripe) redirect('/tienda');
  const page = `/tienda/${product.id}`;
  const user = (await currentUser()) ?? redirect(`/entrar?seguir=${page}`);
  // Sin ese permiso no se puede dar acceso inmediato: la ley deja 14 días para arrepentirse.
  if (form.get('consent') !== 'yes' || (await readOwned()).has(product.id)) redirect(page);
  const { siteUrl } = requireAccounts();
  let destination = `${page}?aviso=pago-no-disponible`;
  try {
    const customerId =
      (await readStripeCustomer(user.id)) ??
      (await serverDatabase().linkStripeCustomer(
        user.id,
        await stripe.createCustomer(user.id, user.email ?? ''),
      ));
    destination = await stripe.createPurchaseCheckout({
      customerId,
      productId: product.id,
      name: (await getMessages()).shop.products[product.id].name,
      amountCents: product.cents,
      currency: CURRENCY,
      successUrl: `${siteUrl}${page}?aviso=compra`,
      cancelUrl: `${siteUrl}${page}`,
      locale: await getLocale(),
    });
  } catch (error) {
    console.error(error);
  }
  redirect(destination);
}
