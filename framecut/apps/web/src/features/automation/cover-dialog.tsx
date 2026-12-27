import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ImageDown } from 'lucide-react';
import { captionLook, clipEnd, flicksToSeconds, projectDuration } from '@framecut/core';
import type { CaptionStyle, ProjectDocument } from '@framecut/core';
import { cssFont, rasterizeText, TEXT_LAYOUT_HEIGHT, textBlockSize } from '@framecut/engine';
import { mediaStore } from '@/data';
import { exportFileName } from '@/features/editor/export/export-options';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { download } from '@/ui/download';
import { Field } from '@/ui/field';
import { suggestTexts } from './ideas';
import type { NicheId } from './ideas';
import type { Output } from './runner';

interface CoverDialogProps {
  output: Output;
  niche: NicheId | undefined;
  onClose: () => void;
}

const STYLES = ['viral', 'comic', 'clean', 'neon'] as const satisfies readonly CaptionStyle[];

/** Dónde está en el original lo que se ve en un momento del montaje. */
function sourceAt(document: ProjectDocument, time: number) {
  const clips = document.tracks.toReversed().flatMap((track) => track.clips);
  for (const clip of clips) {
    if (clip.kind !== 'media' || time < clip.start || time >= clipEnd(clip)) continue;
    if (document.assets[clip.assetId]?.kind !== 'video') continue;
    return { assetId: clip.assetId, seconds: flicksToSeconds(clip.sourceIn + time - clip.start) };
  }
  return undefined;
}

export function CoverDialog({ output, niche, onClose }: CoverDialogProps) {
  const a = useMessages().automation;
  return (
    <Dialog open onOpenChange={onClose} title={a.texts}>
      <Cover output={output} niche={niche} />
    </Dialog>
  );
}

