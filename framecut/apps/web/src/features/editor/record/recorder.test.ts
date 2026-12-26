import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Capture } from './capture';
import { levelFraction } from './level-meter';
import { COUNTDOWN, createRecorder } from './recorder';
import type { RecorderOptions } from './recorder';
import { recordingName } from './recording-name';

const VOICE = { mode: 'voice', microphone: true } as const;

function setup(overrides: Partial<RecorderOptions> = {}) {
  let end = () => undefined as void;
  let breakRecording: (error: unknown) => void = () => undefined;
  const release = vi.fn();
  const capture: Capture = {
    audio: {} as MediaStreamTrack,
    level: () => 0,
    onEnded: (listener) => {
      end = listener;
    },
    release,
  };
  const recording = {
    extension: 'm4a',
    mimeType: 'audio/mp4',
    bytes: () => 1,
    failed: new Promise<unknown>((resolve) => {
      breakRecording = resolve;
    }),
    finish: vi.fn(() => Promise.resolve(new Blob(['hola']))),
    cancel: vi.fn(() => Promise.resolve()),
  };
  const importFile = vi.fn<(file: File) => Promise<boolean>>(() => Promise.resolve(true));
  const rescue = vi.fn();
  const releaseScreen = vi.fn();
  const recorder = createRecorder({
    openCapture: () => Promise.resolve(capture),
    startRecording: () => Promise.resolve(recording),
    createFile: () => Promise.reject(new Error('Ventana privada')),
    importFile,
    rescue,
    keepScreenOn: () => releaseScreen,
    ...overrides,
  });
  const status = () => recorder.store.getState().status;
  const record = async () => {
    await recorder.open(VOICE);
    const begun = recorder.begin('Voz', undefined);
    await vi.advanceTimersByTimeAsync(COUNTDOWN * 1000);
    await begun;
  };
  return {
    ...{ recorder, status, record, recording, release, releaseScreen, importFile, rescue },
    end: () => end(),
    breakRecording: (error: unknown) => breakRecording(error),
  };
}

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('grabar', () => {
  it('cuenta atrás, graba, importa y suelta los dispositivos', async () => {
    const { recorder, status, record, release, releaseScreen, importFile } = setup();
    recorder.show();
    expect(status()).toBe('choosing');
    await record();
    expect(status()).toBe('recording');
    expect(release).not.toHaveBeenCalled();
    recorder.close();
    expect(status()).toBe('recording'); // Cerrar la ventana no estropea la toma.
    await recorder.finish();
    expect(release).toHaveBeenCalled();
    expect(releaseScreen).toHaveBeenCalled();
    const [file] = importFile.mock.calls[0] ?? [];
    expect(file).toMatchObject({ name: 'Voz.m4a', type: 'audio/mp4', size: 4 });
    expect(status()).toBe('closed');
  });

  it('suelta los dispositivos al cancelar en cualquier momento', async () => {
    const { recorder, status, record, release, recording, importFile } = setup();
    await recorder.open(VOICE);
    recorder.close();
    expect(release).toHaveBeenCalledTimes(1);

    await recorder.open(VOICE);
    void recorder.begin('Voz', undefined);
    await vi.advanceTimersByTimeAsync(1000);
    recorder.discard();
    await vi.advanceTimersByTimeAsync(5000);
    expect(status()).toBe('choosing');
    expect(release).toHaveBeenCalledTimes(2);

    await record();
    recorder.dispose();
    await vi.advanceTimersByTimeAsync(0);
    expect(recording.cancel).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(3);
    expect(importFile).not.toHaveBeenCalled();
  });

  it('los suelta si el permiso llega cuando ya se ha cerrado', async () => {
    let allow: (capture: Capture) => void = () => undefined;
    const release = vi.fn();
    const { recorder, status } = setup({
      openCapture: () => new Promise((resolve) => (allow = resolve)),
    });
    const opening = recorder.open(VOICE);
    recorder.close();
    allow({ level: () => 0, onEnded: () => undefined, release });
    await opening;
    expect(release).toHaveBeenCalled();
    expect(status()).toBe('closed');
  });

  it('dejar de compartir termina la toma; antes de empezar, avisa', async () => {
    const { recorder, record, end, importFile } = setup();
    await record();
    end();
    await vi.advanceTimersByTimeAsync(0);
    expect(importFile).toHaveBeenCalledTimes(1);
    await recorder.open(VOICE);
    end();
    expect(recorder.store.getState()).toEqual({ status: 'choosing', problem: 'busy' });
  });

  it('si el codificador falla, conserva lo grabado', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { recorder, record, breakRecording, importFile } = setup();
    await record();
    breakRecording(new Error('codificador'));
    await vi.advanceTimersByTimeAsync(0);
    expect(importFile).toHaveBeenCalledTimes(1);
    expect(recorder.store.getState()).toEqual({ status: 'choosing', problem: 'interrupted' });
  });

  it('si no se puede importar, la rescata', async () => {
    const { recorder, record, rescue } = setup({ importFile: () => Promise.resolve(false) });
    await record();
    await recorder.finish();
    expect(rescue).toHaveBeenCalledTimes(1);
    expect(recorder.store.getState()).toEqual({ status: 'choosing', problem: 'not-imported' });
  });

  it('dice por qué no ha podido abrir el dispositivo', async () => {
    const { recorder } = setup({
      openCapture: () => Promise.reject(new DOMException('no', 'NotAllowedError')),
    });
    await recorder.open(VOICE);
    expect(recorder.store.getState()).toEqual({ status: 'choosing', problem: 'denied' });
  });
});

it('nombra las grabaciones por su fecha local', () => {
  expect(recordingName('Voz', new Date(2026, 0, 3, 9, 5, 7))).toBe('Voz 2026-01-03 09.05.07');
});

it('muestra el nivel en decibelios', () => {
  expect(levelFraction(0)).toBe(0);
  expect(levelFraction(1)).toBe(1);
  expect(levelFraction(0.1)).toBeCloseTo(2 / 3);
});
