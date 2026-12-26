import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { Mic, MonitorUp, Video } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useStore } from 'zustand';
import type { Size } from '@framecut/engine';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { Field } from '@/ui/field';
import { useSession } from '../session/session-context';
import { canCapture, listDevices } from './capture';
import type { Capture, CaptureChoice, CaptureMode } from './capture';
import { LevelMeter } from './level-meter';
import { recordingName } from './recording-name';
import type { RecorderState } from './recorder';

const ICONS: Record<CaptureMode, LucideIcon> = { voice: Mic, camera: Video, screen: MonitorUp };
const MODES = Object.keys(ICONS) as CaptureMode[];

export function RecordDialog() {
  const t = useMessages();
  const { recorder } = useSession();
  const state = useStore(recorder.store);
  const [microphone, setMicrophone] = useState(true);

  const content = () => {
    switch (state.status) {
      case 'closed':
        return null;
      case 'choosing':
        return (
          <ChooseMode
            problem={state.problem && t.record.problems[state.problem]}
            microphone={microphone}
            onMicrophone={setMicrophone}
          />
        );
      case 'opening':
        return (
          <div className="flex flex-col items-start gap-4">
            <p role="status">{t.record.waiting}</p>
            <Button variant="secondary" onClick={recorder.discard}>
              {t.cancel}
            </Button>
          </div>
        );
      case 'saving':
        return <p role="status">{t.record.saving}</p>;
      default:
        return <Studio state={state} />;
    }
  };

  return (
    <Dialog
      open={state.status !== 'closed'}
      onOpenChange={(open) => {
        if (!open) recorder.close();
      }}
      title={
        'choice' in state
          ? `${t.record.title}: ${t.record.modes[state.choice.mode]}`
          : t.record.title
      }
    >
      {content()}
    </Dialog>
  );
}

interface ChooseModeProps {
  problem: string | undefined;
  microphone: boolean;
  onMicrophone: (microphone: boolean) => void;
}

function ChooseMode({ problem, microphone, onMicrophone }: ChooseModeProps) {
  const t = useMessages();
  const { recorder } = useSession();
  return (
    <div className="flex flex-col gap-4">
      {problem && (
        <p role="alert" className="text-danger">
          {problem}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {MODES.filter(canCapture).map((mode) => {
          const Icon = ICONS[mode];
          return (
            <button
              key={mode}
              type="button"
              className="flex items-center gap-3 rounded-ctl bg-raised p-3 text-left hover:bg-hover"
              onClick={() => void recorder.open({ mode, microphone })}
            >
              <Icon className="size-6 shrink-0 text-edge" aria-hidden="true" />
              <span>
                <span className="block font-semibold">{t.record.modes[mode]}</span>
                <span className="block text-muted">{t.record.hints[mode]}</span>
              </span>
            </button>
          );
        })}
      </div>
      <label className="flex min-h-8 items-center gap-2 pointer-coarse:min-h-11">
        <input
          type="checkbox"
          className="size-4 accent-edge pointer-coarse:size-5"
          checked={microphone}
          onChange={(event) => onMicrophone(event.target.checked)}
        />
        {t.record.withMicrophone}
      </label>
      <p className="text-muted">{t.record.privacy}</p>
    </div>
  );
}

type ActiveState = Extract<RecorderState, { capture: Capture }>;

/** De la vista previa al final de la toma. La imagen no se interrumpe al pasar de un paso a otro. */
function Studio({ state }: { state: ActiveState }) {
  const t = useMessages();
  const { recorder } = useSession();
  const { capture, choice, status } = state;
  const preview = useRef<HTMLVideoElement>(null);

  const begin = () => {
    const size: Size | undefined = preview.current
      ? { width: preview.current.videoWidth, height: preview.current.videoHeight }
      : undefined;
    void recorder.begin(recordingName(t.record.fileName[choice.mode], new Date()), size);
  };

  return (
    <div className="flex flex-col gap-4">
      {capture.video && <Preview track={capture.video} videoRef={preview} />}
      {status === 'countdown' && (
        <p role="status" className="text-center text-2xl font-semibold font-wide tabular-nums">
          {t.record.countdown(state.left)}
        </p>
      )}
      {status === 'recording' && <Elapsed since={state.startedAt} />}
      {capture.audio ? <LevelMeter capture={capture} /> : null}
      {!capture.audio && <p className="text-muted">{t.record.noSound}</p>}
      {status === 'ready' && <Devices choice={choice} />}
      <div className="flex flex-wrap gap-2">
        {status === 'ready' && <Button onClick={begin}>{t.record.start}</Button>}
        {status === 'recording' && (
          <Button onClick={() => void recorder.finish()}>{t.record.finish}</Button>
        )}
        <Button variant="secondary" onClick={recorder.discard}>
          {status === 'ready'
            ? t.record.back
            : status === 'countdown'
              ? t.cancel
              : t.record.discard}
        </Button>
      </div>
    </div>
  );
}

function Preview({
  track,
  videoRef,
}: {
  track: MediaStreamTrack;
  videoRef: RefObject<HTMLVideoElement | null>;
}) {
  const t = useMessages();
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = new MediaStream([track]);
    void video.play().catch(() => undefined);
    return () => {
      video.srcObject = null;
    };
  }, [track, videoRef]);
  return (
    <video
      ref={videoRef}
      muted
      playsInline
      aria-label={t.record.preview}
      className="max-h-[45dvh] w-full rounded-ctl bg-well object-contain"
    />
  );
}

