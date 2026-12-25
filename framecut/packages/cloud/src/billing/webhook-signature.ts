import { createHmac, timingSafeEqual } from 'node:crypto';

const TOLERANCE_SECONDS = 5 * 60;

export type SignatureResult = 'valid' | 'malformed' | 'expired' | 'mismatch';

export interface SignedPayload {
  /** Cuerpo tal como llegó. Interpretarlo y volver a escribirlo como JSON invalida la firma. */
  body: string | Uint8Array;
  header: string | null | undefined;
  secret: string;
  now: Date;
}

/** Comprueba la cabecera `Stripe-Signature`, con el esquema `v1`. */
export function verifyStripeSignature({
  body,
  header,
  secret,
  now,
}: SignedPayload): SignatureResult {
  const entries = (header ?? '').split(',').map((entry) => {
    const [name = '', value = ''] = entry.trim().split('=', 2);
    return { name, value };
  });
  const timestamp = entries.find(({ name }) => name === 't')?.value ?? '';
  // Mientras se renueva el secreto, Stripe envía una firma por cada uno vigente.
  const candidates = entries.filter(({ name }) => name === 'v1').map(({ value }) => value);
  if (!/^\d{1,12}$/.test(timestamp) || candidates.length === 0) return 'malformed';

  const expected = createHmac('sha256', secret).update(`${timestamp}.`).update(body).digest();
  const matches = candidates.filter((candidate) => {
    const received = Buffer.from(candidate, 'hex');
    return received.length === expected.length && timingSafeEqual(received, expected);
  });
  if (matches.length === 0) return 'mismatch';
  // Sin este límite, quien capturase una petición auténtica podría repetirla siempre.
  const age = Math.abs(now.getTime() / 1000 - Number(timestamp));
  return age <= TOLERANCE_SECONDS ? 'valid' : 'expired';
}
