import { chromium } from 'playwright-core';
import type { Page } from 'playwright-core';
import { abortable } from '../abort';
import { RenderFailure } from '../failure';
import type { PageApi, PageJob, PageOutcome } from '../protocol';
import { childEnvironment } from './environment';

export interface BrowserOptions {
  /** Sin él se usa el Chromium que instala Playwright. */
  chromium: string | undefined;
  sandbox: boolean;
}

export interface StageBrowser {
  pid: number;
  /** Abre la página, le entrega los archivos y espera a que termine. */
  run: (url: string, job: PageJob, files: string[]) => Promise<PageOutcome>;
  kill: () => Promise<void>;
}

const START_TIMEOUT = 60_000;

/**
 * Chromium propio de un trabajo: dos usuarios nunca comparten proceso ni perfil. `host` es la única
 * dirección que alcanza.
 */
export async function launchBrowser(
  host: string,
  { chromium: executablePath, sandbox }: BrowserOptions,
  onMessage: (text: string) => void,
): Promise<StageBrowser> {
  const server = await chromium
    .launchServer({
      ...(executablePath !== undefined && { executablePath }),
      headless: true,
      chromiumSandbox: sandbox,
      env: childEnvironment(),
      timeout: START_TIMEOUT,
      // El worker decide qué hacer con cada señal.
      handleSIGINT: false,
      handleSIGTERM: false,
      handleSIGHUP: false,
      // La página libera a mano la memoria de los fotogramas ya enviados.
      args: [...isolation(host), '--js-flags=--expose-gc'],
    })
    .catch((error: unknown) => {
      throw new RenderFailure('browser-failed', undefined, { cause: error });
    });
  return {
    pid: server.process().pid ?? -1,
    async run(url, job, files) {
      try {
        const browser = await chromium.connect(server.wsEndpoint());
        const page = await browser.newPage({ serviceWorkers: 'block', acceptDownloads: false });
        page.on('console', (message) => {
          if (message.type() === 'error') onMessage(message.text());
        });
        const crash = new Promise<never>((_, reject) => {
          page.on('crash', () => reject(new Error('La página se ha caído')));
        });
        crash.catch(() => undefined); // Puede caerse antes de que nadie espere.
        await page.goto(url);
        await importFiles(page, files);
        const result = page.evaluate(
          (value) => (globalThis as unknown as PageApi).renderJob(value),
          job,
        );
        return await Promise.race([result, crash]);
      } catch (error) {
        throw new RenderFailure('browser-failed', undefined, { cause: error });
      }
    },
    kill: () => server.kill(),
  };
}

/**
 * Todo lo que no sea `host` pasa por el proxy, que es el propio servidor local y lo rechaza. Se aplica
 * en el proceso de red de Chromium, así que alcanza también a lo que no controla la página.
 */
const isolation = (host: string): string[] => [
  `--proxy-server=http://${host}`,
  `--proxy-bypass-list=<-loopback>;${host}`,
  '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1',
  '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
  '--disable-background-networking',
];

/**
 * `setInputFiles` copiaría cada archivo a otra carpeta. Con el protocolo, Chromium abre el original y
 * lee solo los fragmentos que hacen falta.
 */
async function importFiles(page: Page, files: string[]): Promise<void> {
  if (files.length === 0) return;
  const session = await page.context().newCDPSession(page);
  const { root } = await session.send('DOM.getDocument');
  const { nodeId } = await session.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: '#media',
  });
  await session.send('DOM.setFileInputFiles', { nodeId, files });
  await session.detach();
}

export const runInBrowser = (
  browser: StageBrowser,
  signal: AbortSignal,
  ...request: Parameters<StageBrowser['run']>
): Promise<PageOutcome> => abortable(browser.run(...request), signal);
