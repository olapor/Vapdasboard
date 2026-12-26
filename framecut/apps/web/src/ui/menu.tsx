'use client';

import type { ComponentProps } from 'react';
import { DropdownMenu } from 'radix-ui';
import { Check } from 'lucide-react';
import { cx } from './cx';

/** No modal: el resto de la página sigue siendo accesible y se cierra al pulsar fuera. */
export function Menu(props: ComponentProps<typeof DropdownMenu.Root>) {
  return <DropdownMenu.Root modal={false} {...props} />;
}

export const MenuTrigger = DropdownMenu.Trigger;

const item =
  'data-highlighted:bg-hover rounded-ctl flex min-h-8 items-center gap-2.5 px-2 outline-none select-none pointer-coarse:min-h-11';

export function MenuContent(props: ComponentProps<typeof DropdownMenu.Content>) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align="end"
        sideOffset={4}
        className="z-50 min-w-52 rounded-box border border-line bg-raised p-1"
        {...props}
      />
    </DropdownMenu.Portal>
  );
}

interface MenuItemProps extends ComponentProps<typeof DropdownMenu.Item> {
  danger?: boolean;
}

export function MenuItem({ danger, ...props }: MenuItemProps) {
  return <DropdownMenu.Item className={cx(item, danger && 'text-danger')} {...props} />;
}

interface MenuCheckItemProps extends ComponentProps<typeof DropdownMenu.CheckboxItem> {
  hint?: string;
}

export function MenuCheckItem({ hint, children, ...props }: MenuCheckItemProps) {
  return (
    <DropdownMenu.CheckboxItem className={item} {...props}>
      <span className="size-4">
        <DropdownMenu.ItemIndicator>
          <Check className="size-4 text-edge" aria-hidden="true" />
        </DropdownMenu.ItemIndicator>
      </span>
      <span className="grow">{children}</span>
      {hint && <span className="text-xs text-muted">{hint}</span>}
    </DropdownMenu.CheckboxItem>
  );
}

export const MenuRadioGroup = DropdownMenu.RadioGroup;

export function MenuRadioItem({
  children,
  ...props
}: ComponentProps<typeof DropdownMenu.RadioItem>) {
  return (
    <DropdownMenu.RadioItem className={item} {...props}>
      <span className="size-4">
        <DropdownMenu.ItemIndicator>
          <Check className="size-4 text-edge" aria-hidden="true" />
        </DropdownMenu.ItemIndicator>
      </span>
      {children}
    </DropdownMenu.RadioItem>
  );
}

export function MenuLabel(props: ComponentProps<typeof DropdownMenu.Label>) {
  return <DropdownMenu.Label className="px-2 py-1 text-xs text-muted" {...props} />;
}

export function MenuSeparator() {
  return <DropdownMenu.Separator className="m-1 h-px bg-line" />;
}
