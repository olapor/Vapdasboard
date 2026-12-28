import { createStripeWebhook } from '@framecut/cloud';
import { stripeClient } from '@/server/billing';
import { readLimited } from '@/server/body';
import { cloudConfig } from '@/server/cloud';
import { serverDatabase } from '@/server/maintenance';

const MAX_BYTES = 512 * 1024;

/** Lo llama Stripe, no un usuario: aquí no vale ninguna sesión, solo la firma del aviso. */
export async function POST(request: Request) {
  const { payments, billing } = cloudConfig();
  const stripe = stripeClient();
  if (!payments || !stripe) return new Response(null, { status: 404 });
  const body = await readLimited(request, MAX_BYTES);
  if (!body) return new Response(null, { status: 413 });
  try {
    const { status, outcome } = await createStripeWebhook({
      config: { ...payments, planByPrice: billing?.planByPrice ?? new Map() },
      database: serverDatabase(),
      fetchSubscription: stripe.fetchSubscription,
      now: () => new Date(),
    })({ body, signature: request.headers.get('stripe-signature') });
    return Response.json({ outcome }, { status });
  } catch (error) {
    // Con un 500, Stripe lo vuelve a enviar.
    console.error('Aviso de Stripe sin aplicar', error);
    return new Response(null, { status: 500 });
  }
}
