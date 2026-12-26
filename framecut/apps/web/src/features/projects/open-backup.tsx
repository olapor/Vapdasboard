import { useRef } from 'react';
import { FolderOpen } from 'lucide-react';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';

export function OpenBackup({ onOpen }: { onOpen: (file: File) => Promise<void> }) {
  const t = useMessages();
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button variant="secondary" onClick={() => input.current?.click()}>
        <FolderOpen className="size-4" aria-hidden="true" /> {t.backup.open}
      </Button>
      {/* Sin `accept`: los móviles no conocen la extensión y la mostrarían desactivada. */}
      <input
        ref={input}
        type="file"
        hidden
        aria-label={t.backup.open}
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          event.target.value = ''; // Permite volver a elegir el mismo.
          if (file) void onOpen(file);
        }}
      />
    </>
  );
}
