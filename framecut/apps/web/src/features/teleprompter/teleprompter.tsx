'use client';

import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Dialog } from 'radix-ui';
import { Video, VideoOff, X } from 'lucide-react';
import { useStore } from 'zustand';
import { removeStaleFiles } from '@/data/temporary-files';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { ConfirmDialog } from '@/ui/dialog';
import { keepScreenOn } from '@/ui/keep-screen-on';
import { pickFiles } from '@/ui/pick-files';
import { openCamera } from './camera';
import { CameraView } from './camera-view';
import { clock, speakingSeconds } from './prompt';
import type { PromptSettings } from './prompt';
import { loadScript, loadSettings, saveScript, saveSettings } from './prompt-storage';
import { createStudio } from './studio';
import { startTake } from './take';

const MAIN_BUTTON =
  'h-14 w-full rounded-full px-6 text-lg pointer-coarse:h-14 sm:mx-auto sm:max-w-sm';

interface TeleprompterProps {
  /** Quien lo recibe es quien cierra esta pantalla. */
  onRecorded: (file: File) => void;
  onClose: () => void;
}

/** Escribir el guion, grabarse leyéndolo y revisar el resultado. Una decisión en cada pantalla. */
export function Teleprompter({ onRecorded, onClose }: TeleprompterProps) {
  const messages = useMessages();
  const t = messages.teleprompter;
  const [studio] = useState(() => createStudio({ openCamera, startTake, keepScreenOn }));
  const state = useStore(studio.store);
  const [text, setText] = useState(loadScript);
  const [settings, setSettings] = useState(loadSettings);
  const [leaving, setLeaving] = useState(false);
  const [opener] = useState(() =>
    typeof document === 'undefined' ? null : document.activeElement,
  );

  useEffect(() => {
    const update = () => studio.setHidden(document.visibilityState === 'hidden');
    void removeStaleFiles('grabaciones');
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      studio.dispose();
    };
  }, [studio]);

  const changeText = (next: string) => {
    setText(next);
    saveScript(next);
  };
  const changeSettings = (next: PromptSettings) => {
    setSettings(next);
    saveSettings(next);
  };

  /** Cerrar sin querer no debe estropear una toma. */
  const close = () => {
    const { status } = studio.store.getState();
    if (status === 'recording') void studio.finish();
    else if (status === 'countdown') studio.cancelCountdown();
    else if (status === 'review' || status === 'saving') setLeaving(true);
    else onClose();
  };

  const content = () => {
    switch (state.status) {
      case 'script': {
        const empty = text.trim() === '';
        return (
          <Screen title={t.scriptTitle} onClose={close}>
            <textarea
              aria-label={t.scriptLabel}
              placeholder={t.placeholder}
              value={text}
              onChange={(event) => changeText(event.target.value)}
              className="min-h-40 w-full flex-1 resize-none rounded-3xl border border-control bg-panel p-5 text-lg placeholder:text-muted"
            />
            <p className="text-center text-base text-muted">
              {empty ? t.withoutScript : t.estimate(clock(speakingSeconds(text)))}
            </p>
            <Button className={MAIN_BUTTON} onClick={() => void studio.open()}>
              <Video className="size-5" aria-hidden="true" />
              {empty ? t.recordWithoutScript : t.openCamera}
            </Button>
          </Screen>
        );
      }
      case 'opening':
      case 'paused':
      case 'saving':
        return (
          <Screen title={t.cameraTitle} onClose={close}>
            <p role="status" className="my-auto text-center text-lg">
              {state.status === 'opening'
                ? t.waiting
                : state.status === 'paused'
                  ? t.paused
                  : t.saving}
            </p>
          </Screen>
        );
      case 'problem':
        return (
          <Screen title={t.problemTitle} onClose={close}>
            <div className="my-auto flex flex-col items-center gap-4 rounded-3xl bg-panel p-6 text-center">
              <VideoOff className="size-10 text-edge" aria-hidden="true" />
              <p role="alert" className="text-lg">
                {t.problems[state.problem]}
              </p>
            </div>
            <Button className={MAIN_BUTTON} onClick={() => void studio.open()}>
              {messages.retry}
            </Button>
            <Button
              variant="secondary"
              className={MAIN_BUTTON}
              onClick={() =>
                void pickFiles({ accept: 'video/*' }).then(([file]) => {
                  // Puede llegar cuando ya se ha cerrado o se ha seguido por otro lado.
                  if (file && studio.store.getState() === state) studio.review(file);
                })
              }
            >
              {t.otherVideo}
            </Button>
          </Screen>
        );
      case 'review':
        return (
          <Screen title={t.reviewTitle} onClose={close}>
            {state.notice && (
              <p role="status" className="rounded-3xl bg-panel p-4 text-center text-base">
                {t.notices[state.notice]}
              </p>
            )}
            <video
              src={state.url}
              controls
              playsInline
              aria-label={t.reviewVideo}
              className="min-h-0 w-full flex-1 rounded-3xl bg-well object-contain"
            />
            <Button className={MAIN_BUTTON} onClick={() => onRecorded(state.file)}>
              {t.use}
            </Button>
            <Button variant="secondary" className={MAIN_BUTTON} onClick={() => void studio.open()}>
              {t.again}
            </Button>
          </Screen>
        );
      default:
        return (
          <CameraView
            studio={studio}
            state={state}
            text={text}
            settings={settings}
            onSettings={changeSettings}
            onClose={close}
          />
        );
    }
  };

  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-well" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-40 h-dvh bg-stage outline-none"
          onOpenAutoFocus={(event) => {
            // En el texto, el iPhone sacaría el teclado sin que nadie lo pida.
            event.preventDefault();
            (event.currentTarget as HTMLElement).focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (opener instanceof HTMLElement) opener.focus();
          }}
        >
          {content()}
          <ConfirmDialog
            open={leaving}
            onOpenChange={setLeaving}
            title={t.leaveTitle}
            description={t.leaveBody}
            confirmLabel={t.leaveAction}
            onConfirm={onClose}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

interface ScreenProps {
  title: string;
  onClose: () => void;
  children: ReactNode;
}

function Screen({ title, onClose, children }: ScreenProps) {
  const t = useMessages();
  return (
    <div className="mx-auto flex h-full max-w-xl flex-col gap-4 overflow-y-auto px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="flex items-center justify-between gap-4">
        <Dialog.Title className="text-2xl font-semibold font-wide">{title}</Dialog.Title>
        <button
          type="button"
          aria-label={t.close}
          className="-mr-2 flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-hover"
          onClick={onClose}
        >
          <X className="size-6" aria-hidden="true" />
        </button>
      </div>
      {children}
    </div>
  );
}
