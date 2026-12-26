import type { Messages } from '@/i18n/es';

type SoundNames = Messages['library']['sounds'];
export type SoundId = keyof SoundNames['names'];
export type MusicId = keyof SoundNames['moods'];

/** Los genera `scripts/sonidos/generar.py`. Duración en segundos. */
export const MUSIC: readonly { id: MusicId; seconds: number }[] = [
  { id: 'verano', seconds: 35 },
  { id: 'relax', seconds: 36 },
  { id: 'impulso', seconds: 34 },
  { id: 'cine', seconds: 36 },
  { id: 'noche', seconds: 33 },
];

export const SOUND_EFFECTS: readonly SoundId[] = [
  'whoosh',
  'swish',
  'pop',
  'click',
  'ding',
  'campana',
  'golpe',
  'subida',
  'aplausos',
  'redoble',
  'camara',
  'acierto',
  'error',
];

export const soundUrl = (id: SoundId) => `/sonidos/${id}.mp3`;

export async function downloadSound(id: SoundId, name: string): Promise<File> {
  const response = await fetch(soundUrl(id));
  if (!response.ok) throw new Error(`No se ha podido descargar ${id}`);
  return new File([await response.blob()], `${name}.mp3`, { type: 'audio/mpeg' });
}
