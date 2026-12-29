import { useState } from 'react';
import type { ReactNode } from 'react';
import { ChevronDown } from '@/ui/icons';
import { CAPTION_STYLES, FILTER_NAMES } from '@framecut/core';
import {
  PRECISE_BYTES,
  SPEECH_BYTES,
  SPEECH_LANGUAGES,
} from '@/features/editor/captions/speech-model';
import { formatBytes } from '@/features/editor/media/format';
import { useLocale, useMessages } from '@/i18n';
import { Button } from '@/ui/button';
import { Checkbox } from '@/ui/checkbox';
import { cx } from '@/ui/cx';
import { Dialog } from '@/ui/dialog';
import { Field } from '@/ui/field';
import {
  BEST,
  needsSpeech,
  FITS,
  LEADS,
  PRESET_IDS,
  personal,
  presetOf,
  PRESETS,
  RECIPE_MUSIC,
  SPLITS,
  VERSIONS,
  WORDS_PER_LINE,
  TARGET_FORMATS,
} from './recipe';
import type { Recipe } from './recipe';
import { CaptionStyleGrid, StylePreview } from '@/features/editor/captions/caption-styles-dialog';
import { RecipePreview } from './recipe-preview';
import { useFrames } from './use-frames';

interface RecipeFormProps {
  /** El primero de los vídeos elegidos: los estilos se enseñan con él. */
  sample: File | undefined;
  recipe: Recipe;
  onChange: (recipe: Recipe) => void;
}

