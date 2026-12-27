import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Camera } from './camera';
import { createStudio } from './studio';
import type { Take } from './take';

const SIZE = () => ({ width: 1080, height: 1920 });
const file = new File(['x'], 'Toma.mp4', { type: 'video/mp4' });

function setup() {
  let lost: () => void = () => undefined;
  const release = vi.fn();
  const openCamera = vi.fn(() =>
    Promise.resolve({
      release,
      onLost: (listener: () => void) => {
        lost = listener;
      },
    } as unknown as Camera),
  );
  const take = {
    bytes: vi.fn(() => 0),
    limit: 100,
    failed: new Promise<never>(() => undefined),
    finish: vi.fn(() => Promise.resolve(file)),
    cancel: vi.fn(() => Promise.resolve()),
  } satisfies Take;
  const screenOff = vi.fn();
  const startTake = vi.fn(() => Promise.resolve<Take>(take));
  const studio = createStudio({ openCamera, startTake, keepScreenOn: () => screenOff });
  const status = () => studio.store.getState().status;
  const record = async () => {
    await studio.open();
    void studio.begin('Toma', SIZE);
    await vi.advanceTimersByTimeAsync(3000);
    expect(status()).toBe('recording');
  };
  return {
    ...{ studio, status, record, openCamera, startTake, take, release, screenOff },
    lose: () => lost(),
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('graba, suelta la cámara y enseña el resultado', async () => {
  const { studio, record, release, screenOff } = setup();
  await record();
  await studio.finish();
  expect(studio.store.getState()).toMatchObject({ status: 'review', file });
  expect(studio.store.getState()).not.toHaveProperty('notice');
  expect(release).toHaveBeenCalledOnce();
  expect(screenOff).toHaveBeenCalledOnce();
});

it('cancelar la cuenta atrás no graba', async () => {
  const { studio, status, startTake } = setup();
  await studio.open();
  void studio.begin('Toma', SIZE);
  await vi.advanceTimersByTimeAsync(1500);
  studio.cancelCountdown();
  await vi.advanceTimersByTimeAsync(5000);
  expect(status()).toBe('ready');
  expect(startTake).not.toHaveBeenCalled();
});

it('si el sistema corta la cámara, conserva lo grabado', async () => {
  const { studio, record, lose } = setup();
  await record();
  lose();
  await vi.advanceTimersByTimeAsync(0);
  expect(studio.store.getState()).toMatchObject({ status: 'review', notice: 'interrupted' });
});

it('para al llegar al máximo', async () => {
  const { studio, record, take } = setup();
  await record();
  take.bytes.mockReturnValue(101);
  await vi.advanceTimersByTimeAsync(1000);
  expect(studio.store.getState()).toMatchObject({ status: 'review', notice: 'long' });
});

it('al ocultarse suelta la cámara y al volver la abre', async () => {
  const { studio, status, release, openCamera } = setup();
  await studio.open();
  studio.setHidden(true);
  expect(status()).toBe('paused');
  expect(release).toHaveBeenCalledOnce();
  studio.setHidden(false);
  await vi.advanceTimersByTimeAsync(0);
  expect(status()).toBe('ready');
  expect(openCamera).toHaveBeenCalledTimes(2);
});

it('si se cierra mientras pide permiso, la cámara no se queda encendida', async () => {
  const { studio, release } = setup();
  const opening = studio.open();
  studio.dispose();
  await opening;
  expect(release).toHaveBeenCalledOnce();
});

it('cerrar a mitad de una toma la cancela', async () => {
  const { studio, record, take, release } = setup();
  await record();
  studio.dispose();
  expect(take.cancel).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledOnce();
});

it('explica por qué no se abre la cámara', async () => {
  const { studio, openCamera } = setup();
  openCamera.mockRejectedValueOnce(new DOMException('', 'NotAllowedError'));
  await studio.open();
  expect(studio.store.getState()).toEqual({ status: 'problem', problem: 'denied' });
});
