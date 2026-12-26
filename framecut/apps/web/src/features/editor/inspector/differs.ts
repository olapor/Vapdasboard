/** Si algún campo no tiene su valor de partida. Solo compara valores simples. */
export const differs = <T extends object>(value: Partial<T>, initial: T) =>
  Object.entries(initial).some(([key, expected]) => value[key as keyof T] !== expected);
