import { expect, it, vi } from 'vitest';
import { createMediaClip, createProject, execute, createEditState } from '@framecut/core';
import type { Asset, Cue } from '@framecut/core';
import type { TranscribeResponse } from './transcribe.worker';
import { createTranscriber, isTranscribing } from './transcriber';

const voice: Asset = {
  ...{ kind: 'audio', id: 'voz', name: 'voz.mp3', bytes: 1, duration: 1000 },
  audio: { codec: 'MP3', channels: 1, sampleRate: 22050 },
};

function setup({ sound = true } = {}) {
  let edit = createEditState(
    createProject({ name: 'P' }, { createId: () => 'p', now: new Date(0) }),
  );
  if (sound) {
    edit = execute(edit, { type: 'assets.add', payload: { assets: [voice] } });
    edit = execute(edit, { type: 'tracks.add', payload: { id: 'a', kind: 'audio' } });
    const clip = createMediaClip({
      ...{ id: 'c', assetId: 'voz', start: 0, duration: 1000 },
      ...{ sourceIn: 0, sourceOut: 1000, speed: 1 },
    });
    edit = execute(edit, { type: 'clips.add', payload: { items: [{ trackId: 'a', clip }] } });
  }
  const worker = {
    postMessage: vi.fn(),
    terminate: vi.fn(),
    onmessage: undefined as ((event: { data: TranscribeResponse }) => void) | undefined,
  };
  const release = vi.fn();
  const place = vi.fn((_name: string, cues: readonly Cue[]) => cues.length > 0);
  const transcriber = createTranscriber({
    document: () => edit.document,
    place,
    keepScreenOn: () => release,
    createWorker: () => worker as unknown as Worker,
  });
  return {
    transcriber,
    worker,
    place,
    release,
    status: () => transcriber.store.getState(),
    reply: (data: TranscribeResponse) => worker.onmessage?.({ data }),
  };
}

it('coloca lo que se ha oído y libera la memoria', () => {
  const { transcriber, worker, place, release, status, reply } = setup();
  transcriber.start('es', 'phrases', 'Automáticos');
  expect(worker.postMessage).toHaveBeenCalledOnce();
  reply({ type: 'downloading', loaded: 1, total: 4 });
  expect(status()).toMatchObject({ status: 'downloading', loaded: 1 });
  reply({ type: 'listening', done: 0, total: 9 });
  expect(isTranscribing(status())).toBe(true);
  reply({ type: 'done', words: [{ start: 0, end: 2, text: ' Hola.' }] });
  expect(place).toHaveBeenCalledWith('Automáticos', [expect.objectContaining({ text: 'Hola.' })]);
  expect(status()).toEqual({ status: 'idle' });
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledOnce();
});

it('avisa si nadie habla o si falla, y se puede volver a empezar', () => {
  const { transcriber, worker, status, reply } = setup();
  transcriber.start('es', 'phrases', '');
  reply({ type: 'done', words: [{ start: 0, end: 2, text: '[Música]' }] });
  expect(status()).toEqual({ status: 'failed', code: 'silence' });
  transcriber.start('es', 'phrases', '');
  reply({ type: 'failed', code: 'network' });
  expect(status()).toEqual({ status: 'failed', code: 'network' });
  transcriber.dismiss();
  expect(status()).toEqual({ status: 'idle' });
  expect(worker.terminate).toHaveBeenCalledTimes(2);
});

it('al cancelar para el Worker y no toca el proyecto', () => {
  const { transcriber, worker, place, status } = setup();
  transcriber.start('es', 'phrases', '');
  transcriber.cancel();
  expect(worker.terminate).toHaveBeenCalledOnce();
  expect(place).not.toHaveBeenCalled();
  expect(status()).toEqual({ status: 'idle' });
});

it('sin sonido no arranca', () => {
  const { transcriber, worker, status } = setup({ sound: false });
  transcriber.start('es', 'phrases', '');
  expect(worker.postMessage).not.toHaveBeenCalled();
  expect(status()).toEqual({ status: 'idle' });
});
