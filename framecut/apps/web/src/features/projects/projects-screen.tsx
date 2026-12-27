'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { HardDrive, Plus, Play, Scissors } from 'lucide-react';
import { MediaError } from '@framecut/engine';
import { mediaStore, projectRepository } from '@/data';
import type { ProjectSummary } from '@/data';
import { BACKUP_EXTENSION, BackupError, restoreBackup } from '@/data/backup';
import { restoreUnsaved } from '@/data/rescue';
import { AccountLink } from '@/features/account/account-link';
import { Sections } from '@/features/automation/sections';
import { CloudOnly } from '@/features/cloud/cloud-only';
import { ProjectCloud } from '@/features/cloud/project-cloud';
import { isProblem } from '@/features/cloud/status-label';
import { useCloud, useCloudIds } from '@/features/cloud/use-cloud';
import { exportFileName } from '@/features/editor/export/export-options';
import { useMessages } from '@/i18n';
import { LanguageSelect } from '@/i18n/language-select';
import { Button, ButtonLink } from '@/ui/button';
import { ConfirmDialog } from '@/ui/dialog';
import { download } from '@/ui/download';
import { Logo } from '@/ui/logo';
import { InstallApp } from './install-app';
import { OpenBackup } from './open-backup';
import { NewProjectDialog } from './new-project-dialog';
import { ProjectCard } from './project-card';
import { backUpProject, copyProject, renameProject, withSuffix } from './project-operations';
import { RenameDialog } from './rename-dialog';
import { createSampleProject } from './sample-project';

type ListState =
  { status: 'loading' } | { status: 'error' } | { status: 'ready'; projects: ProjectSummary[] };

