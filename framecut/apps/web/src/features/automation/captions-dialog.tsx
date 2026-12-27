import { useState } from 'react';
import { formatDuration } from '@/features/editor/media/format';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';
import { captionLines } from './corrections';
import type { Output } from './runner';

interface CaptionsDialogProps {
  output: Output;
  onClose: () => void;
  onSave: (texts: ReadonlyMap<string, string>) => void;
}

/** Los subtítulos, uno por línea. Al guardar se rehace el vídeo. */
export function CaptionsDialog({ output, onClose, onSave }: CaptionsDialogProps) {
  const c = useMessages().automation.corrections;
  const [lines, setLines] = useState(() => captionLines(output.document));
  return (
    <Dialog open onOpenChange={onClose} title={c.title}>
      <p className="mb-4 text-muted">{c.hint}</p>
      <ol className="flex flex-col gap-2">
        {lines.map(({ id, start, text }, index) => (
          <li key={id} className="flex items-center gap-3">
            <span aria-hidden="true" className="w-10 shrink-0 text-right text-muted tabular-nums">
              {start === 0 ? '0:00' : formatDuration(start)}
            </span>
            <input
              className="field"
              aria-label={c.line(index + 1)}
              value={text}
              maxLength={200}
              onChange={(event) =>
                setLines((all) =>
                  all.map((line) =>
                    line.id === id ? { ...line, text: event.target.value } : line,
                  ),
                )
              }
            />
          </li>
        ))}
      </ol>
      <div className="sticky bottom-0 mt-4 flex justify-end bg-panel pt-2">
        <Button
          onClick={() => {
            onSave(new Map(lines.map(({ id, text }) => [id, text])));
            onClose();
          }}
        >
          {c.save}
        </Button>
      </div>
    </Dialog>
  );
}
