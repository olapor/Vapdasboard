import { expect, test } from '@playwright/test';
import type { WebSocketRoute } from '@playwright/test';
import { expectAccessible } from './helpers';

test('vigila un canal, apunta el momento en que se dispara el chat y lo recuerda', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript(() => localStorage.setItem('framecut-tutorial', '1'));
  let chat: WebSocketRoute | undefined;
  const heard: string[] = [];
  // Un Twitch de mentira: contesta como el de verdad.
  await page.routeWebSocket('wss://irc-ws.chat.twitch.tv/**', (socket) => {
    chat = socket;
    socket.onMessage((message) => {
      heard.push(String(message));
      const channel = /^JOIN #(\S+)/.exec(String(message))?.[1];
      if (channel) socket.send(`:justinfan1!justinfan1@justinfan1 JOIN #${channel}\r\n`);
    });
  });
  const say = (text: string, times: number) =>
    chat?.send(`:ana!ana@ana.tmi.twitch.tv PRIVMSG #canal_uno :${text}\r\n`.repeat(times));

  await page.clock.install({ time: new Date('2026-12-28T20:00:00') });
  await page.goto('/directos');
  await expect(page.getByText('Aún no hay ninguno')).toBeVisible();
  await page.getByLabel('Canal de Twitch').fill('no vale');
  await page.getByRole('button', { name: 'Vigilar', exact: true }).click();
  await expect(page.getByText('Escribe el nombre del canal')).toBeVisible();
  await expectAccessible(page);

  await page.getByLabel('Canal de Twitch').fill('https://www.twitch.tv/Canal_Uno');
  await page.getByRole('button', { name: 'Vigilar', exact: true }).click();
  const card = page.getByRole('region', { name: 'canal_uno', exact: true });
  await expect(card).toBeVisible();
  await expect.poll(() => heard.some((line) => line === 'JOIN #canal_uno')).toBe(true);
  chat?.send('PING :tmi.twitch.tv\r\n');
  await expect.poll(() => heard).toContain('PONG :tmi.twitch.tv');

  for (let step = 0; step < 14; step++) {
    say('hola', 3);
    await page.clock.runFor(5000);
  }
  say('hola', 3);
  await expect(card).toContainText(/[1-9]\d* mensajes por minuto/);
  await expect(page.getByText('Aún no hay ninguno')).toBeVisible();
  say('JAJAJA', 40);
  await page.clock.runFor(2000);
  const peak = page.getByRole('listitem').filter({ hasText: 'Risas' });
  await expect(peak).toHaveCount(1);
  await expect(peak).toContainText('a las 20:01');
  await card.getByLabel('Hora a la que empezó el directo').fill('19:00');
  await expect(peak).toContainText(/1:01:\d\d de la grabación/);
  await expectAccessible(page);
  await page.screenshot({ path: test.info().outputPath('directos.png'), fullPage: true });
  await page.getByRole('button', { name: 'Copiar la lista' }).click();
  await expect(page.getByRole('button', { name: 'Copiada' })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('canal_uno · 1:01:');

  await page.reload();
  await expect(peak).toHaveCount(1);
  await card.getByRole('button', { name: 'Dejar de vigilar canal_uno' }).click();
  await expect(card).toHaveCount(0);
  await expect(peak).toHaveCount(1);
  await page.getByRole('button', { name: 'Vaciar', exact: true }).click();
  await expect(page.getByText('Aún no hay ninguno')).toBeVisible();
});