export function ProjectsScreen() {
  const t = useMessages();
  const [list, setList] = useState<ListState>({ status: 'loading' });
  const [creating, setCreating] = useState(false);
  const [renaming, setRenaming] = useState<ProjectSummary>();
  const [deleting, setDeleting] = useState<ProjectSummary>();
  const [detaching, setDetaching] = useState<ProjectSummary>();
  const [actionError, setActionError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [preparing, setPreparing] = useState(false);
  const router = useRouter();

  const refresh = useCallback(async () => {
    try {
      await restoreUnsaved(projectRepository);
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
    mediaStore.collectGarbage().catch(console.error);
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const run = async (
    action: () => Promise<unknown>,
    failure: string | ((error: unknown) => string),
  ) => {
    setActionError(undefined);
    setNotice(undefined);
    try {
      await action();
    } catch (error) {
      console.error(error);
      setActionError(typeof failure === 'string' ? failure : failure(error));
    }
    await refresh();
  };

  const onSaveBackup = async (project: ProjectSummary) => {
    await run(async () => {
      const { blob, missing } = await backUpProject(projectRepository, mediaStore, project.id);
      download(blob, exportFileName(project.name, BACKUP_EXTENSION));
      setNotice(missing.length > 0 ? t.backup.savedWithout(missing.join(', ')) : t.backup.saved);
    }, t.backup.saveFailed(project.name));
  };

  const onOpenBackup = (file: File) =>
    run(
      async () => {
        setNotice(t.backup.opening);
        const { name } = await restoreBackup(file, projectRepository, mediaStore);
        setNotice(t.backup.opened(name));
      },
      (error) => {
        setNotice(undefined);
        if (error instanceof BackupError) return t.backup.failures[error.reason];
        const full = error instanceof MediaError && error.code === 'storage-full';
        return full ? t.backup.storageFull : t.backup.openFailed;
      },
    );

  const onOpenSample = async () => {
    setPreparing(true);
    await run(async () => {
      setNotice(t.sample.preparing);
      try {
        const id = await createSampleProject(t.sample, projectRepository, mediaStore);
        router.push(`/editor/${id}`);
      } catch (error) {
        setNotice(undefined);
        throw error;
      }
    }, t.sample.failed);
    setPreparing(false);
  };

  const projects = useMemo(() => (list.status === 'ready' ? list.projects : []), [list]);
  const cloud = useCloud();
  const cloudIds = useCloudIds(cloud);
  const ready = list.status === 'ready';
  useEffect(() => {
    if (cloud && ready) void cloud.refresh(projects.map(({ id }) => id));
  }, [cloud, ready, projects]);

  const onKeepBoth = (project: ProjectSummary) => {
    const copyName = (name: string) => withSuffix(name, t.cloud.deviceCopy);
    void run(async () => {
      const status = await cloud?.keepBoth(project.id, copyName);
      if (status && !isProblem(status)) setNotice(t.cloud.keptBoth(copyName(project.name)));
    }, t.cloud.errors.unknown);
  };

  return (
    <div className="mx-auto flex min-h-dvh max-w-7xl flex-col px-4 pb-20 sm:px-8 sm:pb-0">
      <header className="flex h-16 items-center justify-between gap-4">
        <Logo />
        <Sections />
        <div className="flex items-center gap-2">
          <InstallApp />
          <AccountLink />
          <div className="max-sm:hidden">
            <LanguageSelect />
          </div>
        </div>
      </header>
      <main className="flex grow flex-col pb-10">
        <div className="mt-6 mb-6 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-[2rem] leading-[1.05] font-extrabold font-wide sm:text-5xl">
            {t.projects.title}
          </h1>
          {projects.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <ButtonLink href="/automatizar" variant="secondary" prefetch={false}>
                <Scissors className="size-4" aria-hidden="true" /> {t.automation.open}
              </ButtonLink>
              <Button variant="secondary" disabled={preparing} onClick={() => void onOpenSample()}>
                <Play className="size-4" aria-hidden="true" /> {t.sample.open}
              </Button>
              <OpenBackup onOpen={onOpenBackup} />
              <Button onClick={() => setCreating(true)}>
                <Plus className="size-4" aria-hidden="true" /> {t.projects.create}
              </Button>
            </div>
          )}
        </div>

        {actionError && (
          <p role="alert" className="mb-4 text-danger">
            {actionError}
          </p>
        )}

        {notice && (
          <p role="status" className="mb-4">
            {notice}
          </p>
        )}

        {list.status === 'loading' && (
          <p role="status" className="text-muted">
            {t.projects.loading}
          </p>
        )}

        {list.status === 'error' && (
          <div className="flex max-w-lg flex-col items-start gap-4 text-base">
            <p role="alert">{t.projects.storageBlocked}</p>
            <Button variant="secondary" onClick={() => void refresh()}>
              {t.retry}
            </Button>
          </div>
        )}

        {list.status === 'ready' && projects.length === 0 && (
          <div className="flex flex-col gap-4 sm:max-w-md">
            <h2 className="text-xl font-semibold font-wide">{t.projects.emptyTitle}</h2>
            <p className="max-w-prose text-base text-muted">{t.projects.emptyBody}</p>
            <div className="flex flex-col gap-2 pointer-coarse:*:h-14 pointer-coarse:*:text-base">
              <Button onClick={() => setCreating(true)}>
                <Plus className="size-4" aria-hidden="true" /> {t.projects.create}
              </Button>
              <ButtonLink href="/automatizar" variant="secondary" prefetch={false}>
                <Scissors className="size-4" aria-hidden="true" /> {t.automation.open}
              </ButtonLink>
              <Button variant="secondary" disabled={preparing} onClick={() => void onOpenSample()}>
                <Play className="size-4" aria-hidden="true" /> {t.sample.open}
              </Button>
              <OpenBackup onOpen={onOpenBackup} />
            </div>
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
                    () => copyProject(projectRepository, project.id, t.projects.copySuffix),
                    t.projects.duplicateFailed(project.name),
                  )
                }
                onBackup={() => void onSaveBackup(project)}
                onDelete={() => setDeleting(project)}
                onDetach={cloudIds.has(project.id) ? () => setDetaching(project) : undefined}
                cloud={
                  cloud && (
                    <ProjectCloud
                      controller={cloud}
                      projectId={project.id}
                      onPull={() => void cloud.pull(project.id).then(refresh)}
                      onKeepBoth={() => onKeepBoth(project)}
                    />
                  )
                }
              />
            ))}
          </ul>
        )}

        {cloud && ready && (
          <CloudOnly
            controller={cloud}
            localIds={projects.map(({ id }) => id)}
            onOpen={(id) => void cloud.pull(id).then(refresh)}
          />
        )}

        <p className="mt-auto flex items-start gap-2 pt-10 text-muted">
          <HardDrive className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {cloud ? t.cloud.where : t.projects.localOnly}
        </p>
        <p className="mt-2 pl-6">
          <Link
            href="/inicio"
            prefetch={false}
            className="rounded-ctl text-muted underline underline-offset-4 hover:text-ink"
          >
            {t.landing.link}
          </Link>
        </p>
        <div className="mt-4 pl-6 sm:hidden">
          <LanguageSelect />
        </div>
      </main>

      <NewProjectDialog open={creating} onOpenChange={setCreating} />
      {renaming && (
        <RenameDialog
          currentName={renaming.name}
          onClose={() => setRenaming(undefined)}
          onRename={(name) => {
            setRenaming(undefined);
            void run(
              () => renameProject(projectRepository, renaming.id, name),
              t.projects.renameFailed(renaming.name),
            );
          }}
        />
      )}
      <ConfirmDialog
        open={deleting !== undefined}
        onOpenChange={() => setDeleting(undefined)}
        title={t.projects.confirmTitle(deleting?.name ?? '')}
        description={
          deleting && cloudIds.has(deleting.id) ? t.cloud.deleteKeepsCloud : t.projects.confirmBody
        }
        confirmLabel={t.projects.confirmAction}
        onConfirm={() => {
          if (!deleting) return;
          void run(
            () => projectRepository.remove(deleting.id),
            t.projects.removeFailed(deleting.name),
          );
        }}
      />
      <ConfirmDialog
        open={detaching !== undefined}
        onOpenChange={() => setDetaching(undefined)}
        title={t.cloud.removeTitle(detaching?.name ?? '')}
        description={t.cloud.removeBody}
        confirmLabel={t.cloud.removeAction}
        onConfirm={() => {
          if (detaching) void cloud?.detach(detaching.id);
        }}
      />
    </div>
  );
}
