'use client';

import type { ReactNode } from 'react';
import { AlertDialog, Dialog as Primitive } from 'radix-ui';
import { X } from 'lucide-react';
import { useMessages } from '@/i18n';
import { Button } from './button';
import { cx } from './cx';
import { iconButtonClass } from './icon-button';

const overlay = 'fixed inset-0 z-40 bg-well/80';
const content =
  'bg-panel border-line rounded-box fixed top-1/2 left-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto border p-5';
const heading = 'font-wide text-lg font-semibold';

/** Por defecto el foco iría a «Cerrar». Mejor el primer campo o, si no hay, el propio diálogo. */
function focusFirstField(event: Event) {
  event.preventDefault();
  const dialog = event.currentTarget as HTMLElement;
  (dialog.querySelector<HTMLElement>('input, select, textarea') ?? dialog).focus();
}

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
}

export function Dialog({ open, onOpenChange, title, children }: DialogProps) {
  const t = useMessages();
  return (
    <Primitive.Root open={open} onOpenChange={onOpenChange}>
      <Primitive.Portal>
        <Primitive.Overlay className={overlay} />
        <Primitive.Content
          className={content}
          aria-describedby={undefined}
          onOpenAutoFocus={focusFirstField}
        >
          <div className="mb-4 flex items-center justify-between gap-4">
            <Primitive.Title className={heading}>{title}</Primitive.Title>
            {/* Sin ayuda emergente: capturaría el primer Escape. */}
            <Primitive.Close aria-label={t.close} className={cx(iconButtonClass, '-mr-1.5')}>
              <X className="size-4" aria-hidden="true" />
            </Primitive.Close>
          </div>
          {children}
        </Primitive.Content>
      </Primitive.Portal>
    </Primitive.Root>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
}

/** Confirmación de una acción irreversible. El foco inicial queda en «Cancelar». */
export function ConfirmDialog(props: ConfirmDialogProps) {
  const t = useMessages();
  return (
    <AlertDialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className={overlay} />
        <AlertDialog.Content className={content}>
          <AlertDialog.Title className={heading}>{props.title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-2 text-base text-muted">
            {props.description}
          </AlertDialog.Description>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <AlertDialog.Cancel asChild>
              <Button variant="secondary">{t.cancel}</Button>
            </AlertDialog.Cancel>
            <AlertDialog.Action asChild>
              <Button variant="danger" onClick={props.onConfirm}>
                {props.confirmLabel}
              </Button>
            </AlertDialog.Action>
          </div>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  );
}
