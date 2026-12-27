import type { Size } from '@framecut/engine';

export type Facing = 'user' | 'environment';

/** Cámara y micrófono abiertos. Hasta llamar a `release`, su piloto sigue encendido. */
export interface Camera {
  video: MediaStreamTrack;
  audio: MediaStreamTrack;
  /** La delantera se ve como en un espejo. Lo que se graba, no. */
  mirrored: boolean;
  /** Hay otra a la que cambiar. */
  several: boolean;
  /** El sistema la ha cortado: una llamada, otra aplicación, un cable. */
  onLost: (listener: () => void) => void;
  /** Con el móvil de pie, pide la imagen de pie si ha llegado tumbada. */
  standUp: (size: Size) => void;
  release: () => void;
}

const LONG = { ideal: 1920 };
const SHORT = { ideal: 1080 };
const FRAME_RATE = { ideal: 30 };
/** Al cambiar de estado, la pista puede callarse un instante sin que pase nada. */
const MUTE_TOLERANCE = 1500;

/** Pide permiso y abre la cámara. Mejor en respuesta directa a una pulsación. */
export async function openCamera(facing: Facing): Promise<Camera> {
  // Falta en páginas sin HTTPS y en el navegador interno de algunas aplicaciones.
  const devices = navigator.mediaDevices as MediaDevices | undefined;
  if (!devices) throw new DOMException('No hay acceso a la cámara', 'NotSupportedError');
  const stream = await devices.getUserMedia({
    video: { facingMode: { ideal: facing }, width: SHORT, height: LONG, frameRate: FRAME_RATE },
    // Sin altavoz que anular, quitar el eco solo empeora la voz, y en iPhone la deja como una llamada.
    audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true },
  });
  const tracks = stream.getTracks();
  const stop = () => {
    for (const track of tracks) track.stop();
  };
  const [video] = stream.getVideoTracks();
  const [audio] = stream.getAudioTracks();
  if (!video || !audio) {
    stop();
    throw new DOMException('Falta la cámara o el micrófono', 'NotFoundError');
  }
  const found = await devices.enumerateDevices().catch(() => []);
  const listening = new AbortController();
  let muted: ReturnType<typeof setTimeout> | undefined;
  let stoodUp = false;
  return {
    video,
    audio,
    mirrored: (video.getSettings().facingMode ?? facing) !== 'environment',
    several: found.filter(({ kind }) => kind === 'videoinput').length > 1,
    onLost(listener) {
      const { signal } = listening;
      for (const track of tracks) {
        track.addEventListener('ended', listener, { signal });
        track.addEventListener(
          'mute',
          () => {
            clearTimeout(muted);
            muted = setTimeout(() => {
              if (tracks.some((each) => each.muted)) listener();
            }, MUTE_TOLERANCE);
          },
          { signal },
        );
      }
    },
    standUp({ width, height }) {
      if (stoodUp || width <= height) return;
      stoodUp = true;
      // Algunos móviles entienden ancho y alto según el sensor, que está tumbado.
      void video
        .applyConstraints({ width: LONG, height: SHORT, frameRate: FRAME_RATE })
        .catch(() => undefined);
    },
    release() {
      listening.abort();
      clearTimeout(muted);
      stop();
    },
  };
}
