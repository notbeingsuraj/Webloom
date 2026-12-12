import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, ArrowUpRight, BarChart3, Building2, MapPin, RefreshCw, ShieldAlert, Sparkles, TrendingUp } from 'lucide-react';
import api from '../services/api';
import Button from '../components/ui/Button';
import usePageMetadata from '../hooks/usePageMetadata';

type Overview = {
  totals: { businesses: number; categories: number; locations: number; opportunities: number };
  quality: { averageRating: number | null; totalObservedReviews: number; businessesWithRating: number };
  topCategories: Array<{ name: string; businesses: number }>;
  topLocations: Array<{ name: string; businesses: number }>;
  recentBusinesses: Array<{ id: string; name: string; category: string; location: string; rating: number | null; reviewCount: number | null }>;
  dataNotice: string;
};

export default function MarketIntelligence() {
  usePageMetadata({ title: 'Webloom | Market Intelligence', description: 'Local business intelligence and evidence-based market signals.', noindex: true });
  const queryClient = useQueryClient();
  const overview = useQuery({ queryKey: ['intelligence-overview'], queryFn: () => api.get('/intelligence/overview') as Promise<Overview> });
  const markets = useQuery({ queryKey: ['intelligence-markets'], queryFn: () => api.get('/intelligence/markets') as Promise<any> });
  const trends = useQuery({ queryKey: ['intelligence-trends'], queryFn: () => api.get('/intelligence/trends') as Promise<any> });
  const opportunities = useQuery({ queryKey: ['intelligence-opportunities'], queryFn: () => api.get('/intelligence/opportunities') as Promise<any[]> });
  const sentiment = useQuery({ queryKey: ['intelligence-sentiment'], queryFn: () => api.get('/intelligence/sentiment') as Promise<any> });
  const competitors = useQuery({ queryKey: ['intelligence-competitors'], queryFn: () => api.get('/intelligence/competitors') as Promise<any> });
  const snapshot = useMutation({
    mutationFn: () => api.post('/intelligence/markets/snapshot'),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['intelligence-trends'] })
  });
  const data = overview.data;
  const trendData = trends.data;
  const marketData = markets.data;

  const cards = [
    { label: 'Businesses researched', value: data?.totals.businesses ?? 0, icon: Building2 },
    { label: 'Categories observed', value: data?.totals.categories ?? 0, icon: BarChart3 },
    { label: 'Locations covered', value: data?.totals.locations ?? 0, icon: MapPin },
    { label: 'Identified opportunities', value: data?.totals.opportunities ?? 0, icon: TrendingUp },
    { label: 'Reviews analysed', value: sentiment.data?.reviewsAnalysed ?? 0, icon: Sparkles },
    { label: 'Average rating', value: data?.quality.averageRating ?? '—', icon: ShieldAlert }
  ];

  return (
    <div className="space-y-6">
      <header className="wl-card flex flex-col gap-4 p-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="wl-eyebrow">Local-first business intelligence</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-foreground md:text-4xl">Market intelligence</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Analyse the businesses you have actually researched, compare saved market scans, and surface evidence-backed opportunities.</p>
        </div>
        <Button variant="secondary" size="sm" leadingIcon={<RefreshCw className="h-4 w-4" />} onClick={() => {
          queryClient.invalidateQueries({ queryKey: ['intelligence-overview'] });
          queryClient.invalidateQueries({ queryKey: ['intelligence-markets'] });
          queryClient.invalidateQueries({ queryKey: ['intelligence-trends'] });
          queryClient.invalidateQueries({ queryKey: ['intelligence-opportunities'] });
          queryClient.invalidateQueries({ queryKey: ['intelligence-sentiment'] });
          queryClient.invalidateQueries({ queryKey: ['intelligence-competitors'] });
        }}>Refresh insights</Button>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
        {cards.map(({ label, value, icon: Icon }) => (
          <div key={label} className="wl-card p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">{label}</p>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-secondary text-primary"><Icon className="h-4 w-4" /></span>
            </div>
            <p className="mt-4 font-display text-3xl font-semibold tracking-tight tabular-nums text-foreground">{overview.isLoading ? '—' : value.toLocaleString()}</p>
          </div>
        ))}
      </section>

      <section className="grid gap-6 xl:grid-cols-2">
        <div className="wl-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-border px-5 py-4">
            <div><p className="wl-eyebrow">Observed distribution</p><h2 className="mt-1 text-lg font-semibold text-foreground">Business categories</h2></div>
            <BarChart3 className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="space-y-4 p-5">
            {(marketData?.categories || []).length ? marketData.categories.slice(0, 8).map((item: any) => (
              <div key={item.name}>
                <div className="mb-1.5 flex items-center justify-between gap-3 text-sm"><span className="font-medium text-foreground">{item.name}</span><span className="tabular-nums text-muted-foreground">{item.observedBusinesses}</span></div>
                <div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, (item.observedBusinesses / Math.max(1, marketData.observedBusinessCount)) * 100)}%` }} /></div>
              </div>
            )) : <p className="py-8 text-center text-sm text-muted-foreground">Research businesses to build your first category breakdown.</p>}
          </div>
        </div>

        <div className="wl-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div><p className="wl-eyebrow">Historical comparison</p><h2 className="mt-1 text-lg font-semibold text-foreground">Trends & signals</h2></div>
            <Button size="sm" variant="secondary" disabled={snapshot.isPending} onClick={() => snapshot.mutate()} leadingIcon={<Activity className="h-4 w-4" />}>{snapshot.isPending ? 'Saving…' : 'Capture market snapshot'}</Button>
          </div>
          <div className="space-y-3 p-5">
            {trendData?.status === 'INSUFFICIENT_HISTORICAL_DATA' ? (
              <div className="rounded-xl border border-border bg-secondary/60 p-4">
                <p className="font-medium text-foreground">Not enough historical data yet</p>
                <p className="mt-1 text-sm text-muted-foreground">Capture at least two market snapshots at different times before Webloom reports changes. One scan is a baseline, not a trend.</p>
              </div>
            ) : (trendData?.signals || []).length ? trendData.signals.map((signal: any, index: number) => (
              <div key={`${signal.category}-${index}`} className="flex items-start gap-3 rounded-xl border border-border p-3">
                <span className="mt-0.5 rounded-lg bg-secondary p-2"><TrendingUp className="h-4 w-4 text-primary" /></span>
                <div className="min-w-0 flex-1"><p className="text-sm font-semibold text-foreground">{signal.category}</p><p className="mt-1 text-xs text-muted-foreground">{signal.type.replaceAll('_', ' ')} · {signal.changePercent == null ? 'newly observed' : `${signal.changePercent > 0 ? '+' : ''}${signal.changePercent}%`}</p></div>
              </div>
            )) : <p className="py-8 text-center text-sm text-muted-foreground">No material category changes detected in saved snapshots.</p>}
            {trendData?.note && <p className="text-xs leading-5 text-muted-foreground">{trendData.note}</p>}
          </div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[1.2fr_0.8fr]">
        <div className="wl-card overflow-hidden">
          <div className="border-b border-border px-5 py-4"><p className="wl-eyebrow">Business audit signals</p><h2 className="mt-1 text-lg font-semibold text-foreground">Portfolio opportunity signals</h2></div>
          <div className="divide-y divide-border">
            {(opportunities.data || []).slice(0, 8).map((item: any) => (
              <div key={item.id} className="flex items-center justify-between gap-4 px-5 py-4">
                <div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{item.businessName}</p><p className="mt-1 truncate text-xs text-muted-foreground">{item.category || 'Uncategorized'} · {item.location?.city || item.location?.address || 'Location unknown'}</p><p className="mt-1 text-xs text-muted-foreground">{item.evidence?.[0] || item.disclaimer}</p></div>
                <div className="shrink-0 text-right"><p className="font-display text-xl font-semibold tabular-nums text-foreground">{item.score}</p><p className="text-[10px] uppercase tracking-wider text-muted-foreground">{item.priority}</p></div>
              </div>
            ))}
            {!opportunities.isLoading && !(opportunities.data || []).length && <p className="p-8 text-center text-sm text-muted-foreground">Add businesses to your portfolio to build an evidence-backed comparison.</p>}
          </div>
        </div>
        <div className="wl-card p-5">
          <p className="wl-eyebrow">Data quality</p>
          <h2 className="mt-1 text-lg font-semibold text-foreground">What these numbers mean</h2>
          <div className="mt-4 space-y-3">
            <div className="flex items-start gap-3"><Sparkles className="mt-0.5 h-4 w-4 text-primary" /><p className="text-sm leading-6 text-muted-foreground">Average observed rating: <strong className="text-foreground">{data?.quality.averageRating ?? 'Not available'}</strong>. Based only on saved businesses with ratings.</p></div>
            <div className="flex items-start gap-3"><ShieldAlert className="mt-0.5 h-4 w-4 text-primary" /><p className="text-sm leading-6 text-muted-foreground">Review volume observed: <strong className="text-foreground">{(data?.quality.totalObservedReviews ?? 0).toLocaleString()}</strong>. This is not total market demand.</p></div>
            <div className="flex items-start gap-3"><ArrowUpRight className="mt-0.5 h-4 w-4 text-primary" /><p className="text-sm leading-6 text-muted-foreground">{data?.dataNotice || 'Metrics are calculated from your local research records.'}</p></div>
            <div className="border-t border-border pt-3"><p className="text-sm font-medium text-foreground">Review sentiment from saved ratings</p><p className="mt-1 text-xs text-muted-foreground">Positive: {sentiment.data?.distribution?.positive ?? 0} · Neutral: {sentiment.data?.distribution?.neutral ?? 0} · Negative: {sentiment.data?.distribution?.negative ?? 0}</p><p className="mt-1 text-xs text-muted-foreground">{sentiment.data?.methodology || 'No rated reviews are available yet.'}</p></div>
            <div className="border-t border-border pt-3"><p className="text-sm font-medium text-foreground">Saved workspace benchmark</p><p className="mt-1 text-xs text-muted-foreground">{competitors.data?.peerCount ?? 0} other saved businesses · average rating {competitors.data?.peerAverageRating ?? 'not available'}</p><p className="mt-1 text-xs text-muted-foreground">Peer groups are category/location matches from your workspace, not verified competitor relationships.</p></div>
          </div>
        </div>
      </section>
    </div>
  );
}
