import { useState } from 'react';
import { MonitorDown } from 'lucide-react';
import { useMessages } from '@/i18n';
import { useInstall } from '@/pwa/install';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';

/** Solo aparece donde se puede instalar y aún no se ha hecho. */
export function InstallApp() {
  const t = useMessages();
  const { state, install } = useInstall();
  const [helpOpen, setHelpOpen] = useState(false);
  if (state === 'unavailable') return null;
  return (
    <>
      <Button
        variant="secondary"
        onClick={() => (state === 'ready' ? install() : setHelpOpen(true))}
      >
        <MonitorDown className="size-4" aria-hidden="true" />
        <span className="max-[25rem]:sr-only">{t.install.action}</span>
      </Button>
      <Dialog open={helpOpen} onOpenChange={setHelpOpen} title={t.install.iosTitle}>
        <p className="text-base">{t.install.iosBody}</p>
      </Dialog>
    </>
  );
}
