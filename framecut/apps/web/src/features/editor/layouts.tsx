import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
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
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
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
    <Group orientation="vertical" {...layout}>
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
            minSize={272}
            defaultSize={360}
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
            defaultSize={300}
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
  return (
    <Separator
      aria-label={label}
      className={cx(
        'transition-colors outline-none focus-visible:bg-edge data-[separator=active]:bg-edge data-[separator=hover]:bg-control',
        vertical ? 'h-1' : 'w-1',
      )}
    />
  );
}

export function TabletLayout({ dragging }: LayoutProps) {
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(20rem,24rem)] grid-rows-[minmax(0,3fr)_minmax(9rem,2fr)] gap-1">
      <MonitorPanel />
      <PanelTabs dragging={dragging} tabs={['inspector', ...LIBRARY]} />
      <div className="col-span-2 min-h-0">
        <TimelinePanel />
      </div>
    </div>
  );
}

export function PhoneLayout({ dragging }: LayoutProps) {
  return (
    <div className="grid h-full grid-cols-[minmax(0,1fr)] grid-rows-[minmax(0,2fr)_minmax(0,3fr)] gap-1 landscape:grid-cols-2 landscape:grid-rows-1">
      <MonitorPanel />
      <PanelTabs
        dragging={dragging}
        // Lo que más se usa cabe sin desplazar la barra.
        tabs={['media', 'timeline', 'inspector', ...LIBRARY.filter((tab) => tab !== 'media')]}
        bottom
      />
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

const TAB_ICONS: Record<TabId, LucideIcon> = {
  media: Clapperboard,
  audio: AudioLines,
  text: Type,
  elements: Shapes,
  effects: WandSparkles,
  transitions: Blend,
  filters: SwatchBook,
  captions: Captions,
  timeline: GalleryVerticalEnd,
  inspector: SlidersHorizontal,
};

interface PanelTabsProps extends LayoutProps {
  tabs: readonly TabId[];
  /** Barra inferior desplazable, al alcance del pulgar. Si no, las categorías van en una columna. */
  bottom?: boolean;
}

function PanelTabs({ tabs, dragging, bottom = false }: PanelTabsProps) {
  const t = useMessages();
  const [active, setActive] = useState<string>('media');
  const list = useRef<HTMLDivElement>(null);
  const panels: Record<TabId, ReactNode> = {
    media: <MediaPanel titleHidden dragging={dragging} />,
    audio: <AudioPanel titleHidden />,
    text: <TextPanel titleHidden />,
    elements: <ElementsPanel titleHidden />,
    effects: <EffectsPanel titleHidden />,
    transitions: <TransitionsPanel titleHidden />,
    filters: <FiltersPanel titleHidden />,
    captions: <CaptionsPanel titleHidden />,
    timeline: <TimelinePanel titleHidden />,
    inspector: <InspectorPanel titleHidden />,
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
      onValueChange={setActive}
      orientation={bottom ? 'horizontal' : 'vertical'}
      className={cx('flex h-full min-h-0', bottom && 'flex-col-reverse')}
    >
      <Tabs.List
        ref={list}
        aria-label={t.editor.panels}
        className={cx(
          'flex shrink-0 [scrollbar-width:none] bg-panel',
          bottom
            ? 'overflow-x-auto overscroll-x-contain border-t border-line pb-[env(safe-area-inset-bottom)]'
            : 'w-18 flex-col overflow-y-auto border-r border-well',
        )}
      >
        {tabs.map((tab) => {
          const Icon = TAB_ICONS[tab];
          return (
            <Tabs.Trigger
              key={tab}
              value={tab}
              className={cx(
                'flex min-h-14 shrink-0 flex-col items-center justify-center gap-1 text-[0.6875rem] font-medium text-muted -outline-offset-2 hover:text-ink data-[state=active]:bg-raised data-[state=active]:text-edge',
                // El ancho deja una categoría a medias: así se ve que hay más.
                bottom ? 'min-w-[4.6rem] grow px-1' : 'w-full',
              )}
            >
              <Icon className="size-5" aria-hidden="true" />
              {t.library.titles[tab]}
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
      {tabs.map((tab) => (
        // El panel de dentro ya recibe el foco; dos paradas seguidas de tabulación serían ruido.
        <Tabs.Content key={tab} value={tab} tabIndex={-1} className="min-h-0 min-w-0 grow">
          {panels[tab]}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
