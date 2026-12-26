export type CaptureMode = 'voice' | 'camera' | 'screen';

export interface CaptureChoice {
  mode: CaptureMode;
  /** Con cámara o pantalla, si también se graba el micrófono. En `voice` siempre. */
  microphone: boolean;
  microphoneId?: string;
  cameraId?: string;
}

export type CaptureProblem = 'denied' | 'no-device' | 'busy' | 'unsupported' | 'failed';

/** Dispositivos abiertos. Hay que llamar a `release`: hasta entonces, su piloto sigue encendido. */
export interface Capture {
  video?: MediaStreamTrack;
  /** Todo lo que suena, ya mezclado en una sola pista. */
  audio?: MediaStreamTrack;
  /** Volumen de este momento, de 0 a 1. */
  level: () => number;
  /** El sistema o el usuario han cortado alguna de las fuentes. */
  onEnded: (listener: () => void) => void;
  release: () => void;
}

export const canCapture = (mode: CaptureMode): boolean =>
  typeof navigator !== 'undefined' &&
  !!navigator.mediaDevices &&
  (mode !== 'screen' || 'getDisplayMedia' in navigator.mediaDevices);

const chosen = (id: string | undefined) => (id ? { deviceId: { exact: id } } : {});
/** Las mejoras de voz estropean la música y el sonido de otros programas. */
const UNTOUCHED = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };

/** Pide permiso y abre los dispositivos. Hay que llamarla en respuesta directa a una pulsación. */
export async function openCapture(choice: CaptureChoice): Promise<Capture> {
  const { mode, microphone, microphoneId, cameraId } = choice;
  const devices = navigator.mediaDevices;
  const streams: MediaStream[] = [];
  const context = new AudioContext();
  const release = () => {
    for (const track of streams.flatMap((stream) => stream.getTracks())) track.stop();
    if (context.state !== 'closed') void context.close();
  };
  try {
    const camera = {
      width: { ideal: 1920 },
      height: { ideal: 1080 },
      frameRate: { ideal: 30 },
      ...chosen(cameraId),
    };
    if (mode === 'screen') {
      streams.push(
        await devices.getDisplayMedia({ video: { frameRate: { ideal: 30 } }, audio: UNTOUCHED }),
      );
    }
    const wantsMicrophone = mode === 'voice' || microphone;
    if (wantsMicrophone || mode === 'camera') {
      streams.push(
        await devices.getUserMedia({
          ...(wantsMicrophone && { audio: chosen(microphoneId) }),
          ...(mode === 'camera' && { video: camera }),
        }),
      );
    }
    void context.resume();
    const video = streams.flatMap((stream) => stream.getVideoTracks())[0];
    const sounds = streams.flatMap((stream) => stream.getAudioTracks());

    const analyser = new AnalyserNode(context, { fftSize: 1024 });
    const mix = new MediaStreamAudioDestinationNode(context);
    for (const track of sounds) {
      const source = new MediaStreamAudioSourceNode(context, {
        mediaStream: new MediaStream([track]),
      });
      source.connect(analyser);
      source.connect(mix);
    }
    const samples = new Float32Array(analyser.fftSize);
    // Con una sola fuente se graba tal cual, sin pasar por la mezcla.
    const audio = sounds.length > 1 ? mix.stream.getAudioTracks()[0] : sounds[0];
    return {
      ...(video && { video }),
      ...(audio && { audio }),
      level() {
        analyser.getFloatTimeDomainData(samples);
        return Math.min(1, Math.max(...samples.map(Math.abs)));
      },
      onEnded(listener) {
        for (const track of streams.flatMap((stream) => stream.getTracks())) {
          track.addEventListener('ended', listener);
        }
      },
      release,
    };
  } catch (error) {
    release();
    throw error;
  }
}

/** Micrófonos y cámaras. Solo tienen nombre cuando ya se ha dado permiso. */
export async function listDevices(): Promise<{
  microphones: MediaDeviceInfo[];
  cameras: MediaDeviceInfo[];
}> {
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
    ({ deviceId }) => deviceId !== '',
  );
  return {
    microphones: devices.filter(({ kind }) => kind === 'audioinput'),
    cameras: devices.filter(({ kind }) => kind === 'videoinput'),
  };
}

const PROBLEMS: Record<string, CaptureProblem> = {
  NotAllowedError: 'denied',
  SecurityError: 'denied',
  NotFoundError: 'no-device',
  OverconstrainedError: 'no-device',
  NotReadableError: 'busy',
  AbortError: 'busy',
  NotSupportedError: 'unsupported',
};

export const captureProblem = (error: unknown): CaptureProblem =>
  (error instanceof DOMException && PROBLEMS[error.name]) || 'failed';
