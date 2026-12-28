const format = (options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', ...options });
const dateTime = format({ dateStyle: 'medium', timeStyle: 'short' });
const dayOnly = format({ day: 'numeric', month: 'short' });
const euros = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });

export const showDate = (iso: string | null) => (iso ? dateTime.format(new Date(iso)) : 'Nunca');
export const showDay = (day: string) => dayOnly.format(new Date(`${day}T12:00:00Z`));
export const showCents = (cents: number | null) =>
  cents === null ? 'Sin precio' : euros.format(cents / 100);

export const PLAN_NAMES = {
  free: 'Gratis',
  creator: 'Creator',
  pro: 'Pro',
  studio: 'Studio',
} as const;

export const PRODUCT_NAMES: Record<string, string> = {
  youtube: 'Curso de YouTube',
  cortos: 'Curso de vídeos cortos',
  skills: 'Skills de Claude',
  ganchos: 'Ganchos',
  calendario: 'Calendario',
};

const REASONS: Record<string, string> = {
  spam: 'spam',
  disrespect: 'falta de respeto',
  'personal-data': 'datos personales',
  minors: 'menores',
  copied: 'copiado',
  other: 'otro',
};
export const showReason = (reason: string) => REASONS[reason] ?? reason;

export function showItem(item: string): string {
  const [kind = '', name = ''] = item.split(':');
  if (kind === 'plan') return `Plan ${PLAN_NAMES[name as keyof typeof PLAN_NAMES] ?? name}`;
  if (kind === 'channel') return `Conectar ${name === 'tiktok' ? 'TikTok' : 'YouTube'}`;
  return PRODUCT_NAMES[name] ?? name;
}

const ACTIONS: Record<string, string> = {
  order_activated: 'Pedido activado',
  order_rejected: 'Pedido rechazado',
  plan: 'Plan',
  product_given: 'Producto dado',
  product_removed: 'Producto quitado',
  name: 'Nombre cambiado',
  recovery_link: 'Enlace de contraseña',
  blocked: 'Bloqueada',
  unblocked: 'Desbloqueada',
};
export const showAction = (action: string) => ACTIONS[action] ?? action;
