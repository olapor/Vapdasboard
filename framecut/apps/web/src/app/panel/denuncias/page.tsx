import { reviewPost } from '@/features/admin/actions';
import { AdminForm } from '@/features/admin/admin-form';
import { showDate, showReason } from '@/features/admin/format';
import { readReports } from '@/server/admin';

export default async function ReportsPage() {
  const reports = await readReports();
  if (reports.length === 0)
    return <p className="rounded-box bg-panel p-5">No hay nada denunciado en la comunidad.</p>;
  return (
    <ul className="flex flex-col gap-4">
      {reports.map((report) => (
        <li key={report.id} className="flex flex-col gap-3 rounded-box bg-panel p-5">
          <p className="text-base font-semibold break-words">{report.content}</p>
          <p className="text-muted">
            {report.kind === 'poll' ? 'Votación' : 'Estilo'} de {report.alias} · Motivos:{' '}
            {report.reasons.map(showReason).join(', ')} · {showDate(report.first_report)}
            {report.hidden && ' · Ya está oculto'}
          </p>
          <div className="flex flex-wrap gap-3">
            <AdminForm
              action={reviewPost}
              values={{ kind: report.kind, post: report.id, keep: 'si' }}
              label="Dejarlo publicado"
            />
            <AdminForm
              action={reviewPost}
              values={{ kind: report.kind, post: report.id, keep: 'no' }}
              label="Borrarlo"
              variant="danger"
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
