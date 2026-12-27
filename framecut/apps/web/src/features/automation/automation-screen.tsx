'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ChevronLeft,
  Lightbulb,
  Plus,
  ScrollText,
  Square,
  Upload,
  Wand2,
} from 'lucide-react';
import { useStore } from 'zustand';
import { useCloudFeatures } from '@/features/account/cloud-features';
import { useFileDrop } from '@/features/editor/media/use-file-drop';
import { Teleprompter } from '@/features/teleprompter/teleprompter';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Checkbox } from '@/ui/checkbox';
import { cx } from '@/ui/cx';
import { ConfirmDialog } from '@/ui/dialog';
import { pickFiles } from '@/ui/pick-files';
import { CaptionsDialog } from './captions-dialog';
import { Channels, readyChannels } from './channels';
import type { ChannelDrafts } from './channels';
import { CoverDialog } from './cover-dialog';
import { FileCard } from './file-card';
import { loadNiche, saveNiche, suggestTexts } from './ideas';
import { IdeasPicker } from './ideas-picker';
import { ItemCard } from './item-card';
import { JointShell } from './joint-shell';
import { loadRecipe, personal, PRESETS, saveRecipe } from './recipe';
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
    <JointShell>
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

type Step = 'videos' | 'style' | 'publish';
type View = Step | 'results';

const MAIN_BUTTON =
  'h-14 w-full rounded-full px-10 text-lg pointer-coarse:h-14 sm:mx-auto sm:flex sm:w-auto sm:min-w-72';

const isVideo = ({ type, name }: File) =>
  type.startsWith('video/') || /\.(mp4|mov|m4v|webm|mkv)$/i.test(name);

