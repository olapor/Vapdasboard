import { describe, expect, it } from 'vitest';
import { createProject, duplicateProject } from './create';
import type { CreationContext } from './create';
import { parseProjectDocument } from './parse';
import { SCHEMA_VERSION } from './schema';
import { media, projectWith } from '../test-project';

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
      color: {
        exposure: 0,
        contrast: 0,
        saturation: 0,
        temperature: 0,
        tint: 0,
        highlights: 0,
        shadows: 0,
      },
      curves: { master: [], red: [], green: [], blue: [] },
      blend: 'normal',
      effects: [],
      keyframes: {},
      audio: { volume: 1, fadeIn: 0, fadeOut: 0 },
      framing: {
        fit: 'contain',
        crop: { left: 0, top: 0, right: 0, bottom: 0 },
        flipX: false,
        flipY: false,
        radius: 0,
      },
      chroma: null,
      animation: { in: null, out: null },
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

describe('documentos de la versión 2', () => {
  /** Escritos a mano, como los guardaba la fase 5. */
  const common = {
    start: 0,
    duration: 705600000,
    transform: { x: 0.1, y: 0, scale: 2, rotation: 3, opacity: 0.5 },
    color: { exposure: 0.1, contrast: 0, saturation: -1, temperature: 0, tint: 0 },
    effects: [{ type: 'grain', amount: 0.3 }],
    keyframes: { x: [{ time: 0, value: 1, curve: 'smooth' }] },
  };
  const image = {
    ...common,
    id: 'c1',
    kind: 'media',
    assetId: 'i',
    sourceIn: 0,
    sourceOut: 705600000,
    speed: 1,
    audio: { volume: 1, fadeIn: 0, fadeOut: 0 },
  };
  const text = {
    ...common,
    id: 't1',
    kind: 'text',
    text: {
      content: 'Hola',
      font: 'mono',
      weight: 400,
      size: 0.1,
      color: '#ff0000',
      align: 'left',
      box: '#00ff00',
    },
  };
  const track = { muted: false, hidden: false, locked: false };
  const stored = {
    ...project(),
    schemaVersion: 2,
    assets: { i: { kind: 'image', id: 'i', name: 'i.png', bytes: 1, width: 4, height: 2 } },
    tracks: [
      {
        ...track,
        id: 'v',
        kind: 'video',
        name: 'V1',
        clips: [image, { ...image, id: 'c2', start: 705600000 }],
        transitions: [{ from: 'c1', to: 'c2', type: 'slide-left', duration: 705600000 / 5 }],
      },
      { ...track, id: 't', kind: 'text', name: 'T1', clips: [text], transitions: [] },
    ],
  };

  it('conservan todo y ganan valores que no cambian la imagen', () => {
    const copy: unknown = JSON.parse(JSON.stringify(stored));
    const result = parseProjectDocument(stored);
    if (!result.ok) throw new Error(result.detail);
    expect(stored).toEqual(copy);
    expect(result.document).toMatchObject({ ...stored, schemaVersion: SCHEMA_VERSION });
    expect(result.document.tracks[1]?.clips[0]).toMatchObject({
      color: { exposure: 0.1, highlights: 0, shadows: 0 },
      blend: 'normal',
      animation: { in: null, out: null },
      text: { lineHeight: 1.2, letterSpacing: 0, boxOpacity: 1, outline: null, shadow: null },
    });
    expect(parseProjectDocument(result.document)).toEqual(result);
  });

  it.each([
    ['un ajuste de color perdido', { ...image, color: { exposure: 0 } }],
    ['color que no es un objeto', { ...image, color: 'rojo' }],
    ['texto nulo', { ...text, text: null }],
  ])('siguen rechazándose si están dañados: %s', (_, clip) => {
    const kind = clip.kind === 'text' ? 'text' : 'video';
    const damaged = {
      ...stored,
      tracks: [{ ...track, id: 'x', kind, name: 'X', clips: [clip], transitions: [] }],
    };
    expect(parseProjectDocument(damaged)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});

const without = (value: object, field: string) =>
  Object.fromEntries(Object.entries(value).filter(([key]) => key !== field));

it('los documentos de la versión 3 ganan animaciones de imagen vacías y marcadores', () => {
  const current = projectWith({ V1: [media('a', 0, 1)] }).document;
  const stored = {
    ...without(current, 'markers'),
    schemaVersion: 3,
    tracks: current.tracks.map((track) => ({
      ...track,
      clips: track.clips.map((clip) => without(clip, 'animation')),
    })),
  };
  expect(parseProjectDocument(stored)).toEqual({ ok: true, document: current });
});
