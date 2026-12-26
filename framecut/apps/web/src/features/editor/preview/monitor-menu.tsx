import { useState } from 'react';
import { Camera, Expand, Frame, Shrink } from 'lucide-react';
import { useStore } from 'zustand';
import { formatTimecode } from '@framecut/core';
import { useMessages } from '@/i18n';
import { download } from '@/ui/download';
import { IconButton, iconButtonClass } from '@/ui/icon-button';
import { Menu, MenuCheckItem, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/menu';
import { useDocument, useSession } from '../session/session-context';
import { frameFileName } from './monitor-frame';
import { useMonitorView } from './monitor-view';
import { isFramed, reframe, REFRAMES } from './reframe';
import { toggleExpanded } from './use-expanded';

/** Ayudas de encuadre, pantalla completa y captura del fotograma. */
export function MonitorMenu() {
  const t = useMessages();
  const session = useSession();
  const { playback } = session;
  const document = useDocument((current) => current);
  const ready = useStore(playback.store, (state) => state.engine === 'ready');
  const { safeAreas, grid, expanded, toggle } = useMonitorView();
  const [status, setStatus] = useState<string>();
  const fullScreen = expanded ? t.canvas.exitFullScreen : t.canvas.fullScreen;
  const ScreenIcon = expanded ? Shrink : Expand;

  const saveFrame = async () => {
    playback.pause();
    const { edit, playhead } = session.store.getState();
    const { name, settings } = edit.document;
    setStatus(undefined);
    const picture = await playback.snapshot().catch((error: unknown) => {
      console.error(error);
      return undefined;
    });
    if (!picture) return setStatus(t.canvas.frameFailed);
    download(picture, frameFileName(name, formatTimecode(playhead, settings.frameRate)));
    setStatus(t.canvas.frameSaved);
  };

  return (
    <div className="flex items-center">
      <p role="status" className="sr-only">
        {status}
      </p>
      <Menu>
        <MenuTrigger aria-label={t.canvas.options} className={iconButtonClass}>
          <Frame className="size-4" aria-hidden="true" />
        </MenuTrigger>
        <MenuContent>
          <MenuCheckItem checked={safeAreas} onCheckedChange={() => toggle('safeAreas')}>
            {t.canvas.safeAreas}
          </MenuCheckItem>
          <MenuCheckItem checked={grid} onCheckedChange={() => toggle('grid')}>
            {t.canvas.grid}
          </MenuCheckItem>
          <MenuSeparator />
          {REFRAMES.map((target) => (
            <MenuItem
              key={target.ratio}
              disabled={isFramed(document, target)}
              onSelect={() => reframe(session, target)}
            >
              {t.canvas.reframe(target.ratio)}
            </MenuItem>
          ))}
          <MenuSeparator />
          <MenuItem disabled={!ready} onSelect={() => void saveFrame()}>
            <Camera className="size-4" aria-hidden="true" /> {t.canvas.saveFrame}
          </MenuItem>
        </MenuContent>
      </Menu>
      <IconButton label={fullScreen} onClick={toggleExpanded}>
        <ScreenIcon className="size-4" aria-hidden="true" />
      </IconButton>
    </div>
  );
}
