import {
  Ellipsis,
  Magnet,
  Maximize2,
  Plus,
  SquareSplitHorizontal,
  Trash2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { flicksToSeconds, formatTimecode, parseTimecode, projectDuration } from '@framecut/core';
import { useMessages } from '@/i18n';
import { CommitInput } from '@/ui/commit-input';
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
    <div className="flex shrink-0 items-center gap-1 border-b border-well px-2 py-1">
      <PositionInput />
      <IconButton
        label={t.timeline.split}
        hint={hint('split')}
        aria-disabled={!canSplit}
        onClick={() => splitAtPlayhead(session)}
      >
        <SquareSplitHorizontal className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        label={transition ? t.transition.remove : t.timeline.remove}
        hint={hint('remove')}
        aria-disabled={!canRemove}
        onClick={() => removeSelected(session, false)}
      >
        <Trash2 className="size-4" aria-hidden="true" />
      </IconButton>
      <IconButton
        label={t.timeline.snapping}
        aria-pressed={snapping}
        onClick={session.toggleSnapping}
        className="aria-pressed:text-edge"
      >
        <Magnet className="size-4" aria-hidden="true" />
      </IconButton>
      <Menu>
        <MenuTrigger asChild>
          <IconButton label={t.timeline.addTrack}>
            <Plus className="size-4" aria-hidden="true" />
          </IconButton>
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
            <Ellipsis className="size-4" aria-hidden="true" />
          </IconButton>
        </MenuTrigger>
        <MenuContent align="start">
          <ClipMenuItems Item={MenuItem} Separator={MenuSeparator} />
        </MenuContent>
      </Menu>
      {/* En un teléfono se amplía pellizcando; aquí no cabrían todos los botones. */}
      <div className="ml-auto flex max-sm:hidden">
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
        className="max-sm:ml-auto"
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

/** Código de tiempo del cabezal. Escribir otro lo lleva allí. */
function PositionInput() {
  const t = useMessages();
  const session = useSession();
  const playhead = useEditor((state) => state.playhead);
  const frameRate = useDocument((document) => document.settings.frameRate);
  return (
    <div className="relative">
      <CommitInput
        aria-label={t.timeline.position}
        value={formatTimecode(playhead, frameRate)}
        autoComplete="off"
        className="h-8 w-25 rounded-ctl border border-transparent bg-transparent px-2 font-semibold tabular-nums hover:border-control focus:border-control focus:bg-well aria-invalid:border-danger pointer-coarse:h-11 pointer-coarse:w-30 pointer-coarse:text-base"
        errorClassName="absolute top-full left-0 z-30 w-56 rounded-ctl bg-raised p-2"
        onCommit={(text) => {
          const time = parseTimecode(text, frameRate);
          if (time === undefined) return t.timeline.timecodeError;
          session.seek(time);
          return undefined;
        }}
      />
    </div>
  );
}
