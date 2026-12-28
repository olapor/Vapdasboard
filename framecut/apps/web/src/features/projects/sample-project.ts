import type { Asset, TextPreset, TransitionType } from '@framecut/core';
import type { MediaStore, ProjectRepository } from '@/data';
import { analyzeInWorker } from '@/features/editor/media/analyze-in-worker';
import type { Messages } from '@/i18n/es';
import { buildMontage } from './montage';

type SampleText = Messages['sample'];

interface Scene {
  file: string;
  title: keyof SampleText['titles'];
  preset: TextPreset;
  transition?: TransitionType;
  zoom: readonly [number, number];
}

const SCENES: readonly Scene[] = [
  {
    file: 'atardecer.mp4',
    title: 'intro',
    preset: 'elegant',
    transition: 'circle',
    zoom: [1, 1.15],
  },
  {
    file: 'mar.mp4',
    title: 'cut',
    preset: 'lower-third',
    transition: 'slide-left',
    zoom: [1.15, 1],
  },
  {
    file: 'ciudad.mp4',
    title: 'color',
    preset: 'neon',
    transition: 'zoom',
    zoom: [1, 1.12],
  },
  { file: 'aurora.mp4', title: 'outro', preset: 'cinema', zoom: [1.12, 1] },
];

/** La música va a 100 pulsos por minuto: cada plano dura dos compases. */
const SCENE_SECONDS = 4.8;

/** Crea un montaje de muestra, editable como cualquier otro, y devuelve su identificador. */
export async function createSampleProject(
  text: SampleText,
  repository: ProjectRepository,
  mediaStore: MediaStore,
): Promise<string> {
  const [music, ...videos] = await Promise.all(
    ['musica.mp3', ...SCENES.map(({ file }) => file)].map(async (name) =>
      storeFile(await downloadFile(`/ejemplo/${name}`, name), mediaStore),
    ),
  );
  const document = buildMontage({
    name: text.name,
    scenes: SCENES.flatMap(({ zoom, transition }, index) => {
      const asset = videos[index];
      if (!asset) return [];
      const next = transition && { transition: { type: transition, seconds: 1 } };
      return [{ asset, seconds: SCENE_SECONDS, handle: 0.6, zoom, ...next }];
    }),
    titles: SCENES.map(({ title, preset }, index) => ({
      content: text.titles[title],
      preset,
      from: index * SCENE_SECONDS + 0.9,
      to: (index + 1) * SCENE_SECONDS - 0.8,
    })),
    ...(music && { music: { asset: music, fadeOut: 2 } }),
  });
  await repository.create(document);
  return document.id;
}

export async function downloadFile(url: string, name: string): Promise<File> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`No se ha podido descargar ${url}`);
  return new File([await response.blob()], name);
}

/** Pasa por la misma importación que un archivo del usuario. */
export async function storeFile(
  file: File,
  mediaStore: MediaStore,
  onProgress: (fraction: number) => void = () => undefined,
  signal: AbortSignal = new AbortController().signal,
): Promise<Asset> {
  const id = crypto.randomUUID();
  const { asset, thumbnail, peaks } = await analyzeInWorker(file, onProgress, signal);
  await mediaStore.put({ id, file, thumbnail, peaks });
  return { ...asset, id };
}
