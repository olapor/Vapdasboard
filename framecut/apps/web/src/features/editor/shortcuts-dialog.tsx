import { Dialog } from '@/ui/dialog';
import { isMac } from './platform';
import { formatCombo, SHORTCUTS } from './shortcuts';

interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title="Atajos de teclado">
      <dl className="divide-y divide-line">
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.id} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt>{shortcut.label}</dt>
            <dd className="text-right text-muted">
              {shortcut.combos.map((combo) => formatCombo(combo, isMac())).join(' o ')}
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
