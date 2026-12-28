import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';
import { Tabs } from 'radix-ui';
import {
  AudioLines,
  Blend,
  Captions,
  Clapperboard,
  GalleryVerticalEnd,
  Shapes,
  SlidersHorizontal,
  SwatchBook,
  Type,
  WandSparkles,
} from '@/ui/icons';
import type { Icon } from '@/ui/icons';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { emptySlots } from './media/slots-card';
import { useSession } from './session/session-context';
import { AudioPanel } from './panels/audio-panel';
import { CaptionsPanel } from './panels/captions-panel';
import { EffectsPanel } from './panels/effects-panel';
import { ElementsPanel } from './panels/elements-panel';
import { FiltersPanel } from './panels/filters-panel';
import { InspectorPanel } from './panels/inspector-panel';
import { MediaPanel } from './panels/media-panel';
import { MonitorPanel } from './panels/monitor-panel';
import { TextPanel } from './panels/text-panel';
import { TimelinePanel } from './panels/timeline-panel';
import { TransitionsPanel } from './panels/transitions-panel';
import { LAYOUT_IDS, useWorkspace } from './workspace-store';

interface LayoutProps {
  /** Se están arrastrando archivos sobre la ventana. */
  dragging: boolean;
}

export function DesktopLayout({ dragging }: LayoutProps) {
  const resetCount = useWorkspace((state) => state.resetCount);
  return <DesktopRows key={resetCount} dragging={dragging} />;
}

function DesktopRows({ dragging }: LayoutProps) {
  const t = useMessages();
  const showTimeline = useWorkspace((state) => state.visible.timeline);
  const layout = useDefaultLayout({
    id: LAYOUT_IDS.rows,
    panelIds: ['superior', ...(showTimeline ? ['timeline'] : [])],
  });
  return (
    <Group orientation="vertical" className="px-2 pb-2" {...layout}>
      <Panel id="superior" minSize={200} defaultSize="62">
        <DesktopColumns dragging={dragging} />
      </Panel>
      {showTimeline && (
        <>
          <ResizeHandle label={t.editor.resize.timeline} vertical />
          <Panel id="timeline" minSize={120} defaultSize="38">
            <TimelinePanel />
          </Panel>
        </>
      )}
    </Group>
  );
}

function DesktopColumns({ dragging }: LayoutProps) {
  const t = useMessages();
  const { media, inspector } = useWorkspace((state) => state.visible);
  const layout = useDefaultLayout({
    id: LAYOUT_IDS.columns,
    panelIds: [...(media ? ['medios'] : []), 'monitor', ...(inspector ? ['inspector'] : [])],
  });
  return (
    <Group orientation="horizontal" {...layout}>
      {media && (
        <>
          <Panel
            id="medios"
            minSize={300}
            defaultSize={400}
            groupResizeBehavior="preserve-pixel-size"
          >
            <PanelTabs dragging={dragging} tabs={LIBRARY} />
          </Panel>
          <ResizeHandle label={t.editor.resize.media} />
        </>
      )}
      <Panel id="monitor" minSize={320}>
        <MonitorPanel />
      </Panel>
      {inspector && (
        <>
          <ResizeHandle label={t.editor.resize.inspector} />
          <Panel
            id="inspector"
            minSize={240}
            defaultSize={320}
            groupResizeBehavior="preserve-pixel-size"
          >
            <InspectorPanel />
          </Panel>
        </>
      )}
    </Group>
  );
}

function ResizeHandle({ label, vertical = false }: { label: string; vertical?: boolean }) {
  const reset = useWorkspace((state) => state.reset);
  return (
    <Separator
      aria-label={label}
      onDoubleClick={reset} // Doble clic devuelve la distribución original.
      className={cx(
        // Es el propio hueco entre paneles; la línea solo asoma al ir a moverlo.
        'relative outline-none after:absolute after:rounded-full after:transition-colors focus-visible:after:bg-edge data-[separator=active]:after:bg-edge data-[separator=hover]:after:bg-control',
        vertical
          ? 'h-2 after:inset-x-0 after:inset-y-0.75'
          : 'w-2 after:inset-x-0.75 after:inset-y-0',
      )}
    />
  );
}

export function TabletLayout({ dragging }: LayoutProps) {
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(21rem,25rem)] grid-rows-[minmax(0,3fr)_minmax(9rem,2fr)] gap-2 px-2 pb-2">
      <MonitorPanel />
      <PanelTabs dragging={dragging} tabs={['inspector', ...LIBRARY]} />
      <div className="col-span-2 min-h-0">
        <TimelinePanel />
      </div>
    </div>
  );
}

/**
 * La timeline no se va nunca: es donde se edita. Las herramientas suben desde abajo y, mientras están,
 * monitor y timeline encogen para que se vea el efecto de cada toque.
 */
