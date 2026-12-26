import type { ReactNode } from 'react';

interface PanelBodyProps {
  /** Una frase que dice qué hacer aquí. */
  hint?: ReactNode;
  children: ReactNode;
}

export function PanelBody({ hint, children }: PanelBodyProps) {
  return (
    <div className="flex min-h-0 grow flex-col gap-3 overflow-y-auto p-3">
      {hint && <p className="text-balance text-muted">{hint}</p>}
      {children}
    </div>
  );
}
