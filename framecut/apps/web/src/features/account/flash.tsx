import { getMessages } from '@/i18n/server';

/** Aviso que llega en la dirección. Solo se muestran textos conocidos, nunca el que venga escrito. */
export async function Flash({ code }: { code: string | string[] | undefined }) {
  const { notices, warnings } = (await getMessages()).account;
  if (typeof code !== 'string') return null;
  if (Object.hasOwn(notices, code)) {
    return (
      <p role="status" className="rounded-box bg-panel p-4 text-base">
        {notices[code as keyof typeof notices]}
      </p>
    );
  }
  if (!Object.hasOwn(warnings, code)) return null;
  return (
    <p role="alert" className="rounded-box bg-panel p-4 text-base text-danger">
      {warnings[code as keyof typeof warnings]}
    </p>
  );
}
