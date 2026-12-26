'use client';

import { useState } from 'react';
import { MAX_NAME_LENGTH, projectNameSchema } from '@framecut/core';
import { useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Dialog } from '@/ui/dialog';

interface RenameDialogProps {
  /** Por defecto, el de cambiar el nombre de un proyecto. */
  title?: string;
  currentName: string;
  onClose: () => void;
  onRename: (name: string) => void;
}

export function RenameDialog({ title, currentName, onClose, onRename }: RenameDialogProps) {
  const t = useMessages();
  const [invalid, setInvalid] = useState(false);
  return (
    <Dialog open onOpenChange={onClose} title={title ?? t.projects.rename}>
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          const name = projectNameSchema.safeParse(new FormData(event.currentTarget).get('name'));
          if (name.success) onRename(name.data);
          else setInvalid(true);
        }}
      >
        <label className="flex flex-col gap-1.5 font-medium">
          {t.form.name}
          <input
            name="name"
            defaultValue={currentName}
            maxLength={MAX_NAME_LENGTH}
            autoComplete="off"
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? 'rename-error' : undefined}
            onFocus={(event) => event.currentTarget.select()}
            className="field font-normal"
          />
        </label>
        {invalid && (
          <p id="rename-error" role="alert" className="text-danger">
            {t.nameRequired}
          </p>
        )}
        <Button type="submit" className="self-end">
          {t.form.saveName}
        </Button>
      </form>
    </Dialog>
  );
}
