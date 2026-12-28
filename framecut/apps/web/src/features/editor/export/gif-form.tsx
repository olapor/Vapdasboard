import { useId } from 'react';
import {
  FLICKS_PER_SECOND,
  flicksToSeconds,
  gifFrameCount,
  gifSettingsSchema,
  MAX_GIF_SECONDS,
  projectDuration,
  secondsToFlicks,
} from '@framecut/core';
import type { GifSettings } from '@framecut/core';
import { formatFrameRateValue } from '@/features/projects/formats';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { formatBytes } from '../media/format';
import { useDocument } from '../session/session-context';
import { Choice } from './export-form';
import { estimateGifBytes, GIF_FPS, gifSizes, HEAVY_GIF_BYTES, sizeKey } from './export-options';

/** Lo que ha elegido el usuario, tal como lo ha escrito. */
export interface GifChoice {
  size?: string;
  fps?: string;
  from?: string;
  length?: string;
}

interface GifFormProps {
  choice: GifChoice;
  onChange: (change: GifChoice) => void;
  onSubmit: (settings: GifSettings) => void;
}

const DEFAULT_SIDE = 480;
/** Hacia abajo, a décimas: es lo que se escribe, y no debe pasar del final. */
const tenths = (seconds: number) => Math.floor(seconds * 10 + 1e-6) / 10;
const toNumber = (text: string) => (text.trim() === '' ? NaN : Number(text.replace(',', '.')));

export function GifForm({ choice, onChange, onSubmit }: GifFormProps) {
  const t = useMessages();
  const locale = useLocale();
  const errorId = useId();
  const project = useDocument((document) => document.settings);
  const tracks = useDocument((document) => document.tracks);
  const whole = flicksToSeconds(projectDuration({ tracks }));

  const sizes = gifSizes(project);
  const size =
    sizes.find((item) => sizeKey(item) === choice.size) ??
    sizes.find((item) => Math.max(item.width, item.height) <= DEFAULT_SIDE) ??
    sizes[0] ??
    project;
  const fps = GIF_FPS.find((item) => String(item) === choice.fps) ?? 15;

  const from = choice.from ?? '0';
  const start = toNumber(from);
  const longest = Math.min(MAX_GIF_SECONDS, whole - (start >= 0 && start < whole ? start : 0));
  // Uno muy corto no llega a la décima.
  const length =
    choice.length ??
    new Intl.NumberFormat(locale, { useGrouping: false }).format(Math.max(0.1, tenths(longest)));
  const seconds = toNumber(length);
  // Sin tocar la duración, entra también el pico que no llega a la décima.
  const lasts = choice.length === undefined ? longest : seconds;
  const inRange =
    start >= 0 && start < whole && lasts > 0 && seconds <= Math.max(0.1, longest) + 0.05;
  const parsed = gifSettingsSchema.safeParse({
    ...size,
    fps,
    start: inRange ? secondsToFlicks(start) : NaN,
    duration: inRange ? Math.min(MAX_GIF_SECONDS * FLICKS_PER_SECOND, secondsToFlicks(lasts)) : NaN,
  });
  const settings = parsed.success ? parsed.data : undefined;
  const frames = settings ? gifFrameCount({ tracks }, settings) : 0;
  const bytes = estimateGifBytes(size, frames);
  const number = new Intl.NumberFormat(locale);
  const invalid = settings ? {} : ({ 'aria-invalid': true, 'aria-describedby': errorId } as const);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (settings) onSubmit(settings);
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Choice
          label={t.export.gif.size}
          value={sizeKey(size)}
          onChange={(value) => onChange({ size: value })}
        >
          {sizes.map((item) => (
            <option key={sizeKey(item)} value={sizeKey(item)}>
              {`${item.width} × ${item.height}`}
            </option>
          ))}
        </Choice>
        <Choice
          label={t.form.frameRate}
          value={String(fps)}
          onChange={(value) => onChange({ fps: value })}
        >
          {GIF_FPS.map((item) => (
            <option key={item} value={item}>
              {formatFrameRateValue(item, locale)}
            </option>
          ))}
        </Choice>
        <Seconds
          label={t.export.gif.from}
          value={from}
          invalid={invalid}
          onChange={(value) => onChange({ from: value })}
        />
        <Seconds
          label={t.export.gif.length}
          value={length}
          invalid={invalid}
          onChange={(value) => onChange({ length: value })}
        />
      </div>

      {!settings && (
        <p id={errorId} role="alert" className="text-danger">
          {t.export.gif.rangeError(
            number.format(tenths(whole)),
            number.format(Math.max(0.1, tenths(longest))),
          )}
        </p>
      )}
      {whole > MAX_GIF_SECONDS && (
        <p className="text-muted">{t.export.gif.limit(MAX_GIF_SECONDS)}</p>
      )}

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-ctl bg-raised px-3 py-2.5 tabular-nums">
        <dt className="text-muted">{t.export.estimatedSize}</dt>
        <dd className="text-right">{settings ? `≈ ${formatBytes(bytes, locale)}` : '—'}</dd>
      </dl>
      {settings && bytes > HEAVY_GIF_BYTES && (
        <p role="status">{t.export.gif.heavy(formatBytes(bytes, locale))}</p>
      )}
      <p className="text-muted">{t.export.gif.note}</p>

      <Button type="submit" disabled={!settings} className="self-end">
        {t.export.action}
      </Button>
    </form>
  );
}

interface SecondsProps {
  label: string;
  value: string;
  invalid: { 'aria-invalid'?: true; 'aria-describedby'?: string };
  onChange: (value: string) => void;
}

function Seconds({ label, value, invalid, onChange }: SecondsProps) {
  return (
    <label className="flex flex-col gap-1.5 font-medium">
      {label}
      <input
        inputMode="decimal"
        autoComplete="off"
        value={value}
        {...invalid}
        onChange={(event) => onChange(event.target.value)}
        className="field font-normal tabular-nums"
      />
    </label>
  );
}