export function RecipeForm({ sample, recipe, onChange }: RecipeFormProps) {
  const t = useMessages();
  const a = t.automation;
  const locale = useLocale();
  const current = presetOf(recipe);
  const listens = needsSpeech(recipe);
  const frames = useFrames(sample);
  const [open, setOpen] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const set = (changes: Partial<Recipe>) => onChange({ ...recipe, ...changes });
  const languages = new Intl.DisplayNames(locale, { type: 'language' });
  const select = <
    K extends
      | 'format'
      | 'lead'
      | 'versions'
      | 'words'
      | 'fit'
      | 'split'
      | 'best'
      | 'captions'
      | 'language'
      | 'music'
      | 'filter',
  >(
    key: K,
    label: string,
    options: readonly { value: Recipe[K]; label: string }[],
  ) => (
    <Field label={label}>
      {(id) => (
        <select
          id={id}
          className="field"
          value={recipe[key]}
          onChange={(event) => set({ [key]: event.target.value } as Partial<Recipe>)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      )}
    </Field>
  );
  return (
    <div className="flex flex-col gap-6">
      <fieldset>
        <legend className="sr-only">{a.recipe}</legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {PRESET_IDS.map((id) => (
            <label
              key={id}
              className="flex cursor-pointer flex-col gap-3 rounded-box bg-panel p-3 hover:bg-raised has-checked:bg-raised has-checked:outline-2 has-checked:outline-edge has-focus-visible:outline-2 has-focus-visible:outline-ink"
            >
              <input
                type="radio"
                name="recipe"
                className="sr-only"
                checked={current === id}
                onChange={() => onChange({ ...PRESETS[id], ...personal(recipe) })}
              />
              <RecipePreview preset={id} words={a.previewWords} frames={frames} />
              <span>
                <span className="block text-base font-semibold">{a.presets[id].name}</span>
                <span className="mt-0.5 block text-muted">{a.presets[id].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-9 items-center gap-2 self-start rounded-ctl font-medium hover:text-edge pointer-coarse:min-h-11"
      >
        <ChevronDown className={cx('size-4', open && 'rotate-180')} aria-hidden="true" />
        {a.adjust}
        {current === undefined && <span className="text-muted">({a.custom})</span>}
      </button>
      {open && (
        <div className="flex flex-col gap-3">
          <Group title={a.groups.cut}>
            <div className="grid gap-4 sm:grid-cols-2">
              {select(
                'split',
                a.split,
                SPLITS.map((value) => ({ value, label: a.splits[value] })),
              )}
              {recipe.split !== 'none' && (
                <div>
                  {select(
                    'best',
                    a.best,
                    BEST.map((value) => ({ value, label: a.bests[value] })),
                  )}
                  {recipe.best !== 'all' && (
                    <>
                      <p className="my-1.5 text-muted">{a.bestNote}</p>
                      <Checkbox
                        label={a.moments.pick}
                        checked={recipe.pick}
                        onChange={(pick) => set({ pick })}
                      />
                    </>
                  )}
                </div>
              )}
              {recipe.split !== 'none' && recipe.best !== 'all' && (
                <>
                  <Field label={a.about}>
                    {(id) => (
                      <input
                        id={id}
                        className="field"
                        value={recipe.about}
                        maxLength={120}
                        placeholder={a.aboutPlaceholder}
                        onChange={(event) => set({ about: event.target.value })}
                      />
                    )}
                  </Field>
                  {select(
                    'lead',
                    a.lead,
                    LEADS.map((value) => ({ value, label: a.leads[value] })),
                  )}
                </>
              )}
              {select(
                'versions',
                a.versions,
                VERSIONS.map((value) => ({ value, label: a.versionCounts[value] })),
              )}
            </div>
            <div className="flex flex-wrap gap-x-6">
              <Checkbox
                label={a.silences}
                checked={recipe.silences}
                onChange={(silences) => set({ silences })}
              />
              <Checkbox
                label={a.retakes}
                checked={recipe.retakes}
                onChange={(retakes) => set({ retakes })}
              />
            </div>
          </Group>
          <Group title={a.groups.image}>
            <div className="grid gap-4 sm:grid-cols-2">
              {select(
                'format',
                a.format,
                TARGET_FORMATS.map((value) => ({ value, label: a.formats[value] })),
              )}
              {select(
                'fit',
                a.fit,
                FITS.map((value) => ({ value, label: a.fits[value] })),
              )}
              {select('filter', a.filter, [
                { value: 'none', label: a.noFilter },
                ...FILTER_NAMES.map((value) => ({ value, label: t.clip.filters[value] })),
              ])}
            </div>
            {recipe.silences && recipe.fit !== 'blur' && recipe.fit !== 'facecam' && (
              <Checkbox
                label={a.punchIn}
                checked={recipe.punchIn}
                onChange={(punchIn) => set({ punchIn })}
              />
            )}
          </Group>
          <Group title={a.groups.captions}>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-2">
                {select('captions', a.captions, [
                  { value: 'none', label: a.noCaptions },
                  ...CAPTION_STYLES.map((value) => ({
                    value,
                    label: t.captions.styles.names[value],
                  })),
                ])}
                <Button
                  variant="secondary"
                  className="self-start"
                  onClick={() => setChoosing(true)}
                >
                  {a.seeStyles}
                </Button>
                {recipe.captions !== 'none' && (
                  <StylePreview style={recipe.captions} className="max-w-60" />
                )}
                <Dialog open={choosing} onOpenChange={setChoosing} title={t.captions.styles.title}>
                  <CaptionStyleGrid
                    onPick={(captions) => {
                      set({ captions });
                      setChoosing(false);
                    }}
                  />
                </Dialog>
              </div>
              <div className="flex flex-col gap-4">
                {recipe.captions !== 'none' &&
                  select(
                    'words',
                    a.words,
                    WORDS_PER_LINE.map((value) => ({ value, label: a.wordCounts[value] })),
                  )}
                {listens &&
                  select(
                    'language',
                    a.language,
                    SPEECH_LANGUAGES.map((value) => ({
                      value,
                      label: languages.of(value) ?? value,
                    })),
                  )}
              </div>
            </div>
            {listens && (
              <div>
                <Checkbox
                  label={a.precise}
                  checked={recipe.precise}
                  onChange={(precise) => set({ precise })}
                />
                <p className="text-muted">
                  {a.modelNote(formatBytes(recipe.precise ? PRECISE_BYTES : SPEECH_BYTES, locale))}
                </p>
              </div>
            )}
          </Group>
          <Group title={a.groups.texts}>
            <Field label={a.hook}>
              {(id) => (
                <input
                  id={id}
                  className="field"
                  value={recipe.title}
                  maxLength={120}
                  placeholder={a.hookPlaceholder}
                  onChange={(event) => set({ title: event.target.value })}
                />
              )}
            </Field>
            {recipe.split !== 'none' && recipe.best !== 'all' && (
              <Checkbox
                label={a.headlines}
                checked={recipe.headlines}
                onChange={(headlines) => set({ headlines })}
              />
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={a.handle}>
                {(id) => (
                  <input
                    id={id}
                    className="field"
                    value={recipe.handle}
                    maxLength={40}
                    placeholder={a.handlePlaceholder}
                    autoCapitalize="none"
                    onChange={(event) => set({ handle: event.target.value })}
                  />
                )}
              </Field>
              <Field label={a.color}>
                {(id) => (
                  <span className="flex items-center gap-2">
                    <input
                      id={id}
                      type="color"
                      className="h-9 w-16 rounded-ctl border border-control bg-well p-1 pointer-coarse:h-11"
                      value={recipe.color || '#ffb020'}
                      onChange={(event) => set({ color: event.target.value })}
                    />
                    {recipe.color === '' ? (
                      <span className="text-muted">{a.styleColor}</span>
                    ) : (
                      <Button variant="secondary" onClick={() => set({ color: '' })}>
                        {a.useStyleColor}
                      </Button>
                    )}
                  </span>
                )}
              </Field>
            </div>
          </Group>
          <Group title={a.groups.music}>
            {select(
              'music',
              a.music,
              RECIPE_MUSIC.map((value) => ({
                value,
                label: value === 'none' ? a.noMusic : t.library.sounds.moods[value],
              })),
            )}
          </Group>
        </div>
      )}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex flex-col gap-4 rounded-box bg-panel p-4 sm:p-5">
      <legend className="float-left w-full font-wide text-base font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}
