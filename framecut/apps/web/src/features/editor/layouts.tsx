import { useState } from 'react';
import type { ReactNode } from 'react';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';
import { Tabs } from 'radix-ui';
import { Captions, Clapperboard, GalleryVerticalEnd, SlidersHorizontal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useMessages } from '@/i18n';
import { cx } from '@/ui/cx';
import { CaptionsPanel } from './panels/captions-panel';
import { InspectorPanel } from './panels/inspector-panel';
import { MediaPanel } from './panels/media-panel';
import { MonitorPanel } from './panels/monitor-panel';
import { TimelinePanel } from './panels/timeline-panel';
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
            minSize={200}
            defaultSize={280}
            groupResizeBehavior="preserve-pixel-size"
          >
            <PanelTabs dragging={dragging} tabs={['media', 'captions']} />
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
    <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(16rem,20rem)] grid-rows-[minmax(0,3fr)_minmax(9rem,2fr)] gap-1">
      <MonitorPanel />
      <PanelTabs dragging={dragging} tabs={['media', 'captions', 'inspector']} />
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
      <PanelTabs dragging={dragging} tabs={['media', 'timeline', 'captions', 'inspector']} bottom />
    </div>
  );
}

type TabId = 'media' | 'captions' | 'timeline' | 'inspector';

const TAB_ICONS: Record<TabId, LucideIcon> = {
  media: Clapperboard,
  captions: Captions,
  timeline: GalleryVerticalEnd,
  inspector: SlidersHorizontal,
};

interface PanelTabsProps extends LayoutProps {
  tabs: readonly TabId[];
  /** Barra inferior con iconos, al alcance del pulgar. */
  bottom?: boolean;
}

function PanelTabs({ tabs, dragging, bottom = false }: PanelTabsProps) {
  const t = useMessages();
  const [active, setActive] = useState<string>('media');
  const panels: Record<TabId, ReactNode> = {
    media: <MediaPanel titleHidden dragging={dragging} />,
    captions: <CaptionsPanel titleHidden />,
    timeline: <TimelinePanel titleHidden />,
    inspector: <InspectorPanel titleHidden />,
  };
  return (
    <Tabs.Root
      value={active}
      onValueChange={setActive}
      className={cx('flex h-full min-h-0 flex-col', bottom && 'flex-col-reverse')}
    >
      <Tabs.List
        aria-label={t.editor.panels}
        className={cx(
          'flex shrink-0 bg-panel',
          bottom ? 'border-t border-line pb-[env(safe-area-inset-bottom)]' : 'border-b border-line',
        )}
      >
        {tabs.map((tab) => {
          const Icon = TAB_ICONS[tab];
          return (
            <Tabs.Trigger
              key={tab}
              value={tab}
              className={cx(
                'flex min-h-11 flex-1 items-center justify-center font-medium text-muted -outline-offset-2 data-[state=active]:text-edge',
                bottom ? 'min-h-14 flex-col gap-0.5 text-xs' : 'gap-2',
              )}
            >
              {bottom && <Icon className="size-5" aria-hidden="true" />}
              {t[tab].title}
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
      {tabs.map((tab) => (
        // El panel de dentro ya recibe el foco; dos paradas seguidas de tabulación serían ruido.
        <Tabs.Content key={tab} value={tab} tabIndex={-1} className="min-h-0 grow">
          {panels[tab]}
        </Tabs.Content>
      ))}
    </Tabs.Root>
  );
}
