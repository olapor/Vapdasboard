import { describe, expect, it } from 'vitest';
import {
  clampSetting,
  clock,
  countWords,
  DEFAULT_SETTINGS,
  parseSettings,
  scrollOffset,
  scrollSpeed,
  speakingSeconds,
} from './prompt';

describe('tiempo hablado', () => {
  it('cuenta palabras y no signos sueltos', () => {
    expect(countWords('  Hola, ¿qué tal?\n\n– Bien … 24 horas ')).toBe(6);
    expect(countWords(' \n ')).toBe(0);
  });
  it('calcula a 140 palabras por minuto', () => {
    expect(speakingSeconds('palabra '.repeat(140))).toBe(60);
    expect(speakingSeconds('palabra '.repeat(70))).toBe(30);
    expect(speakingSeconds('')).toBe(0);
  });
  it.each([
    [0, '0:00'],
    [9.9, '0:09'],
    [75, '1:15'],
    [-1, '0:00'],
  ])('escribe %s segundos como %s', (seconds, text) => {
    expect(clock(seconds)).toBe(text);
  });
});

describe('avance del texto', () => {
  it('pasa entero en lo que se tarda en leerlo, sea cual sea la letra', () => {
    for (const height of [1200, 2400]) {
      expect(height / scrollSpeed(height, 140, 140)).toBeCloseTo(60);
    }
    expect(scrollSpeed(1000, 0, 140)).toBe(0);
  });
  it('avanza con el tiempo y se para al final', () => {
    expect(scrollOffset(10, 50, 40, 1000)).toBeCloseTo(12);
    expect(scrollOffset(999, 50, 40, 1000)).toBe(1000);
    expect(scrollOffset(0, 50, 40, -5)).toBe(0);
  });
  it('no salta tras un parón ni retrocede', () => {
    expect(scrollOffset(0, 60_000, 40, 1000)).toBeCloseTo(4);
    expect(scrollOffset(10, -5, 40, 1000)).toBe(10);
  });
});

describe('ajustes', () => {
  it('respeta los topes', () => {
    expect(clampSetting('speed', 500)).toBe(220);
    expect(clampSetting('size', 1)).toBe(24);
  });
  it('recupera lo que valga de lo guardado', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ speed: 100, size: 'x' })).toEqual({ ...DEFAULT_SETTINGS, speed: 100 });
  });
});
