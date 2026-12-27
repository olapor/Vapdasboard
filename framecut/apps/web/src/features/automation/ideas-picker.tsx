import { useMessages } from '@/i18n';
import { NICHE_IDS, NICHES } from './ideas';
import type { NicheId } from './ideas';
import type { PresetId } from './recipe';

interface IdeasPickerProps {
  niche: NicheId | undefined;
  onNiche: (niche: NicheId) => void;
  onUse: (preset: PresetId, hook: string) => void;
}

/** Formatos para cada nicho. Tocar uno prepara la receta y el titular. */
export function IdeasPicker({ niche, onNiche, onUse }: IdeasPickerProps) {
  const a = useMessages().automation;
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="font-wide text-xl font-semibold">{a.ideas}</h2>
        <p className="mt-1 text-base text-muted">{niche ? a.ideasHint : a.chooseNiche}</p>
      </div>
      <div role="group" aria-label={a.niche} className="flex flex-wrap gap-2">
        {NICHE_IDS.map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={value === niche}
            onClick={() => onNiche(value)}
            className="h-9 rounded-full bg-panel px-4 font-medium hover:bg-raised aria-pressed:bg-ink aria-pressed:text-stage pointer-coarse:h-11"
          >
            {a.niches[value].name}
          </button>
        ))}
      </div>
      {niche && (
        <ul className="grid gap-3 sm:grid-cols-3">
          {a.niches[niche].ideas.map(({ name, hook, tip }, index) => {
            const preset = NICHES[niche][index] ?? 'talk';
            return (
              <li key={name}>
                <button
                  type="button"
                  onClick={() => onUse(preset, hook)}
                  className="flex h-full w-full flex-col gap-2 rounded-box bg-panel p-4 text-left hover:bg-raised"
                >
                  <span className="text-muted">{name}</span>
                  <span className="text-lg leading-snug font-semibold text-balance">{hook}</span>
                  <span className="text-muted">{tip}</span>
                  <span className="mt-auto pt-1 font-medium text-edge">
                    {a.presets[preset].name}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
