/** Un archivo del que se puede leer cualquier tramo, `end` sin incluir. */
export interface MediaSource {
  bytes: number;
  read(start: number, end: number): Promise<Uint8Array>;
}

export interface ProbeStream {
  codec_type?: string | undefined;
  codec_name?: string | undefined;
  width?: number | undefined;
  height?: number | undefined;
  sample_aspect_ratio?: string | undefined;
  avg_frame_rate?: string | undefined;
  channels?: number | undefined;
  sample_rate?: number | undefined;
  disposition: { attached_pic: number };
  side_data_list: { rotation?: number | undefined }[];
}

/** Los nombres son los de `ffprobe`, que en las pruebas confirma cada resultado. */
export interface ProbeReport {
  format: { duration?: number | undefined };
  streams: ProbeStream[];
  /** Solo en imágenes. */
  frames: Pick<ProbeStream, 'width' | 'height' | 'side_data_list'>[];
}

export interface MediaProbe {
  /** `undefined` si el archivo no se puede leer. Un fallo del servicio lanza un error. */
  inspect(source: MediaSource, demuxer: string, image: boolean): Promise<ProbeReport | undefined>;
  /** Final del último paquete, en segundos. Para archivos sin duración escrita. */
  measure(source: MediaSource, demuxer: string): Promise<number | undefined>;
}
