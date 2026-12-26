import { Pipette } from 'lucide-react';
import { DEFAULT_CHROMA, findClip } from '@framecut/core';
import type { ChromaKey, MediaClip, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Checkbox } from '@/ui/checkbox';
import { ColorInput } from '@/ui/color-input';
import { Field } from '@/ui/field';
import { IconButton } from '@/ui/icon-button';
import { useSession } from '../session/session-context';
import { differs } from './differs';
import { findKeyColor } from './key-color';
import { Section } from './section';
import { ValueRow } from './value-row';

/** Todavía no está en los tipos del navegador. Solo existe en Chrome y Edge de escritorio. */
interface EyeDropperWindow {
  EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> };
}

const AMOUNTS = ['tolerance', 'softness', 'spill'] as const;

export function ChromaSection({ clip, track }: { clip: MediaClip; track: Track }) {
  const t = useMessages();
  const session = useSession();
  const { chroma } = clip;
  const set = (value: ChromaKey | null, gesture?: keyof ChromaKey) =>
    session.execute(
      { type: 'clips.setChroma', payload: { clipId: clip.id, chroma: value } },
      gesture && { mergeKey: `${clip.id}-chroma-${gesture}` },
    );

  /** Propone el color del fondo de la miniatura: casi siempre acierta, y siempre se puede cambiar. */
  const enable = async () => {
    set(DEFAULT_CHROMA, 'color');
    const thumbnail = await session.media.thumbnail(clip.assetId).catch(() => undefined);
    const url = thumbnail?.status === 'ok' ? thumbnail.url : null;
    const color = url ? await findKeyColor(url).catch(() => undefined) : undefined;
    // Si entretanto se ha tocado algo, manda lo del usuario.
    const { edit } = session.store.getState();
    const current = findClip(edit.document, clip.id)?.clip;
    const untouched = current?.kind === 'media' && !differs(current.chroma ?? {}, DEFAULT_CHROMA);
    if (color && untouched) set({ ...DEFAULT_CHROMA, color }, 'color');
    session.closeGesture();
  };

  const { EyeDropper } = window as EyeDropperWindow;
  const pick = async (key: ChromaKey) => {
    if (!EyeDropper) return;
    // Cancelar con Escape se comunica como un error.
    const picked = await new EyeDropper().open().catch(() => undefined);
    if (picked) set({ ...key, color: picked.sRGBHex.toLowerCase() });
  };

  return (
    <Section id="chroma" locked={track.locked} onReset={chroma ? () => set(null) : undefined}>
      <Checkbox
        label={t.clip.chroma.enable}
        checked={!!chroma}
        onChange={(checked) => {
          if (checked) void enable();
          else set(null);
        }}
      />
      {chroma && (
        <>
          <Field label={t.clip.chroma.color}>
            {(id) => (
              <div className="flex items-center gap-1">
                <ColorInput
                  id={id}
                  value={chroma.color}
                  onInput={(color) => set({ ...chroma, color }, 'color')}
                  onCommit={session.closeGesture}
                />
                {EyeDropper && (
                  <IconButton
                    label={t.clip.chroma.pick}
                    className="-mr-1.5"
                    onClick={() => void pick(chroma)}
                  >
                    <Pipette className="size-4" aria-hidden="true" />
                  </IconButton>
                )}
              </div>
            )}
          </Field>
          {AMOUNTS.map((amount) => (
            <ValueRow
              key={amount}
              label={t.clip.chroma[amount]}
              value={chroma[amount] * 100}
              min={0}
              max={100}
              onChange={(value) => set({ ...chroma, [amount]: value / 100 }, amount)}
              onCommit={session.closeGesture}
            />
          ))}
        </>
      )}
    </Section>
  );
}
