import type { EditorSession } from '../session/editor-session';

export const SUBTITLE_TYPES = '.srt,.vtt';

const isSubtitle = ({ name }: File) => /\.(srt|vtt)$/i.test(name);

/** Reparte los archivos elegidos o soltados: los subtítulos no son medios, sino textos de la timeline. */
export function addFiles(session: EditorSession, files: Iterable<File>): void {
  const list = [...files];
  const media = list.filter((file) => !isSubtitle(file));
  if (media.length > 0) void session.importer.add(media);
  void session.subtitles.add(list.filter(isSubtitle));
}
