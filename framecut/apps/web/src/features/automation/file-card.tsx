import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { formatBytes } from '@/features/editor/media/format';
import { useLocale, useMessages } from '@/i18n';

/** Un vídeo elegido, con su propia imagen. */
export function FileCard({ file, onRemove }: { file: File; onRemove: () => void }) {
  const a = useMessages().automation;
  const locale = useLocale();
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const created = URL.createObjectURL(file);
    // Medio segundo adentro: muchos vídeos empiezan en negro, y Safari no enseña nada sin pedirlo.
    queueMicrotask(() => setUrl(`${created}#t=0.5`));
    return () => URL.revokeObjectURL(created);
  }, [file]);
  return (
    <li className="relative overflow-hidden rounded-xl bg-raised">
      <video
        src={url}
        muted
        playsInline
        preload="metadata"
        aria-hidden="true"
        tabIndex={-1}
        className="aspect-square w-full bg-well object-cover"
      />
      <button
        type="button"
        aria-label={a.removeFile(file.name)}
        onClick={onRemove}
        className="absolute top-1.5 right-1.5 grid size-8 place-items-center rounded-full bg-well/85 text-ink hover:bg-well pointer-coarse:size-11"
      >
        <X className="size-4" aria-hidden="true" />
      </button>
      <p className="truncate px-3 pt-2 font-medium">{file.name}</p>
      <p className="px-3 pb-2 text-muted tabular-nums">{formatBytes(file.size, locale)}</p>
    </li>
  );
}
