export const EVERY = ['1', '2', '3', '7'] as const;

/** Una publicación cada tantos días, siempre a la misma hora del reloj de quien la programa. */
export interface Schedule {
  /** Como lo da un campo de fecha y hora: sin zona, en la hora de aquí. */
  first: string;
  every: (typeof EVERY)[number];
}

const pad = (value: number) => String(value).padStart(2, '0');

/** Mañana a las 18:00: hora de tarde, y con tiempo de sobra para subirlo. */
export function defaultSchedule(now: Date): Schedule {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const date = [day.getFullYear(), pad(day.getMonth() + 1), pad(day.getDate())].join('-');
  return { first: `${date}T18:00`, every: '1' };
}

/** Cuándo sale la publicación número `index`, contando desde cero. */
export function slotAt({ first, every }: Schedule, index: number): Date {
  const date = new Date(first);
  // Por días de calendario y no de 24 horas: con el cambio de hora seguiría saliendo a la misma.
  date.setDate(date.getDate() + index * Number(every));
  return date;
}

/** La red necesita un rato para procesarlo antes de su hora. */
const MARGIN_MS = 15 * 60 * 1000;

export const isUsable = (schedule: Schedule, now: Date) =>
  slotAt(schedule, 0).getTime() > now.getTime() + MARGIN_MS;
