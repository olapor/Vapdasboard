import { createSceneRenderer, RenderError } from '@framecut/engine';
import type { SceneRenderer, SourceProblem } from '@framecut/engine';
import type { ProjectDocument } from '@framecut/core';
import { mediaStore } from '@/data';
import { loadDocumentFonts, registerFonts } from './fonts';
import type { FontFile } from './fonts';

export type RenderRequest =
  | { type: 'init'; canvas: OffscreenCanvas; fonts: FontFile[] }
  | { type: 'document'; document: ProjectDocument }
  | { type: 'render'; id: number; time: number; width: number; height: number; live: boolean }
  /** Reúne fotogramas para reproducir desde `time`. */
  | { type: 'prepare'; run: number; time: number }
  /** Compone un fotograma a tamaño completo, aparte del monitor. */
  | { type: 'snapshot'; id: number; time: number }
  | { type: 'stop' };

export type RenderResponse =
  | { type: 'ready' }
  /** Este navegador no puede componer vídeo aquí. */
  | { type: 'unsupported' }
  /** `drawn` es falso si aún faltaba algún fotograma y se conserva la imagen anterior. */
  | { type: 'rendered'; id: number; drawn: boolean; problems: SourceProblem[] }
  | { type: 'prepared'; run: number }
  /** Sin `picture`, no se ha podido componer entero. */
  | { type: 'snapshot'; id: number; picture?: Blob }
  | { type: 'context'; lost: boolean };

type Job = Extract<RenderRequest, { type: 'render' }>;

const load = async (assetId: string) => (await mediaStore.get(assetId))?.file;

const post = (response: RenderResponse) => self.postMessage(response);

let renderer: SceneRenderer | undefined;
/** Último documento cuyas letras ya están cargadas. */
let lettered: ProjectDocument | undefined;
let project: ProjectDocument | undefined;
/** Solo se guarda la última petición: al buscar, las intermedias que no dé tiempo a dibujar sobran. */
let next: Job | undefined;
let busy = false;

self.onmessage = ({ data }: MessageEvent<RenderRequest>) => {
  switch (data.type) {
    case 'init':
      init(data.canvas, data.fonts);
      break;
    case 'document':
      project = data.document;
      break;
    case 'render':
      next = data;
      void work();
      break;
    case 'prepare':
      if (project) {
        void renderer?.prepare(project, data.time).then(() => {
          post({ type: 'prepared', run: data.run });
        });
      }
      break;
    case 'snapshot':
      void snapshot(data.time).then((picture) => {
        post({ type: 'snapshot', id: data.id, ...(picture && { picture }) });
      });
      break;
    case 'stop':
      renderer?.stop();
      break;
  }
};

function init(canvas: OffscreenCanvas, fonts: FontFile[]) {
  try {
    renderer = createSceneRenderer({
      canvas,
      load,
      onLost: () => post({ type: 'context', lost: true }),
      onRestored: () => post({ type: 'context', lost: false }),
    });
  } catch (error) {
    if (!(error instanceof RenderError)) throw error;
    post({ type: 'unsupported' });
    return;
  }
  registerFonts(fonts);
  post({ type: 'ready' });
}

async function snapshot(time: number): Promise<Blob | undefined> {
  if (!project) return undefined;
  const { width, height } = project.settings;
  const canvas = new OffscreenCanvas(width, height);
  let still: SceneRenderer | undefined;
  try {
    await loadDocumentFonts(project);
    still = createSceneRenderer({ canvas, load });
    const problems = await still.render(project, time);
    // Una imagen a la que le falta una capa no es la que se ve.
    return problems.length > 0 ? undefined : await canvas.convertToBlob({ type: 'image/png' });
  } catch (error) {
    console.error(error);
    return undefined;
  } finally {
    still?.dispose();
  }
}

async function work() {
  if (busy) return;
  busy = true;
  while (next && renderer && project) {
    const job = next;
    next = undefined;
    const document = project;
    if (document !== lettered) {
      // Sin su letra se usa otra del sistema: es mejor que no ver nada.
      await loadDocumentFonts(document).catch(() => undefined);
      lettered = document;
    }
    renderer.resize(job.width, job.height);
    try {
      const result = job.live
        ? await renderer.renderLive(document, job.time)
        : { drawn: true, problems: await renderer.render(document, job.time) };
      post({ type: 'rendered', id: job.id, ...result });
    } catch (error) {
      // Al recuperar el contexto se pide otra vez la imagen.
      if (!(error instanceof RenderError)) throw error;
    }
  }
  busy = false;
}
