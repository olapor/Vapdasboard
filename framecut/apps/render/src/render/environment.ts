/**
 * Los procesos hijos leen datos de otros: no deben ver las claves del worker. Solo reciben lo
 * imprescindible para encontrar programas, bibliotecas y fuentes.
 */
const PASSED = [
  'PATH',
  'LANG',
  'LC_ALL',
  'LD_LIBRARY_PATH',
  'FONTCONFIG_PATH',
  'FONTCONFIG_FILE',
  'TMPDIR',
  'HOME',
];

export function childEnvironment(source: NodeJS.ProcessEnv = process.env): Record<string, string> {
  return Object.fromEntries(
    PASSED.flatMap((name) => {
      const value = source[name];
      return value === undefined ? [] : [[name, value]];
    }),
  );
}
