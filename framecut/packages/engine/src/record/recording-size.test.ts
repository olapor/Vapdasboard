import { expect, it } from 'vitest';
import { recordingSize } from './recording-size';

it('reduce a 1920 de lado mayor y deja los lados pares', () => {
  expect(recordingSize({ width: 1280, height: 720 })).toEqual({ width: 1280, height: 720 });
  expect(recordingSize({ width: 3840, height: 2160 })).toEqual({ width: 1920, height: 1080 });
  expect(recordingSize({ width: 1080, height: 2340 })).toEqual({ width: 886, height: 1920 });
  expect(recordingSize({ width: 1001, height: 777 })).toEqual({ width: 1000, height: 776 });
  expect(recordingSize({ width: 1, height: 1 })).toEqual({ width: 2, height: 2 });
});
