import { z } from 'zod';

export const MIN_PASSWORD = 8;
/** Supabase ignora lo que pase de 72 bytes: aceptarlo daría una seguridad que no existe. */
const MAX_PASSWORD_BYTES = 72;

export const emailSchema = z.string().trim().max(254).pipe(z.email());

export const newPasswordSchema = z
  .string()
  .min(MIN_PASSWORD)
  .refine((value) => new TextEncoder().encode(value).length <= MAX_PASSWORD_BYTES);

/** El mismo límite que en la base de datos. */
export const MAX_DISPLAY_NAME = 80;
export const displayNameSchema = z.string().trim().min(1).max(MAX_DISPLAY_NAME);
