import { expect, it } from 'vitest';
import { parseProjectDocument } from '../project/parse';
import { FLICKS_PER_SECOND } from '../time';
import { media, projectWith, run } from '../test-project';
import { createEditState } from '../commands/history';

// Fallo 3 de docs/auditoria-fases-1-5.md. Al corregirlo, cambiar `it.fails` por `it`.
it.fails('un clip corto sigue siendo válido tras cambiar los fps dos veces y dividirlo', () => {
  const { document } = projectWith({ V1: [media('corto', 0, 1 / 30)] });
  const settings = { ...document.settings, frameRate: { num: 30, den: 1 } };
  const state = run(
    createEditState({ ...document, settings }),
    { type: 'project.updateSettings', payload: { frameRate: { num: 24, den: 1 } } },
    { type: 'project.updateSettings', payload: { frameRate: { num: 60, den: 1 } } },
    {
      type: 'clips.split',
      payload: { time: FLICKS_PER_SECOND / 30, splits: [{ clipId: 'corto', newId: 'resto' }] },
    },
  );
  expect(parseProjectDocument(state.document)).toMatchObject({ ok: true });
});
