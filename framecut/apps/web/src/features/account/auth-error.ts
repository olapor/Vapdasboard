import type { Messages } from '@/i18n/es';

export type AccountErrorCode = keyof Messages['account']['errors'];

const CODES: Record<string, AccountErrorCode> = {
  invalid_credentials: 'credentials',
  // Solo llega con la contraseña correcta: no descubre a nadie quién tiene cuenta.
  email_not_confirmed: 'unconfirmed',
  user_banned: 'blocked',
  weak_password: 'weakPassword',
  same_password: 'samePassword',
  over_request_rate_limit: 'tooMany',
  email_address_invalid: 'email',
  validation_failed: 'email',
  signup_disabled: 'signupClosed',
  email_provider_disabled: 'signupClosed',
  webauthn_credential_not_found: 'passkeyUnknown',
  webauthn_challenge_expired: 'passkey',
  webauthn_challenge_not_found: 'passkey',
  webauthn_verification_failed: 'passkey',
  webauthn_credential_exists: 'passkeyExists',
  too_many_passkeys: 'passkeyLimit',
  passkey_disabled: 'passkey',
  email_address_not_authorized: 'mailNotReady',
};

/** Traduce los errores de Supabase Auth. Los desconocidos se anotan sin datos del usuario. */
export function describeAuthError(error: {
  code?: string | undefined;
  name: string;
  status?: number | undefined;
}): AccountErrorCode {
  const known = CODES[error.code ?? ''];
  if (known) return known;
  console.error(`Cuentas: ${error.name} ${error.status ?? ''} ${error.code ?? ''}`);
  return error.name === 'AuthRetryableFetchError' ? 'unavailable' : 'unknown';
}

/**
 * Respuestas que dirían si un correo tiene cuenta. Se contestan igual que un alta o un envío correctos:
 * el límite de envíos es por persona, así que solo salta con cuentas que existen.
 */
export const revealsAccount = (error: { code?: string | undefined }) =>
  ['user_already_exists', 'email_exists', 'over_email_send_rate_limit'].includes(error.code ?? '');
