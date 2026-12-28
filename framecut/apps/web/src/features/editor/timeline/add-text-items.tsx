import type { TextPreset } from '@framecut/core';
import { useMessages } from '@/i18n';
import { MenuItem } from '@/ui/menu';
import { useSession } from '../session/session-context';
import { addText } from './actions';

const PRESETS: readonly TextPreset[] = ['title', 'subtitle'];

export function AddTextItems() {
  const t = useMessages();
  const session = useSession();
  return PRESETS.map((preset) => (
    <MenuItem key={preset} onSelect={() => addText(session, preset, t.text.presets[preset])}>
      {t.text.presets[preset]}
    </MenuItem>
  ));
}
