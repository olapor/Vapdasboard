import { createSceneRenderer, RenderError } from '@framecut/engine';
import type { SceneRenderer, SourceProblem } from '@framecut/engine';
import type { ProjectDocument } from '@framecut/core';
import { mediaStore } from '@/data';
import type { FontFile } from './fonts';

export type RenderRequest =
  | { type: 'init'; canvas: OffscreenCanvas; fonts: FontFile[] }
  | { type: 'document'; document: ProjectDocument }
  | { type: 'render'; id: number; time: number; width: number; height: number; live: boolean }
  /** Reúne fotogramas para reproducir desde `time`. */
  | { type: 'prepare'; run: number; time: number }
  | { type: 'stop' };

export type RenderResponse =
  | { type: 'ready' }
  /** Este navegador no puede componer vídeo aquí. */
  | { type: 'unsupported' }
  /** `drawn` es falso si aún faltaba algún fotograma y se conserva la imagen anterior. */
  | { type: 'rendered'; id: number; drawn: boolean; problems: SourceProblem[] }
  | { type: 'prepared'; run: number }
  | { type: 'context'; lost: boolean };

type Job = Extract<RenderRequest, { type: 'render' }>;

const post = (response: RenderResponse) => self.postMessage(response);

let renderer: SceneRenderer | undefined;
let fontsReady: Promise<unknown> = Promise.resolve();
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
    case 'stop':
      renderer?.stop();
      break;
  }
};

function init(canvas: OffscreenCanvas, fonts: FontFile[]) {
  try {
    renderer = createSceneRenderer({
      canvas,
      load: async (assetId) => (await mediaStore.get(assetId))?.file,
      onLost: () => post({ type: 'context', lost: true }),
      onRestored: () => post({ type: 'context', lost: false }),
    });
  } catch (error) {
    if (!(error instanceof RenderError)) throw error;
    post({ type: 'unsupported' });
    return;
  }
  fontsReady = Promise.allSettled(
    fonts.map(({ family, source, descriptors }) => {
      const face = new FontFace(family, source, descriptors);
      (self as unknown as { fonts: FontFaceSet }).fonts.add(face);
      return face.load();
    }),
  );
  post({ type: 'ready' });
}

async function work() {
  if (busy) return;
  busy = true;
  await fontsReady;
  while (next && renderer && project) {
    const job = next;
    next = undefined;
    renderer.resize(job.width, job.height);
    try {
      const result = job.live
        ? await renderer.renderLive(project, job.time)
        : { drawn: true, problems: await renderer.render(project, job.time) };
      post({ type: 'rendered', id: job.id, ...result });
    } catch (error) {
      // Al recuperar el contexto se pide otra vez la imagen.
      if (!(error instanceof RenderError)) throw error;
    }
  }
  busy = false;
}
