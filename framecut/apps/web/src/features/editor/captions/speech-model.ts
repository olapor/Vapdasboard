/**
 * Whisper base (OpenAI, Apache 2.0) cuantizado, en la variante que dice cuándo suena cada palabra. Va fijado a una versión: si publicaran otra, ni cambiarían
 * los resultados ni habría que descargarlo de nuevo.
 */
export const SPEECH_MODEL = 'onnx-community/whisper-base_timestamped';
export const SPEECH_MODEL_REVISION = '608c49e61301901684bc36cac8f74b95ff6b5a8e';

/** Dónde se guardan el modelo y el motor. Sin el prefijo de la aplicación, para que no se borre con ella. */
export const SPEECH_CACHE = 'framecut-voz-1';

/** Modelo, vocabulario y motor. */
export const SPEECH_BYTES = 94_000_000;

/** Idiomas en los que este tamaño de modelo da un resultado aprovechable. */
export const SPEECH_LANGUAGES = [
  ...['es', 'en', 'ca', 'gl', 'pt', 'fr', 'it', 'de', 'nl', 'pl', 'ro', 'sv', 'ru', 'uk', 'tr'],
  ...['ar', 'hi', 'id', 'zh', 'ja', 'ko'],
] as const;
export type SpeechLanguage = (typeof SPEECH_LANGUAGES)[number];

/** Se apunta al terminar la descarga: con ella a medias no hay nada que usar. */
export const SPEECH_READY = '/modelo-de-voz-completo';

export async function isSpeechModelSaved(): Promise<boolean> {
  if (!('caches' in window) || !(await caches.has(SPEECH_CACHE))) return false;
  return (await (await caches.open(SPEECH_CACHE)).match(SPEECH_READY)) !== undefined;
}

export const removeSpeechModel = () => caches.delete(SPEECH_CACHE);
