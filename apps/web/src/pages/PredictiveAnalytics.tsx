import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Clock3, TrendingUp } from 'lucide-react';
import api from '../services/api';
import leadService from '../services/leadService';
import Button from '../components/ui/Button';
import usePageMetadata from '../hooks/usePageMetadata';

export default function PredictiveAnalytics() {
  usePageMetadata({ title: 'Webloom | Growth & Risk Forecasts', description: 'Directional forecasts from timestamped business history and transparent statistical models.', noindex: true });
  const queryClient = useQueryClient();
  const [businessId, setBusinessId] = useState('');
  const [horizonDays, setHorizonDays] = useState(30);
  const leads = useQuery({ queryKey: ['prediction-businesses'], queryFn: () => leadService.getLeads({ page: 1, limit: 100 }) });
  const predictions = useQuery({ queryKey: ['saved-predictions'], queryFn: () => api.get('/intelligence/predictions') as Promise<any[]> });
  const trajectory = useQuery({ queryKey: ['business-trajectory', businessId], queryFn: () => api.get(`/intelligence/predictions/${businessId}/trajectory`) as Promise<any>, enabled: !!businessId });
  const generate = useMutation({
    mutationFn: () => api.post(`/intelligence/predictions/${businessId}/review-growth`, { horizonDays }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['saved-predictions'] })
  });

  const businesses = leads.data?.data || [];
  useEffect(() => {
    if (!businessId && businesses.length) setBusinessId(businesses[0]._id);
  }, [businessId, businesses]);

  const latest = generate.data as any;
  const forecast = latest?.forecast;
  const trajectoryData = trajectory.data as any;

  return <div className="space-y-6">
    <header className="wl-card p-6">
      <p className="wl-eyebrow">Deterministic statistical models</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-[-0.06em] text-foreground">Growth & risk forecasts</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">Forecast public review-count direction from timestamped business snapshots. This is a reputation momentum proxy, not a revenue forecast. Webloom requires at least three observations and does not invent confidence intervals when the history is too small.</p>
    </header>

    <section className="wl-card p-5">
      <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_auto_auto] md:items-end">
        <label className="block"><span className="mb-2 block text-xs font-medium uppercase tracking-wider text-muted-foreground">Business</span>
          <select value={businessId} onChange={(event) => setBusinessId(event.target.value)} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground" disabled={!businesses.length}>
            {businesses.map((business: any) => <option key={business._id} value={business._id}>{business.businessName || business.leadName || business._id}</option>)}
          </select>
        </label>
        <div><span className="mb-2 block text-xs font-medium uppercase tracking-wider text-muted-foreground">Forecast horizon</span><div className="flex gap-1 rounded-xl border border-border p-1">{[30, 60, 90].map((days) => <button key={days} onClick={() => setHorizonDays(days)} className={`rounded-lg px-3 py-2 text-xs font-medium transition-colors ${horizonDays === days ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary'}`}>{days} days</button>)}</div></div>
        <Button disabled={!businessId || generate.isPending} onClick={() => generate.mutate()} leadingIcon={<TrendingUp className="h-4 w-4" />}>{generate.isPending ? 'Calculating…' : 'Generate forecast'}</Button>
      </div>
      {!businesses.length && <p className="mt-4 text-sm text-muted-foreground">No saved businesses yet. Research a business first to create a history record.</p>}
    </section>

    {businessId && <section className="wl-card p-5">
      <div className="flex items-center justify-between gap-3"><div><p className="wl-eyebrow">Historical trajectory</p><h2 className="mt-1 text-lg font-semibold">Reputation momentum</h2></div><span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">{trajectoryData?.direction?.replaceAll('_', ' ') || trajectoryData?.status || 'Loading'}</span></div>
      {trajectory.isLoading ? <p className="mt-4 text-sm text-muted-foreground">Reading timestamped business observations…</p> : trajectoryData?.status === 'OK' ? <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">Latest observed reviews</p><p className="mt-2 text-2xl font-semibold tabular-nums">{trajectoryData.latestObservedReviewCount}</p></div>
        <div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">Directional 30-day review estimate</p><p className="mt-2 text-2xl font-semibold tabular-nums">{trajectoryData.projectedReviewCount30Days}</p></div>
        <div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">Observed rating change</p><p className="mt-2 text-2xl font-semibold tabular-nums">{trajectoryData.ratingChange === null ? '—' : (trajectoryData.ratingChange > 0 ? '+' : '') + trajectoryData.ratingChange}</p></div>
      </div> : <div className="mt-4 rounded-xl border border-border bg-secondary/40 p-4"><p className="text-sm font-medium">More history required</p><p className="mt-1 text-sm text-muted-foreground">{trajectoryData?.note || 'At least three observations captured at different times are required.'}</p></div>}
      {trajectoryData?.limitations?.map((item: string) => <p key={item} className="mt-2 text-xs text-muted-foreground">• {item}</p>)}
    </section>}

    {latest && <section className="wl-card p-5">
      <div className="flex items-center justify-between gap-3"><div><p className="wl-eyebrow">Latest calculation</p><h2 className="mt-1 text-lg font-semibold text-foreground">{latest.predictionType?.replaceAll('_', ' ') || 'Review growth forecast'}</h2></div><span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">{forecast?.status || latest.status}</span></div>
      {forecast?.status === 'OK' ? <div className="mt-5 grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">Latest observed reviews</p><p className="mt-2 font-display text-2xl font-semibold tabular-nums text-foreground">{forecast.latestObservedReviewCount}</p></div>
        <div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">Forecast reviews</p><p className="mt-2 font-display text-2xl font-semibold tabular-nums text-foreground">{forecast.forecastReviewCount}</p></div>
        <div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">Historical observations</p><p className="mt-2 font-display text-2xl font-semibold tabular-nums text-foreground">{forecast.historicalObservations}</p></div>
      </div> : <div className="mt-4 flex gap-3 rounded-xl border border-border bg-secondary/40 p-4"><AlertTriangle className="mt-0.5 h-4 w-4 text-muted-foreground" /><div><p className="text-sm font-medium text-foreground">Insufficient historical data</p><p className="mt-1 text-sm text-muted-foreground">At least three saved review-count observations are required. Re-research this business over time to build a usable history.</p></div></div>}
      {forecast?.limitations?.length > 0 && <ul className="mt-4 space-y-1 text-xs leading-5 text-muted-foreground">{forecast.limitations.map((item: string) => <li key={item}>• {item}</li>)}</ul>}
    </section>}

    <section className="wl-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-border px-5 py-4"><div><p className="wl-eyebrow">Persisted locally</p><h2 className="mt-1 text-lg font-semibold text-foreground">Prediction history</h2></div><Clock3 className="h-5 w-5 text-muted-foreground" /></div>
      {(predictions.data || []).length ? <div className="divide-y divide-border">{predictions.data.map((item: any) => <div key={item.predictionId} className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"><div><p className="text-sm font-semibold text-foreground">{item.predictionType?.replaceAll('_', ' ') || 'Prediction'}</p><p className="mt-1 text-xs text-muted-foreground">{new Date(item.generatedAt).toLocaleString()} · {item.entityId}</p></div><div className="text-right"><p className="text-sm font-semibold tabular-nums text-foreground">{item.forecast?.forecastReviewCount ?? '—'}</p><p className="text-xs text-muted-foreground">{item.forecast?.status || item.status}</p></div></div>)}</div> : <p className="p-8 text-center text-sm text-muted-foreground">No forecasts saved. Generate one after collecting enough historical snapshots.</p>}
    </section>
    {generate.isError && <p className="text-sm text-destructive">Forecast generation failed. Check the API and local history files.</p>}
  </div>;
}
