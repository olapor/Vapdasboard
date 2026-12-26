import type { ComponentType, ReactNode } from 'react';
import {
  AudioLines,
  ClipboardPaste,
  Copy,
  CopyPlus,
  FoldHorizontal,
  Paintbrush,
  PaintBucket,
  Replace,
  Scissors,
  Snowflake,
  SquareSplitHorizontal,
  TextSelect,
  Trash2,
} from 'lucide-react';
import { findClip } from '@framecut/core';
import { useMessages } from '@/i18n';
import { isMac } from '../platform';
import { useSession } from '../session/session-context';
import type { EditorSession } from '../session/editor-session';
import { shortcutHint } from '../shortcuts';
import type { ShortcutId } from '../shortcuts';
import {
  crossingClips,
  removeSelected,
  selectAllClips,
  selectedClipIds,
  splitAtPlayhead,
  trimToPlayhead,
} from './actions';
import {
  canPaste,
  canPasteLook,
  copyLook,
  copySelected,
  cutSelected,
  duplicateSelected,
  pasteAtPlayhead,
  pasteLook,
} from './clipboard';
import { freezableClip, freezeFrame } from './freeze';
import { chooseReplacement, replaceableClip } from './replace-media';
import { detachAudio } from './sound-actions';

interface MenuParts {
  /** Sirven los de un menú desplegable y los de uno contextual. */
  Item: ComponentType<{
    onSelect: () => void;
    hint?: string;
    danger?: boolean;
    disabled?: boolean;
    children: ReactNode;
  }>;
  Separator: ComponentType;
}

/** Todo lo que se puede hacer con lo seleccionado. Se lee al abrirse el menú. */
export function ClipMenuItems({ Item, Separator }: MenuParts) {
  const t = useMessages();
  const session = useSession();
  const labels = t.timeline.actions;
  const some = selectedClipIds(session).length > 0;
  const crossing = crossingClips(session).length > 0;
  const audible = detachable(session);
  const hint = (id: ShortcutId) => shortcutHint(id, isMac(), t.shortcuts);

  return (
    <>
      <Item hint={hint('cut')} disabled={!some} onSelect={() => cutSelected(session)}>
        <Scissors className="size-4" aria-hidden="true" /> {labels.cut}
      </Item>
      <Item hint={hint('copy')} disabled={!some} onSelect={() => copySelected(session)}>
        <Copy className="size-4" aria-hidden="true" /> {labels.copy}
      </Item>
      <Item hint={hint('paste')} disabled={!canPaste()} onSelect={() => pasteAtPlayhead(session)}>
        <ClipboardPaste className="size-4" aria-hidden="true" /> {labels.paste}
      </Item>
      <Item hint={hint('duplicate')} disabled={!some} onSelect={() => duplicateSelected(session)}>
        <CopyPlus className="size-4" aria-hidden="true" /> {labels.duplicate}
      </Item>
      <Separator />
      <Item hint={hint('split')} disabled={!crossing} onSelect={() => splitAtPlayhead(session)}>
        <SquareSplitHorizontal className="size-4" aria-hidden="true" /> {t.timeline.split}
      </Item>
      <Item
        hint={hint('trim-start')}
        disabled={!crossing}
        onSelect={() => trimToPlayhead(session, 'start')}
      >
        <span className="size-4" /> {labels.trimStart}
      </Item>
      <Item
        hint={hint('trim-end')}
        disabled={!crossing}
        onSelect={() => trimToPlayhead(session, 'end')}
      >
        <span className="size-4" /> {labels.trimEnd}
      </Item>
      <Item
        hint={hint('freeze')}
        disabled={!freezableClip(session)}
        onSelect={() => void freezeFrame(session)}
      >
        <Snowflake className="size-4" aria-hidden="true" /> {labels.freeze}
      </Item>
      <Item disabled={!replaceableClip(session)} onSelect={() => void chooseReplacement(session)}>
        <Replace className="size-4" aria-hidden="true" /> {t.slots.replace}…
      </Item>
      <Item disabled={!audible} onSelect={() => audible && detachAudio(session, audible)}>
        <AudioLines className="size-4" aria-hidden="true" /> {labels.detachAudio}
      </Item>
      <Separator />
      <Item disabled={!some} onSelect={() => copyLook(session)}>
        <Paintbrush className="size-4" aria-hidden="true" /> {labels.copyLook}
      </Item>
      <Item disabled={!some || !canPasteLook()} onSelect={() => pasteLook(session)}>
        <PaintBucket className="size-4" aria-hidden="true" /> {labels.pasteLook}
      </Item>
      <Item hint={hint('select-all')} onSelect={() => selectAllClips(session)}>
        <TextSelect className="size-4" aria-hidden="true" /> {labels.selectAll}
      </Item>
      <Separator />
      <Item
        danger
        hint={hint('remove')}
        disabled={!some}
        onSelect={() => removeSelected(session, false)}
      >
        <Trash2 className="size-4" aria-hidden="true" /> {t.timeline.remove}
      </Item>
      <Item
        danger
        hint={hint('ripple-remove')}
        disabled={!some}
        onSelect={() => removeSelected(session, true)}
      >
        <FoldHorizontal className="size-4" aria-hidden="true" /> {labels.rippleRemove}
      </Item>
    </>
  );
}

/** El vídeo seleccionado, si es uno solo y todavía suena. */
export function detachable(session: EditorSession): string | undefined {
  const { document } = session.store.getState().edit;
  const ids = selectedClipIds(session);
  const found = ids.length === 1 && ids[0] ? findClip(document, ids[0]) : undefined;
  if (found?.clip.kind !== 'media' || found.track.kind !== 'video' || found.track.locked) return;
  const asset = document.assets[found.clip.assetId];
  const silent = found.clip.audio.volume === 0 && !found.clip.keyframes.volume;
  return asset?.kind === 'video' && asset.audio && !silent ? found.clip.id : undefined;
}
