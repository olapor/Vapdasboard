import 'server-only';
import { after } from 'next/server';
import { validateNextUpload } from '@framecut/cloud';
import { serverDatabase, serverStorage } from './maintenance';

/**
 * Comprueba un archivo recién subido después de responder. Uno por petición: el navegador pregunta hasta
 * que estén todos, y cada pregunta analiza otro. Si algo lo interrumpe, la reserva caduca y se retoma.
 */
export function afterUploads(): void {
  const storage = serverStorage();
  if (!storage) return;
  const database = serverDatabase();
  after(async () => {
    try {
      // Al necesitarlo: es grande, y el resto del servidor no lo usa.
      const { createDemuxProbe } = await import('@framecut/cloud/demux-probe');
      await validateNextUpload({ database, storage, probe: createDemuxProbe(), fetch });
    } catch (error) {
      console.error('Análisis de un archivo subido', error);
    }
  });
}
