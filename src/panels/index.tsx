import type { Panel } from '../AppContext';
import { AboutPanel } from './AboutPanel';
import { AreaPanel } from './AreaPanel';
import { AwaitingPanel, PendingPanel, PublishedPanel, UnavailablePanel } from './Confirmations';
import { ContactPanel } from './ContactPanel';
import { ExplorePanel, GroupPanel } from './ExplorePanel';
import { FindPanel } from './FindPanel';
import { FormPanel } from './FormPanel';
import { LightPanel } from './LightPanel';
import { EditPanel } from './EditPanel';
import { CountriesPanel, CountriesSharePanel } from './CountriesPanel';
import { MilestoneMinePanel, MilestonePanel, MilestoneSharePanel } from './MilestonePanels';
import { SharePanel } from './SharePanel';
import { StatsPanel } from './StatsPanel';

/** Panels that leave the map interactive beside them on desktop (soft) and the wide form. */
export function panelMeta(p: Panel) {
  return { wide: p.kind === 'form' || p.kind === 'edit', soft: ['light', 'group', 'explore', 'area', 'published', 'milestone', 'milestone-mine'].includes(p.kind) };
}

export function PanelView({ panel }: { panel: Panel }) {
  switch (panel.kind) {
    case 'about': return <AboutPanel />;
    case 'form': return <FormPanel />;
    case 'light': return <LightPanel light={panel.light} mine={panel.mine} />;
    case 'group': return <GroupPanel ids={panel.ids} n={panel.n} />;
    case 'explore': return <ExplorePanel />;
    case 'stats': return <StatsPanel />;
    case 'find': return <FindPanel />;
    case 'contact': return <ContactPanel />;
    case 'share': return <SharePanel light={panel.light} />;
    case 'area': return <AreaPanel />;
    case 'published': return <PublishedPanel light={panel.light} />;
    case 'pending': return <PendingPanel id={panel.id} />;
    case 'unavailable': return <UnavailablePanel />;
    case 'awaiting': return <AwaitingPanel />;
    case 'edit': return <EditPanel id={panel.id} />;
    case 'countries': return <CountriesPanel period={panel.period} />;
    case 'cshare': return <CountriesSharePanel period={panel.period} />;
    case 'milestone': return <MilestonePanel t={panel.t} link={panel.link} />;
    case 'milestone-mine': return <MilestoneMinePanel t={panel.t} id={panel.id} />;
    case 'mshare': return <MilestoneSharePanel t={panel.t} light={panel.light} />;
  }
}
