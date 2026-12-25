'use client';

import { useCallback, useEffect, useState } from 'react';
import { HardDrive, Plus } from 'lucide-react';
import { projectRepository } from '@/data';
import type { ProjectSummary } from '@/data';
import { Button } from '@/ui/button';
import { ConfirmDialog } from '@/ui/dialog';
import { Logo } from '@/ui/logo';
import { NewProjectDialog } from './new-project-dialog';
import { ProjectCard } from './project-card';
import { copyProject, renameProject } from './project-operations';
import { RenameDialog } from './rename-dialog';

type ListState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; projects: ProjectSummary[] };

export function ProjectsScreen() {
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<ProjectSummary>();
  const [deleting, setDeleting] = useState<ProjectSummary>();
  const [actionError, setActionError] = useState<string>();

  const refresh = useCallback(async () => {
    try {
      const projects = await projectRepository.list();
      setList({ status: 'ready', projects });
    } catch (error) {
      console.error(error);
      setList({ status: 'error' });
    }
  }, []);

  useEffect(() => {
    // Al volver a esta pestaña, los proyectos pueden haber cambiado en otra.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    queueMicrotask(() => void refresh());
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const run = async (action: Promise<unknown>, failure: string) => {
    setActionError(undefined);
    try {
      await action;
    } catch (error) {
      console.error(error);
      setActionError(failure);
    }
    await refresh();
  };

  const projects = list.status === 'ready' ? list.projects : [];

  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 sm:px-8">
      <header className="flex h-16 items-center">
        <Logo />
      </header>
      <main className="flex grow flex-col pb-10">
        <div className="mt-6 mb-6 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-semibold font-wide">Proyectos</h1>
          {projects.length > 0 && (
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" aria-hidden="true" /> Nuevo proyecto
            </Button>
          )}
        </div>

        {actionError && (
          <p role="alert" className="mb-4 text-danger">
            {actionError}
          </p>
        )}

        {list.status === 'loading' && (
          <p role="status" className="text-muted">
            Cargando proyectos…
          </p>
        )}

        {list.status === 'error' && (
          <div className="flex max-w-lg flex-col items-start gap-4 text-base">
            <p role="alert">
              Este navegador no permite acceder a su almacenamiento, así que no se pueden mostrar ni
              guardar proyectos. Suele ocurrir en ventanas privadas.
            </p>
            <Button variant="secondary" onClick={() => void refresh()}>
              Volver a intentarlo
            </Button>
          </div>
        )}

        {list.status === 'ready' && projects.length === 0 && (
          <div className="flex flex-col items-start gap-4 rounded-box bg-panel p-6 sm:p-10">
            <h2 className="text-xl font-semibold font-wide">Crea tu primer proyecto</h2>
            <p className="max-w-prose text-base text-muted">
              Elige el formato y los fotogramas por segundo. Podrás cambiarlos después desde el
              editor.
            </p>
            <Button onClick={() => setCreating(true)}>
              <Plus className="size-4" aria-hidden="true" /> Nuevo proyecto
            </Button>
          </div>
        )}

        {projects.length > 0 && (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {projects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onRename={() => setRenaming(project)}
                onDuplicate={() =>
                  void run(
                    copyProject(projectRepository, project.id),
                    `No se pudo duplicar «${project.name}».`,
                  )
                }
                onDelete={() => setDeleting(project)}
              />
            ))}
          </ul>
        )}

        <p className="mt-auto flex items-start gap-2 pt-10 text-muted">
          <HardDrive className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          Los proyectos se guardan solo en este navegador. Si borras sus datos, se pierden.
        </p>
      </main>

      <NewProjectDialog open={creating} onOpenChange={setCreating} />
      {renaming && (
        <RenameDialog
          currentName={renaming.name}
          onClose={() => setRenaming(undefined)}
          onRename={(name) => {
            setRenaming(undefined);
            void run(
              renameProject(projectRepository, renaming.id, name),
              `No se pudo cambiar el nombre de «${renaming.name}».`,
            );
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== undefined}
        onOpenChange={() => setDeleting(undefined)}
        title={`¿Eliminar «${deleting?.name ?? ''}»?`}
        description="Se borrará de este navegador y no se podrá recuperar."
        confirmLabel="Eliminar proyecto"
        onConfirm={() => {
          if (!deleting) return;
          void run(
            projectRepository.remove(deleting.id),
            `No se pudo eliminar «${deleting.name}».`,
          );
        }}
      />
    </div>
  );
}
