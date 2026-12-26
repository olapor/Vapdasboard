import { deepCopy } from '../project/deep-copy';

/** Copia cada valor, porque dos clips no pueden compartir objetos. Lo que ya es igual no se toca. */
export function assignCopy<T extends object>(target: T, values: Partial<T>): void {
  for (const key of Object.keys(values) as (keyof T)[]) {
    const value = values[key];
    if (value !== undefined && !sameData(target[key], value)) target[key] = deepCopy(value);
  }
}

export const sameData = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