function Elapsed({ since }: { since: number }) {
  const t = useMessages();
  const [now, setNow] = useState(since);
  useEffect(() => {
    const timer = setInterval(() => setNow(performance.now()), 250);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.floor((now - since) / 1000);
  return (
    <p className="flex items-center gap-2 text-lg font-semibold">
      <span
        className="size-3 animate-pulse rounded-full bg-danger motion-reduce:animate-none"
        aria-hidden="true"
      />
      <span role="status">{t.record.recording}</span>
      <span role="timer" className="ml-auto tabular-nums">
        {`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}
      </span>
    </p>
  );
}

/** Otro micrófono u otra cámara. Se buscan con el permiso ya dado, que es cuando tienen nombre. */
function Devices({ choice }: { choice: CaptureChoice }) {
  const t = useMessages();
  const { recorder } = useSession();
  const [devices, setDevices] = useState<Awaited<ReturnType<typeof listDevices>>>();
  useEffect(() => {
    let current = true;
    const refresh = () =>
      void listDevices().then((found) => {
        if (current) setDevices(found);
      }, console.error);
    refresh();
    navigator.mediaDevices.addEventListener('devicechange', refresh);
    return () => {
      current = false;
      navigator.mediaDevices.removeEventListener('devicechange', refresh);
    };
  }, []);

  const select = (
    label: string,
    list: readonly MediaDeviceInfo[],
    key: 'microphoneId' | 'cameraId',
  ) =>
    list.length > 1 && (
      <Field label={label}>
        {(id) => (
          <select
            id={id}
            className="field"
            value={choice[key] ?? list[0]?.deviceId}
            onChange={(event) => void recorder.open({ ...choice, [key]: event.target.value })}
          >
            {list.map(({ deviceId, label: name }, index) => (
              <option key={deviceId} value={deviceId}>
                {name || t.record.unnamed(index + 1)}
              </option>
            ))}
          </select>
        )}
      </Field>
    );
  if (!devices) return null;
  return (
    <>
      {choice.mode === 'camera' && select(t.record.camera, devices.cameras, 'cameraId')}
      {/* Cambiar de micrófono obligaría a elegir otra vez la pantalla. */}
      {(choice.mode === 'voice' || (choice.mode === 'camera' && choice.microphone)) &&
        select(t.record.microphone, devices.microphones, 'microphoneId')}
    </>
  );
}
