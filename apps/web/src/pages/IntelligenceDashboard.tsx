import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Activity, ArrowUpRight, Building2, Plus, ShieldAlert, TrendingUp } from 'lucide-react';
import api from '../services/api';
import usePageMetadata from '../hooks/usePageMetadata';

type Portfolio = {
  generatedAt: string;
  totals: { businesses: number; highRisk: number; highGrowthPotential: number };
  averages: { health: number | null; growthPotential: number | null; declineRisk: number | null };
  audits: Array<{
    businessId: string; businessName: string; category: string | null;
    overall: { healthScore: number | null; growthPotentialScore: number; declineRiskScore: number; confidence: string };
    growthIntelligence: { opportunities: Array<{ title: string }> };
    riskIntelligence: { signals: Array<{ severity: string; title: string }> };
  }>;
};

function Score({ value, label }: { value: number | null; label: string }) {
  return <div className="wl-card p-5"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-3 font-display text-3xl font-semibold tabular-nums text-foreground">{value === null ? '—' : value}<span className="text-sm text-muted-foreground">/100</span></p></div>;
}

export default function IntelligenceDashboard() {
  usePageMetadata({ title: 'Webloom | Business Intelligence Overview', description: 'Evidence-led business audits, growth opportunities, customer signals and risk intelligence.', noindex: true });
  const portfolio = useQuery({ queryKey: ['business-audit-portfolio'], queryFn: () => api.get('/intelligence/audits') as Promise<Portfolio> });
  const data = portfolio.data;
  return <div className="space-y-6">
    <header className="wl-card relative overflow-hidden p-6 md:p-8">
      <div className="relative flex flex-col gap-5 md:flex-row md:items-end md:justify-between">
        <div><p className="wl-eyebrow">Business intelligence platform</p><h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.06em] text-foreground md:text-4xl">Intelligence overview</h1><p className="mt-3 max-w-2xl text-sm leading-6 text-muted-foreground">Understand business health, customer signals, growth opportunities and risk exposure. Every assessment is tied to saved evidence and explicit limitations.</p></div>
        <Link to="/leads/new" className="inline-flex shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground"><Plus className="h-4 w-4" />Run a business audit</Link>
      </div>
    </header>

    {portfolio.isError && <div className="rounded-xl border border-rose-500/30 bg-rose-500/5 p-4 text-sm text-muted-foreground">The audit portfolio could not be loaded. Check that the local Webloom API is running.</div>}
    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <div className="wl-card p-5"><p className="text-sm text-muted-foreground">Businesses audited</p><p className="mt-3 font-display text-3xl font-semibold tabular-nums">{portfolio.isLoading ? '—' : data?.totals.businesses ?? 0}</p><p className="mt-2 text-xs text-muted-foreground">Saved business profiles</p></div>
      <div className="wl-card p-5"><p className="text-sm text-muted-foreground">High growth potential</p><p className="mt-3 font-display text-3xl font-semibold tabular-nums text-emerald-500">{portfolio.isLoading ? '—' : data?.totals.highGrowthPotential ?? 0}</p><p className="mt-2 text-xs text-muted-foreground">Opportunity-priority score ≥ 60</p></div>
      <div className="wl-card p-5"><p className="text-sm text-muted-foreground">High risk signals</p><p className="mt-3 font-display text-3xl font-semibold tabular-nums text-amber-500">{portfolio.isLoading ? '—' : data?.totals.highRisk ?? 0}</p><p className="mt-2 text-xs text-muted-foreground">Risk score ≥ 50</p></div>
      <div className="wl-card p-5"><p className="text-sm text-muted-foreground">Audit coverage</p><p className="mt-3 font-display text-3xl font-semibold tabular-nums">{portfolio.isLoading ? '—' : data?.averages.health ?? '—'}{data?.averages.health !== null && data?.averages.health !== undefined ? '/100' : ''}</p><p className="mt-2 text-xs text-muted-foreground">Average available health score</p></div>
    </section>

    <section className="grid gap-3 md:grid-cols-3">
      <Score label="Average business health" value={data?.averages.health ?? null} />
      <Score label="Average growth potential" value={data?.averages.growthPotential ?? null} />
      <Score label="Average decline risk" value={data?.averages.declineRisk ?? null} />
    </section>

    <section className="wl-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4"><div><p className="wl-eyebrow">Business portfolio</p><h2 className="mt-1 text-lg font-semibold">Latest intelligence assessments</h2></div><Link to="/leads" className="text-xs font-semibold text-primary">View all businesses <ArrowUpRight className="inline h-3.5 w-3.5" /></Link></div>
      {portfolio.isLoading ? <div className="p-8 text-sm text-muted-foreground">Loading business assessments…</div> : data?.audits?.length ? <div className="divide-y divide-border">{data.audits.slice(0, 12).map((audit) => <Link key={audit.businessId} to={`/businesses/${audit.businessId}/audit`} className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-secondary/40 sm:flex-row sm:items-center">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-primary"><Building2 className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{audit.businessName}</p><p className="mt-1 text-xs text-muted-foreground">{audit.category || 'Uncategorised'} · {audit.overall.confidence} confidence</p><p className="mt-1 truncate text-xs text-muted-foreground">{audit.growthIntelligence.opportunities[0]?.title || 'No high-confidence opportunity identified'}</p></div>
        <div className="grid grid-cols-3 gap-4 text-right sm:w-64"><div><p className="text-[10px] uppercase text-muted-foreground">Health</p><p className="mt-1 text-sm font-semibold tabular-nums">{audit.overall.healthScore ?? '—'}</p></div><div><p className="text-[10px] uppercase text-muted-foreground">Growth</p><p className="mt-1 text-sm font-semibold tabular-nums text-emerald-500">{audit.overall.growthPotentialScore}</p></div><div><p className="text-[10px] uppercase text-muted-foreground">Risk</p><p className="mt-1 text-sm font-semibold tabular-nums text-amber-500">{audit.overall.declineRiskScore}</p></div></div>
        <ArrowUpRight className="hidden h-4 w-4 text-muted-foreground sm:block" />
      </Link>)}</div> : <div className="p-10 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-secondary text-muted-foreground"><Activity className="h-5 w-5" /></span><h3 className="mt-4 text-base font-semibold">No business audits yet</h3><p className="mx-auto mt-2 max-w-md text-sm leading-6 text-muted-foreground">Add a business using its Google Maps URL. Webloom will collect available evidence and build its first intelligence assessment.</p><Link to="/leads/new" className="mt-5 inline-flex items-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"><Plus className="h-4 w-4" />Start first audit</Link></div>}
    </section>

    <section className="grid gap-3 md:grid-cols-2">
      <Link to="/intelligence" className="wl-card flex items-start gap-3 p-5 hover:border-primary/40"><span className="rounded-xl bg-secondary p-2 text-primary"><TrendingUp className="h-4 w-4" /></span><div><p className="text-sm font-semibold">Market intelligence</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Review saved market scans, sentiment, category distribution and peer benchmarks.</p></div></Link>
      <Link to="/predictions" className="wl-card flex items-start gap-3 p-5 hover:border-primary/40"><span className="rounded-xl bg-secondary p-2 text-primary"><ShieldAlert className="h-4 w-4" /></span><div><p className="text-sm font-semibold">Growth & risk forecasts</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Track historical observations and generate directional forecasts when sufficient data exists.</p></div></Link>
    </section>
    <p className="text-xs leading-5 text-muted-foreground">Scores are evidence-based screening indicators, not audited financial performance, guaranteed growth forecasts, or proof of business decline.</p>
  </div>;
}
