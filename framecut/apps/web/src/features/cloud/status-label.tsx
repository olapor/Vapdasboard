'use client';

import {
  Cloud,
  CloudAlert,
  CloudCheck,
  CloudDownload,
  CloudUpload,
  LoaderCircle,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMessages } from '@/i18n';
import type { Messages } from '@/i18n/es';
import { cx } from '@/ui/cx';
import type { CloudStatus } from './sync';

const ICONS: Record<CloudStatus['kind'], LucideIcon> = {
  local: Cloud,
  synced: CloudCheck,
  pending: CloudUpload,
  working: LoaderCircle,
  checking: LoaderCircle,
  newer: CloudDownload,
  conflict: CloudAlert,
  incomplete: CloudAlert,
  error: CloudAlert,
};

export function describeStatus(status: CloudStatus, t: Messages['cloud']): string {
  switch (status.kind) {
    case 'working': {
      const percent = Math.floor(status.progress * 100);
      return status.direction === 'up' ? t.uploading(percent) : t.downloading(percent);
    }
    case 'incomplete':
      return [
        status.rejected.length > 0 && t.rejected(status.rejected.join(', ')),
        status.missing.length > 0 && t.missing(status.missing.join(', ')),
      ]
        .filter(Boolean)
        .join(' ');
    case 'error':
      return Object.hasOwn(t.errors, status.code)
        ? t.errors[status.code as keyof typeof t.errors]
        : t.errors.unknown;
    default:
      return t.status[status.kind];
  }
}

export const isProblem = ({ kind }: CloudStatus) =>
  kind === 'conflict' || kind === 'incomplete' || kind === 'error';

export function StatusIcon({ status }: { status: CloudStatus }) {
  const Icon = ICONS[status.kind];
  return (
    <Icon
      aria-hidden="true"
      className={cx('mt-0.5 size-4 shrink-0', Icon === LoaderCircle && 'animate-spin')}
    />
  );
}

export function StatusLabel({ status }: { status: CloudStatus }) {
  const t = useMessages();
  return (
    <span className={cx('flex items-start gap-1.5', isProblem(status) && 'text-danger')}>
      <StatusIcon status={status} />
      <span>{describeStatus(status, t.cloud)}</span>
    </span>
  );
}
