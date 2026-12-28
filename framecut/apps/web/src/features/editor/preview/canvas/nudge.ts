import type { EditorSession } from '../../session/editor-session';
import { shownTime } from '../monitor-frame';
import type { CanvasLayer } from './canvas-layers';
import { move } from './placement';

const DIRECTIONS: Record<string, { x: number; y: number } | undefined> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

type Key = Pick<KeyboardEvent, 'key' | 'shiftKey' | 'altKey' | 'ctrlKey' | 'metaKey'>;

/**
 * Mueve la capa un píxel del proyecto, o diez con Mayús. Devuelve `false` si la tecla no era para esto.
 * Las pulsaciones seguidas se deshacen juntas hasta que se cierra el gesto.
 */
export function nudgeLayer(session: EditorSession, layer: CanvasLayer, key: Key): boolean {
  const direction = DIRECTIONS[key.key];
  if (!direction || key.altKey || key.ctrlKey || key.metaKey) return false;
  const { edit, playhead } = session.store.getState();
  const { settings } = edit.document;
  const step = key.shiftKey ? 10 : 1;
  const { placement } = move(
    layer.placement,
    { x: direction.x * step, y: direction.y * step },
    { frame: settings, boxOf: layer.boxOf, tolerance: 0 },
  );
  const values = direction.x !== 0 ? { x: placement.x } : { y: placement.y };
  session.execute(
    {
      type: 'clips.setProperties',
      payload: { clipId: layer.clip.id, time: shownTime(edit.document, playhead), values },
    },
    { mergeKey: `${layer.clip.id}-canvas` },
  );
  return true;
}
