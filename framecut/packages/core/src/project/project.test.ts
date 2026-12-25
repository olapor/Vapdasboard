import { describe, expect, it } from 'vitest';
import { createProject, duplicateProject } from './create';
import type { CreationContext } from './create';
import { parseProjectDocument } from './parse';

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
    expect(parseProjectDocument({ ...project(), schemaVersion: 2 })).toMatchObject({
      ok: false,
      reason: 'newer-version',
    });
  });

  it.each([
    ['null', null],
    ['texto', 'hola'],
    ['sin ajustes', { ...project(), settings: undefined }],
    ['clave desconocida', { ...project(), extra: 1 }],
    ['clips sin formato definido', { ...project(), assets: { a: { cualquier: 'cosa' } } }],
  ])('rechaza: %s', (_, input) => {
    expect(parseProjectDocument(input)).toMatchObject({ ok: false, reason: 'invalid' });
  });
});
