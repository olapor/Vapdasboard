import { expect, test } from '@playwright/test';
import { createProject, openTab } from './helpers';

test('sin la clave en el servidor, la IA no se menciona ni responde', async ({ page, request }) => {
  await createProject(page, 'Sin IA');
  await openTab(page, 'Subtítulos');
  await page
    .getByRole('button', { name: /^(Escribir aquí|Añadir en el cabezal)/ })
    .first()
    .click();
  await expect(page.getByRole('textbox', { name: 'Texto del subtítulo 1' })).toBeVisible();
  await expect(page.getByText(/\bIA\b/)).toHaveCount(0);
  expect((await request.get('/api/ia')).status()).toBe(404);
  expect((await request.post('/api/ia', { data: { kind: 'fix', lines: ['a'] } })).status()).toBe(
    404,
  );
});
