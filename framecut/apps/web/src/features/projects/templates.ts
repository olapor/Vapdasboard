import { FLICKS_PER_SECOND } from '@framecut/core';
import type { FilterName, FrameRate, TextFont, TransitionType } from '@framecut/core';
import type { MediaStore, ProjectRepository } from '@/data';
import { drawImage } from '@/features/editor/elements/drawing';
import { stickerDrawing } from '@/features/editor/elements/stickers';
import type { StickerName } from '@/features/editor/elements/stickers';
import { downloadSound } from '@/features/editor/sounds/catalog';
import type { MusicId } from '@/features/editor/sounds/catalog';
import type { Messages } from '@/i18n/es';
import { buildMontage } from './montage';
import type { MontageOverlay, MontageTitle } from './montage';
import { storeFile } from './sample-project';
import { createSlot } from './slot-picture';

type TemplateText = Messages['templates'];
export type TemplateId = keyof TemplateText['names'];

/** Los tiempos van en compases de la música: así los cortes y los textos caen a ritmo. */
interface TemplateScene {
  bars: number;
  transition?: TransitionType;
  zoom?: readonly [number, number];
}

interface TemplateTitle extends Omit<MontageTitle, 'content'> {
  name: keyof TemplateText['titles'];
}

interface TemplateSticker {
  name: StickerName;
  from: number;
  to: number;
  x: number;
  y: number;
  scale: number;
  rotation?: number;
}

export interface Template {
  id: TemplateId;
  width: number;
  height: number;
  music: MusicId;
  bpm: number;
  scenes: readonly TemplateScene[];
  titles: readonly TemplateTitle[];
  stickers?: readonly TemplateSticker[];
  filter?: FilterName;
  /** Con qué se anuncia al elegirla. */
  cover: { font: TextFont; colors: readonly [string, string] };
}

const VERTICAL = { width: 1080, height: 1920 };
const HORIZONTAL = { width: 1920, height: 1080 };
const TRANSITION_SECONDS = 0.5;

/** El tamaño de letra es una fracción del alto: en vertical hay que bajarlo para que quepa a lo ancho. */
export const TEMPLATES: readonly Template[] = [
  {
    id: 'social',
    ...VERTICAL,
    music: 'noche',
    bpm: 122,
    scenes: [
      { bars: 2, transition: 'zoom', zoom: [1, 1.12] },
      { bars: 1, transition: 'slide-up' },
      { bars: 1, transition: 'slide-up' },
      { bars: 2, transition: 'circle', zoom: [1.12, 1] },
      { bars: 2, zoom: [1, 1.1] },
    ],
    titles: [
      { name: 'hook', preset: 'headline', from: 0.15, to: 1.8, text: { size: 0.085 } },
      { name: 'first', preset: 'caption', from: 2.1, to: 2.9, text: { size: 0.05 } },
      { name: 'second', preset: 'caption', from: 3.1, to: 3.9, text: { size: 0.05 } },
      { name: 'third', preset: 'caption', from: 4.1, to: 5.8, text: { size: 0.05 } },
      { name: 'follow', preset: 'comic', from: 6.2, to: 8, text: { size: 0.08 } },
    ],
    stickers: [
      { name: 'fire', from: 0.4, to: 1.8, x: 0.28, y: -0.17, scale: 0.28, rotation: 12 },
      { name: 'like', from: 6.5, to: 8, x: 0, y: 0.18, scale: 0.36 },
    ],
    cover: { font: 'anton', colors: ['#ff5c8a', '#6d28d9'] },
  },
  {
    id: 'promo',
    ...HORIZONTAL,
    music: 'impulso',
    bpm: 104,
    scenes: [
      { bars: 2, transition: 'cover-left', zoom: [1, 1.1] },
      { bars: 2, transition: 'wipe-right', zoom: [1.1, 1] },
      { bars: 2, transition: 'zoom', zoom: [1, 1.1] },
      { bars: 2, zoom: [1.1, 1] },
    ],
    titles: [
      { name: 'brand', preset: 'cinema', from: 0.2, to: 1.8, text: { size: 0.1 } },
      { name: 'benefit', preset: 'lower-third', from: 2.3, to: 3.8 },
      { name: 'proof', preset: 'lower-third', from: 4.3, to: 5.8 },
      { name: 'offer', preset: 'headline', from: 6.3, to: 8, text: { size: 0.17 } },
    ],
    cover: { font: 'montserrat', colors: ['#ffb020', '#c2410c'] },
  },
  {
    id: 'vlog',
    ...HORIZONTAL,
    music: 'verano',
    bpm: 116,
    filter: 'warm',
    scenes: [
      { bars: 2, transition: 'dissolve', zoom: [1.1, 1] },
      { bars: 2, transition: 'slide-left' },
      { bars: 2, transition: 'slide-left' },
      { bars: 2, transition: 'dissolve' },
      { bars: 2, zoom: [1, 1.1] },
    ],
    titles: [
      { name: 'day', preset: 'handwritten', from: 0.3, to: 1.8 },
      { name: 'morning', preset: 'label', from: 2.3, to: 3.8 },
      { name: 'noon', preset: 'label', from: 4.3, to: 5.8 },
      { name: 'evening', preset: 'label', from: 6.3, to: 7.8 },
      { name: 'bye', preset: 'elegant', from: 8.3, to: 10 },
    ],
    stickers: [{ name: 'sun', from: 0.6, to: 1.8, x: 0.3, y: -0.26, scale: 0.24, rotation: 8 }],
    cover: { font: 'caveat', colors: ['#38bdf8', '#0f766e'] },
  },
  {
    id: 'before',
    ...VERTICAL,
    music: 'relax',
    bpm: 78,
    scenes: [
      { bars: 2, transition: 'wipe-right' },
      { bars: 3, zoom: [1, 1.08] },
    ],
    titles: [
      { name: 'before', preset: 'label', from: 0.1, to: 1.8, text: { size: 0.045 } },
      { name: 'after', preset: 'label', from: 2.2, to: 5, text: { size: 0.045 } },
    ],
    stickers: [{ name: 'sparkles', from: 2.3, to: 5, x: 0.32, y: -0.3, scale: 0.3 }],
    cover: { font: 'archivo', colors: ['#64748b', '#10b981'] },
  },
  {
    id: 'top',
    ...VERTICAL,
    music: 'impulso',
    bpm: 104,
    scenes: [
      { bars: 1, transition: 'dip-to-black', zoom: [1, 1.1] },
      { bars: 2, transition: 'cover-up' },
      { bars: 2, transition: 'cover-up' },
      { bars: 2, zoom: [1, 1.1] },
    ],
    titles: [
      { name: 'topTitle', preset: 'headline', from: 0.05, to: 0.9, text: { size: 0.085 } },
      { name: 'three', preset: 'comic', from: 1.25, to: 2.85, text: { size: 0.075 } },
      { name: 'two', preset: 'comic', from: 3.25, to: 4.85, text: { size: 0.075 } },
      { name: 'one', preset: 'comic', from: 5.25, to: 7, text: { size: 0.075 } },
    ],
    stickers: [{ name: 'trophy', from: 5.5, to: 7, x: 0, y: 0.2, scale: 0.4 }],
    cover: { font: 'bangers', colors: ['#facc15', '#b91c1c'] },
  },
];

