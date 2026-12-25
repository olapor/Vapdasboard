import type { ComponentProps } from 'react';
import { useNativeChange } from './use-native-change';

interface ColorInputProps extends Omit<
  ComponentProps<'input'>,
  'type' | 'value' | 'onInput' | 'onChange' | 'className' | 'ref'
> {
  value: string;
  onInput: (value: string) => void;
  /** Al terminar de elegir. */
  onCommit: () => void;
}

export function ColorInput({ onInput, onCommit, ...props }: ColorInputProps) {
  const ref = useNativeChange(onCommit);
  return (
    <input
      ref={ref}
      type="color"
      className="field p-1"
      onInput={(event) => onInput(event.currentTarget.value)}
      onChange={() => undefined}
      {...props}
    />
  );
}