function Workspace({ initial }: { initial: View }) {
  const t = useMessages();
  const a = t.automation;
  const locale = useLocale();
  const router = useRouter();
  const { networks } = useCloudFeatures();
  // Sin redes que conectar, ese paso solo estorbaría.
  const steps: readonly Step[] =
    networks.length > 0 ? ['videos', 'style', 'publish'] : ['videos', 'style'];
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
  const [ideas, setIdeas] = useState(false);
  const [prepared, setPrepared] = useState<string>();
  const [prompting, setPrompting] = useState(false);
  const [cover, setCover] = useState<Output>();
  const [correcting, setCorrecting] = useState<Output>();
  const [review, setReview] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState<string>();
  useEffect(() => saveRecipe(recipe), [recipe]);

  const show = (next: View) => {
    setError(undefined);
    setView(next);
    window.scrollTo({ top: 0 });
  };
  const add = (added: readonly File[]) => {
    const videos = added.filter(isVideo);
    if (videos.length === 0) return;
    setFiles((current) => [...current, ...videos]);
    // Con el primero ya se puede seguir: un toque menos.
    if (files.length === 0) show('style');
  };
  const dragging = useFileDrop(add);
  const channels = readyChannels(drafts);
  const publishes = Object.keys(drafts).length > 0;

  const caption = (name: string, part: number | undefined) =>
    (text.trim() || name)
      .replaceAll('{nombre}', name)
      .replaceAll('{parte}', part === undefined ? '' : a.part(part))
      .replaceAll(/[ \t]+$/gm, '')
      .trim();

  const start = () => {
    if (!channels) return setError(a.channels.missingPrivacy);
    setError(undefined);
    setFiles([]);
    void runner.start({
      ...{ files, recipe, channels, caption, review: review && publishes },
      labels: { part: a.part, music: a.music },
    });
    show('results');
  };

  const step = steps.findIndex((name) => name === view);
  const next = steps[step + 1];
  const previous = steps[step - 1];

  return (
    <div className="flex flex-col gap-6">
      <div className="mt-4 flex min-h-11 items-center gap-3 sm:mt-8">
        {previous && (
          <button
            type="button"
            aria-label={a.back}
            onClick={() => show(previous)}
            className="grid size-11 shrink-0 place-items-center rounded-full bg-panel hover:bg-raised"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
          </button>
        )}
        {view === 'results' ? (
          !running && (
            <Button className="rounded-full" onClick={() => show('videos')}>
              <Plus className="size-4" aria-hidden="true" /> {a.another}
            </Button>
          )
        ) : (
          <div className="flex grow items-center gap-3">
            <p className="shrink-0 text-muted">{a.stepOf(step + 1, steps.length)}</p>
            <div aria-hidden="true" className="flex max-w-60 grow gap-1.5">
              {steps.map((name, index) => (
                <span
                  key={name}
                  className={cx('h-1.5 grow rounded-full', index <= step ? 'bg-edge' : 'bg-raised')}
                />
              ))}
            </div>
          </div>
        )}
        {items.length > 0 && view !== 'results' && (
          <Button variant="secondary" className="rounded-full" onClick={() => show('results')}>
            {a.resultsCount(items.length)}
          </Button>
        )}
      </div>
      <h1 className="text-3xl font-bold text-balance font-wide sm:text-4xl">{a.questions[view]}</h1>

      {view === 'videos' && (
        <>
          <section
            className={cx(
              'flex flex-col items-center gap-3 rounded-3xl border-2 border-dashed px-4 py-14 text-center sm:py-20',
              dragging ? 'border-edge bg-raised' : 'border-line bg-panel',
            )}
          >
            <Button
              className="h-16 rounded-full px-10 text-lg pointer-coarse:h-16"
              variant={files.length > 0 ? 'secondary' : 'primary'}
              onClick={() => void pickFiles({ accept: 'video/*', multiple: true }).then(add)}
            >
              <Upload className="size-5" aria-hidden="true" />
              {files.length > 0 ? a.addMore : a.add}
            </Button>
            <Button
              variant="secondary"
              className="h-14 rounded-full px-6 text-base pointer-coarse:h-14"
              onClick={() => setPrompting(true)}
            >
              <ScrollText className="size-5" aria-hidden="true" /> {a.prompter}
            </Button>
            <p className="text-muted">
              <span className="pointer-coarse:hidden">{a.drop} </span>
              {a.stays}
            </p>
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
          {prepared && (
            <p role="status" className="rounded-2xl bg-panel p-4 text-base">
              {a.ideaReady(prepared)}
            </p>
          )}
          {ideas ? (
            <IdeasPicker
              niche={niche}
              onNiche={(chosen) => {
                saveNiche(chosen);
                setNiche(chosen);
              }}
              onUse={(preset, title) => {
                setRecipe((own: Recipe) => ({ ...PRESETS[preset], ...personal(own), title }));
                setPrepared(title);
                setIdeas(false);
                window.scrollTo({ top: 0 });
              }}
            />
          ) : (
            <Button
              variant="secondary"
              className="h-12 self-center rounded-full px-6 text-base pointer-coarse:h-12"
              onClick={() => setIdeas(true)}
            >
              <Lightbulb className="size-5" aria-hidden="true" /> {a.ideas}
            </Button>
          )}
        </>
      )}

      {view === 'style' && <RecipeForm recipe={recipe} onChange={setRecipe} />}

      {view === 'publish' && (
        <section className="flex max-w-2xl flex-col gap-4 rounded-3xl bg-panel p-5 sm:p-6">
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
          {publishes && (
            <Checkbox label={a.channels.review} checked={review} onChange={setReview} />
          )}
        </section>
      )}

      {view === 'results' && (
        <section className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center gap-2">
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
                  onCaptions={setCorrecting}
                  busy={running}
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

      {view !== 'results' && files.length > 0 && (
        <div className="sticky bottom-16 z-20 -mx-4 bg-stage px-4 py-3 sm:bottom-0 sm:mx-0 sm:px-0">
          {next ? (
            <Button className={MAIN_BUTTON} onClick={() => show(next)}>
              {a.nextPlain} <ArrowRight className="size-5" aria-hidden="true" />
            </Button>
          ) : (
            <Button className={MAIN_BUTTON} disabled={running} onClick={start}>
              <Wand2 className="size-5" aria-hidden="true" />
              {publishes && !review ? a.startAndPublish(files.length) : a.start(files.length)}
            </Button>
          )}
        </div>
      )}

      {prompting && (
        <Teleprompter
          onRecorded={(file) => {
            setPrompting(false);
            add([file]);
          }}
          onClose={() => setPrompting(false)}
        />
      )}
      {correcting && (
        <CaptionsDialog
          output={correcting}
          onClose={() => setCorrecting(undefined)}
          onSave={(texts) => void runner.correct(correcting.id, texts)}
        />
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
