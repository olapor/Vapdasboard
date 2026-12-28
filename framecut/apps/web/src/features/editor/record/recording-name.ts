const pad = (value: number) => String(value).padStart(2, '0');

/** `Voz 2026-12-26 09.05.07`, en hora local. Ordena bien por nombre y vale en cualquier sistema. */
export function recordingName(kind: string, date: Date): string {
  const day = [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
  return `${kind} ${day} ${[date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join('.')}`;
}
