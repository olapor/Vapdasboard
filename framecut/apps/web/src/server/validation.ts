import 'server-only';
import { after } from 'next/server';
import { validateNextUpload } from '@framecut/cloud';
import { serverDatabase, serverStorage } from './maintenance';

let running: Promise<void> | undefined;

/**
 * Comprueba los archivos recién subidos después de responder, de uno en uno para no llenar el disco ni la
 * memoria. Si el servidor se apaga a mitad, la reserva caduca y lo retoma la siguiente consulta.
 */
export function afterUploads(): void {
  const storage = serverStorage();
  if (!storage) return;
  const database = serverDatabase();
  after(() => {
    running ??= (async () => {
      try {
        // Al necesitarlo: es grande, y el resto del servidor no lo usa.
        const { createDemuxProbe } = await import('@framecut/cloud/demux-probe');
        const dependencies = { database, storage, probe: createDemuxProbe(), fetch };
        while (await validateNextUpload(dependencies)) {
          // Hasta que no quede ninguno.
        }
      } catch (error) {
        console.error('Análisis de un archivo subido', error);
      } finally {
        running = undefined;
      }
    })();
    return running;
  });
}
