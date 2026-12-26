import { createStore } from 'zustand/vanilla';
import type { StoreApi } from 'zustand/vanilla';
import {
  audioSegments,
  flicksToFrames,
  flicksToSeconds,
  frameRateKey,
  framesToFlicks,
  projectDuration,
  secondsToFlicks,
} from '@framecut/core';
import type { ProjectDocument } from '@framecut/core';
import type { SourceProblem } from '@framecut/engine';
import type { EditorState } from '../session/editor-session';
import { AudioOutput } from './audio-output';
import { pageFonts } from './fonts';
import { outputSize, shownTime, uniqueProblems } from './monitor-frame';
import type { RenderRequest, RenderResponse } from './render.worker';

export interface MonitorState {
  /**
   * `unsupported`: el navegador no puede componer vídeo. `failed`: el proceso ha caído. `recovering`:
   * el sistema ha retirado la tarjeta gráfica y se espera su vuelta.
   */
  engine: 'starting' | 'ready' | 'recovering' | 'unsupported' | 'failed';
  /** Se está tardando en tener la imagen o el sonido. */
  loading: boolean;
  /** Archivos que hacen falta en este momento y no se pueden leer. */
  problems: SourceProblem[];
  muted: boolean;
  /** El dispositivo no ha dejado abrir la salida de sonido, sin la que no hay reproducción. */
  soundBlocked: boolean;
  /** No se puede reproducir porque se está exportando. Buscar y editar sí. */
  held: boolean;
}

/** Imagen y sonido del proyecto abierto. El estado `playing` y el cabezal están en la sesión. */
export interface Playback {
  store: StoreApi<MonitorState>;
  /** Un solo lienzo para toda la sesión: solo se puede entregar una vez al Worker. */
  canvas: HTMLCanvasElement;
  /** Hueco disponible para la imagen, en píxeles de pantalla. */
  setViewport: (width: number, height: number) => void;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  /** El cabezal ha saltado. Si se estaba reproduciendo, sigue desde el sitio nuevo. */
  relocate: () => void;
  setMuted: (muted: boolean) => void;
  /** El fotograma del cabezal, en PNG y al tamaño del proyecto. `undefined` si no se puede componer. */
  snapshot: () => Promise<Blob | undefined>;
  /** Pausa e impide reproducir: la exportación necesita el decodificador para ella. */
  setHeld: (held: boolean) => void;
  dispose: () => void;
}

/** Espera antes de decir que se está cargando: por debajo, el aviso solo parpadearía. */
const LOADING_DELAY = 300;
/** Al arrastrar por la regla, espera a que se detenga para volver a arrancar. */
const RESUME_DELAY = 150;
const SOUND_TIMEOUT = 3000;
/** Lo que tarda el navegador en llevar a la pantalla una imagen ya compuesta: un refresco. */
const PRESENTATION = 16;
const MAX_IMAGE_DELAY = 60;
/** Si el vídeo no llega a tiempo, se empieza igualmente: ya alcanzará al sonido. */
const PREPARE_TIMEOUT = 5000;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

const visibleDocument = (state: EditorState) => state.preview ?? state.edit.document;