export function PhoneLayout({ dragging }: LayoutProps) {
  const session = useSession();
  // Sin nada montado, o con huecos por rellenar, lo primero es traer archivos.
  const [tab, setTab] = useState<TabId>(() => {
    const { document } = session.store.getState().edit;
    const bare = document.tracks.every((track) => track.clips.length === 0);
    return bare || emptySlots(document).length > 0 ? 'media' : 'timeline';
  });
  const open = tab !== 'timeline';
  return (
    <div
      className={cx(
        'grid h-full grid-cols-[minmax(0,1fr)] gap-1.5 landscape:grid-cols-2',
        open
          ? 'grid-rows-[minmax(0,5fr)_7rem_minmax(0,8fr)] landscape:grid-rows-[minmax(0,1fr)_5rem]'
          : 'grid-rows-[minmax(0,1fr)_minmax(0,1fr)_auto] landscape:grid-rows-[minmax(0,1fr)_auto]',
      )}
    >
      <MonitorPanel />
      <div className={cx('min-h-0', open && 'landscape:col-start-1 landscape:row-start-2')}>
        <TimelinePanel compact={open} />
      </div>
      <div
        className={cx(
          'min-h-0',
          open
            ? 'landscape:col-start-2 landscape:row-span-2 landscape:row-start-1'
            : 'landscape:col-span-2',
        )}
      >
        <PanelTabs
          dragging={dragging}
          tabs={['timeline', 'inspector', ...LIBRARY]}
          bottom
          value={tab}
          onChange={setTab}
        />
      </div>
    </div>
  );
}

/** Categorías de lo que se puede añadir o aplicar, en el orden en que se suele montar un vídeo. */
const LIBRARY = [
  'media',
  'audio',
  'text',
  'elements',
  'effects',
  'transitions',
  'filters',
  'captions',
] as const;

type TabId = (typeof LIBRARY)[number] | 'timeline' | 'inspector';

/** El color de cada una es el que tendrá en la timeline lo que añade. */
const TABS: Record<TabId, { icon: Icon; tone: string }> = {
  media: { icon: Clapperboard, tone: 'track-video' },
  audio: { icon: AudioLines, tone: 'track-audio' },
  text: { icon: Type, tone: 'track-text' },
  elements: { icon: Shapes, tone: 'shape' },
  effects: { icon: WandSparkles, tone: 'motion' },
  transitions: { icon: Blend, tone: 'cutting' },
  filters: { icon: SwatchBook, tone: 'look' },
  captions: { icon: Captions, tone: 'track-text' },
  timeline: { icon: GalleryVerticalEnd, tone: 'ink' },
  inspector: { icon: SlidersHorizontal, tone: 'ink' },
};

interface PanelTabsProps extends LayoutProps {
  tabs: readonly TabId[];
  /** Barra inferior desplazable, al alcance del pulgar. Si no, las categorías van en una columna. */
  bottom?: boolean;
  value?: TabId;
  onChange?: (tab: TabId) => void;
}

function PanelTabs({ tabs, dragging, bottom = false, value, onChange }: PanelTabsProps) {
  const t = useMessages();
  const [own, setOwn] = useState<TabId>('media');
  const active = value ?? own;
  const setActive = onChange ?? setOwn;
  const list = useRef<HTMLDivElement>(null);
  const panels: Record<TabId, ReactNode> = {
    media: <MediaPanel dragging={dragging} />,
    audio: <AudioPanel />,
    text: <TextPanel />,
    elements: <ElementsPanel />,
    effects: <EffectsPanel />,
    transitions: <TransitionsPanel />,
    filters: <FiltersPanel />,
    captions: <CaptionsPanel />,
    timeline: null, // Siempre a la vista, fuera de aquí.
    inspector: <InspectorPanel />,
  };
  useEffect(() => {
    // La categoría elegida nunca queda a medias fuera de la barra.
    list.current
      ?.querySelector('[data-state="active"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [active]);
  return (
    <Tabs.Root
      value={active}
      onValueChange={(next) => setActive(next as TabId)}
      orientation={bottom ? 'horizontal' : 'vertical'}
      className={cx('flex h-full min-h-0', bottom ? 'flex-col-reverse' : 'gap-2')}
    >
      <Tabs.List
        ref={list}
        aria-label={t.editor.panels}
        className={cx(
          'flex shrink-0 [scrollbar-width:none] gap-1 bg-panel p-1',
          bottom
            ? 'overflow-x-auto overscroll-x-contain pb-[max(0.25rem,env(safe-area-inset-bottom))]'
            : 'w-20 flex-col overflow-y-auto rounded-box',
        )}
      >
        {tabs.map((tab) => {
          const { icon: Icon, tone } = TABS[tab];
          const chosen = tab === active;
          return (
            <Tabs.Trigger
              key={tab}
              value={tab}
              style={{ '--tone': `var(--color-${tone})` } as CSSProperties}
              className={cx(
                'group flex min-h-14 shrink-0 flex-col items-center justify-center gap-1 rounded-ctl text-[0.6875rem] font-medium text-muted -outline-offset-2 transition-colors hover:text-ink data-[state=active]:bg-(--tone)/15 data-[state=active]:text-ink',
                // El ancho deja una categoría a medias: así se ve que hay más.
                bottom ? 'min-w-[4.4rem] grow px-1' : 'w-full',
              )}
            >
              <Icon
                className="size-5.5 text-(--tone) transition-transform group-hover:scale-110 group-active:scale-90"
                weight={chosen ? 'fill' : 'bold'}
                aria-hidden="true"
              />
              {t.library.titles[tab]}
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
      {tabs.map((tab) => (
        // El panel de dentro ya recibe el foco; dos paradas seguidas de tabulación serían ruido.
        <Tabs.Content
          key={tab}
          value={tab}
          tabIndex={-1}
          className={cx('relative min-h-0 min-w-0 grow', bottom && 'sheet')}
        >
          {panels[tab]}
          {bottom && tab !== 'timeline' && (
            <button
              type="button"
              onClick={() => setActive('timeline')}
              className="absolute top-1.5 right-2 h-11 rounded-ctl px-3 font-semibold text-edge"
            >
              {t.editor.sheetDone}
            </button>
          )}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
