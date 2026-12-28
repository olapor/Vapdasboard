import { useState } from 'react';
import { curvesSchema, curveTable, MAX_CURVE_POINTS } from '@framecut/core';
import type { Clip, CurvePoint, ToneCurves, Track } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Segmented } from '@/ui/segmented';
import { useSession } from '../session/session-context';
import { POINT_EDITOR_SIZE, PointEditor } from './point-editor';
import { Section } from './section';

type Channel = keyof ToneCurves;

const CHANNELS = curvesSchema.keyof().options;
const COLORS: Record<Channel, string> = {
  master: 'var(--color-ink)',
  red: '#ff7a6e',
  green: '#6fd08c',
  blue: '#7fb0ff',
};
const STRAIGHT: CurvePoint[] = [
  { x: 0, y: 0 },
  { x: 1, y: 1 },
];
export function CurvesSection({ clip, track }: { clip: Clip; track: Track }) {
  const t = useMessages();
  const session = useSession();
  const [channel, setChannel] = useState<Channel>('master');
  const changed = CHANNELS.some((name) => clip.curves[name].length > 0);
  return (
    <Section
      id="curves"
      locked={track.locked}
      onReset={
        changed
          ? () =>
              session.execute({
                type: 'clips.reset',
                payload: { clipId: clip.id, section: 'curves' },
              })
          : undefined
      }
    >
      <Segmented
        label={t.clip.curves.channel}
        value={channel}
        options={CHANNELS.map((name) => ({ value: name, label: t.clip.curves.channels[name] }))}
        onChange={setChannel}
      />
      <CurveEditor clip={clip} channel={channel} locked={track.locked} />
      <p className="text-xs text-muted">{t.clip.curves.hint}</p>
    </Section>
  );
}

function CurveEditor({ clip, channel, locked }: { clip: Clip; channel: Channel; locked: boolean }) {
  const t = useMessages();
  const session = useSession();
  const stored = clip.curves[channel];
  const points = stored.length > 0 ? stored : STRAIGHT;
  const table = curveTable(points, 1001);
  return (
    <PointEditor
      points={points}
      maxPoints={MAX_CURVE_POINTS}
      locked={locked}
      color={COLORS[channel]}
      className="mx-auto max-w-64"
      valueAt={(x) => table[Math.round(x * 1000)] ?? x}
      label={(index, { x, y }) =>
        t.clip.curves.point(index + 1, Math.round(x * 100), Math.round(y * 100))
      }
      onChange={(next) =>
        session.execute(
          // Con menos de dos puntos no hay curva.
          {
            type: 'clips.setCurve',
            payload: { clipId: clip.id, channel, points: next.length < 2 ? [] : next },
          },
          { mergeKey: `${clip.id}-curve-${channel}` },
        )
      }
      onCommit={session.closeGesture}
    >
      <line x1={0} y1={POINT_EDITOR_SIZE} x2={POINT_EDITOR_SIZE} y2={0} strokeDasharray="4 4" />
    </PointEditor>
  );
}
