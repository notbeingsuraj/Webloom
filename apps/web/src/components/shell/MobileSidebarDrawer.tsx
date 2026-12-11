import { Link, useLocation } from 'react-router-dom';
import { LayoutDashboard, Sparkles, FileText, Settings as SettingsIcon, X, Compass as CompassIcon, BarChart3, TrendingUp, HardDrive } from 'lucide-react';
import { cn } from '../../lib/utils';
import { useUIStore } from '../../stores/uiStore';
import { analytics } from '../../services/analytics';

const NAV_ITEMS = [
  { label: 'Dashboard', to: '/', icon: LayoutDashboard, match: (p: string) => p === '/' },
  { label: 'Leads', to: '/leads', icon: CompassIcon, match: (p: string) => p === '/leads' },
  { label: 'Analyse', to: '/leads/new', icon: Sparkles, match: (p: string) => p === '/leads/new' },
  { label: 'Market Intelligence', to: '/intelligence', icon: BarChart3, match: (p: string) => p === '/intelligence' },
  { label: 'Predictive Analytics', to: '/predictions', icon: TrendingUp, match: (p: string) => p === '/predictions' },
  { label: 'Reports', to: '/reports', icon: FileText, match: (p: string) => p === '/reports' },
  { label: 'Local Storage', to: '/storage', icon: HardDrive, match: (p: string) => p === '/storage' },
  { label: 'Settings', to: '/settings', icon: SettingsIcon, match: (p: string) => p === '/settings' },
];

export default function MobileSidebarDrawer() {
  const location = useLocation();
  const { isMobileSidebarOpen, closeMobileSidebar } = useUIStore();

  if (!isMobileSidebarOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        onClick={closeMobileSidebar}
        aria-hidden="true"
      />

      {/* Sidebar Drawer */}
      <aside className="fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] lg:hidden flex flex-col">
        <div className="wl-card flex h-full flex-col overflow-hidden">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-border">
            <Link to="/" onClick={closeMobileSidebar} className="group flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-primary via-ai to-creative text-sm font-bold text-white">
                W
              </div>
              <div>
                <p className="font-display text-[15px] font-bold tracking-tight text-foreground">Webloom</p>
                <p className="text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Intelligence</p>
              </div>
            </Link>
            <button
              type="button"
              onClick={closeMobileSidebar}
              className="rounded-xl p-2 text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              aria-label="Close navigation"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Navigation */}
          <nav className="flex-1 overflow-y-auto p-4 space-y-1" aria-label="Primary navigation">
            {NAV_ITEMS.map((item) => {
              const active = item.match(location.pathname);
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  onClick={closeMobileSidebar}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-200',
                    active
                      ? 'bg-gradient-to-r from-primary/15 to-ai/10 text-foreground shadow-sm ring-1 ring-primary/30'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'flex h-7 w-7 items-center justify-center rounded-lg transition-colors',
                      active ? 'bg-primary text-primary-foreground shadow-glow-blue' : 'bg-secondary text-muted-foreground',
                    )}
                  >
                    <item.icon className="h-3.5 w-3.5" />
                  </span>
                  <span className="flex-1">{item.label}</span>
                  <span className={cn('h-1.5 w-1.5 rounded-full', active ? 'bg-primary' : 'bg-border')} />
                </Link>
              );
            })}
          </nav>

          {/* Pipeline teaser card */}
          <div className="p-4 border-t border-border">
            <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-ai/5 p-4">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-opportunity/15 text-opportunity">
                  <CompassIcon className="h-4 w-4" />
                </span>
                <p className="wl-eyebrow">Web Intelligence</p>
              </div>
              <p className="mt-3 text-sm font-semibold text-foreground">Start with a Google Maps URL</p>
              <p className="mt-1 text-xs leading-5 text-muted-foreground">Structured extraction · verified data · AI enrichment</p>
              <Link
                to="/leads/new"
                onClick={closeMobileSidebar}
                className="mt-4 flex items-center justify-center gap-2 rounded-full bg-gradient-to-r from-primary to-ai px-3 py-2 text-xs font-semibold text-white shadow-glow-blue transition-all hover:shadow-glow-violet"
              >
                <Plus className="h-3.5 w-3.5" />
                New analysis
              </Link>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}