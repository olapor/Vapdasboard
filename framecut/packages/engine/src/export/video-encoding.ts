import type { ExportSettings } from '@framecut/core';

type VideoSettings = Pick<ExportSettings, 'width' | 'height' | 'frameRate' | 'videoBitrate'>;

export interface VideoEncoding {
  /** Cadena completa, con perfil y nivel. */
  codec: string;
  bitrateMode: 'variable' | 'constant';
  /** El chip de vídeo es muchas veces más rápido que el procesador. */
  hardwareAcceleration: 'prefer-hardware' | 'no-preference';
}

/** Cuánto se espera a que el chip de vídeo codifique la imagen de prueba. */
const TRIAL_TIMEOUT = 3_000;

/** Tabla A-1 de H.264: nivel, macrobloques por segundo, macrobloques por imagen y kbit/s. */
const LEVELS = [
  [0x1e, 40_500, 1_620, 10_000],
  [0x1f, 108_000, 3_600, 14_000],
  [0x20, 216_000, 5_120, 20_000],
  [0x28, 245_760, 8_192, 20_000],
  [0x29, 245_760, 8_192, 50_000],
  [0x2a, 522_240, 8_704, 50_000],
  [0x32, 589_824, 22_080, 135_000],
  [0x33, 983_040, 36_864, 240_000],
  [0x34, 2_073_600, 36_864, 240_000],
  [0x3c, 4_177_920, 139_264, 240_000],
  [0x3d, 8_355_840, 139_264, 480_000],
  [0x3e, 16_711_680, 139_264, 800_000],
] as const;

/** De más a menos calidad con el mismo bitrate: High, Main y Constrained Baseline. */
const PROFILES = ['6400', '4d00', '42e0'];

/** El nivel más bajo que admite lo pedido: con uno mayor, muchos televisores y móviles no lo abren. */
export function h264Level(settings: VideoSettings): number | undefined {
  const columns = Math.ceil(settings.width / 16);
  const rows = Math.ceil(settings.height / 16);
  const blocks = columns * rows;
  const perSecond = (blocks * settings.frameRate.num) / settings.frameRate.den;
  return LEVELS.find(
    ([, maxPerSecond, maxBlocks, maxKilobits]) =>
      perSecond <= maxPerSecond &&
      blocks <= maxBlocks &&
      Math.max(columns, rows) <= Math.sqrt(8 * maxBlocks) &&
      settings.videoBitrate <= maxKilobits * 1000,
  )?.[0];
}

export function h264Codecs(settings: VideoSettings): string[] {
  const level = h264Level(settings);
  if (level === undefined) return [];
  return PROFILES.map((profile) => `avc1.${profile}${level.toString(16).padStart(2, '0')}`);
}

const encoderConfig = (settings: VideoSettings, encoding: VideoEncoding): VideoEncoderConfig => ({
  ...encoding,
  width: settings.width,
  height: settings.height,
  bitrate: settings.videoBitrate,
  framerate: settings.frameRate.num / settings.frameRate.den,
  avc: { format: 'avc' },
});

const isSupported = (config: VideoEncoderConfig) =>
  VideoEncoder.isConfigSupported(config).then(
    (support) => support.supported === true,
    () => false,
  );

/** Si se puede exportar así, sin gastar tiempo en decidir cómo. */
export async function canEncodeVideo(settings: VideoSettings): Promise<boolean> {
  if (typeof VideoEncoder === 'undefined') return false;
  for (const codec of h264Codecs(settings)) {
    for (const bitrateMode of ['variable', 'constant'] as const) {
      const encoding = { codec, bitrateMode, hardwareAcceleration: 'no-preference' } as const;
      if (await isSupported(encoderConfig(settings, encoding))) return true;
    }
  }
  return false;
}

/**
 * Cómo codificar en este dispositivo lo que se pide, o `undefined` si no puede. Primero el chip de
 * vídeo, con cualquier perfil. Si no lo hay o no responde, lo que elija el navegador.
 */
export async function findVideoEncoding(
  settings: VideoSettings,
): Promise<VideoEncoding | undefined> {
  if (typeof VideoEncoder === 'undefined') return undefined;
  for (const hardwareAcceleration of ['prefer-hardware', 'no-preference'] as const) {
    for (const codec of h264Codecs(settings)) {
      for (const bitrateMode of ['variable', 'constant'] as const) {
        const encoding = { codec, bitrateMode, hardwareAcceleration };
        const config = encoderConfig(settings, encoding);
        if (!(await isSupported(config))) continue;
        // Hay controladores que dicen que sí y fallan al empezar, con el archivo ya a medias.
        if (hardwareAcceleration === 'prefer-hardware' && !(await encodes(config))) continue;
        return encoding;
      }
    }
  }
  return undefined;
}

/** Codifica una imagen negra con el mismo formato que la exportación. */
async function encodes(config: VideoEncoderConfig): Promise<boolean> {
  const { width, height } = config;
  let chunks = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const encoder = new VideoEncoder({ output: () => chunks++, error: () => undefined });
  try {
    encoder.configure(config);
    const frame = new VideoFrame(new Uint8Array((width * height * 3) / 2), {
      format: 'NV12',
      codedWidth: width,
      codedHeight: height,
      timestamp: 0,
    });
    encoder.encode(frame, { keyFrame: true });
    frame.close();
    const late = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error('El chip de vídeo no responde')), TRIAL_TIMEOUT);
    });
    await Promise.race([encoder.flush(), late]);
    return chunks > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
    if (encoder.state !== 'closed') encoder.close();
  }
}
