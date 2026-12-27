'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Square, Upload, Wand2 } from 'lucide-react';
import { useStore } from 'zustand';
import { useFileDrop } from '@/features/editor/media/use-file-drop';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { cx } from '@/ui/cx';
import { ConfirmDialog } from '@/ui/dialog';
import { pickFiles } from '@/ui/pick-files';
import { Channels, readyChannels } from './channels';
import type { ChannelDrafts } from './channels';
import { CoverDialog } from './cover-dialog';
import { FileCard } from './file-card';
import { loadNiche, saveNiche, suggestTexts } from './ideas';
import { IdeasPicker } from './ideas-picker';
import { ItemCard } from './item-card';
import { JointShell } from './joint-shell';
import { loadRecipe, PRESETS, saveRecipe } from './recipe';
import type { Recipe } from './recipe';
import { RecipeForm } from './recipe-form';
import { automationRunner } from './runner';
import type { Output } from './runner';

const nothing = () => () => undefined;

/** Lo guardado en el dispositivo solo existe en el navegador: hasta entonces no hay qué enseñar. */
export function AutomationScreen({ notice }: { notice: string | undefined }) {
  const ready = useSyncExternalStore(
    nothing,
    () => true,
    () => false,
  );
  const t = useMessages();
  const notices = t.automation.channels.notices;
  const known = notice !== undefined && Object.hasOwn(notices, notice);
  return (
    <JointShell title={t.automation.title} intro={t.automation.intro}>
      {known && (
        <p
          role={notice === 'conectada' ? 'status' : 'alert'}
          className="mb-4 rounded-box bg-panel p-4 text-base"
        >
          {notices[notice as keyof typeof notices]}
        </p>
      )}
      {ready && <Workspace initial={notice === undefined ? 'videos' : 'publish'} />}
    </JointShell>
  );
}

const STEPS = ['videos', 'style', 'publish'] as const;
type View = (typeof STEPS)[number] | 'results';

const isVideo = ({ type, name }: File) =>
  type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(name);

