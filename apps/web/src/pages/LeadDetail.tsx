import { useMemo, useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate, useSearchParams, Link } from 'react-router-dom';
import { Globe, Mail, MapPin, Phone, Sparkles, Trash2, Clock, Tag, ExternalLink, CheckCircle2, AlertCircle, Info } from 'lucide-react';
import StatusBadge from '../components/ui/StatusBadge';
import ScoreIndicator from '../components/ui/ScoreIndicator';
import AuditRow from '../components/ui/AuditRow';
import ReputationPanel from '../components/ReputationPanel';
import OpportunityInsights from '../components/OpportunityInsights';
import ReviewIntelligencePanel from '../components/ReviewIntelligencePanel';
import MissingIntelligence from '../components/MissingIntelligence';
import { IntentList, TriggerList, ObjectiveList, VisualDirectionPanel } from '../components/IntelligenceCards';
import usePageMetadata from '../hooks/usePageMetadata';
import { toIntentItems, toTriggerItems, toObjectiveItems, toVisualDirectionData } from '../utils/intelligenceRenderers';
import { resolveLeadScore } from '../utils/opportunityScore';
import { leadService } from '../services/leadService';

const tabs = ['Overview', 'Analysis', 'Outreach'];

/**
 * Format a single trust signal entry for display.
 *
 * trustSignals historically arrive in two shapes:
 *   - legacy strings:  "Google Maps rating present"
 *   - structured objects: { type: 'rating', value: 4.2, source: ..., verified, ... }
 * Rendering either shape raw as a React child crashes the tree — objects are
 * not valid React children. Normalize to a readable label instead.
 */
function trustSignalLabel(signal: unknown): string {
  if (signal == null) return 'Signal recorded';
  if (typeof signal === 'string') return signal;
  if (typeof signal === 'number' || typeof signal === 'boolean') return String(signal);
  if (typeof signal === 'object') {
    const s = signal as { type?: unknown; value?: unknown; source?: unknown };
    const type = typeof s.type === 'string' ? s.type : null;
    const value = s.value;
    if (type === 'rating' || type === 'review_count' || type === 'reviews_available') {
      if (value != null) return `${type.replace(/_/g, ' ')}: ${value}`;
      return type.replace(/_/g, ' ');
    }
    if (type) {
      const label = type.replace(/_/g, ' ');
      return value != null ? `${label}: ${value}` : label;
    }
    // Fall back to any readable field we can find.
    const source = typeof s.source === 'string' ? s.source : null;
    if (source) return `Source: ${source}`;
    return JSON.stringify(signal);
  }
  return String(signal);
}

