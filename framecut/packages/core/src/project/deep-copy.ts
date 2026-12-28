/** Copia de datos del documento, que son siempre JSON. El núcleo no cuenta con `structuredClone`. */
export const deepCopy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
