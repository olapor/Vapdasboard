import { describe, expect, it } from 'vitest';
import { createProject, duplicateProject } from './create';
import type { CreationContext } from './create';
import { parseProjectDocument } from './parse';
import { SCHEMA_VERSION } from './schema';

function context(): CreationContext {
  let next = 0;
  return { createId: () => `id-${++next}`, now: new Date('2026-01-02T03:04:05.000Z') };
}

const project = () => createProject({ name: 'Corto' }, context());

describe('createProject', () => {
  it('crea un documento válido que sobrevive a la serialización', () => {
    const stored: unknown = JSON.parse(JSON.stringify(project()));
    expect(parseProjectDocument(stored)).toEqual({ ok: true, document: project() });
  });

  it('recorta el nombre y rechaza uno vacío', () => {
    expect(createProject({ name: '  Corto ' }, context()).name).toBe('Corto');
    expect(() => createProject({ name: '   ' }, context())).toThrow();
  });

  it.each([
    ['impar', { width: 1921 }],
    ['demasiado grande', { height: 9000 }],
    ['fps no admitidos', { frameRate: { num: 23, den: 1 } }],
    ['color mal formado', { background: 'red' }],
  ])('rechaza ajustes no válidos: %s', (_, settings) => {
    expect(() => createProject({ name: 'x', settings }, context())).toThrow();
  });
});

it('duplicateProject conserva el contenido con identidad propia', () => {
  const source = project();
  const copy = duplicateProject(source, 'Copia', {
    createId: () => 'nuevo',
    now: new Date('2026-05-05T00:00:00.000Z'),
  });
  expect(copy).toEqual({
    ...source,
    id: 'nuevo',
    name: 'Copia',
    createdAt: '2026-05-05T00:00:00.000Z',
  });
});

describe('parseProjectDocument', () => {
  it('distingue un documento de una versión posterior', () => {
    expect(parseProjectDocument({ ...project(), schemaVersion: SCHEMA_VERSION + 1 })).toMatchObject(
      {
        ok: false,
        reason: 'newer-version',
      },
    );
  });

  it.each([
    ['null', null],
    ['texto', 'hola'],
    ['sin ajustes', { ...project(), settings: undefined }],
    ['clave desconocida', { ...project(), extra: 1 }],
    ['recurso mal formado', { ...project(), assets: { a: { cualquier: 'cosa' } } }],
  ])('rechaza: %s', (_, input) => {
    expect(parseProjectDocument(input)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

describe('documentos de la versión 1', () => {
  /** Tal como los guardaba la fase 3, escrito a mano: no debe cambiar aunque cambie el esquema. */
  const clip = {
    id: 'c1',
    assetId: 'v',
    start: 705600000,
    duration: 1411200000,
    sourceIn: 28224000,
    sourceOut: 2850624000,
    speed: 2,
  };
  const track = { muted: true, hidden: false, locked: true };
  const stored = {
    schemaVersion: 1,
    id: 'p',
    name: 'Antiguo',
    createdAt: '2026-01-02T03:04:05.000Z',
    settings: {
      width: 1080,
      height: 1920,
      frameRate: { num: 25, den: 1 },
      sampleRate: 48000,
      background: '#102030',
    },
    assets: {
      v: {
        kind: 'video',
        id: 'v',
        name: 'v.mp4',
        bytes: 9,
        duration: 7056000000,
        width: 4,
        height: 2,
        averageFrameRate: 25,
        videoCodec: 'H.264',
        audio: null,
      },
    },
    tracks: [
      { ...track, id: 'a', kind: 'audio', name: 'A1', clips: [] },
      { ...track, id: 'b', kind: 'video', name: 'V1', clips: [clip] },
    ],
  };

  it('se abren con todo lo que tenían y valores que no cambian nada', () => {
    const copy: unknown = JSON.parse(JSON.stringify(stored));
    const result = parseProjectDocument(stored);
    if (!result.ok) throw new Error(result.detail);
    expect(stored).toEqual(copy);
    expect(result.document).toMatchObject({ ...stored, schemaVersion: SCHEMA_VERSION });
    expect(result.document.tracks[1]?.transitions).toEqual([]);
    expect(result.document.tracks[1]?.clips[0]).toEqual({
      ...clip,
      kind: 'media',
      transform: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
      color: { exposure: 0, contrast: 0, saturation: 0, temperature: 0, tint: 0 },
      effects: [],
      keyframes: {},
      audio: { volume: 1, fadeIn: 0, fadeOut: 0 },
    });
    expect(parseProjectDocument(result.document)).toEqual(result);
  });

  it.each([
    ['pistas que no son lista', { ...stored, tracks: 'x' }],
    ['pista nula', { ...stored, tracks: [null] }],
    [
      'clip con una clave desconocida',
      { ...stored, tracks: [{ ...stored.tracks[1], clips: [{ ...clip, otra: 1 }] }] },
    ],
  ])('siguen rechazándose si están dañados: %s', (_, input) => {
    expect(parseProjectDocument(input)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});
