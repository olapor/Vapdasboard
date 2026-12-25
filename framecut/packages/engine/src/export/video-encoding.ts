import type { ExportSettings } from '@framecut/core';

type VideoSettings = Pick<ExportSettings, 'width' | 'height' | 'frameRate' | 'videoBitrate'>;

export interface VideoEncoding {
  /** Cadena completa, con perfil y nivel. */
  codec: string;
  bitrateMode: 'variable' | 'constant';
}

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

/** Cómo codificar en este dispositivo lo que se pide, o `undefined` si no puede. */
export async function findVideoEncoding(
  settings: VideoSettings,
): Promise<VideoEncoding | undefined> {
  if (typeof VideoEncoder === 'undefined') return undefined;
  const { width, height, frameRate, videoBitrate: bitrate } = settings;
  for (const codec of h264Codecs(settings)) {
    for (const bitrateMode of ['variable', 'constant'] as const) {
      const config: VideoEncoderConfig = {
        codec,
        width,
        height,
        bitrate,
        bitrateMode,
        framerate: frameRate.num / frameRate.den,
        avc: { format: 'avc' },
      };
      const supported = await VideoEncoder.isConfigSupported(config).then(
        (support) => support.supported === true,
        () => false,
      );
      if (supported) return { codec, bitrateMode };
    }
  }
  return undefined;
}
