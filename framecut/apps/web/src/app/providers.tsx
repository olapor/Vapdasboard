'use client';

import type { ReactNode } from 'react';
import { Tooltip } from 'radix-ui';

export function Providers({ children }: { children: ReactNode }) {
  return <Tooltip.Provider delayDuration={400}>{children}</Tooltip.Provider>;
}
