import { useId } from 'react';
import type { ReactNode } from 'react';
import {
  exportFrameCount,
  exportSettingsSchema,
  frameRateKey,
  MAX_VIDEO_BITRATE,
  MIN_VIDEO_BITRATE,
  parseFrameRateKey,
  secondsToFlicks,
} from '@framecut/core';
import type { ExportSettings, FrameRate } from '@framecut/core';
import { formatFrameRateValue, frameRateOptions } from '@/features/projects/formats';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { formatBytes, formatDuration } from '../media/format';
import { useDocument } from '../session/session-context';
import {
  AUDIO_BITRATE,
  estimateBytes,
  presetBitrate,
  QUALITIES,
  sizeKey,
  sizeOptions,
} from './export-options';
import type { Quality } from './export-options';
import { useEncodable } from './use-encodable';

const MEGABIT = 1_000_000;
const fps = ({ num, den }: FrameRate) => num / den;

/** Lo que ha elegido el usuario. Lo que falta sigue los ajustes del proyecto. */
export interface ExportChoice {
  size?: string;
  frameRate?: string;
  quality?: Quality | 'custom';
  /** En Mb/s, tal como se ha escrito. */
  bitrate?: string;
}

interface ExportFormProps {
  choice: ExportChoice;
  onChange: (change: ExportChoice) => void;
  onSubmit: (settings: ExportSettings) => void;
}

export function ExportForm({ choice, onChange, onSubmit }: ExportFormProps) {
  const t = useMessages();
  const locale = useLocale();
  const errorId = useId();
  const project = useDocument((document) => document.settings);
  const tracks = useDocument((document) => document.tracks);

  const sizes = sizeOptions(project);
  const size = sizes.find((item) => sizeKey(item) === choice.size) ?? {
    width: project.width,
    height: project.height,
  };
  const frameRate = parseFrameRateKey(choice.frameRate ?? '') ?? project.frameRate;
  const quality = choice.quality ?? 'balanced';
  const balanced = presetBitrate(size, frameRate, 'balanced');
  const typed = choice.bitrate ?? String(balanced / MEGABIT);
  const videoBitrate =
    quality === 'custom'
      ? Math.round(Number(typed) * MEGABIT)
      : presetBitrate(size, frameRate, quality);
  const parsed = exportSettingsSchema.safeParse({
    ...size,
    frameRate,
    videoBitrate,
    audioBitrate: AUDIO_BITRATE[quality],
  });
  const settings = parsed.success ? parsed.data : undefined;

  const bySize = useEncodable(
    sizes.map((item) => ({
      ...item,
      frameRate,
      videoBitrate: presetBitrate(item, frameRate, 'light'),
    })),
  );
  const [encodable] = useEncodable(settings ? [settings] : []) ?? [];
  // Ni siquiera la menor: no es cuestión de tamaño, sino de que falta el codificador.
  if (bySize?.every((item) => !item)) return <p>{t.export.noEncoder}</p>;

  const frames = exportFrameCount({ tracks }, { frameRate });
  const seconds = (frames * frameRate.den) / frameRate.num;
  const megabits = (value: number) =>
    t.export.megabits(new Intl.NumberFormat(locale).format(value / MEGABIT));

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (settings && encodable) onSubmit(settings);
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Choice
          label={t.export.resolution}
          value={sizeKey(size)}
          onChange={(value) => onChange({ size: value })}
        >
          {sizes.map((item, index) => {
            const own = item.width === project.width && item.height === project.height;
            const name = `${item.width} × ${item.height}`;
            const available = bySize?.[index] !== false;
            return (
              <option key={sizeKey(item)} value={sizeKey(item)} disabled={!available}>
                {available ? (own ? t.export.projectSize(name) : name) : t.export.unavailable(name)}
              </option>
            );
          })}
        </Choice>
        <Choice
          label={t.form.frameRate}
          value={frameRateKey(frameRate)}
          onChange={(value) => onChange({ frameRate: value })}
        >
          {frameRateOptions(locale).map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Choice>
        <Choice
          label={t.export.quality}
          value={quality}
          onChange={(value) => onChange({ quality: value as Quality | 'custom' })}
        >
          {QUALITIES.map((item) => (
            <option key={item} value={item}>
              {t.export.qualities[item]} · {megabits(presetBitrate(size, frameRate, item))}
            </option>
          ))}
          <option value="custom">{t.export.qualities.custom}</option>
        </Choice>
        {quality === 'custom' && (
          <label className="flex flex-col gap-1.5 font-medium">
            {t.export.bitrate}
            <input
              type="number"
              inputMode="decimal"
              step="any"
              value={typed}
              aria-invalid={settings ? undefined : true}
              aria-describedby={settings ? undefined : errorId}
              onChange={(event) => onChange({ bitrate: event.target.value })}
              className="field font-normal"
            />
          </label>
        )}
      </div>

      {!settings && (
        <p id={errorId} role="alert" className="text-danger">
          {t.export.bitrateError(
            new Intl.NumberFormat(locale).format(MIN_VIDEO_BITRATE / MEGABIT),
            new Intl.NumberFormat(locale).format(MAX_VIDEO_BITRATE / MEGABIT),
          )}
        </p>
      )}
      {settings && encodable === false && (
        <p role="alert" className="text-danger">
          {t.export.unsupported(
            `${size.width} × ${size.height}`,
            formatFrameRateValue(frameRate.num / frameRate.den, locale),
          )}
        </p>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-ctl bg-raised px-3 py-2.5 tabular-nums">
        <dt className="text-muted">{t.export.duration}</dt>
        <dd className="text-right">{formatDuration(secondsToFlicks(seconds))}</dd>
        <dt className="text-muted">{t.export.estimatedSize}</dt>
        <dd className="text-right">
          {settings ? `≈ ${formatBytes(estimateBytes(settings, seconds), locale)}` : '—'}
        </dd>
        <dt className="text-muted">{t.export.format}</dt>
        <dd className="text-right">MP4 · H.264 · AAC</dd>
      </dl>
      {fps(frameRate) > fps(project.frameRate) && (
        <p className="text-muted">
          {t.export.moreFrames(formatFrameRateValue(fps(project.frameRate), locale))}
        </p>
      )}
      <p className="text-muted">{t.export.localNote}</p>

      <Button type="submit" disabled={!settings || encodable !== true} className="self-end">
        {t.export.action}
      </Button>
    </form>
  );
}

interface ChoiceProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}

export function Choice({ label, value, onChange, children }: ChoiceProps) {
  return (
    <label className="flex flex-col gap-1.5 font-medium">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="field font-normal"
      >
        {children}
      </select>
    </label>
  );
}
