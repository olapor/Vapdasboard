import type { Messages } from '@/i18n/es';
import type { PresetId } from './recipe';

export type NicheId = keyof Messages['automation']['niches'];

/** Receta con la que se monta cada idea, en el mismo orden que sus textos. */
export const NICHES: Record<NicheId, readonly [PresetId, PresetId, PresetId]> = {
  food: ['music', 'talk', 'resize'],
  gaming: ['clips', 'talk', 'resize'],
  fitness: ['talk', 'music', 'clips'],
  local: ['music', 'talk', 'talk'],
  beauty: ['music', 'talk', 'talk'],
  education: ['talk', 'clips', 'talk'],
  humor: ['talk', 'clips', 'resize'],
  travel: ['music', 'talk', 'music'],
};
export const NICHE_IDS = Object.keys(NICHES) as NicheId[];

const MAX_TITLE = 70;

/** Recorta por la última palabra entera. */
function shorten(text: string, length: number): string {
  if (text.length <= length) return text;
  const cut = text.slice(0, length);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), length / 2)).trim()}…`;
}

const sentencesOf = (transcript: string) =>
  transcript
    .split(/(?<=[.!?…])\s+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.split(' ').length >= 3);

/** Punto de partida para titular y describir: primero lo que se dice y, después, los ganchos del nicho. */
export function suggestTexts(
  niche: Messages['automation']['niches'][NicheId] | undefined,
  transcript: string,
  name: string,
): { titles: string[]; description: string } {
  const sentences = sentencesOf(transcript);
  const questions = sentences.filter((sentence) => sentence.includes('?'));
  const short = sentences.filter((sentence) => sentence.length <= MAX_TITLE);
  const spoken = [...questions, ...sentences.slice(0, 1), ...short].slice(0, 3);
  const titles = [...spoken, ...(niche?.ideas.map(({ hook }) => hook) ?? [])];
  if (spoken.length === 0) titles.push(name);
  const summary = sentences.slice(0, 2).join(' ') || name;
  return {
    titles: [...new Set(titles.map((title) => shorten(title.replace(/\.$/, ''), MAX_TITLE)))],
    description: [shorten(summary, 180), niche?.action, niche?.tags].filter(Boolean).join('\n\n'),
  };
}

const KEY = 'framecut-nicho';

export function loadNiche(): NicheId | undefined {
  try {
    return NICHE_IDS.find((id) => id === localStorage.getItem(KEY));
  } catch {
    return undefined;
  }
}

export function saveNiche(niche: NicheId): void {
  try {
    localStorage.setItem(KEY, niche);
  } catch {
    // Sin almacenamiento, se vuelve a elegir la próxima vez.
  }
}
