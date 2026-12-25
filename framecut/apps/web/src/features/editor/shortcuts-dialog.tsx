import { useMessages } from '@/i18n';
import { Dialog } from '@/ui/dialog';
import { isMac } from './platform';
import { formatCombo, SHORTCUTS } from './shortcuts';

interface ShortcutsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  const t = useMessages();
  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t.shortcuts.title}>
      <dl className="divide-y divide-line">
        {SHORTCUTS.map((shortcut) => (
          <div key={shortcut.id} className="flex items-baseline justify-between gap-4 py-2.5">
            <dt>{t.shortcuts.labels[shortcut.id]}</dt>
            <dd className="text-right text-muted">
              {shortcut.combos
                .map((combo) => formatCombo(combo, isMac(), t.shortcuts.shiftKey))
                .join(t.shortcuts.or)}
            </dd>
          </div>
        ))}
      </dl>
    </Dialog>
  );
}
