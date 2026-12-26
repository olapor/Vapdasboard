'use server';

import { redirect } from 'next/navigation';
import { getLocale } from '@/i18n/server';
import { readLiveSubscriptions, readStripeCustomer, stripeClient } from '@/server/billing';
import { cloudConfig, requireAccounts } from '@/server/cloud';
import { serverDatabase } from '@/server/maintenance';
import { currentUser } from '@/server/session';

async function requireBilling() {
  const { billing } = cloudConfig();
  const stripe = stripeClient();
  if (!billing || !stripe) redirect('/planes');
  const user = (await currentUser()) ?? redirect('/entrar?seguir=/planes');
  const { siteUrl } = requireAccounts();
  return { billing, stripe, user, siteUrl, locale: await getLocale() };
}

export async function startCheckout(form: FormData): Promise<void> {
  const { billing, stripe, user, siteUrl, locale } = await requireBilling();
  const priceId = form.get('price');
  // Solo los precios de la configuración: el navegador no puede proponer otro.
  if (typeof priceId !== 'string' || !billing.planByPrice.has(priceId)) redirect('/planes');
  let destination = '/cuenta?aviso=ya-suscrito';
  // Otra suscripción se cobraría además de la que tiene. Para cambiar de plan está el portal.
  if ((await readLiveSubscriptions()).length === 0) {
    try {
      const customerId =
        (await readStripeCustomer(user.id)) ??
        (await serverDatabase().linkStripeCustomer(
          user.id,
          await stripe.createCustomer(user.id, user.email ?? ''),
        ));
      destination = await stripe.createCheckout({
        customerId,
        priceId,
        successUrl: `${siteUrl}/cuenta?aviso=pago`,
        cancelUrl: `${siteUrl}/planes`,
        locale,
      });
    } catch (error) {
      console.error(error);
      destination = '/planes?aviso=pago-no-disponible';
    }
  }
  redirect(destination);
}

export async function openPortal(): Promise<void> {
  const { stripe, user, siteUrl, locale } = await requireBilling();
  const customerId = await readStripeCustomer(user.id);
  if (!customerId) redirect('/planes');
  let destination = '/cuenta?aviso=pago-no-disponible';
  try {
    destination = await stripe.createPortal(customerId, `${siteUrl}/cuenta`, locale);
  } catch (error) {
    console.error(error);
  }
  redirect(destination);
}