export function createPlayback(editor: StoreApi<EditorState>): Playback {
  const store = createStore<MonitorState>(() => ({
    engine: 'starting',
    loading: false,
    problems: [],
    muted: false,
    soundBlocked: false,
    held: false,
  }));
  const canvas = document.createElement('canvas');
  canvas.className = 'block size-full';
  const worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
  const send = (request: RenderRequest, transfer: Transferable[] = []) =>
    worker.postMessage(request, transfer);

  let viewport = { width: 0, height: 0 };
  let sentDocument: ProjectDocument | undefined;
  let lastRender = 0;
  let requestedAt = 0;
  /** Milisegundos entre pedir una imagen y verla. La imagen se pide con esa antelación. */
  let imageDelay = PRESENTATION;
  let frame = 0;
  /** Cambia con cada arranque o parada: lo que quede pendiente de otro turno se descarta. */
  let turn = 0;
  /** Suena de verdad; `playing` ya es cierto mientras se prepara. */
  let running = false;
  let resumeTimer: ReturnType<typeof setTimeout> | undefined;
  let loadingTimer: ReturnType<typeof setTimeout> | undefined;
  let onPrepared: () => void = () => undefined;
  const snapshots = new Map<number, (picture: Blob | undefined) => void>();
  let lastSnapshot = 0;
  let imageProblems: SourceProblem[] = [];
  let soundProblems: SourceProblem[] = [];

  const showProblems = () => {
    const problems = uniqueProblems([...imageProblems, ...soundProblems]);
    const current = store.getState().problems;
    const same = JSON.stringify(problems) === JSON.stringify(current);
    if (!same) store.setState({ problems });
  };
  const setLoading = (loading: boolean) => {
    if (!loading) {
      clearTimeout(loadingTimer);
      loadingTimer = undefined;
      if (store.getState().loading) store.setState({ loading });
    } else {
      loadingTimer ??= setTimeout(() => store.setState({ loading }), LOADING_DELAY);
    }
  };

  const audio = new AudioOutput({
    onProblems: (problems) => {
      soundProblems = uniqueProblems([...soundProblems, ...problems]);
      showProblems();
    },
  });

  const sendDocument = () => {
    const current = visibleDocument(editor.getState());
    if (current === sentDocument) return;
    sentDocument = current;
    send({ type: 'document', document: current });
  };

  const requestFrame = (time: number, live: boolean) => {
    const { settings } = visibleDocument(editor.getState());
    const size = outputSize(settings, viewport, window.devicePixelRatio);
    if (!size) return; // El panel está oculto.
    sendDocument();
    requestedAt = performance.now();
    send({ type: 'render', id: ++lastRender, time, ...size, live });
    if (!live) setLoading(true);
  };

  /** Pide una sola imagen por cada refresco de pantalla, con el estado que haya entonces. */
  const invalidate = () => {
    if (frame !== 0 || running) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (running) return;
      const state = editor.getState();
      requestFrame(shownTime(visibleDocument(state), state.playhead), false);
    });
  };

  const halt = () => {
    turn++;
    clearTimeout(resumeTimer);
    cancelAnimationFrame(frame);
    frame = 0;
    running = false;
    audio.stop();
    send({ type: 'stop' });
    setLoading(false);
  };

  const pause = (playhead = editor.getState().playhead) => {
    if (!editor.getState().playing) return;
    halt();
    editor.setState({ playing: false, playhead });
    invalidate();
  };

  const tick = () => {
    frame = requestAnimationFrame(tick);
    const seconds = audio.position();
    if (seconds === undefined) return;
    if (audio.interrupted) return pause();
    const state = editor.getState();
    const { settings } = state.edit.document;
    const duration = projectDuration(state.edit.document);
    if (secondsToFlicks(seconds) >= duration) return pause(duration);
    const seen = secondsToFlicks(seconds + imageDelay / 1000);
    const time = framesToFlicks(
      flicksToFrames(Math.min(seen, duration - 1), settings.frameRate),
      settings.frameRate,
    );
    if (time !== state.playhead) editor.setState({ playhead: time });
    // Se repite aunque el instante no cambie: puede haber llegado un fotograma que faltaba.
    requestFrame(time, true);
  };

  /** Prepara imagen y sonido desde el cabezal y arranca los dos a la vez. */
  const begin = async () => {
    const current = ++turn;
    const state = editor.getState();
    const opened = audio.open(state.edit.document.settings.sampleRate);
    const sounding = await Promise.race([
      opened.then(() => true),
      wait(SOUND_TIMEOUT).then(() => false),
    ]).catch(() => false);
    if (current !== turn) return;
    if (!sounding) {
      store.setState({ soundBlocked: true });
      return pause();
    }
    store.setState({ soundBlocked: false });
    soundProblems = [];
    setLoading(true);
    sendDocument();
    const prepared = new Promise<void>((resolve) => {
      onPrepared = resolve;
    });
    send({ type: 'prepare', run: current, time: state.playhead });
    await Promise.race([
      Promise.all([audio.prepare(flicksToSeconds(state.playhead)), prepared]),
      wait(PREPARE_TIMEOUT),
    ]);
    if (current !== turn) return;
    setLoading(false);
    cancelAnimationFrame(frame);
    running = true;
    audio.start();
    tick();
  };

  const play = () => {
    const state = editor.getState();
    const duration = projectDuration(state.edit.document);
    const { engine, held } = store.getState();
    if (state.playing || duration === 0 || engine !== 'ready' || held) return;
    const playhead = state.playhead >= duration ? 0 : state.playhead;
    editor.setState({ playing: true, playhead });
    void begin();
  };

  const relocate = () => {
    if (!editor.getState().playing) return;
    halt();
    invalidate();
    resumeTimer = setTimeout(() => void begin(), RESUME_DELAY);
  };

  worker.onmessage = ({ data }: MessageEvent<RenderResponse>) => {
    switch (data.type) {
      case 'ready':
        store.setState({ engine: 'ready' });
        invalidate();
        break;
      case 'unsupported':
        store.setState({ engine: 'unsupported' });
        break;
      case 'context':
        store.setState({ engine: data.lost ? 'recovering' : 'ready' });
        invalidate();
        break;
      case 'prepared':
        if (data.run === turn) onPrepared();
        break;
      case 'snapshot':
        snapshots.get(data.id)?.(data.picture);
        snapshots.delete(data.id);
        break;
      case 'rendered':
        if (running) {
          setLoading(!data.drawn);
          if (data.id === lastRender) {
            const delay = performance.now() - requestedAt + PRESENTATION;
            imageDelay = Math.min(MAX_IMAGE_DELAY, imageDelay + (delay - imageDelay) * 0.1);
          }
        } else if (data.id === lastRender && !editor.getState().playing) setLoading(false);
        imageProblems = data.problems;
        showProblems();
        break;
    }
  };
  worker.onerror = (event) => {
    console.error('Ha fallado la composición de la imagen', event.message);
    pause();
    setLoading(false);
    store.setState({ engine: 'failed' });
    for (const resolve of snapshots.values()) resolve(undefined);
    snapshots.clear();
  };
  if ('transferControlToOffscreen' in canvas) {
    const offscreen = canvas.transferControlToOffscreen();
    send({ type: 'init', canvas: offscreen, fonts: pageFonts('Archivo Variable') }, [offscreen]);
  } else {
    store.setState({ engine: 'unsupported' });
  }

  let soundKey = '';
  const updateSound = (project: ProjectDocument) => {
    const segments = audioSegments(project);
    // La mayoría de los cambios no afectan al sonido: rehacer la mezcla sería trabajo perdido.
    const key = JSON.stringify(segments);
    if (key === soundKey) return;
    soundKey = key;
    audio.setSegments(segments);
  };
  updateSound(editor.getState().edit.document);

  const unsubscribe = editor.subscribe((state, previous) => {
    const project = state.edit.document;
    const before = previous.edit.document;
    if (project !== before) {
      updateSound(project);
      const { frameRate, sampleRate } = project.settings;
      if (
        frameRateKey(frameRate) !== frameRateKey(before.settings.frameRate) ||
        sampleRate !== before.settings.sampleRate
      ) {
        relocate();
      }
    }
    if (
      state.playhead !== previous.playhead ||
      visibleDocument(state) !== visibleDocument(previous)
    ) {
      invalidate();
    }
  });

  const onVisibilityChange = () => {
    // Con la página oculta el navegador frena los temporizadores y el sonido se entrecortaría.
    if (document.visibilityState === 'hidden') pause();
  };
  document.addEventListener('visibilitychange', onVisibilityChange);

  return {
    store,
    canvas,
    setViewport(width, height) {
      viewport = { width, height };
      invalidate();
    },
    play,
    pause: () => pause(),
    toggle: () => (editor.getState().playing ? pause() : play()),
    relocate,
    setMuted(muted) {
      audio.setMuted(muted);
      store.setState({ muted });
    },
    snapshot() {
      const state = editor.getState();
      sendDocument();
      return new Promise((resolve) => {
        snapshots.set(++lastSnapshot, resolve);
        const time = shownTime(visibleDocument(state), state.playhead);
        send({ type: 'snapshot', id: lastSnapshot, time });
      });
    },
    setHeld(held) {
      if (held) pause();
      store.setState({ held });
    },
    dispose() {
      halt();
      unsubscribe();
      document.removeEventListener('visibilitychange', onVisibilityChange);
      audio.dispose();
      worker.terminate();
    },
  };
}
