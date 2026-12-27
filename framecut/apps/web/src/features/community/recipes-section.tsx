import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Share2, Wand2 } from 'lucide-react';
import { TextField } from '@/features/account/form-parts';
import { loadRecipe, saveRecipe } from '@/features/automation/recipe';
import type { Recipe } from '@/features/automation/recipe';
import { useLocale, useMessages } from '@/i18n';
import type { Messages } from '@/i18n/es';
import { Button } from '@/ui/button';
import { codeOf, countUse, sharedRecipes, shareRecipe } from './community-client';
import { Empty, ErrorText, LoadFailed, Loading } from './parts';
import { PostMenu } from './post-menu';
import type { Tell } from './post-menu';
import type { Me, SharedRecipe } from './types';
import { useLoad } from './use-load';

/** Lo que hace una receta, con las mismas palabras que su formulario. */
function summary(t: Messages, recipe: Recipe): string {
  const a = t.automation;
  return [
    a.formats[recipe.format],
    recipe.format !== 'original' && a.fits[recipe.fit],
    recipe.silences && a.silences,
    recipe.silences && recipe.fit === 'cover' && recipe.punchIn && a.punchIn,
    recipe.captions !== 'none' && `${a.captions}: ${t.captions.styles.names[recipe.captions]}`,
    recipe.split !== 'none' && `${a.split}: ${a.splits[recipe.split]}`,
    recipe.music !== 'none' && `${a.music}: ${t.library.sounds.moods[recipe.music]}`,
    recipe.filter !== 'none' && `${a.filter}: ${t.clip.filters[recipe.filter]}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

const firstPage = () => sharedRecipes();

export function RecipesSection({
  me,
  onTell,
  onChanged,
}: {
  me: Me;
  onTell: Tell;
  onChanged: () => void;
}) {
  const c = useMessages().community;
  const [sharing, setSharing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const { state, reload, setData } = useLoad(firstPage);

  const more = (before: string) => {
    setLoadingMore(true);
    sharedRecipes(before)
      .then(
        ({ recipes, next }) =>
          setData((shown) => ({ recipes: [...shown.recipes, ...recipes], next })),
        (error: unknown) => onTell({ code: codeOf(error) }),
      )
      .finally(() => setLoadingMore(false));
  };

  return (
    <div className="flex flex-col gap-4">
      {!sharing ? (
        <Button
          className="self-start"
          onClick={() => {
            onTell({ text: '' });
            setSharing(true);
          }}
        >
          <Share2 className="size-4" aria-hidden="true" /> {c.recipes.share}
        </Button>
      ) : me.postsLeft === 0 ? (
        <p role="status" className="rounded-box bg-panel p-4 text-base">
          {c.postsLeft}
        </p>
      ) : (
        <ShareRecipe
          onCancel={() => setSharing(false)}
          onShared={() => {
            setSharing(false);
            onTell({ text: c.recipes.published });
            onChanged();
            void reload();
          }}
        />
      )}
      {state.status === 'loading' && <Loading />}
      {state.status === 'failed' && <LoadFailed code={state.code} onRetry={() => void reload()} />}
      {state.status === 'ready' && state.data.recipes.length === 0 && !state.data.next && (
        <Empty title={c.recipes.empty}>{c.recipes.emptyBody}</Empty>
      )}
      {state.status === 'ready' && (
        <>
          <ul className="flex flex-col gap-3 empty:hidden">
            {state.data.recipes.map((shared) => (
              <RecipeCard
                key={shared.id}
                shared={shared}
                onTell={onTell}
                onGone={(blocked) => {
                  setData(({ recipes, next }) => ({
                    recipes: recipes.filter(
                      ({ id, author }) => id !== shared.id && author.id !== blocked,
                    ),
                    next,
                  }));
                  onChanged();
                }}
              />
            ))}
          </ul>
          {state.data.next && (
            <Button
              variant="secondary"
              className="self-center"
              disabled={loadingMore}
              onClick={() => state.data.next && more(state.data.next)}
            >
              {c.recipes.more}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function RecipeCard({
  shared,
  onTell,
  onGone,
}: {
  shared: SharedRecipe;
  onTell: Tell;
  onGone: (blockedId: string | undefined) => void;
}) {
  const t = useMessages();
  const c = t.community;
  const locale = useLocale();
  const router = useRouter();
  const { id, name, description, recipe, author, mine, hidden, uses } = shared;

  /** El titular, el usuario y el idioma siguen siendo los de cada cual. */
  const use = () => {
    const { title, handle, language, precise } = loadRecipe(locale);
    saveRecipe({ ...recipe, title, handle, language, precise });
    // Solo es para el recuento: si falla, la receta se usa igual.
    if (!mine) void countUse(id).catch(() => undefined);
    router.push('/automatizar');
  };

  return (
    <li className="flex flex-col gap-3 rounded-box bg-panel p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold wrap-anywhere font-wide">{name}</h2>
          <p className="mt-1 wrap-anywhere text-muted">
            {mine ? c.recipes.mine : c.by(author.alias)} · {c.recipes.uses(uses)}
          </p>
        </div>
        <PostMenu
          kind="recipe"
          id={id}
          name={name}
          {...(!mine && { author })}
          onTell={onTell}
          onGone={(blocked) => onGone(blocked?.id)}
        />
      </div>
      {hidden && <p className="text-edge">{c.hidden}</p>}
      <p className="text-base wrap-anywhere">{description}</p>
      <p className="text-muted">{summary(t, recipe)}</p>
      <Button className="self-start" aria-label={c.recipes.useName(name)} onClick={use}>
        <Wand2 className="size-4" aria-hidden="true" /> {c.recipes.use}
      </Button>
    </li>
  );
}

function ShareRecipe({ onCancel, onShared }: { onCancel: () => void; onShared: () => void }) {
  const t = useMessages();
  const c = t.community;
  const locale = useLocale();
  const [recipe] = useState(() => loadRecipe(locale));
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string>();
  return (
    <form
      aria-label={c.recipes.share}
      className="flex flex-col gap-4 rounded-box bg-panel p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        if (sending) return;
        setSending(true);
        setError(undefined);
        shareRecipe(name, description, recipe).then(onShared, (problem: unknown) => {
          setError(codeOf(problem));
          setSending(false);
        });
      }}
    >
      <div>
        <h2 className="text-lg font-semibold font-wide">{c.recipes.shareTitle}</h2>
        <p className="mt-1 text-base">{summary(t, recipe)}</p>
        <p className="mt-1 text-muted">{c.recipes.shareHint}</p>
      </div>
      <TextField
        label={c.recipes.name}
        value={name}
        minLength={3}
        maxLength={60}
        placeholder={c.recipes.namePlaceholder}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField
        label={c.recipes.description}
        value={description}
        minLength={3}
        maxLength={200}
        placeholder={c.recipes.descriptionPlaceholder}
        onChange={(event) => setDescription(event.target.value)}
      />
      <ErrorText code={error} />
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={onCancel}>
          {c.cancel}
        </Button>
        <Button type="submit" disabled={sending}>
          {c.recipes.publish}
        </Button>
      </div>
    </form>
  );
}
