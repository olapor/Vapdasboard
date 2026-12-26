import { expect, test } from '@playwright/test';
import { createProject, expectAccessible } from './helpers';

const card = (name: string) => ({ name, exact: true });

test('primer uso: de la pantalla vacía a un proyecto que persiste', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Crea tu primer proyecto' })).toBeVisible();
  await expectAccessible(page);

  await createProject(page, 'Boda de Ana', 'Vertical');
  await page.getByRole('link', { name: 'Volver a Proyectos' }).click();
  await expect(page.getByRole('link', card('Boda de Ana'))).toBeVisible();
  await expect(page.getByText('1080 × 1920')).toBeVisible();
  await expectAccessible(page);

  await page.reload();
  await page.getByRole('link', card('Boda de Ana')).click();
  await expect(page.getByLabel('Nombre del proyecto')).toHaveValue('Boda de Ana');
});

test('renombrar, duplicar y eliminar', async ({ page }) => {
  await createProject(page, 'Original');
  await page.goto('/');

  await page.getByRole('button', { name: 'Opciones de Original' }).click();
  await page.getByRole('menuitem', { name: 'Cambiar nombre' }).click();
  await page.getByRole('textbox', { name: 'Nombre' }).fill('   ');
  await page.getByRole('button', { name: 'Guardar nombre' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'vacío' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Nombre' }).fill('Definitivo');
  await page.getByRole('button', { name: 'Guardar nombre' }).click();
  await expect(page.getByRole('link', card('Definitivo'))).toBeVisible();

  await page.getByRole('button', { name: 'Opciones de Definitivo' }).click();
  await page.getByRole('menuitem', { name: 'Duplicar' }).click();
  await expect(page.getByRole('link', card('Definitivo (copia)'))).toBeVisible();

  const remove = async (confirm: string) => {
    await page.getByRole('button', { name: 'Opciones de Definitivo', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Eliminar' }).click();
    await expect(page.getByRole('alertdialog')).toBeVisible();
    await page.getByRole('button', { name: confirm }).click();
  };
  await remove('Cancelar');
  await expect(page.getByRole('link', card('Definitivo'))).toBeVisible();
  await remove('Eliminar proyecto');
  await expect(page.getByRole('link', card('Definitivo'))).toBeHidden();
  await page.reload();
  await expect(page.getByRole('link', card('Definitivo (copia)'))).toBeVisible();
  await expect(page.getByRole('link', card('Definitivo'))).toBeHidden();
});

test('no crea un proyecto sin nombre', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Nuevo proyecto' }).click();
  await expect(page.getByRole('textbox', { name: 'Nombre' })).toBeFocused();
  await expectAccessible(page);
  await page.getByRole('textbox', { name: 'Nombre' }).fill('  ');
  await page.getByRole('button', { name: 'Crear proyecto' }).click();
  await expect(page.getByText('Escribe un nombre para el proyecto.')).toBeVisible();
  await expect(page).toHaveURL('/');
});

test('si el almacenamiento está bloqueado, lo dice', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => {
      throw new DOMException('Bloqueado', 'SecurityError');
    };
  });
  await page.goto('/');
  await expect(page.getByText('no permite acceder a su almacenamiento')).toBeVisible();
});

test('un proyecto inexistente y una ruta inexistente ofrecen salida', async ({ page }) => {
  await page.goto('/editor/no-existe');
  await expect(
    page.getByRole('heading', { name: 'Este proyecto no está en este navegador' }),
  ).toBeVisible();
  await page.goto('/no-existe');
  await page.getByRole('link', { name: 'Ir a Proyectos' }).click();
  await expect(page).toHaveURL('/');
});