function Workspace({ initial }: { initial: View }) {
  const t = useMessages();
  const a = t.automation;
  const locale = useLocale();
  const router = useRouter();
  const [runner] = useState(automationRunner);
  const { items, running } = useStore(runner.store);
  const [files, setFiles] = useState<File[]>([]);
  const [recipe, setRecipe] = useState(() => loadRecipe(locale));
  const [niche, setNiche] = useState(loadNiche);
  const [drafts, setDrafts] = useState<ChannelDrafts>({});
  const [text, setText] = useState('');
  const [view, setView] = useState<View>(() =>
    runner.store.getState().items.length > 0 ? 'results' : initial,
  );
  const [cover, setCover] = useState<Output>();
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => saveRecipe(recipe), [recipe]);

  const add = (added: readonly File[]) =>
    setFiles((current) => [...current, ...added.filter(isVideo)]);
  const dragging = useFileDrop(add);
  const channels = readyChannels(drafts);
  const publishes = Object.keys(drafts).length > 0;

  const caption = (name: string, part: number | undefined) =>
    (text.trim() || name)
      .replaceAll('{nombre}', name)
      .replaceAll('{parte}', part === undefined ? '' : a.part(part))
      .replaceAll(/[ \t]+$/gm, '')
      .trim();

  const show = (next: View) => {
    setError(undefined);
    setView(next);
    window.scrollTo({ top: 0 });
  };
  const start = () => {
    if (!channels) return setError(a.channels.missingPrivacy);
    setError(undefined);
    setFiles([]);
    void runner.start({
      ...{ files, recipe, channels, caption },
      labels: { part: a.part, music: a.music },
    });
    show('results');
  };

  const step = STEPS.findIndex((name) => name === view);
  const next = STEPS[step + 1];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ol aria-label={a.stepsLabel} className="flex gap-2">
          {STEPS.map((name, index) => (
            <li key={name}>
              <button
                type="button"
                aria-current={view === name ? 'step' : undefined}
                onClick={() => show(name)}
                className="flex h-10 items-center gap-2 rounded-full px-3 font-medium text-muted hover:bg-panel hover:text-ink aria-[current=step]:bg-panel aria-[current=step]:text-ink pointer-coarse:h-11"
              >
                <span
                  aria-hidden="true"
                  className={cx(
                    'grid size-6 place-items-center rounded-full text-xs font-bold tabular-nums',
                    view === name ? 'bg-edge text-on-edge' : 'bg-raised text-ink',
                  )}
                >
                  {index + 1}
                </span>
                {a.stepNames[name]}
              </button>
            </li>
          ))}
        </ol>
        {items.length > 0 && (
          <button
            type="button"
            aria-pressed={view === 'results'}
            onClick={() => show('results')}
            className="h-10 rounded-full bg-panel px-4 font-medium hover:bg-raised aria-pressed:bg-ink aria-pressed:text-stage pointer-coarse:h-11"
          >
            {a.resultsCount(items.length)}
          </button>
        )}
      </div>

      {view === 'videos' && (
        <>
          <section
            className={cx(
              'flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-4 py-8 text-center sm:py-12',
              dragging ? 'border-edge bg-raised' : 'border-line bg-panel',
            )}
          >
            <Button
              className="h-14 rounded-full px-8 text-base pointer-coarse:h-14"
              variant={files.length > 0 ? 'secondary' : 'primary'}
              onClick={() => void pickFiles({ accept: 'video/*', multiple: true }).then(add)}
            >
              <Upload className="size-5" aria-hidden="true" />
              {files.length > 0 ? a.addMore : a.add}
            </Button>
            <p className="text-muted">{a.drop}</p>
          </section>
          {files.length > 0 && (
            <ul
              aria-label={a.chosen}
              className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5"
            >
              {files.map((file, index) => (
                <FileCard
                  key={`${index}-${file.name}-${file.lastModified}`}
                  file={file}
                  onRemove={() => setFiles((all) => all.filter((other) => other !== file))}
                />
              ))}
            </ul>
          )}
          <IdeasPicker
            niche={niche}
            onNiche={(chosen) => {
              saveNiche(chosen);
              setNiche(chosen);
            }}
            onUse={(preset, title) => {
              setRecipe(({ handle, language, precise }: Recipe) => ({
                ...{ ...PRESETS[preset], title, handle, language, precise },
              }));
              show('style');
            }}
          />
        </>
      )}

      {view === 'style' && <RecipeForm recipe={recipe} onChange={setRecipe} />}

      {view === 'publish' && (
        <section className="flex max-w-2xl flex-col gap-4 rounded-3xl bg-panel p-5 sm:p-6">
          <h2 className="text-xl font-semibold font-wide">{a.channels.title}</h2>
          <Channels
            drafts={drafts}
            onChange={setDrafts}
            text={text}
            onText={setText}
            onSuggest={() => {
              const texts = suggestTexts(niche && a.niches[niche], '', '{nombre} {parte}');
              const heading = recipe.title || texts.titles[0];
              setText(
                texts.description.startsWith(heading ?? '')
                  ? texts.description
                  : `${heading}\n\n${texts.description}`,
              );
            }}
          />
        </section>
      )}

      {view === 'results' && (
        <section className="flex flex-col gap-4">
          <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
            <h2 className="text-xl font-semibold font-wide">{a.results}</h2>
            {running ? (
              <Button variant="secondary" onClick={runner.cancel}>
                <Square className="size-4" aria-hidden="true" /> {a.cancel}
              </Button>
            ) : (
              items.length > 0 && (
                <Button variant="secondary" onClick={() => setClearing(true)}>
                  {a.clear}
                </Button>
              )
            )}
          </div>
          {running && <p className="text-muted">{a.keepOpen}</p>}
          {items.length === 0 ? (
            <p className="rounded-2xl bg-panel p-6 text-base text-muted">{a.noResults}</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {items.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  runner={runner}
                  onCover={setCover}
                  onEdit={(output) => {
                    setError(undefined);
                    runner.openProject(output.id).then(
                      (id) => router.push(`/editor/${id}`),
                      (problem: unknown) => {
                        console.error(problem);
                        setError(a.editFailed);
                      },
                    );
                  }}
                  onRetry={(output, { accountId }) => {
                    const channel = channels?.find(({ account }) => account.id === accountId);
                    if (!channel) return setError(a.channels.missingPrivacy);
                    void runner.retry(output.id, channel, caption(output.name, undefined));
                  }}
                />
              ))}
            </ul>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="text-base text-danger">
          {error}
        </p>
      )}

      {view !== 'results' && (
        <div className="sticky bottom-16 z-20 -mx-4 flex flex-wrap items-center justify-end gap-3 bg-stage px-4 py-3 sm:bottom-0 sm:mx-0 sm:px-0">
          {view === 'publish' && files.length === 0 && (
            <p className="mr-auto text-muted">{a.startEmpty}</p>
          )}
          {next ? (
            <Button
              className="h-12 w-full rounded-full px-8 text-base sm:w-auto pointer-coarse:h-12"
              variant={view === 'videos' && files.length === 0 ? 'secondary' : 'primary'}
              onClick={() => show(next)}
            >
              {a.next(a.stepNames[next])} <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          ) : files.length === 0 ? (
            <Button
              className="h-12 w-full rounded-full px-8 text-base sm:w-auto pointer-coarse:h-12"
              onClick={() => show('videos')}
            >
              {a.add}
            </Button>
          ) : (
            <Button
              className="h-12 w-full rounded-full px-8 text-base sm:w-auto pointer-coarse:h-12"
              disabled={running}
              onClick={start}
            >
              <Wand2 className="size-4" aria-hidden="true" />
              {publishes ? a.startAndPublish(files.length) : a.start(files.length)}
            </Button>
          )}
        </div>
      )}

      {cover && <CoverDialog output={cover} niche={niche} onClose={() => setCover(undefined)} />}
      <ConfirmDialog
        open={clearing}
        onOpenChange={setClearing}
        title={a.clearTitle}
        description={a.clearBody}
        confirmLabel={a.clear}
        onConfirm={runner.clear}
      />
    </div>
  );
}
