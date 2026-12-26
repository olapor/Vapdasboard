'use client';

import type { ComponentProps } from 'react';
import { ContextMenu as Primitive, DropdownMenu } from 'radix-ui';
import { Check } from 'lucide-react';
import { cx } from './cx';

/** No modal: el resto de la página sigue siendo accesible y se cierra al pulsar fuera. */
export function Menu(props: ComponentProps<typeof DropdownMenu.Root>) {
  return <DropdownMenu.Root modal={false} {...props} />;
}

export const MenuTrigger = DropdownMenu.Trigger;

const item =
  'data-highlighted:bg-hover rounded-ctl flex min-h-8 items-center gap-2.5 px-2 outline-none select-none pointer-coarse:min-h-11 data-disabled:opacity-40';

export function MenuContent(props: ComponentProps<typeof DropdownMenu.Content>) {
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        align="end"
        sideOffset={4}
        className="z-50 max-h-(--radix-dropdown-menu-content-available-height) min-w-52 overflow-y-auto rounded-box border border-line bg-raised p-1"
        {...props}
      />
    </DropdownMenu.Portal>
  );
}

interface MenuItemProps extends ComponentProps<typeof DropdownMenu.Item> {
  danger?: boolean;
  hint?: string;
}

export function MenuItem({ danger, hint, children, ...props }: MenuItemProps) {
  return (
    <DropdownMenu.Item className={cx(item, danger && 'text-danger')} {...props}>
      {children}
      <Hint>{hint}</Hint>
    </DropdownMenu.Item>
  );
}

const Hint = ({ children }: { children: string | undefined }) =>
  children ? (
    <span className="ml-auto pl-4 text-xs text-muted pointer-coarse:hidden">{children}</span>
  ) : null;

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

/** Se abre con el botón derecho o manteniendo el dedo. */
export function ContextMenu(props: ComponentProps<typeof Primitive.Root>) {
  return <Primitive.Root modal={false} {...props} />;
}

export const ContextMenuTrigger = Primitive.Trigger;

export function ContextMenuContent(props: ComponentProps<typeof Primitive.Content>) {
  return (
    <Primitive.Portal>
      <Primitive.Content
        className="z-50 max-h-(--radix-context-menu-content-available-height) min-w-60 overflow-y-auto rounded-box border border-line bg-raised p-1"
        {...props}
      />
    </Primitive.Portal>
  );
}

interface ContextMenuItemProps extends ComponentProps<typeof Primitive.Item> {
  danger?: boolean;
  hint?: string;
}

export function ContextMenuItem({ danger, hint, children, ...props }: ContextMenuItemProps) {
  return (
    <Primitive.Item className={cx(item, danger && 'text-danger')} {...props}>
      {children}
      <Hint>{hint}</Hint>
    </Primitive.Item>
  );
}

export function ContextMenuSeparator() {
  return <Primitive.Separator className="m-1 h-px bg-line" />;
}