const barSeconds = ({ bpm }: Template) => (4 * 60) / bpm;

export const templateSeconds = (template: Template) =>
  template.scenes.reduce((total, { bars }) => total + bars, 0) * barSeconds(template);

const ENTRY = { type: 'scale', duration: Math.round(FLICKS_PER_SECOND * 0.4) } as const;
const EXIT = { type: 'fade', duration: Math.round(FLICKS_PER_SECOND * 0.25) } as const;

/** Crea un proyecto ya montado, con huecos donde irán los vídeos del usuario. */
export async function createFromTemplate(
  template: Template,
  { name, frameRate }: { name: string; frameRate: FrameRate },
  text: Messages,
  repository: ProjectRepository,
  mediaStore: MediaStore,
): Promise<string> {
  const { width, height, scenes, titles, stickers = [], filter } = template;
  const bar = barSeconds(template);
  const sounds = text.library.sounds.names;
  const names = text.library.elements.stickerNames;
  const [music, slots, overlays] = await Promise.all([
    downloadSound(template.music, sounds[template.music]).then((file) =>
      storeFile(file, mediaStore),
    ),
    Promise.all(
      scenes.map((_, index) =>
        createSlot(index + 1, text.slots.name(index + 1), { width, height }, mediaStore),
      ),
    ),
    Promise.all(
      stickers.map(async (sticker): Promise<MontageOverlay> => {
        const { x, y, scale, rotation = 0, from, to } = sticker;
        return {
          asset: await storeSticker(sticker.name, names[sticker.name], mediaStore),
          from: from * bar,
          to: to * bar,
          transform: { x, y, scale, rotation, opacity: 1 },
          animation: { in: ENTRY, out: EXIT },
        };
      }),
    ),
  ]);
  const document = buildMontage({
    name,
    settings: { width, height, frameRate },
    fit: 'cover',
    scenes: scenes.flatMap(({ bars, transition, zoom }, index) => {
      const asset = slots[index];
      if (!asset) return [];
      return [
        {
          asset,
          seconds: bars * bar,
          ...(zoom && { zoom }),
          ...(filter && { filter }),
          ...(transition && { transition: { type: transition, seconds: TRANSITION_SECONDS } }),
        },
      ];
    }),
    titles: titles.map(({ name: title, from, to, ...rest }) => ({
      ...rest,
      content: text.templates.titles[title],
      from: from * bar,
      to: to * bar,
    })),
    overlays,
    music: { asset: music, fadeOut: 1.5 },
  });
  await repository.create(document);
  return document.id;
}

async function storeSticker(name: StickerName, title: string, mediaStore: MediaStore) {
  const drawing = stickerDrawing(name);
  if (!drawing) throw new Error(`No existe la pegatina ${name}`);
  const { file, analysis } = await drawImage(drawing, title);
  const id = crypto.randomUUID();
  await mediaStore.put({ id, file, thumbnail: analysis.thumbnail, peaks: null });
  if (analysis.asset.kind !== 'image') throw new Error('Una pegatina siempre es una imagen');
  return { ...analysis.asset, id, element: { kind: 'sticker' as const, name } };
}
