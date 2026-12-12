import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, BarChart3, CheckCircle2, FileText, ShieldAlert, TrendingUp } from 'lucide-react';
import api from '../services/api';
import usePageMetadata from '../hooks/usePageMetadata';

type Audit = {
  auditId: string; businessId: string; businessName: string; category: string | null;
  generatedAt: string;
  overall: { healthScore: number | null; growthPotentialScore: number; declineRiskScore: number; profileCompleteness: number; confidence: string };
  dimensions: Array<{ name: string; score: number | null; status: string; evidence: string[]; limitations: string[] }>;
  brandIntelligence: { status: string; classification: string; positioning: string | null; differentiation: string | null; marketPosition: string | null; pricePosition: string | null; primaryAudience: string | null; audienceConfidence: number | null; painPoints: Array<{ pain: string; severity: string; source: string }>; purchaseTriggers: Array<{ trigger: string; type: string; strength: string }>; strategicRecommendations: Array<{ recommendation: string; category: string; impact: string; effort: string }>; limitations: string[] };
  customerIntelligence: { segments: Array<{ name: string; rationale: string; classification: string; confidence: string; signals: string[]; limitations: string[] }>; sentiment: { positive: number | null; neutral: number | null; negative: number | null; sampleSize: number }; themes: string[] };
  growthIntelligence: { scoreFactors: Array<{ name: string; score: number; maximum: number; evidence: string[] }>; scoringMethod: string; opportunities: Array<{ title: string; rationale: string; impact: string; effort: string; horizon: string; confidence: string; evidence: string[] }>; note: string };
  riskIntelligence: { score: number; status: string; signals: Array<{ severity: string; title: string; evidence: string[] }> };
  competitorIntelligence: { status: string; note: string };
  financialIntelligence: { status: string; note: string };
  evidence: { rating: number | null; reviewCount: number | null; website: string | null; facts: string[] };
  limitations: string[];
};

const scoreColor = (value: number | null) => value === null ? 'text-muted-foreground' : value >= 70 ? 'text-emerald-500' : value >= 45 ? 'text-amber-500' : 'text-rose-500';
function Metric({ label, value, suffix = '/100', detail }: { label: string; value: number | null; suffix?: string; detail: string }) {
  return <div className="wl-card p-5"><p className="text-sm text-muted-foreground">{label}</p><p className={`mt-3 font-display text-3xl font-semibold tabular-nums ${scoreColor(value)}`}>{value === null ? 'Not scored' : `${value}${suffix}`}</p><p className="mt-2 text-xs leading-5 text-muted-foreground">{detail}</p></div>;
}

