import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import { parseSubtitles, subtitleClips } from '@framecut/core';
import type { Command, Cue, ExecuteOptions, ProjectDocument } from '@framecut/core';
import { decodeSubtitles } from './decode-subtitles';

export type SubtitleNotice =
  | { status: 'imported'; name: string; count: number; discarded: number; track: string }
  | { status: 'failed'; name: string };

interface SubtitleImporterOptions {
  document: () => ProjectDocument;
  execute: (command: Command, options?: ExecuteOptions) => void;
  onImported: (clipId: string) => void;
}

export interface SubtitleImporter {
  /** Resultado de los últimos archivos añadidos. */
  store: StoreApi<{ notices: readonly SubtitleNotice[] }>;
  add: (files: readonly File[]) => Promise<void>;
  /** Coloca subtítulos que no vienen de un archivo. `false` si no hay ninguno. */
  place: (name: string, cues: readonly Cue[]) => boolean;
  dismiss: () => void;
}

/** Unas 30 veces los subtítulos de una película. Más es otro tipo de archivo. */
const MAX_BYTES = 4_000_000;

/** Coloca cada archivo en una pista de texto nueva: nunca pisa lo que ya hay. */
export function createSubtitleImporter({
  document,
  execute,
  onImported,
}: SubtitleImporterOptions): SubtitleImporter {
  const store = createStore<{ notices: readonly SubtitleNotice[] }>(() => ({ notices: [] }));
  const createId = () => crypto.randomUUID();

  const read = async (file: File): Promise<SubtitleNotice> => {
    const { name } = file;
    if (file.size > MAX_BYTES) return { status: 'failed', name };
    const { cues, discarded } = parseSubtitles(
      decodeSubtitles(new Uint8Array(await file.arrayBuffer())),
    );
    return place(name, cues, discarded);
  };

  const place = (name: string, cues: readonly Cue[], discarded = 0): SubtitleNotice => {
    const clips = subtitleClips(cues, document().settings.frameRate, createId);
    const [first] = clips;
    if (!first) return { status: 'failed', name };
    const trackId = createId();
    const mergeKey = `subtitles-${trackId}`; // Pista y clips se deshacen a la vez.
    execute({ type: 'tracks.add', payload: { id: trackId, kind: 'text' } }, { mergeKey });
    execute(
      { type: 'clips.add', payload: { items: clips.map((clip) => ({ trackId, clip })) } },
      { mergeKey },
    );
    onImported(first.id);
    const track = document().tracks.find(({ id }) => id === trackId)?.name ?? '';
    return { status: 'imported', name, count: clips.length, discarded, track };
  };

  return {
    store,
    async add(files) {
      if (files.length === 0) return;
      const notices: SubtitleNotice[] = [];
      for (const file of files) {
        notices.push(
          await read(file).catch((error: unknown) => {
            console.error(error);
            return { status: 'failed' as const, name: file.name };
          }),
        );
      }
      store.setState({ notices });
    },
    place(name, cues) {
      const notice = place(name, cues);
      if (notice.status === 'failed') return false;
      store.setState({ notices: [notice] });
      return true;
    },
    dismiss: () => store.setState({ notices: [] }),
  };
}
