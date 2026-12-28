/** Al arrancar. Una clave secreta publicada en el navegador detiene el servidor; lo demás, solo avisa. */
export async function register() {
  // Next compila este archivo también para un entorno sin Node, que aquí no se usa.
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { cloudConfig } = await import('./server/cloud');
  for (const problem of cloudConfig().problems) console.error(problem.message);
}
