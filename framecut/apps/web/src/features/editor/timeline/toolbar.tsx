import type { ComponentProps } from 'react';
import {
  Ellipsis,
  Magnet,
  Maximize2,
  Plus,
  SquareSplitHorizontal,
  Trash2,
  ZoomIn,
  ZoomOut,
} from '@/ui/icons';
import { flicksToSeconds, projectDuration } from '@framecut/core';
import { useMessages } from '@/i18n';
import type { Icon } from '@/ui/icons';
import { cx } from '@/ui/cx';
import { IconButton } from '@/ui/icon-button';
import { Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@/ui/menu';
import { isMac } from '../platform';
import { useDocument, useEditor, useSession } from '../session/session-context';
import { shortcutHint } from '../shortcuts';
import type { ShortcutId } from '../shortcuts';
import {
  createId,
  crossingClips,
  removeSelected,
  selectedClipIds,
  selectedTransition,
  splitAtPlayhead,
} from './actions';
import { AddTextItems } from './add-text-items';
import { ClipMenuItems } from './clip-menu';
import { LANE_PADDING } from './geometry';
import { toggleMarker } from './markers';
import { ZOOM_STEP } from './scale';

export function TimelineToolbar({ viewportWidth }: { viewportWidth: number }) {
  const t = useMessages();
  const session = useSession();
  const snapping = useEditor((state) => state.snapping);
  const canSplit = useEditor(() => crossingClips(session).length > 0);
  const transition = useEditor(() => selectedTransition(session) !== undefined);
  const canRemove = useEditor(() => transition || selectedClipIds(session).length > 0);
  const marked = useEditor(({ edit, playhead }) => edit.document.markers.includes(playhead));
  const duration = useDocument(projectDuration);
  const hint = (id: ShortcutId) => shortcutHint(id, isMac(), t.shortcuts);
  const zoomBy = (factor: number) => session.setZoom(session.store.getState().zoom * factor);

  return (
    <div className="flex shrink-0 [scrollbar-width:none] items-center gap-1 overflow-x-auto px-2 py-1.5">
      <Tool
        icon={SquareSplitHorizontal}
        text={t.timeline.short.split}
        label={t.timeline.split}
        hint={hint('split')}
        aria-disabled={!canSplit}
        onClick={() => splitAtPlayhead(session)}
      />
      <Tool
        icon={Trash2}
        text={transition ? t.timeline.short.unlink : t.timeline.short.remove}
        label={transition ? t.transition.remove : t.timeline.remove}
        hint={hint('remove')}
        aria-disabled={!canRemove}
        onClick={() => removeSelected(session, false)}
      />
      <Menu>
        <MenuTrigger asChild>
          <Tool icon={Plus} text={t.timeline.short.add} label={t.timeline.addTrack} />
        </MenuTrigger>
        <MenuContent align="start">
          <AddTextItems />
          <MenuSeparator />
          <MenuItem hint={hint('marker')} onSelect={() => toggleMarker(session)}>
            {marked ? t.timeline.removeMarker : t.timeline.addMarker}
          </MenuItem>
          <MenuSeparator />
          {(['video', 'audio', 'text'] as const).map((kind) => (
            <MenuItem
              key={kind}
              onSelect={() =>
                session.execute({ type: 'tracks.add', payload: { id: createId(), kind } })
              }
            >
              {t.timeline.trackKinds[kind]}
            </MenuItem>
          ))}
        </MenuContent>
      </Menu>
      <Menu>
        <MenuTrigger asChild>
          <IconButton label={t.timeline.actions.more}>
            <Ellipsis className="size-5" aria-hidden="true" />
          </IconButton>
        </MenuTrigger>
        <MenuContent align="start">
          <ClipMenuItems Item={MenuItem} Separator={MenuSeparator} />
        </MenuContent>
      </Menu>
      <IconButton
        label={t.timeline.snapping}
        aria-pressed={snapping}
        onClick={session.toggleSnapping}
        className="ml-auto aria-pressed:text-edge"
      >
        <Magnet className="size-4" weight={snapping ? 'fill' : 'bold'} aria-hidden="true" />
      </IconButton>
      {/* En un teléfono se amplía pellizcando; aquí no cabrían todos los botones. */}
      <div className="flex max-sm:hidden">
        <IconButton label={t.timeline.zoomOut} hint="−" onClick={() => zoomBy(1 / ZOOM_STEP)}>
          <ZoomOut className="size-4" aria-hidden="true" />
        </IconButton>
        <IconButton label={t.timeline.zoomIn} hint="+" onClick={() => zoomBy(ZOOM_STEP)}>
          <ZoomIn className="size-4" aria-hidden="true" />
        </IconButton>
      </div>
      <IconButton
        label={t.timeline.zoomFit}
        aria-disabled={duration === 0}
        onClick={() => {
          if (duration === 0) return;
          session.setZoom((viewportWidth - LANE_PADDING * 3) / flicksToSeconds(duration));
        }}
      >
        <Maximize2 className="size-4" aria-hidden="true" />
      </IconButton>
    </div>
  );
}

interface ToolProps extends Omit<ComponentProps<typeof IconButton>, 'children'> {
  icon: Icon;
  /** Lo que se lee. Debe estar dentro de `label`, o quien dicta por voz no podría pulsarlo. */
  text: string;
}

/** Lo que más se usa lleva su nombre escrito: un icono solo obliga a adivinar. */
function Tool({ icon: Icon, text, className, ...props }: ToolProps) {
  return (
    <IconButton
      {...props}
      className={cx(
        'w-auto gap-1.5 px-2.5 text-[0.8125rem] font-medium max-sm:px-2 pointer-coarse:w-auto',
        className,
      )}
    >
      <Icon className="size-4.5" aria-hidden="true" />
      <span className="max-[24rem]:sr-only">{text}</span>
    </IconButton>
  );
}