function Cover({ output, niche }: Omit<CoverDialogProps, 'onClose'>) {
  const a = useMessages().automation;
  const { document: project, transcript, name } = output;
  const { width, height } = project.settings;
  const duration = projectDuration(project);
  const texts = suggestTexts(niche && a.niches[niche], transcript, name);
  const [time, setTime] = useState(0.2);
  const [headline, setHeadline] = useState(texts.titles[0] ?? '');
  const [style, setStyle] = useState<(typeof STYLES)[number]>('viral');
  const [description, setDescription] = useState(texts.description);
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const player = useRef<HTMLVideoElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  const source = sourceAt(project, Math.min(duration - 1, Math.round(time * duration)));
  const assetId = source?.assetId;
  useEffect(() => {
    if (assetId === undefined) return;
    let url: string | undefined;
    let current = true;
    // El original, y no lo exportado: así la miniatura no lleva los subtítulos encima.
    mediaStore.get(assetId).then(
      (media) => {
        if (!current || !media) return;
        const element = document.createElement('video');
        Object.assign(element, { muted: true, playsInline: true, preload: 'auto' });
        element.addEventListener('error', () => setFailed(true));
        element.addEventListener('loadeddata', () => setLoaded(true), { once: true });
        player.current = element;
        url = URL.createObjectURL(media.file);
        element.src = url;
        element.load();
      },
      () => setFailed(true),
    );
    return () => {
      current = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [assetId]);

  const seconds = source?.seconds ?? 0;
  useEffect(() => {
    const video = player.current;
    if (!loaded || !video) return;
    let current = true;
    const draw = async () => {
      const text = { ...captionLook(style).text, content: headline.trim() };
      text.size = height > width ? 0.075 : 0.15;
      // Si la letra no llega, se enseña con la del sistema.
      await document.fonts.load(cssFont(text, 16), text.content).catch(() => undefined);
      const context = canvas.current?.getContext('2d');
      if (!current || !context) return;
      const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
      const size = { width: video.videoWidth * scale, height: video.videoHeight * scale };
      context.drawImage(
        video,
        ...[(width - size.width) / 2, (height - size.height) / 2, size.width, size.height],
      );
      if (text.content === '') return;
      const shade = context.createLinearGradient(0, height * 0.45, 0, height);
      shade.addColorStop(0, 'transparent');
      shade.addColorStop(1, 'rgb(0 0 0 / 0.75)');
      context.fillStyle = shade;
      context.fillRect(0, 0, width, height);
      const tall = () => {
        context.font = cssFont(text, text.size * TEXT_LAYOUT_HEIGHT);
        const measure = (line: string) => context.measureText(line).width;
        return textBlockSize(text, { width, height }, measure).height;
      };
      // Un titular largo se encoge hasta ocupar menos de media imagen, y se apoya siempre abajo.
      while (tall() > height * 0.42 && text.size > 0.03) text.size *= 0.92;
      const down = height * 0.94 - (height + tall()) / 2;
      context.drawImage(rasterizeText(text, { width, height }), 0, down);
    };
    const onSeeked = () => void draw();
    video.addEventListener('seeked', onSeeked);
    if (Math.abs(video.currentTime - seconds) < 0.001) void draw();
    else video.currentTime = seconds;
    return () => {
      current = false;
      video.removeEventListener('seeked', onSeeked);
    };
  }, [loaded, seconds, headline, style, width, height]);

  return (
    <div className="flex flex-col gap-4">
      {failed ? (
        <p role="alert">{a.cover.unavailable}</p>
      ) : (
        <canvas
          ref={canvas}
          width={width}
          height={height}
          role="img"
          aria-label={a.cover.alt}
          className="mx-auto block max-h-80 max-w-full rounded-ctl bg-well"
        />
      )}
      <Field label={a.cover.frame}>
        {(id) => (
          <input
            id={id}
            type="range"
            min={0}
            max={1}
            step={0.005}
            value={time}
            className="slider"
            style={{ '--from': '0%', '--to': `${time * 100}%` } as React.CSSProperties}
            onChange={(event) => setTime(Number(event.target.value))}
          />
        )}
      </Field>
      <div className="grid gap-4 sm:grid-cols-[1fr_10rem]">
        <Field label={a.cover.headline}>
          {(id) => (
            <input
              id={id}
              className="field"
              value={headline}
              maxLength={120}
              onChange={(event) => setHeadline(event.target.value)}
            />
          )}
        </Field>
        <StyleField value={style} onChange={setStyle} />
      </div>
      <section>
        <h3 className="font-semibold">{a.cover.titles}</h3>
        <p className="mt-1 mb-2 text-muted">{a.cover.titlesHint}</p>
        <ul className="flex flex-col gap-1.5">
          {texts.titles.map((title) => (
            <li key={title}>
              <button
                type="button"
                aria-pressed={title === headline}
                onClick={() => setHeadline(title)}
                className="min-h-9 w-full rounded-ctl bg-raised px-3 py-2 text-left hover:bg-hover aria-pressed:outline-2 aria-pressed:outline-edge pointer-coarse:min-h-11"
              >
                {title}
              </button>
            </li>
          ))}
        </ul>
      </section>
      <Field label={a.cover.description}>
        {(id) => (
          <textarea
            id={id}
            rows={6}
            className="field h-auto py-2 pointer-coarse:h-auto"
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              setCopied(false);
            }}
          />
        )}
      </Field>
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="secondary"
          onClick={() =>
            void navigator.clipboard
              .writeText(`${headline}\n\n${description}`)
              .then(() => setCopied(true), console.error)
          }
        >
          {copied ? (
            <Check className="size-4" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          {copied ? a.cover.copied : a.cover.copy}
        </Button>
        <Button
          disabled={!loaded || failed}
          onClick={() =>
            canvas.current?.toBlob(
              (blob) => blob && download(blob, exportFileName(name, 'jpg')),
              'image/jpeg',
              0.9,
            )
          }
        >
          <ImageDown className="size-4" aria-hidden="true" /> {a.cover.save}
        </Button>
      </div>
    </div>
  );
}

function StyleField({
  value,
  onChange,
}: {
  value: (typeof STYLES)[number];
  onChange: (style: (typeof STYLES)[number]) => void;
}) {
  const t = useMessages();
  return (
    <Field label={t.automation.cover.style}>
      {(id) => (
        <select
          id={id}
          className="field"
          value={value}
          onChange={(event) => onChange(event.target.value as (typeof STYLES)[number])}
        >
          {STYLES.map((style) => (
            <option key={style} value={style}>
              {t.captions.styles.names[style]}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
}
