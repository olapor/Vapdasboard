/** `40 h`, `1,5 h` o `10 min`. */
export function formatHours(seconds: number, locale: string): string {
  const inHours = seconds >= 3600;
  return new Intl.NumberFormat(locale, {
    style: 'unit',
    unit: inHours ? 'hour' : 'minute',
    unitDisplay: 'short',
    maximumFractionDigits: 1,
  }).format(seconds / (inHours ? 3600 : 60));
}