export default function LeadDetail() {
  usePageMetadata({
    title: 'Webloom | Lead Workspace',
    description: 'Review a business analysis workspace.',
    noindex: true, // authenticated product surface
  });
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  // Tab state from URL query param
  const activeTab = searchParams.get('tab') || 'Overview';
  const validTabs = ['Overview', 'Analysis', 'Outreach'];
  const currentTab = validTabs.includes(activeTab) ? activeTab : 'Overview';

  const setActiveTab = (tab: string) => {
    if (validTabs.includes(tab)) {
      setSearchParams({ tab }, { replace: false });
    }
  };

  const { data: lead, isLoading, isError, error } = useQuery({
    queryKey: ['lead', id],
    queryFn: async () => {
      console.debug('[LeadDetail] fetching lead', { id, url: `/leads/${id}` });
      const lead = await leadService.getLead(id!);
      console.debug('[LeadDetail] normalized lead payload:', {
        id,
        keys: lead ? Object.keys(lead) : null,
        businessName: lead?.businessName,
        opportunityScore: lead?.opportunityScore,
        trustSignals: lead?.analysis?.metrics?.trustSignals,
        status: lead?.status,
      });
      return lead;
    },
    retry: (failureCount, error: any) => {
      // Don't retry on 404
      return error?.response?.status !== 404 && failureCount < 3;
    },
  });

  // Redirect to Dashboard on 404
  useEffect(() => {
    if (isError && error?.response?.status === 404) {
      navigate('/', { replace: true });
    }
  }, [isError, error, navigate]);

  const trustSignals = lead?.analysis?.metrics?.trustSignals;
  const hasTrustSignals = Array.isArray(trustSignals) ? trustSignals.length > 0 : !!trustSignals;

  const deleteMutation = useMutation({
    mutationFn: () => leadService.deleteLead(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      navigate('/');
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: (status: string) => leadService.updateLead(id!, { status } as any),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lead', id] }),
  });

  const generateDNAMutation = useMutation({
    mutationFn: () => leadService.generateBrandDNA(id!),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['lead', id] }),
  });



  // ----- Opportunity score: ONE normalized source for both tabs -----
  const score = useMemo(
    () =>
      resolveLeadScore({
        score: lead?.opportunityScore?.total ?? null,
        status: lead?.opportunityScore?.status ?? null,
      }),
    [lead?.opportunityScore?.total, lead?.opportunityScore?.status],
  );

  const scoreDescription = useMemo(() => {
    if (score.state === 'unavailable') return 'Opportunity score not available.';
    if (score.state === 'preliminary') return 'Preliminary score — the digital audit did not complete, so this is not a final assessment.';
    const total = score.value ?? 0;
    if (total >= 80) return 'Strong opportunity with visible demand and a clear growth story.';
    if (total >= 60) return 'Promising lead with moderate urgency and a clear conversion path.';
    return 'There is potential, but the current digital presence needs strategic refinement.';
  }, [score]);

  const isCleanAddress = (value: unknown): value is string => {
    if (typeof value !== 'string') return false;
    const text = value.replace(/\s+/g, ' ').trim();
    if (text.length < 5 || text.length > 220) return false;
    return !/https?:\/\/|google maps url|markdown content|final url:|click to remove|drag to change|nearby restaurants|\b(search|close|directions|save|send to phone|get app|see photos)\b/i.test(text);
  };

  const businessAddress = useMemo(() => {
    const direct = lead?.location?.address;
    if (isCleanAddress(direct)) return direct.trim();
    const parts = [
      lead?.location?.city,
      lead?.location?.state,
      lead?.location?.postalCode || lead?.location?.postal_code,
      lead?.location?.country,
    ].filter((part) => typeof part === 'string' && part.trim());
    const fallback = [...new Set(parts.map((part: string) => part.trim()))].join(', ');
    return isCleanAddress(fallback) ? fallback : null;
  }, [lead?.location]);

  const cleanFacts = useMemo(() => {
    const facts = lead?.analysis?.metrics?.facts;
    if (!Array.isArray(facts)) return [];
    return facts.filter((fact: any) => {
      const claim = typeof fact === 'string' ? fact : fact?.claim;
      if (typeof claim !== 'string' || !claim.trim()) return false;
      if (/^address\s*:/i.test(claim)) {
        return isCleanAddress(claim.replace(/^address\s*:/i, '').trim());
      }
      return !/https?:\/\/|markdown content|google maps url|click to remove|drag to change/i.test(claim);
    }).slice(0, 8);
  }, [lead?.analysis?.metrics?.facts]);

  const analysisState = lead?.analysis?.brandStrategyStatus || 'not_attempted';
  const hasBrandDNA = !!lead?.analysis?.brandDNA;
  const showDna = (analysisState === 'ok' || analysisState === 'degraded') && hasBrandDNA;
  const dnaIsFallback = lead?.analysis?.brandDNA?.metadata?.mode === 'deterministic_fallback';
  const dnaEmptyText = analysisState === 'failed' ? 'Analysis unavailable' : 'Analysis pending';

  const recommendedAction = useMemo(() => {
    const recs = lead?.analysis?.brandDNA?.strategicRecommendations;
    if (recs?.length && typeof recs[0] === 'object' && recs[0]?.recommendation) return recs[0].recommendation;
    const gap = lead?.analysis?.audit?.opportunityGap;
    if (typeof gap === 'string' && gap) return gap;
    if (gap && typeof gap === 'object' && (gap as any)?.description) return (gap as any).description;
    return 'Focus on a conversion-first landing page with a strong local CTA and trust signals.';
  }, [lead?.analysis?.brandDNA?.strategicRecommendations, lead?.analysis?.audit?.opportunityGap]);

  // Defensive normalization: services may arrive as a JSON-stringified array
  // from older canonical projections — always coerce to a real array.
  const services = useMemo(() => {
    const raw = lead?.businessData?.services;
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string') {
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed : [raw];
      } catch {
        return [raw];
      }
    }
    return [];
  }, [lead?.businessData?.services]);

  if (isLoading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading lead workspace">
        <div className="wl-card h-40 p-6">
          <div className="wl-shimmer h-full w-full rounded-2xl" />
        </div>
        <div className="grid gap-6 xl:grid-cols-[1.03fr_0.97fr]">
          <div className="space-y-6">
            <div className="wl-card h-64 p-6"><div className="wl-shimmer h-full w-full rounded-2xl" /></div>
            <div className="wl-card h-72 p-6"><div className="wl-shimmer h-full w-full rounded-2xl" /></div>
          </div>
          <div className="space-y-6">
            <div className="wl-card h-52 p-6"><div className="wl-shimmer h-full w-full rounded-2xl" /></div>
            <div className="wl-card h-56 p-6"><div className="wl-shimmer h-full w-full rounded-2xl" /></div>
          </div>
        </div>
      </div>
    );
  }

  if (isError) {
    return null; // Will redirect via effect
  }

  if (!lead || !lead._id) {
    return (
      <div className="wl-card mx-auto max-w-xl p-10 text-center">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
          <AlertCircle className="h-7 w-7" />
        </div>
        <p className="mt-5 font-display text-xl font-bold text-foreground">No lead found</p>
        <p className="mt-2 text-sm text-muted-foreground">This lead does not exist or has been deleted.</p>
        <Link to="/" className="mt-6 inline-flex rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground">Back to dashboard</Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <header className="wl-card wl-mesh relative overflow-hidden p-6 md:p-8">
        <div className="relative flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="wl-eyebrow">Lead workspace</p>
              <StatusBadge status={lead?.status || 'new'} />
              {score.state === 'preliminary' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2.5 py-0.5 text-[11px] font-semibold text-warning-foreground">
                  Preliminary score
                </span>
              )}
            </div>
            <h1 className="mt-2 font-display text-3xl font-bold tracking-[-0.06em] text-foreground md:text-[2.7rem]">
              {lead?.businessName || lead?.leadName || 'Local business'}
            </h1>
            <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-ai" aria-hidden="true" />
                {lead?.businessCategory || 'Local business'}
              </span>
              {lead?.location?.city && (
                <>
                  <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />
                  <span className="inline-flex items-center gap-1"><MapPin className="h-3.5 w-3.5" /> {lead.location.city}</span>
                </>
              )}
              {lead?.contact?.website && (
                <>
                  <span className="h-1 w-1 rounded-full bg-border" aria-hidden="true" />
                  <a
                    href={lead.contact.website}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-primary transition hover:text-primary/80"
                  >
                    <Globe className="h-3.5 w-3.5" /> Website <ExternalLink className="h-3 w-3" />
                  </a>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Compact score chip */}
            <div className="flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-2.5 shadow-sm">
              <div>
                <p className="wl-eyebrow">Opportunity</p>
                <p className="font-display text-xl font-bold leading-tight tabular-nums text-foreground">
                  {score.value != null ? score.value : <span className="text-muted-foreground">—</span>}
                </p>
              </div>
              <div className="h-10 w-10 rounded-full border-4 border-muted bg-card" style={{ background: `conic-gradient(hsl(var(--primary)) ${(score.value ?? 0) * 3.6}deg, hsl(var(--muted)) 0deg)` }}>
                <div className="flex h-full w-full items-center justify-center rounded-full bg-card text-[9px] font-bold text-foreground tabular-nums">
                  {score.value != null ? Math.round(score.value) : '—'}
                </div>
              </div>
            </div>

            <select
              value={lead?.status || 'new'}
              onChange={(e) => updateStatusMutation.mutate(e.target.value)}
              className="h-11 rounded-full border border-input bg-card px-4 text-sm font-medium text-foreground outline-none transition focus:border-primary focus:ring-2 focus:ring-ring"
              aria-label="Lead status"
            >
              <option value="new">New</option>
              <option value="qualified">Qualified</option>
              <option value="contacted">Contacted</option>
              <option value="won">Won</option>
              <option value="lost">Lost</option>
            </select>
            <button
              onClick={() => deleteMutation.mutate()}
              className="inline-flex h-11 items-center gap-2 rounded-full border border-destructive/25 bg-destructive/10 px-4 text-sm font-medium text-destructive transition hover:bg-destructive/20"
            >
              <Trash2 className="h-4 w-4" />
              Delete
            </button>
          </div>
        </div>

        <div className="relative mt-6 flex flex-wrap gap-2 border-t border-border/70 pt-5">
          {tabs.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setActiveTab(tab)}
              aria-current={currentTab === tab ? 'page' : undefined}
              className={[
                'rounded-full px-3 py-2 text-sm font-medium transition',
                currentTab === tab
                  ? 'bg-[#111111] text-white'
                  : 'bg-[#F7F7F8] text-[#6E6E73] hover:text-[#111111]',
              ].join(' ')}
            >
              {tab}
            </button>
          ))}
        </div>
      </header>

      {currentTab === 'Overview' && (
        <>
          <OpportunityInsights lead={lead} />
          <ReviewIntelligencePanel data={lead?.analysis?.businessData?.reviewIntelligence} />
          {lead?.analysis?.enrichmentStatus === 'partial' && (
            <section className="wl-card border border-warning/30 p-6" aria-label="Basic scrape results">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="wl-eyebrow">Basic scrape available</p>
                  <h2 className="mt-1 font-display text-xl font-bold tracking-[-0.04em] text-foreground">Business data recovered</h2>
                  <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                    AI enrichment did not complete. Webloom saved the available source data instead of discarding the lead.
                    Treat missing fields as unavailable, not as negative business signals.
                  </p>
                </div>
                <span className="rounded-full border border-warning/30 bg-warning/10 px-3 py-1 text-xs font-semibold text-warning-foreground">
                  AI enrichment partial
                </span>
              </div>
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="wl-eyebrow">Google rating</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {lead?.businessData?.rating != null ? `${lead.businessData.rating}/5` : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="wl-eyebrow">Reviews</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {lead?.businessData?.reviewCount != null ? lead.businessData.reviewCount.toLocaleString() : '—'}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="wl-eyebrow">Review samples</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {lead?.businessData?.reviews?.length ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-card p-4">
                  <p className="wl-eyebrow">Fields recovered</p>
                  <p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">
                    {lead?.analysis?.scrapeStats?.availableFields ?? 0}/{lead?.analysis?.scrapeStats?.totalFields ?? 8}
                  </p>
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 text-xs">
                {[
                  { label: 'Phone', available: !!lead?.contact?.phone },
                  { label: 'Website', available: !!lead?.contact?.website },
                  { label: 'Address', available: !!lead?.location?.address },
                  { label: 'Opening hours', available: !!lead?.businessData?.openingHours },
                  { label: 'Category', available: !!lead?.businessCategory },
                ].map(({ label, available }) => (
                  <span key={label} className={`rounded-full px-3 py-1.5 ${available ? 'bg-verified/10 text-verified' : 'bg-secondary text-muted-foreground'}`}>
                    {available ? '✓' : '–'} {label}
                  </span>
                ))}
              </div>
              <p className="mt-4 text-xs text-muted-foreground">
                Scraper status: {String(lead?.source?.providerTrace?.googleMapsScraper || 'fallback extraction')}
                {' · '}Brand DNA: {lead?.analysis?.brandStrategyStatus || 'not attempted'}
                {' · '}Digital audit: {lead?.analysis?.auditStatus || 'not attempted'}
              </p>
            </section>
          )}
          <div className="grid gap-6 xl:grid-cols-[1.03fr_0.97fr]">
          <div className="space-y-6">
            {/* Business profile — color-coded evidence fields */}
            <div className="wl-card p-6">
              <div className="mb-5 flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Business profile</h2>
                <StatusBadge status={lead?.status || 'new'} />
              </div>

              <dl className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-primary/5 p-4 transition-colors hover:border-primary/30">
                  <dt className="wl-eyebrow">Location</dt>
                  <dd className="mt-3 flex items-start gap-2 text-sm leading-6 text-foreground break-words">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-primary/12 text-primary"><MapPin className="h-4 w-4" /></span>
                    <span className="min-w-0 break-words">{businessAddress || <span className="text-muted-foreground">Address unavailable</span>}</span>
                  </dd>
                </div>
                <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-verified/5 p-4 transition-colors hover:border-verified/40">
                  <dt className="wl-eyebrow">Phone</dt>
                  <dd className="mt-3 flex items-center gap-2 text-sm text-foreground">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-verified/12 text-verified"><Phone className="h-4 w-4" /></span>
                    {lead?.contact?.phone ? (
                      <a href={`tel:${lead.contact.phone}`} className="text-primary hover:text-primary/80">{lead.contact.phone}</a>
                    ) : <span className="text-muted-foreground">Not available</span>}
                  </dd>
                </div>
                <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-ai/5 p-4 transition-colors hover:border-ai/40">
                  <dt className="wl-eyebrow">Email</dt>
                  <dd className="mt-3 flex items-center gap-2 text-sm text-foreground">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ai/12 text-ai"><Mail className="h-4 w-4" /></span>
                    {lead?.contact?.email ? (
                      <a href={`mailto:${lead.contact.email}`} className="text-primary hover:text-primary/80">{lead.contact.email}</a>
                    ) : <span className="text-muted-foreground">Not available</span>}
                  </dd>
                </div>
                <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-creative/5 p-4 transition-colors hover:border-creative/40">
                  <dt className="wl-eyebrow">Website</dt>
                  <dd className="mt-3 flex items-center gap-2 text-sm text-foreground">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-creative/12 text-creative"><Globe className="h-4 w-4" /></span>
                    {lead?.contact?.website ? (
                      <a href={lead.contact.website} target="_blank" rel="noreferrer" className="flex items-center gap-1 text-primary hover:text-primary/80">
                        Visit site <ExternalLink className="h-3 w-3" />
                      </a>
                    ) : <span className="text-muted-foreground">Not found in available sources</span>}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Business DNA — AI summary */}
            <div className="wl-card p-6">
              <div className="mb-4 flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Business DNA</h2>
                <StatusBadge status={analysisState} />
              </div>
              {analysisState === 'failed' && (
                <div className="mb-4 rounded-xl border border-destructive/25 bg-destructive/10 p-4">
                  <p className="flex items-center gap-2 text-sm font-medium text-destructive">
                    <AlertCircle className="h-4 w-4" />
                    Brand DNA generation failed
                  </p>
                  <p className="mt-1 text-xs leading-5 text-destructive/80">The business profile is saved, but the AI provider did not return a valid brand strategy. Retry after checking the AI provider status.</p>
                  <button type="button" onClick={() => generateDNAMutation.mutate()} disabled={generateDNAMutation.isPending} className="mt-3 rounded-lg border border-destructive/30 px-3 py-2 text-xs font-semibold text-destructive hover:bg-destructive/10 disabled:opacity-50">
                    {generateDNAMutation.isPending ? 'Retrying…' : 'Retry Brand DNA'}
                  </button>
                </div>
              )}
              {dnaIsFallback && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-foreground">
                  <p className="font-semibold">Evidence-based baseline</p>
                  <p className="mt-1 text-muted-foreground">NVIDIA AI did not complete this run. The sections below use available business facts and clearly labelled strategic hypotheses, not AI-validated conclusions. Retry Brand DNA for the full analysis.</p>
                </div>
              )}
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-border border-l-4 border-l-ai bg-gradient-to-br from-secondary via-card to-ai/5 p-4">
                  <p className="wl-eyebrow">Target audience</p>
                  <p className="mt-2 text-sm leading-6 text-foreground">{showDna ? (lead?.analysis?.brandDNA?.audience?.primary?.segment || dnaEmptyText) : dnaEmptyText}</p>
                  {showDna && lead?.analysis?.brandDNA?.audience?.primary?.demographics && (
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">
                      {[
                        lead.analysis.brandDNA.audience.primary.demographics.ageRange,
                        lead.analysis.brandDNA.audience.primary.demographics.income,
                        lead.analysis.brandDNA.audience.primary.demographics.location,
                      ].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <div className="rounded-2xl border border-border border-l-4 border-l-opportunity bg-gradient-to-br from-secondary via-card to-opportunity/5 p-4">
                  <p className="wl-eyebrow">Positioning statement</p>
                  <p className="mt-2 text-sm leading-6 text-foreground">{showDna ? (lead?.analysis?.brandDNA?.positioning?.statement || dnaEmptyText) : dnaEmptyText}</p>
                  {showDna && lead?.analysis?.brandDNA?.positioning?.differentiation && (
                    <p className="mt-2 text-xs leading-5 text-muted-foreground">{lead.analysis.brandDNA.positioning.differentiation}</p>
                  )}
                </div>
                <div className="rounded-2xl border border-border border-l-4 border-l-creative bg-gradient-to-br from-secondary via-card to-creative/5 p-4">
                  <p className="wl-eyebrow">Brand personality</p>
                  {showDna && lead?.analysis?.brandDNA?.brandPersonality?.primary?.length ? (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {lead.analysis.brandDNA.brandPersonality.primary.map((trait: string) => (
                        <span key={trait} className="inline-flex items-center rounded-full border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground">{trait}</span>
                      ))}
                      {lead.analysis.brandDNA.brandPersonality.archetype && (
                        <span className="inline-flex items-center rounded-full bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">Archetype: {lead.analysis.brandDNA.brandPersonality.archetype}</span>
                      )}
                    </div>
                  ) : <p className="mt-2 text-sm leading-6 text-foreground">{dnaEmptyText}</p>}
                </div>
                {showDna && lead?.analysis?.brandDNA?.toneOfVoice && (
                  <div className="rounded-2xl border border-border border-l-4 border-l-verified bg-gradient-to-br from-secondary via-card to-verified/5 p-4">
                    <p className="wl-eyebrow">Tone of voice</p>
                    <p className="mt-2 text-sm leading-6 text-foreground">{lead.analysis.brandDNA.toneOfVoice.characteristics?.join(', ') || '—'}</p>
                  </div>
                )}
                {showDna && lead?.analysis?.brandDNA?.strategicRecommendations?.length ? (
                  <div className="rounded-2xl border border-ai/25 bg-ai/5 p-4">
                    <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-ai">
                      <Sparkles className="h-3.5 w-3.5" /> Strategic recommendations
                    </p>
                    <ul className="mt-2 space-y-2">
                      {lead.analysis.brandDNA.strategicRecommendations.slice(0, 4).map((rec: { recommendation?: string }, i: number) => (
                        <li key={i} className="flex items-start gap-2 text-sm leading-5 text-foreground">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-verified" />
                          {rec.recommendation}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>

            {/* Provenance / Source Information — evidence color language:
                verified = green, discovered = blue, AI-extracted = violet,
                uncertain = yellow. Never implies AI data is verified. */}
            {(hasTrustSignals || services.length > 0 || !!lead?.businessData?.openingHours) && (
              <div className="wl-card p-6">
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Business details & evidence</h2>
                  <StatusBadge status="verified" />
                </div>
                <div className="mt-4 flex flex-wrap gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">
                  <span className="inline-flex items-center gap-1 rounded-full bg-verified/10 px-2 py-0.5 text-verified"><CheckCircle2 className="h-3 w-3" /> verified</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary">discovered</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-ai/10 px-2 py-0.5 text-ai">AI-extracted</span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-warning-foreground">uncertain</span>
                </div>
                <div className="mt-5 space-y-3">
                  {services.length > 0 && (
                    <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-ai/5 p-4">
                      <p className="wl-eyebrow">Services</p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {services.map((s: string) => (
                          <span key={s} className="wl-chip">
                            <Tag className="h-3 w-3" /> {s}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {!!lead?.businessData?.openingHours && (
                    <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-primary/5 p-4">
                      <p className="wl-eyebrow">Hours</p>
                      <div className="mt-2 flex items-center gap-2 text-sm text-foreground">
                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/12 text-primary"><Clock className="h-4 w-4" /></span>
                        <span>Hours data available</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-verified/10 px-2 py-0.5 text-[10px] font-semibold text-verified">
                          <CheckCircle2 className="h-3 w-3" /> discovered
                        </span>
                      </div>
                    </div>
                  )}
                  {hasTrustSignals && (
                    <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-verified/5 p-4">
                      <p className="wl-eyebrow">Source confidence</p>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        {Array.isArray(lead.analysis.metrics.trustSignals) ? (
                          lead.analysis.metrics.trustSignals.slice(0, 6).map((signal, i: number) => {
                            const s = typeof signal === 'object' && signal ? signal as { verified?: boolean; verification?: string | null } : null;
                            const verified = !!s?.verified || s?.verification === 'verified';
                            const aiExtracted = !!s && s.verification === 'ai_generated';
                            return (
                              <span
                                key={i}
                                className={[
                                  'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium',
                                  aiExtracted
                                    ? 'bg-ai/10 text-ai'
                                    : verified
                                    ? 'bg-verified/10 text-verified'
                                    : 'bg-primary/10 text-primary',
                                ].join(' ')}
                              >
                                {aiExtracted ? <Sparkles className="h-3 w-3" /> : verified ? <CheckCircle2 className="h-3 w-3" /> : <Info className="h-3 w-3" />}
                                {trustSignalLabel(signal)}
                              </span>
                            );
                          })
                        ) : (
                          <span className="text-sm text-foreground">{trustSignalLabel(lead.analysis.metrics.trustSignals)}</span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          <div className="space-y-6">
            <ScoreIndicator
              score={score.value ?? 0}
              label={`Opportunity${score.state === 'preliminary' ? ' — Preliminary' : ''}`}
              description={scoreDescription}
            />

            <div className="wl-card p-6">
              <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Digital audit</h2>
              <p className="mt-1 text-xs text-muted-foreground">
                {lead?.analysis?.audit?.status === 'degraded'
                  ? `Audit incomplete — ${lead.analysis.audit.websiteExists ? 'website detected but not scored' : 'no website detected'}`
                  : lead?.analysis?.audit?.websiteExists
                    ? `Audited ${lead.analysis.audit.websiteUrl || ''}`
                    : 'No website detected — deterministic audit'}
              </p>
              <div className="mt-5 space-y-3">
                {lead?.analysis?.audit?.categories && Object.keys(lead.analysis.audit.categories).length > 0 ? (
                  (Object.entries(lead.analysis.audit.categories) as Array<[string, { score?: number }]>).map(([key, cat]) => (
                    <AuditRow
                      key={key}
                      label={key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())}
                      value={cat.verified === false && cat.score === 0 ? '—' : cat.score != null ? `${cat.score}/10` : '—'}
                      tone={cat.verified === false && cat.score === 0 ? 'neutral' : cat.score != null ? (cat.score >= 7 ? 'good' : cat.score >= 4 ? 'neutral' : 'bad') : 'neutral'}
                    />
                  ))
                ) : (
                  <>
                    <AuditRow label="Website" value={lead?.analysis?.audit?.websiteExists ? 'Present' : 'Missing'} tone={lead?.analysis?.audit?.websiteExists ? 'good' : 'bad'} />
                    <AuditRow label="Overall score" value={lead?.analysis?.audit?.status === 'degraded' ? 'Not reviewed' : lead?.analysis?.audit?.overallScore != null ? `${lead.analysis.audit.overallScore}/10` : 'Not reviewed'} tone="neutral" />
                  </>
                )}
              </div>
            </div>

            <div className="wl-card p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Recommended action</h2>
                <button
                  type="button"
                  onClick={() => generateDNAMutation.mutate()}
                  className="rounded-full bg-secondary px-3 py-2 text-xs font-medium text-foreground transition hover:bg-secondary/80"
                  disabled={generateDNAMutation.isPending}
                >
                  {generateDNAMutation.isPending ? 'Generating...' : 'Refresh analysis'}
                </button>
              </div>

              {generateDNAMutation.isError || lead?.analysis?.brandStrategyStatus === 'failed' ? (
                <div className="mt-5 rounded-xl border border-destructive/25 bg-destructive/10 p-4 text-sm leading-6">
                  <p className="flex items-center gap-2 font-medium text-destructive">
                    <AlertCircle className="h-4 w-4" />
                    Business DNA generation failed
                  </p>
                  <p className="mt-1 text-xs text-destructive/80">
                    {lead?.analysis?.brandStrategyError?.message || 'The analysis could not be regenerated. Check the API and NVIDIA model availability, then retry.'}
                  </p>
                  {lead?.analysis?.brandStrategyError?.category && (
                    <p className="mt-2 text-[11px] font-medium uppercase tracking-wide text-destructive/70">
                      {lead.analysis.brandStrategyError.category}
                    </p>
                  )}
                </div>
              ) : (
                <div className="mt-5 rounded-2xl border border-ai/25 bg-gradient-to-br from-ai/10 to-creative/5 p-4 text-sm leading-6 text-foreground shadow-glow-violet">
                  <p className="flex items-center gap-2 font-semibold">
                    <Sparkles className="h-4 w-4 text-ai" />
                    {recommendedAction}
                  </p>
                </div>
              )}
            </div>
          </div>
          </div>

          <MissingIntelligence
            lead={lead}
            onRetry={() => generateDNAMutation.mutate()}
          />
        </>
      )}

      {currentTab === 'Analysis' && (
        <div className="space-y-6">
          <div className="wl-card p-6">
            <div className="mb-6 flex items-center justify-between gap-3">
              <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Opportunity breakdown</h2>
              <StatusBadge status={lead?.opportunityScore?.priority || 'high'} />
            </div>

            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-primary/5 p-4">
                <p className="wl-eyebrow">Website</p>
                <p className="mt-3 font-display text-2xl font-bold tracking-[-0.05em] text-foreground">
                  {lead?.contact?.website ? (
                    <span className="text-verified">Present</span>
                  ) : <span className="text-opportunity">Missing</span>}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-ai/5 p-4">
                <p className="wl-eyebrow">Score</p>
                <p className="mt-3 font-display text-2xl font-bold tracking-[-0.05em] tabular-nums text-foreground">{lead?.opportunityScore?.total ?? '—'}</p>
              </div>
              <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-verified/5 p-4">
                <p className="wl-eyebrow">Reputation</p>
                <p className="mt-3 font-display text-2xl font-bold tracking-[-0.05em] tabular-nums text-foreground">
                  {lead?.businessData?.reputation?.rating ?? lead?.businessData?.rating ?? '—'}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-creative/5 p-4">
                <p className="wl-eyebrow">Analysis status</p>
                <p className="mt-3 font-display text-2xl font-bold tracking-[-0.05em] text-foreground">
                  {lead?.analysis?.brandStrategyStatus === 'ok' ? <span className="text-verified">Complete</span> : lead?.analysis?.brandStrategyStatus === 'failed' ? <span className="text-destructive">Failed</span> : <span className="text-warning-foreground">Pending</span>}
                </p>
              </div>
            </div>
          </div>

          {/* P1.9: full reputation panel (rating, review count, samples, status) */}
          <ReputationPanel lead={lead} />

          {/* Brand DNA deep dive */}
          {lead?.analysis?.brandDNA && (
            <div className="wl-card p-6">
              <div className="mb-5 flex items-center justify-between gap-3">
                <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Brand DNA deep dive</h2>
                <StatusBadge status={lead?.analysis?.brandStrategyStatus || 'new'} />
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {lead.analysis.brandDNA.customerIntent && (
                  <div className="rounded-2xl border border-border border-l-4 border-l-primary bg-gradient-to-br from-secondary via-card to-primary/5 p-4">
                    <p className="wl-eyebrow">Customer intent</p>
                    <div className="mt-2">
                      <IntentList items={toIntentItems(lead.analysis.brandDNA.customerIntent)} />
                    </div>
                  </div>
                )}
                {lead.analysis.brandDNA.purchaseTriggers && (
                  <div className="rounded-2xl border border-border border-l-4 border-l-opportunity bg-gradient-to-br from-secondary via-card to-opportunity/5 p-4">
                    <p className="wl-eyebrow">Purchase triggers</p>
                    <div className="mt-2">
                      <TriggerList items={toTriggerItems(lead.analysis.brandDNA.purchaseTriggers)} />
                    </div>
                  </div>
                )}
                {lead.analysis.brandDNA.painPoints?.length ? (
                  <div className="rounded-2xl border border-border border-l-4 border-l-destructive bg-gradient-to-br from-secondary via-card to-destructive/5 p-4">
                    <p className="wl-eyebrow">Pain points</p>
                    <ul className="mt-2 space-y-1.5">
                      {lead.analysis.brandDNA.painPoints.slice(0, 5).map((pp: { pain?: string } | string, i: number) => (
                        <li key={i} className="flex items-start gap-2 text-sm leading-5 text-foreground">
                          <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
                          {typeof pp === 'string' ? pp : pp.pain || ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {lead.analysis.brandDNA.competitiveAdvantages?.length ? (
                  <div className="rounded-2xl border border-border border-l-4 border-l-verified bg-gradient-to-br from-secondary via-card to-verified/5 p-4">
                    <p className="wl-eyebrow">Competitive advantages</p>
                    <ul className="mt-2 space-y-1.5">
                      {lead.analysis.brandDNA.competitiveAdvantages.slice(0, 5).map((adv: { advantage?: string } | string, i: number) => (
                        <li key={i} className="flex items-start gap-2 text-sm leading-5 text-foreground">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-verified" />
                          {typeof adv === 'string' ? adv : adv.advantage || ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {lead.analysis.brandDNA.conversionStrategy?.primaryCTA && (
                  <div className="rounded-2xl border border-ai/25 bg-gradient-to-br from-ai/10 to-card p-4">
                    <p className="wl-eyebrow">Primary CTA</p>
                    <p className="mt-2 text-sm font-semibold text-foreground">{lead.analysis.brandDNA.conversionStrategy.primaryCTA.text || lead.analysis.brandDNA.conversionStrategy.primaryCTA.action}</p>
                    {lead.analysis.brandDNA.conversionStrategy.primaryCTA.reasoning && (
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">{lead.analysis.brandDNA.conversionStrategy.primaryCTA.reasoning}</p>
                    )}
                  </div>
                )}
                {lead.analysis.brandDNA.visualDirection && (
                  <div className="rounded-2xl border border-border border-l-4 border-l-creative bg-gradient-to-br from-secondary via-card to-creative/5 p-4">
                    <p className="wl-eyebrow">Visual direction</p>
                    <div className="mt-2">
                      <VisualDirectionPanel data={toVisualDirectionData(lead.analysis.brandDNA.visualDirection)} />
                    </div>
                  </div>
                )}
                {lead.analysis.brandDNA.websiteObjectives && (
                  <div className="rounded-2xl border border-border border-l-4 border-l-ai bg-gradient-to-br from-secondary via-card to-ai/5 p-4">
                    <p className="wl-eyebrow">Website objectives</p>
                    <div className="mt-2">
                      <ObjectiveList items={toObjectiveItems(lead.analysis.brandDNA.websiteObjectives)} />
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {lead?.analysis?.brandDNA?.marketResearch && (
        <section className="wl-card p-6">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="wl-eyebrow">Market & research intelligence</p>
              <h2 className="mt-1 font-display text-xl font-bold tracking-[-0.04em] text-foreground">Market opportunity analysis</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Evidence-led signals, competitive positioning hypotheses, and the next research steps.
              </p>
            </div>
            <span className="rounded-full border border-border px-3 py-1 text-xs font-medium text-muted-foreground">
              {lead.analysis.brandDNA.marketResearch.status === 'deterministic_research_baseline'
                ? 'Evidence baseline'
                : 'AI-assisted research'}
            </span>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-border bg-secondary/40 p-4">
              <p className="wl-eyebrow">Market scope</p>
              <p className="mt-2 text-sm font-semibold text-foreground">
                {[lead.analysis.brandDNA.marketResearch.marketScope?.category, lead.analysis.brandDNA.marketResearch.marketScope?.geography?.city, lead.analysis.brandDNA.marketResearch.marketScope?.geography?.state].filter(Boolean).join(' · ') || 'Local market not established'}
              </p>
              <p className="mt-2 text-xs leading-5 text-muted-foreground">
                Market size: {lead.analysis.brandDNA.marketResearch.marketScope?.marketSize || 'Not estimated'} · Market share: {lead.analysis.brandDNA.marketResearch.marketScope?.marketShare || 'Not estimated'}
              </p>
              {lead.analysis.brandDNA.marketResearch.marketScope?.scopeNote && (
                <p className="mt-2 text-xs leading-5 text-muted-foreground">{lead.analysis.brandDNA.marketResearch.marketScope.scopeNote}</p>
              )}
            </div>
            <div className="rounded-xl border border-border p-4">
              <p className="wl-eyebrow">Demand signals</p>
              {lead.analysis.brandDNA.marketResearch.demandSignals?.length ? (
                <ul className="mt-3 space-y-3">
                  {lead.analysis.brandDNA.marketResearch.demandSignals.slice(0, 5).map((signal: { signal?: string; observation?: string; classification?: string; businessImplication?: string }, i: number) => (
                    <li key={i}>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">{signal.signal || 'Market signal'}</span>
                        <span className="rounded-full border border-border px-2 py-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">{signal.classification || 'unclassified'}</span>
                      </div>
                      <p className="mt-1 text-sm text-foreground">{signal.observation}</p>
                      {signal.businessImplication && <p className="mt-1 text-xs leading-5 text-muted-foreground">{signal.businessImplication}</p>}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground">No verified demand signals were available in this run.</p>}
            </div>
            <div className="rounded-xl border border-border p-4">
              <p className="wl-eyebrow">Competitor landscape</p>
              {lead.analysis.brandDNA.marketResearch.competitorArchetypes?.length ? (
                <ul className="mt-3 space-y-2">
                  {lead.analysis.brandDNA.marketResearch.competitorArchetypes.slice(0, 5).map((item: { archetype?: string; basis?: string; threat?: string; differentiationOpportunity?: string }, i: number) => (
                    <li key={i} className="border-b border-border/70 pb-2 last:border-0">
                      <p className="text-sm font-semibold text-foreground">{item.archetype || 'Competitor archetype'} <span className="font-normal text-muted-foreground">· {item.threat || 'threat unscored'}</span></p>
                      {item.basis && <p className="mt-1 text-xs leading-5 text-muted-foreground">{item.basis}</p>}
                      {item.differentiationOpportunity && <p className="mt-1 text-xs leading-5 text-foreground">Opportunity: {item.differentiationOpportunity}</p>}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground">No comparable competitor dataset was available. Competitor names and market share are not guessed.</p>}
            </div>
            <div className="rounded-xl border border-border p-4">
              <p className="wl-eyebrow">Positioning gaps</p>
              {lead.analysis.brandDNA.marketResearch.positioningGaps?.length ? (
                <ul className="mt-3 space-y-2">
                  {lead.analysis.brandDNA.marketResearch.positioningGaps.slice(0, 5).map((gap: { gap?: string; whyItMatters?: string; evidenceStatus?: string }, i: number) => (
                    <li key={i}>
                      <p className="text-sm font-semibold text-foreground">{gap.gap}</p>
                      {gap.whyItMatters && <p className="mt-1 text-xs leading-5 text-muted-foreground">{gap.whyItMatters}</p>}
                      {gap.evidenceStatus && <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">Evidence: {gap.evidenceStatus}</p>}
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground">Positioning gaps need competitor and customer evidence before they can be confirmed.</p>}
            </div>
            <div className="rounded-xl border border-border p-4 lg:col-span-2">
              <p className="wl-eyebrow">Prioritised opportunity hypotheses</p>
              {lead.analysis.brandDNA.marketResearch.opportunityHypotheses?.length ? (
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {lead.analysis.brandDNA.marketResearch.opportunityHypotheses.slice(0, 6).map((item: { opportunity?: string; targetSegment?: string; rationale?: string; validationMetric?: string; effort?: string; potentialImpact?: string }, i: number) => (
                    <div key={i} className="rounded-lg bg-secondary/50 p-3">
                      <p className="text-sm font-semibold text-foreground">{item.opportunity}</p>
                      {item.targetSegment && <p className="mt-1 text-xs text-muted-foreground">Target: {item.targetSegment}</p>}
                      {item.rationale && <p className="mt-2 text-xs leading-5 text-muted-foreground">{item.rationale}</p>}
                      {item.validationMetric && <p className="mt-2 text-xs text-foreground">Validate with: {item.validationMetric}</p>}
                      <p className="mt-2 text-[10px] uppercase tracking-wide text-muted-foreground">Impact: {item.potentialImpact || 'unknown'} · Effort: {item.effort || 'unknown'}</p>
                    </div>
                  ))}
                </div>
              ) : <p className="mt-2 text-sm text-muted-foreground">No opportunity hypotheses were generated.</p>}
            </div>
            <div className="rounded-xl border border-border p-4">
              <p className="wl-eyebrow">Next research questions</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-foreground">
                {(lead.analysis.brandDNA.marketResearch.researchQuestions || []).slice(0, 6).map((q: string, i: number) => <li key={i}>{q}</li>)}
              </ul>
            </div>
            <div className="rounded-xl border border-border p-4">
              <p className="wl-eyebrow">Data gaps</p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-muted-foreground">
                {(lead.analysis.brandDNA.marketResearch.dataGaps || []).slice(0, 6).map((gap: string, i: number) => <li key={i}>{gap}</li>)}
              </ul>
            </div>
          </div>
        </section>
      )}

      {lead?.analysis?.metrics && (
        <div className="wl-card p-6">
          <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground mb-4">Key findings & information gaps</h2>
          <div className="grid gap-4 md:grid-cols-2">
            {cleanFacts.length > 0 && (
              <div className="wl-card p-6">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Key findings</h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-verified/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-verified">
                    <CheckCircle2 className="h-3 w-3" /> evidence-backed
                  </span>
                </div>
                <div className="mt-4 space-y-2">
                  {cleanFacts.map((fact: any, i: number) => (
                    <div key={i} className="flex items-start gap-2.5 rounded-xl border border-border bg-gradient-to-br from-secondary/70 to-card px-4 py-3 text-sm text-foreground">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-verified mt-0.5" />
                      <span className="min-w-0 break-words leading-6">{typeof fact === 'string' ? fact : fact.claim}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {lead?.analysis?.metrics?.unknowns && lead.analysis.metrics.unknowns.length > 0 && (
              <div className="wl-card p-6">
                <div className="flex items-center gap-2">
                  <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Information gaps</h2>
                  <span className="inline-flex items-center gap-1 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-warning-foreground">
                    <AlertCircle className="h-3 w-3" /> unknowns
                  </span>
                </div>
                <div className="mt-4 space-y-2">
                  {lead.analysis.metrics.unknowns.filter((unknown: unknown) => typeof unknown === 'string' && unknown.trim()).slice(0, 5).map((unknown: string, i: number) => (
                    <div key={i} className="flex items-start gap-2.5 rounded-xl border border-warning/25 bg-warning/10 px-4 py-3 text-sm text-warning-foreground">
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-warning" />
                      <span className="leading-6">{unknown}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {currentTab === 'Outreach' && (
        <div className="wl-card p-6">
          <h2 className="font-display text-xl font-bold tracking-[-0.04em] text-foreground">Outreach drafts</h2>
          <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-4">
            {['WhatsApp', 'Email', 'Instagram', 'Call Script'].map((channel) => (
              <div key={channel} className="rounded-2xl border border-border bg-gradient-to-br from-secondary via-card to-ai/5 p-4 transition-all duration-200 hover:border-primary/40 hover:shadow-card-hover">
                <p className="wl-eyebrow">{channel}</p>
                <p className="mt-3 text-sm leading-6 text-foreground">{channel === 'WhatsApp' ? 'Hi, I noticed your current digital presence...' : 'We can help improve...'}</p>
                <div className="mt-4 flex gap-2">
                  <button type="button" className="rounded-full bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground shadow-glow-blue transition-all hover:bg-primary/90">Copy</button>
                  <button type="button" className="rounded-full border border-border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:bg-secondary">Regenerate</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}