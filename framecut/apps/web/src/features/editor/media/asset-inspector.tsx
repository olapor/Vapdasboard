import { Trash2 } from 'lucide-react';
import { assetNameSchema, MAX_ASSET_NAME_LENGTH } from '@framecut/core';
import type { Asset } from '@framecut/core';
import { formatFrameRateValue } from '@/features/projects/formats';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { CommitInput } from '@/ui/commit-input';
import { Field } from '@/ui/field';
import { useSession } from '../session/session-context';
import { formatBytes, formatDuration } from './format';

export function AssetInspector({ asset }: { asset: Asset }) {
  const session = useSession();
  const locale = useLocale();
  const t = useMessages();
  const labels = t.media.details;

  const audio = asset.kind === 'image' ? null : asset.audio;
  const rows: [string, string][] = [[labels.type, t.media.kinds[asset.kind]]];
  if ('duration' in asset) rows.push([labels.duration, formatDuration(asset.duration)]);
  if ('width' in asset) rows.push([labels.dimensions, `${asset.width} × ${asset.height}`]);
  if (asset.kind === 'video') {
    rows.push(
      [labels.frameRate, formatFrameRateValue(asset.averageFrameRate, locale)],
      [labels.videoCodec, asset.videoCodec],
    );
  }
  if (audio) {
    const channels = labels.channels[audio.channels] ?? labels.manyChannels(audio.channels);
    const rate = new Intl.NumberFormat(locale).format(audio.sampleRate / 1000);
    rows.push([labels.audio, `${audio.codec}, ${rate} kHz, ${channels}`]);
  } else if (asset.kind === 'video') {
    rows.push([labels.audio, labels.none]);
  }
  rows.push([labels.size, formatBytes(asset.bytes, locale)]);

  return (
    <>
      <h3 className="mb-3 text-base font-semibold wrap-anywhere">{asset.name}</h3>
      <div className="mb-4">
        <Field label={t.form.name}>
          {(id) => (
            <CommitInput
              id={id}
              className="field"
              maxLength={MAX_ASSET_NAME_LENGTH}
              autoComplete="off"
              value={asset.name}
              onCommit={(text) => {
                const name = assetNameSchema.safeParse(text);
                if (!name.success) return t.nameRequired;
                session.execute({
                  type: 'assets.rename',
                  payload: { id: asset.id, name: name.data },
                });
                return undefined;
              }}
            />
          )}
        </Field>
      </div>
      <dl className="flex flex-col gap-2.5">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt className="text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Button
        variant="secondary"
        className="mt-5"
        onClick={() => {
          session.select(null);
          session.execute({ type: 'assets.remove', payload: { ids: [asset.id] } });
        }}
      >
        <Trash2 className="size-4" aria-hidden="true" /> {t.media.remove}
      </Button>
    </>
  );
}
