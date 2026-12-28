import type { Metadata } from 'next';
import { AccountShell } from '@/features/account/account-shell';
import { PanelNav } from '@/features/admin/nav';
import { requireAdmin } from '@/server/admin';

export const metadata: Metadata = { title: 'Panel', robots: { index: false, follow: false } };

export default async function PanelLayout({ children }: LayoutProps<'/panel'>) {
  await requireAdmin();
  return (
    <AccountShell title="Panel" wide>
      <PanelNav />
      {children}
    </AccountShell>
  );
}
