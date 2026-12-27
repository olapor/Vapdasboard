import { useEffect, useRef, useState } from 'react';
import type { ComponentProps, ReactNode } from 'react';
import {
  ChevronLeft,
  Minus,
  Pause,
  Play,
  Plus,
  SlidersHorizontal,
  SwitchCamera,
  X,
} from 'lucide-react';
import { Dialog } from 'radix-ui';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { useMediaQuery } from '@/ui/use-media-query';
import { recordingName } from '@/features/editor/record/recording-name';
import type { Camera } from './camera';
import { clampSetting, clock, LIMITS } from './prompt';
import type { PromptSettings } from './prompt';
import { ScrollingScript } from './scrolling-script';
import type { Studio, StudioState } from './studio';

export type LiveState = Extract<StudioState, { camera: Camera }>;

interface CameraViewProps {
  studio: Studio;
  state: LiveState;
  text: string;
  settings: PromptSettings;
  onSettings: (settings: PromptSettings) => void;
  onClose: () => void;
}

/** De la vista previa al final de la toma. La imagen no se interrumpe al pasar de un paso a otro. */
export function CameraView(props: CameraViewProps) {
  const { studio, state, text, settings, onSettings, onClose } = props;
  const messages = useMessages();
  const t = messages.teleprompter;
  const { status, camera } = state;
  const video = useRef<HTMLVideoElement>(null);
  const reduced = useMediaQuery('(prefers-reduced-motion: reduce)');
  // Quien pide menos movimiento desliza el texto a mano, salvo que elija lo contrario.
  const [still, setStill] = useState(reduced);
  const [adjusting, setAdjusting] = useState(false);
  const recording = status === 'recording';
  const hasScript = text.trim() !== '';

  useEffect(() => {
    const preview = video.current;
    if (!preview) return;
    preview.srcObject = new MediaStream([camera.video]);
    void preview.play().catch(() => undefined);
    return () => {
      preview.srcObject = null;
    };
  }, [camera]);

  const size = () => {
    const { videoWidth: width = 0, videoHeight: height = 0 } = video.current ?? {};
    return width > 0 && height > 0 ? { width, height } : { width: 1080, height: 1920 };
  };
  const onMain = () => {
    if (status === 'ready') void studio.begin(recordingName(t.fileName, new Date()), size);
    else if (status === 'countdown') studio.cancelCountdown();
    else void studio.finish();
  };

  return (
    <div className="relative h-full overflow-hidden bg-well">
      <Dialog.Title className="sr-only">{t.cameraTitle}</Dialog.Title>
      <video
        ref={video}
        muted
        playsInline
        aria-label={t.preview}
        className={cx(
          'absolute inset-0 size-full object-contain',
          camera.mirrored && '-scale-x-100',
        )}
        onLoadedMetadata={() => {
          if (window.matchMedia('(orientation: portrait) and (pointer: coarse)').matches) {
            camera.standUp(size());
          }
        }}
      />
      {hasScript && (
        <div className="absolute inset-x-0 top-0 mx-auto max-w-xl rounded-b-3xl bg-well/75 pt-[env(safe-area-inset-top)]">
          <ScrollingScript
            text={text}
            settings={settings}
            moving={recording && !still}
            onTap={() => {
              if (recording) setStill(!still);
            }}
          />
        </div>
      )}
      <p
        role="status"
        className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 text-center"
      >
        {status === 'countdown' && state.left > 0 && (
          <>
            <span className="sr-only">{t.countdown(state.left)}</span>
            <span
              aria-hidden="true"
              className="inline-flex size-32 items-center justify-center rounded-full bg-well/75 text-7xl font-semibold tabular-nums"
            >
              {state.left}
            </span>
          </>
        )}
        {recording && <span className="sr-only">{t.recording}</span>}
      </p>
      <div className="absolute inset-x-0 bottom-0 mx-auto flex max-w-xl flex-col gap-3 rounded-t-3xl bg-well/75 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {adjusting && <Settings settings={settings} onSettings={onSettings} />}
        <div className="flex min-h-11 items-center justify-between gap-2 text-base">
          {status === 'ready' && (
            <button
              type="button"
              className="-ml-2 flex h-11 items-center gap-1 rounded-full px-2 font-semibold"
              onClick={studio.backToScript}
            >
              <ChevronLeft className="size-5" aria-hidden="true" />
              {t.backToScript}
            </button>
          )}
          {recording && <Elapsed since={state.startedAt} />}
          {hasScript && status !== 'countdown' && (
            <p className="flex-1 text-center text-sm">{still ? t.manualHint : t.tapHint}</p>
          )}
          {status === 'ready' && (
            <button
              type="button"
              aria-label={messages.close}
              className="-mr-2 flex size-11 items-center justify-center rounded-full"
              onClick={onClose}
            >
              <X className="size-6" aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-3 items-center justify-items-center">
          <div>
            {hasScript && status !== 'countdown' && (
              <SideButton
                label={t.settings}
                aria-expanded={adjusting}
                onClick={() => setAdjusting(!adjusting)}
              >
                <SlidersHorizontal className="size-6" aria-hidden="true" />
              </SideButton>
            )}
          </div>
          {/* Es siempre el mismo botón: así no pierde el foco de un paso a otro. */}
          <button
            type="button"
            aria-label={
              status === 'ready' ? t.record : status === 'countdown' ? messages.cancel : t.stop
            }
            className="flex size-20 items-center justify-center rounded-full border-4 border-ink"
            onClick={onMain}
          >
            {status === 'countdown' ? (
              <X className="size-9" aria-hidden="true" />
            ) : (
              <span
                aria-hidden="true"
                className={cx(
                  'bg-danger transition-all',
                  recording ? 'size-8 rounded-box' : 'size-15 rounded-full',
                )}
              />
            )}
          </button>
          <div>
            {status === 'ready' && camera.several && (
              <SideButton label={t.flip} onClick={() => void studio.flip()}>
                <SwitchCamera className="size-6" aria-hidden="true" />
              </SideButton>
            )}
            {recording && hasScript && (
              <SideButton label={still ? t.moveText : t.pauseText} onClick={() => setStill(!still)}>
                {still ? (
                  <Play className="size-6" aria-hidden="true" />
                ) : (
                  <Pause className="size-6" aria-hidden="true" />
                )}
              </SideButton>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

interface SideButtonProps extends Omit<ComponentProps<'button'>, 'className' | 'type'> {
  label: string;
  children: ReactNode;
}

function SideButton({ label, children, ...props }: SideButtonProps) {
  return (
    <button type="button" className="flex flex-col items-center gap-1 text-sm" {...props}>
      <span className="flex size-14 items-center justify-center rounded-full bg-raised">
        {children}
      </span>
      {label}
    </button>
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);
  return (
    <p className="flex items-center gap-2 text-lg font-semibold">
      <span
        className="size-3 animate-pulse rounded-full bg-danger motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span role="timer" className="tabular-nums">
        {clock((now - since) / 1000)}
      </span>
    </p>
  );
}

type SettingsProps = Pick<CameraViewProps, 'settings' | 'onSettings'>;

function Settings({ settings, onSettings }: SettingsProps) {
  const t = useMessages().teleprompter;
  const row = (key: keyof PromptSettings, label: string, less: string, more: string) => {
    const { min, max, step } = LIMITS[key];
    const button = (name: string, by: number, limit: number, icon: ReactNode) => (
      <button
        type="button"
        aria-label={name}
        // `aria-disabled` conserva el foco al llegar al tope.
        aria-disabled={settings[key] === limit}
        className="flex size-12 items-center justify-center rounded-full bg-raised aria-disabled:opacity-40"
        onClick={() => onSettings({ ...settings, [key]: clampSetting(key, settings[key] + by) })}
      >
        {icon}
      </button>
    );
    return (
      <div role="group" aria-label={label} className="flex items-center gap-3">
        <span className="flex-1 text-base font-semibold">{label}</span>
        {button(less, -step, min, <Minus className="size-5" aria-hidden="true" />)}
        <output className="w-10 text-center text-base tabular-nums">{settings[key]}</output>
        {button(more, step, max, <Plus className="size-5" aria-hidden="true" />)}
      </div>
    );
  };
  return (
    <div className="flex flex-col gap-2 border-b border-control pb-3">
      {row('speed', t.speed, t.slower, t.faster)}
      {row('size', t.size, t.smaller, t.bigger)}
    </div>
  );
}