export default function BusinessAudit() {
  const { id = '' } = useParams();
  const queryClient = useQueryClient();
  const [monthlyTransactions, setMonthlyTransactions] = useState('100');
  const [averageTransactionValue, setAverageTransactionValue] = useState('500');
  const [grossMarginPercent, setGrossMarginPercent] = useState('40');
  const [monthlyOperatingCosts, setMonthlyOperatingCosts] = useState('12000');
  const [currency, setCurrency] = useState('INR');
  usePageMetadata({ title: 'Webloom | Business Audit', description: 'Evidence-led business health, growth, customer and risk intelligence.', noindex: true });
  const auditQuery = useQuery({ queryKey: ['business-audit', id], queryFn: () => api.get(`/intelligence/audits/${id}`) as Promise<Audit>, enabled: !!id });
  const peersQuery = useQuery({ queryKey: ['business-peers', id], queryFn: () => api.get(`/intelligence/competitors?businessId=${id}`) as Promise<any>, enabled: !!id });
  const trajectoryQuery = useQuery({ queryKey: ['business-trajectory', id], queryFn: () => api.get(`/intelligence/predictions/${id}/trajectory`) as Promise<any>, enabled: !!id });
  const saveAudit = useMutation({ mutationFn: () => api.post(`/intelligence/audits/${id}/generate`), onSuccess: () => queryClient.invalidateQueries({ queryKey: ['business-audit', id] }) });
  const financial = useMutation({ mutationFn: () => api.post(`/intelligence/audits/${id}/financial-scenario`, { monthlyTransactions: Number(monthlyTransactions), averageTransactionValue: Number(averageTransactionValue), grossMarginPercent: Number(grossMarginPercent), monthlyOperatingCosts: Number(monthlyOperatingCosts), currency }) });
  const audit = auditQuery.data as Audit | undefined;
  const scenario = financial.data as any;

  if (auditQuery.isLoading) return <div className="wl-card p-8 text-sm text-muted-foreground">Building business audit from saved evidence…</div>;
  if (auditQuery.isError || !audit) return <div className="wl-card p-8"><p className="font-semibold">Business audit unavailable</p><p className="mt-2 text-sm text-muted-foreground">The business may not exist in the local workspace. Check the API and saved business records.</p><Link to="/leads" className="mt-4 inline-flex text-sm text-primary">Return to portfolio</Link></div>;

  return <div className="space-y-6">
    <header className="wl-card p-6 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link to="/leads" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Business portfolio</Link>
        <div className="flex gap-2"><button onClick={() => saveAudit.mutate()} disabled={saveAudit.isPending} className="rounded-full border border-border px-4 py-2 text-xs font-semibold hover:bg-secondary disabled:opacity-50">{saveAudit.isPending ? 'Saving…' : 'Save audit snapshot'}</button><Link to="/reports" className="inline-flex items-center gap-2 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"><FileText className="h-3.5 w-3.5" />Reports</Link></div>
      </div>
      <p className="wl-eyebrow mt-6">Business intelligence report</p>
      <h1 className="mt-2 font-display text-3xl font-semibold tracking-[-0.05em] text-foreground md:text-4xl">{audit.businessName}</h1>
      <p className="mt-2 text-sm text-muted-foreground">{[audit.category, audit.evidence?.website].filter(Boolean).join(' · ') || 'Business profile'} · Generated {new Date(audit.generatedAt).toLocaleString()}</p>
      <div className="mt-4 flex flex-wrap gap-2"><span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">Confidence: {audit.overall.confidence}</span><span className="rounded-full border border-border px-3 py-1 text-xs text-muted-foreground">Profile completeness: {audit.overall.profileCompleteness}%</span></div>
    </header>

    <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Metric label="Business health" value={audit.overall.healthScore} detail="Average of available digital, reputation, profile and customer evidence dimensions." />
      <Metric label="Growth potential" value={audit.overall.growthPotentialScore} detail="Opportunity-priority indicator, not a guaranteed growth or revenue forecast." />
      <Metric label="Decline risk" value={audit.overall.declineRiskScore} detail="Observed warning signals. A low score does not prove future stability." />
      <Metric label="Profile completeness" value={audit.overall.profileCompleteness} suffix="%" detail="Coverage of key business identity, contact and reputation fields." />
    </section>

    <section className="grid gap-6 xl:grid-cols-[1.1fr_0.9fr]">
      <div className="wl-card overflow-hidden">
        <div className="border-b border-border px-5 py-4"><p className="wl-eyebrow">Diagnostic scorecard</p><h2 className="mt-1 text-lg font-semibold">Business health dimensions</h2></div>
        <div className="divide-y divide-border">{audit.dimensions.map((item) => <div key={item.name} className="p-5"><div className="flex items-center justify-between gap-3"><p className="text-sm font-semibold">{item.name}</p><span className={`text-sm font-semibold tabular-nums ${scoreColor(item.score)}`}>{item.score === null ? 'Not assessed' : `${item.score}/100`}</span></div><div className="mt-2 h-1.5 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: `${item.score ?? 0}%` }} /></div><p className="mt-2 text-xs text-muted-foreground">{item.evidence.join(' ') || item.limitations.join(' ')}</p></div>)}</div>
      </div>
      <div className="wl-card overflow-hidden">
        <div className="border-b border-border px-5 py-4"><p className="wl-eyebrow">Risk intelligence</p><h2 className="mt-1 text-lg font-semibold">Warning signals</h2></div>
        <div className="space-y-3 p-5">{audit.riskIntelligence.signals.length ? audit.riskIntelligence.signals.map((risk, index) => <div key={index} className="flex gap-3 rounded-xl border border-border p-3"><AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${risk.severity === 'high' ? 'text-rose-500' : 'text-amber-500'}`} /><div><div className="flex flex-wrap items-center gap-2"><p className="text-sm font-semibold">{risk.title}</p><span className="rounded-full bg-secondary px-2 py-0.5 text-[10px] uppercase text-muted-foreground">{risk.severity}</span></div><p className="mt-1 text-xs leading-5 text-muted-foreground">{risk.evidence.join(' ')}</p></div></div>) : <p className="text-sm text-muted-foreground">No risk signals are currently recorded. Missing evidence is not proof of low risk.</p>}</div>
      </div>
    </section>

    <section className="wl-card overflow-hidden">
      <div className="border-b border-border px-5 py-4"><p className="wl-eyebrow">Growth intelligence</p><h2 className="mt-1 text-lg font-semibold">Growth opportunities</h2></div>
      <div className="space-y-3 border-b border-border p-5"><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Growth score components</p><div className="grid gap-3 sm:grid-cols-2">{audit.growthIntelligence.scoreFactors?.map((factor) => <div key={factor.name} className="rounded-lg bg-secondary/50 p-3"><div className="flex items-center justify-between gap-2"><p className="text-xs font-medium">{factor.name}</p><p className="text-xs font-semibold tabular-nums">{factor.score}/{factor.maximum}</p></div><p className="mt-1 text-[11px] leading-5 text-muted-foreground">{factor.evidence.join(' ')}</p></div>)}</div><p className="text-xs leading-5 text-muted-foreground">{audit.growthIntelligence.scoringMethod}</p></div>
      <div className="grid gap-3 p-5 md:grid-cols-2">{audit.growthIntelligence.opportunities.map((item, index) => <article key={index} className="rounded-xl border border-border p-4"><div className="flex items-center gap-2"><TrendingUp className="h-4 w-4 text-emerald-500" /><span className="text-[10px] uppercase tracking-wider text-muted-foreground">{item.horizon} · {item.confidence} confidence</span></div><h3 className="mt-3 text-sm font-semibold">{item.title}</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">{item.rationale}</p><p className="mt-3 text-xs text-muted-foreground">Impact: {item.impact.replaceAll('_', ' ')} · Effort: {item.effort}</p><p className="mt-2 text-xs text-muted-foreground">Evidence: {item.evidence.join(' ')}</p></article>)}</div>
    </section>

    <section className="grid gap-6 xl:grid-cols-2">
      <div className="wl-card overflow-hidden"><div className="border-b border-border px-5 py-4"><p className="wl-eyebrow">Customer intelligence</p><h2 className="mt-1 text-lg font-semibold">Likely customer segments</h2></div><div className="grid grid-cols-3 gap-2 p-5 pb-0">{[{label:'Positive',value:audit.customerIntelligence.sentiment.positive},{label:'Neutral',value:audit.customerIntelligence.sentiment.neutral},{label:'Negative',value:audit.customerIntelligence.sentiment.negative}].map((item) => <div key={item.label} className="rounded-lg bg-secondary/60 p-3"><p className="text-[10px] text-muted-foreground">{item.label}</p><p className="mt-1 text-lg font-semibold tabular-nums">{item.value ?? '—'}</p></div>)}</div><div className="space-y-3 p-5">{audit.customerIntelligence.segments.map((segment, index) => <div key={segment.name + index} className="rounded-xl border border-border p-4"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-semibold">{segment.name}</p><span className="text-[10px] uppercase text-muted-foreground">{segment.confidence} confidence · inferred</span></div><p className="mt-2 text-sm text-muted-foreground">{segment.rationale}</p>{segment.signals.length > 0 && <p className="mt-2 text-xs text-muted-foreground">Signals: {segment.signals.join(', ')}</p>}</div>)}</div><p className="px-5 pb-5 text-xs text-muted-foreground">Segments are hypotheses from public review themes and service data, not verified customer demographics. Sentiment sample: {audit.customerIntelligence.sentiment.sampleSize} saved reviews.</p></div>
      <div className="wl-card p-5"><p className="wl-eyebrow">Market & competitive context</p><h2 className="mt-1 text-lg font-semibold">Saved peer benchmark</h2><p className="mt-2 text-sm leading-6 text-muted-foreground">{audit.competitorIntelligence.note}</p>{peersQuery.data?.peers?.length ? <div className="mt-4 space-y-2">{peersQuery.data.peers.slice(0,5).map((peer: any) => <Link key={peer.id} to={`/businesses/${peer.id}/audit`} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 hover:bg-secondary/40"><div className="min-w-0"><p className="truncate text-sm font-medium">{peer.name}</p><p className="text-xs text-muted-foreground">{peer.category} · {peer.location}</p></div><div className="shrink-0 text-right"><p className="text-sm font-semibold">{peer.rating ?? '—'} / 5</p><p className="text-xs text-muted-foreground">{peer.reviewCount ?? '—'} reviews</p></div></Link>)}</div> : <p className="mt-3 text-xs text-muted-foreground">No category-and-location peers have been saved yet.</p>}<div className="mt-5 border-t border-border pt-4"><p className="text-sm font-semibold">Evidence captured</p><div className="mt-3 grid grid-cols-2 gap-3"><div className="rounded-xl bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">Public rating</p><p className="mt-1 text-xl font-semibold">{audit.evidence.rating ?? '—'}<span className="text-xs text-muted-foreground">/5</span></p></div><div className="rounded-xl bg-secondary/60 p-3"><p className="text-xs text-muted-foreground">Reviews observed</p><p className="mt-1 text-xl font-semibold">{audit.evidence.reviewCount ?? '—'}</p></div></div><p className="mt-3 text-xs text-muted-foreground">{audit.evidence.facts.length} saved evidence facts. Source trace retained in the business record.</p></div></div>
    </section>

    <section className="wl-card p-5">
      <p className="wl-eyebrow">Brand intelligence</p><h2 className="mt-1 text-lg font-semibold">Positioning & strategic interpretation</h2>
      {audit.brandIntelligence.status === 'AVAILABLE' ? <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Positioning statement</p><p className="mt-2 text-sm leading-6">{audit.brandIntelligence.positioning}</p><p className="mt-3 text-xs text-muted-foreground">Market position: {audit.brandIntelligence.marketPosition || 'Not specified'} · Price position: {audit.brandIntelligence.pricePosition || 'Not specified'}</p></div>
        <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Differentiation hypothesis</p><p className="mt-2 text-sm leading-6 text-muted-foreground">{audit.brandIntelligence.differentiation || 'Not available'}</p><p className="mt-3 text-xs text-muted-foreground">Primary audience: {audit.brandIntelligence.primaryAudience || 'Not identified'} · AI confidence: {audit.brandIntelligence.audienceConfidence ?? '—'}</p></div>
        <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Customer pain points</p>{audit.brandIntelligence.painPoints.length ? <ul className="mt-2 space-y-2">{audit.brandIntelligence.painPoints.slice(0,5).map((item,index) => <li key={index} className="text-sm text-muted-foreground">{item.pain} <span className="text-[10px] uppercase">· {item.source}</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No pain points returned.</p>}</div>
        <div><p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Strategic recommendations</p>{audit.brandIntelligence.strategicRecommendations.length ? <ul className="mt-2 space-y-2">{audit.brandIntelligence.strategicRecommendations.slice(0,5).map((item,index) => <li key={index} className="text-sm text-muted-foreground"><span className="font-medium text-foreground">{item.recommendation}</span><span className="block text-xs">{item.category} · {item.impact} impact · {item.effort} effort</span></li>)}</ul> : <p className="mt-2 text-sm text-muted-foreground">No recommendations returned.</p>}</div>
      </div> : <p className="mt-3 text-sm text-muted-foreground">Brand DNA is not available yet. Complete or retry the brand analysis to populate positioning, audience hypotheses and strategic recommendations.</p>}
      <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">AI-generated strategic interpretation. Validate positioning and customer assumptions with first-party research before making commercial decisions.</p>
    </section>

    <section className="wl-card p-5">
      <p className="wl-eyebrow">Historical signals</p><h2 className="mt-1 text-lg font-semibold">Reputation trajectory</h2>
      {trajectoryQuery.data?.status === 'OK' ? <div className="mt-4 grid gap-3 sm:grid-cols-3"><div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">Direction</p><p className="mt-2 text-sm font-semibold">{trajectoryQuery.data.direction.replaceAll('_', ' ')}</p></div><div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">30-day review estimate</p><p className="mt-2 text-xl font-semibold tabular-nums">{trajectoryQuery.data.projectedReviewCount30Days}</p></div><div className="rounded-xl bg-secondary/60 p-4"><p className="text-xs text-muted-foreground">Historical observations</p><p className="mt-2 text-xl font-semibold tabular-nums">{trajectoryQuery.data.observations}</p></div></div> : <p className="mt-3 text-sm text-muted-foreground">{trajectoryQuery.data?.note || 'Insufficient history. Collect at least three observations at different times before Webloom reports a trajectory.'}</p>}
      <p className="mt-3 text-xs text-muted-foreground">Review velocity is a reputation momentum proxy, not customer acquisition or revenue growth.</p>
    </section>

    <section className="wl-card p-5 md:p-6">
      <div className="flex items-center gap-2"><BarChart3 className="h-4 w-4 text-primary" /><p className="wl-eyebrow">Financial scenario modelling</p></div>
      <h2 className="mt-2 text-lg font-semibold">Model business economics using your inputs</h2>
      <p className="mt-1 text-sm text-muted-foreground">No public-listing revenue guesses. Supply actual or estimated inputs and compare transparent scenarios.</p>
      <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {[{label:'Monthly transactions',value:monthlyTransactions,set:setMonthlyTransactions},{label:'Average transaction value',value:averageTransactionValue,set:setAverageTransactionValue},{label:'Gross margin (%)',value:grossMarginPercent,set:setGrossMarginPercent},{label:'Monthly operating costs',value:monthlyOperatingCosts,set:setMonthlyOperatingCosts}].map((field) => <label key={field.label} className="block"><span className="mb-1.5 block text-xs text-muted-foreground">{field.label}</span><input type="number" min="0" value={field.value} onChange={(event) => field.set(event.target.value)} className="wl-input w-full" /></label>)}
        <label className="block"><span className="mb-1.5 block text-xs text-muted-foreground">Currency</span><select value={currency} onChange={(event) => setCurrency(event.target.value)} className="wl-input w-full"><option value="INR">INR</option><option value="USD">USD</option><option value="GBP">GBP</option><option value="EUR">EUR</option></select></label>
      </div>
      <button onClick={() => financial.mutate()} disabled={financial.isPending} className="mt-4 rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50">{financial.isPending ? 'Calculating…' : 'Calculate scenarios'}</button>
      {financial.isError && <p className="mt-3 text-sm text-rose-500">Scenario calculation failed. Check that all inputs are valid non-negative numbers.</p>}
      {scenario?.scenarios && <div className="mt-5 grid gap-3 md:grid-cols-3">{scenario.scenarios.map((item: any) => <div key={item.name} className="rounded-xl border border-border p-4"><p className="text-sm font-semibold">{item.name}</p><p className="mt-3 text-xs text-muted-foreground">Monthly revenue</p><p className="text-xl font-semibold tabular-nums">{currency} {item.monthlyRevenue.toLocaleString()}</p><p className="mt-2 text-xs text-muted-foreground">Operating surplus</p><p className="text-lg font-semibold tabular-nums">{currency} {item.estimatedOperatingSurplus.toLocaleString()}</p></div>)}</div>}
      <p className="mt-4 text-xs text-muted-foreground">Illustrative sensitivity analysis only. Assumptions are held constant unless explicitly changed; this is not audited financial data or a market forecast.</p>
    </section>

    <section className="wl-card p-5"><div className="flex items-center gap-2"><ShieldAlert className="h-4 w-4 text-primary" /><h2 className="text-sm font-semibold">Methodology & limitations</h2></div><ul className="mt-3 space-y-2">{audit.limitations.map((item) => <li key={item} className="flex gap-2 text-xs leading-5 text-muted-foreground"><CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />{item}</li>)}</ul></section>
  </div>;
}
