interface ProgressProps {
  label: string;
  /** De 0 a 1. */
  value: number;
  /** Lo que lee en voz alta un lector de pantalla. */
  text: string;
}

export function Progress({ label, value, text }: ProgressProps) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.floor(value * 100)}
      aria-valuetext={text}
      className="h-2 overflow-hidden rounded-full bg-line"
    >
      <div className="h-full bg-edge" style={{ width: `${value * 100}%` }} />
    </div>
  );
}
