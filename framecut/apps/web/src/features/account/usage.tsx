import { accountUsageSchema } from '@framecut/cloud';
import type { AccountUsage } from '@framecut/cloud';
import { formatBytes } from '@/features/editor/media/format';
import { getLocale, getMessages } from '@/i18n/server';
import { sessionClient } from '@/server/session';
import { Progress } from '@/ui/progress';
import { formatHours } from './format-hours';

/** Consumo contado por la base de datos con la identidad de quien pregunta. */
export async function readUsage(): Promise<AccountUsage> {
  const { data, error } = await (await sessionClient()).rpc('my_usage');
  if (error) throw new Error(`No se pudo leer el consumo (${error.code})`);
  return accountUsageSchema.parse(data);
}

export async function UsageSection({ plan, usage }: AccountUsage) {
  const t = (await getMessages()).account;
  const locale = await getLocale();
  const number = new Intl.NumberFormat(locale);
  const rows = [
    {
      label: t.usageProjects,
      used: usage.projects,
      limit: plan.maxProjects,
      format: (value: number) => number.format(value),
    },
    {
      label: t.usageStorage,
      used: usage.storageBytes,
      limit: plan.storageBytes,
      format: (value: number) => formatBytes(value, locale),
    },
    {
      label: t.usageRender,
      used: usage.renderSeconds,
      limit: plan.renderSecondsPerMonth,
      format: (value: number) => formatHours(value, locale),
      note: t.renderSoon,
    },
  ];
  return (
    <ul className="flex flex-col gap-5">
      {rows.map(({ label, used, limit, format, note }) => {
        const text = t.usageOf(format(used), format(limit));
        return (
          <li key={label}>
            <p className="mb-1.5 flex flex-wrap justify-between gap-x-4">
              <span className="font-medium">{label}</span>
              <span className="text-muted tabular-nums">{text}</span>
            </p>
            <Progress label={label} value={limit > 0 ? Math.min(1, used / limit) : 0} text={text} />
            {used > limit && <p className="mt-1.5 text-danger">{t.overLimit}</p>}
            {note && <p className="mt-1.5 text-muted">{note}</p>}
          </li>
        );
      })}
    </ul>
  );
}
