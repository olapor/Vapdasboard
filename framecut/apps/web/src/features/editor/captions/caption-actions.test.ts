import { describe, expect, it } from 'vitest';
import { createProject, createTextClip, execute, createEditState } from '@framecut/core';
import type { ProjectDocument, TextClip } from '@framecut/core';
import { captionSlot, captionTrack } from './caption-actions';
import { decodeSubtitles } from './decode-subtitles';
import { createSubtitleImporter } from './subtitle-importer';

const clip = (id: string, start: number, duration: number): TextClip =>
  createTextClip({ id, start, duration, preset: 'subtitle', content: id });

const project = () =>
  createProject({ name: 'x' }, { createId: () => crypto.randomUUID(), now: new Date(0) });

it('busca el primer hueco desde el cabezal', () => {
  const clips = [clip('a', 10, 10), clip('b', 20, 10), clip('c', 35, 5)];
  expect(captionSlot(clips, 0, 1, 100)).toEqual({ start: 0, duration: 10 });
  expect(captionSlot(clips, 12, 1, 100)).toEqual({ start: 30, duration: 5 });
  expect(captionSlot(clips, 12, 6, 100)).toEqual({ start: 40, duration: 100 });
  expect(captionSlot(clips, 50, 1, 7)).toEqual({ start: 50, duration: 7 });
  expect(captionSlot([], 3, 1, 7)).toEqual({ start: 3, duration: 7 });
});

it('elige la pista de lo seleccionado, después la elegida y después la más llena', () => {
  const flags = { muted: false, hidden: false, locked: false, transitions: [], name: 'T' };
  const tracks: ProjectDocument['tracks'] = [
    { ...flags, id: 'T1', kind: 'text', clips: [clip('a', 0, 1)] },
    { ...flags, id: 'T2', kind: 'text', clips: [clip('b', 0, 1), clip('c', 1, 1)] },
    { ...flags, id: 'V1', kind: 'video', clips: [] },
  ];
  expect(captionTrack({ tracks }, null, undefined)?.id).toBe('T2');
  expect(captionTrack({ tracks }, null, 'T1')?.id).toBe('T1');
  expect(captionTrack({ tracks }, { kind: 'clips', ids: ['b'] }, 'T1')?.id).toBe('T2');
  expect(captionTrack({ tracks }, null, 'V1')?.id).toBe('T2');
  expect(captionTrack({ tracks: [] }, null, undefined)).toBeUndefined();
});

describe('importar archivos', () => {
  const setup = () => {
    let state = createEditState(project());
    const selected: string[] = [];
    const importer = createSubtitleImporter({
      document: () => state.document,
      execute: (command, options) => {
        state = execute(state, command, options);
      },
      onImported: (id) => selected.push(id),
    });
    return { importer, selected, state: () => state };
  };
  const srt = '1\n00:00:01,000 --> 00:00:02,000\nHola\n\n2\n00:00:03,000 --> 00:00:02,000\nMal\n';

  it('crea una pista por archivo, en un solo paso de deshacer', async () => {
    const { importer, selected, state } = setup();
    const before = state().document.tracks.length;
    await importer.add([new File([srt], 'a.srt'), new File([srt], 'b.srt')]);
    expect(state().document.tracks).toHaveLength(before + 2);
    expect(state().past).toHaveLength(2);
    expect(selected).toHaveLength(2);
    expect(importer.store.getState().notices).toMatchObject([
      { status: 'imported', name: 'a.srt', count: 1, discarded: 1 },
      { status: 'imported', name: 'b.srt' },
    ]);
  });

  it('dice qué archivo no vale y no toca el proyecto', async () => {
    const { importer, state } = setup();
    const { document } = state();
    await importer.add([new File(['hola'], 'nota.srt')]);
    expect(state().document).toBe(document);
    expect(importer.store.getState().notices).toEqual([{ status: 'failed', name: 'nota.srt' }]);
    importer.dismiss();
    expect(importer.store.getState().notices).toEqual([]);
  });
});

it('reconoce la codificación', () => {
  const latin = Uint8Array.from([0x41, 0xf1, 0x6f, 0x73]);
  expect(decodeSubtitles(latin)).toBe('Años');
  expect(decodeSubtitles(new TextEncoder().encode('Años'))).toBe('Años');
  expect(decodeSubtitles(Uint8Array.from([0xff, 0xfe, 0x41, 0, 0xf1, 0]))).toBe('Añ');
});
