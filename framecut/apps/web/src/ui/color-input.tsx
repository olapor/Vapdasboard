import type { ComponentProps } from 'react';
import { useMessages } from '@/i18n';
import { useNativeChange } from './use-native-change';

const SWATCHES = {
  white: '#ffffff',
  black: '#000000',
  yellow: '#ffcf4d',
  red: '#ff3b30',
  pink: '#ff5c8a',
  blue: '#2f80ff',
  green: '#34c77b',
} as const;

const NAMES = Object.keys(SWATCHES) as (keyof typeof SWATCHES)[];

interface ColorInputProps extends Omit<
  ComponentProps<'input'>,
  'type' | 'value' | 'onInput' | 'onChange' | 'className' | 'ref'
> {
  value: string;
  onInput: (value: string) => void;
  /** Al terminar de elegir. */
  onCommit: () => void;
}

/** El color en uso, que abre el selector del sistema, y al lado los que más se piden. */
export function ColorInput({ onInput, onCommit, ...props }: ColorInputProps) {
  const t = useMessages();
  const ref = useNativeChange(onCommit);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <input
        ref={ref}
        type="color"
        className="h-8 w-12 shrink-0 cursor-pointer swatch rounded-ctl pointer-coarse:h-11"
        onInput={(event) => onInput(event.currentTarget.value)}
        onChange={() => undefined}
        {...props}
      />
      <div className="flex min-w-49 grow basis-0 justify-between">
        {NAMES.map((name) => (
          <button
            key={name}
            type="button"
            disabled={props.disabled}
            aria-label={t.colors[name]}
            aria-pressed={props.value === SWATCHES[name]}
            onClick={() => {
              onInput(SWATCHES[name]);
              onCommit();
            }}
            className="group grid h-8 min-w-7 grow place-items-center rounded-ctl pointer-coarse:h-11"
          >
            <span
              className="size-5.5 rounded-full border border-control transition-transform group-hover:scale-115 group-aria-pressed:outline-2 group-aria-pressed:outline-offset-2 group-aria-pressed:outline-ink"
              style={{ backgroundColor: SWATCHES[name] }}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
