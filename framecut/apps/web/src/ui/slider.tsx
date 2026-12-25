import type { ComponentProps, CSSProperties } from 'react';
import { useNativeChange } from './use-native-change';

interface SliderProps extends Omit<
  ComponentProps<'input'>,
  'type' | 'value' | 'min' | 'max' | 'onInput' | 'onChange' | 'className' | 'ref'
> {
  value: number;
  min: number;
  max: number;
  onInput: (value: number) => void;
  /** Al soltarlo, o tras cada pulsación con teclado. */
  onCommit: () => void;
}

export function Slider({ value, min, max, onInput, onCommit, ...props }: SliderProps) {
  const ref = useNativeChange(onCommit);
  const percent = (amount: number) =>
    `${Math.min(100, Math.max(0, ((amount - min) / (max - min || 1)) * 100))}%`;
  const origin = Math.min(max, Math.max(min, 0));
  return (
    <input
      ref={ref}
      type="range"
      className="slider min-w-0"
      style={
        {
          '--from': percent(Math.min(origin, value)),
          '--to': percent(Math.max(origin, value)),
        } as CSSProperties
      }
      min={min}
      max={max}
      value={value}
      onInput={(event) => onInput(event.currentTarget.valueAsNumber)}
      onChange={() => undefined}
      {...props}
    />
  );
}
