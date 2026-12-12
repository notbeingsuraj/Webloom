import { Activity, AlertTriangle, Clock3, MessageSquareText, TrendingDown, TrendingUp } from 'lucide-react';

type ReviewIntelligence = {
  sample?: { collected?: number; rawCollected?: number; duplicatesRemoved?: number; dated?: number; rated?: number; coverageDays?: number; firstReviewAt?: string | null; lastReviewAt?: string | null };
  reputation?: { sampleAverageRating?: number | null; sentiment?: string; ratingDistribution?: Record<string, number>; overallRating?: number | null; sampleVsSnapshotDelta?: number | null; overallReviewCount?: number | null; sampleCoverageRatio?: number | null };
  activity?: { sampleReviewsPerWeek?: number | null; peakReviewPostingHour?: { hour: number; reviews: number } | null; peakReviewPostingWeekday?: { day: number; reviews: number } | null; weeklySeries?: Array<{ week: string; reviews: number; averageRating: number | null }> };
  trend?: { ratingSlopePerWeek?: number | null; direction?: string };
  forecast?: { next30Days: number; next90Days: number; confidence: string; warning: string } | null;
  topics?: Array<{ topic: string; mentions: number; positive: number; negative: number; sentiment: number | null }>;
  insights?: Array<{ audience: string; type: string; priority: string; finding: string; implication: string }>;
  confidence?: string;
  limitations?: string[];
  methodology?: string;
};

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const topicLabel = (value: string) => value.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function ReviewIntelligencePanel({ data }: { data?: ReviewIntelligence | null }) {
  if (!data) return null;
  const sample = data.sample || {};
  const average = data.reputation?.sampleAverageRating;
  const distribution = data.reputation?.ratingDistribution || {};
  const totalRated = Object.values(distribution).reduce((sum, value) => sum + Number(value || 0), 0);
  const trend = data.trend?.direction;
  const TrendIcon = trend === 'improving' ? TrendingUp : trend === 'declining' ? TrendingDown : Activity;

  return (
    <section className="wl-card space-y-5 p-6" aria-label="Calculated review intelligence">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="wl-eyebrow">Evidence-led analytics</p>
          <h2 className="mt-1 font-display text-xl font-bold tracking-[-0.04em] text-foreground">Review intelligence</h2>
          <p className="mt-1 text-sm text-muted-foreground">Calculated from dated scraper observations, not generated estimates.</p>
        </div>
        <span className="rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-muted-foreground">Confidence: {data.confidence || 'insufficient'}</span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4"><p className="wl-eyebrow">Sample rating</p><p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">{average != null ? average + '/5' : '—'}</p><p className="mt-1 text-xs text-muted-foreground">{sample.rated || 0} dated, rated reviews</p><p className="mt-1 text-xs text-muted-foreground">{data.reputation?.overallRating != null ? 'Aggregate rating: ' + data.reputation.overallRating + '/5' : 'Aggregate rating unavailable'}{data.reputation?.sampleVsSnapshotDelta != null ? ' · sample delta ' + (data.reputation.sampleVsSnapshotDelta > 0 ? '+' : '') + data.reputation.sampleVsSnapshotDelta : ''}</p></div>
        <div className="rounded-xl border border-border bg-card p-4"><p className="wl-eyebrow">Dated sample</p><p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">{sample.dated || 0}</p><p className="mt-1 text-xs text-muted-foreground">{sample.coverageDays || 0} days of observed coverage</p></div>
        <div className="rounded-xl border border-border bg-card p-4"><p className="wl-eyebrow">Sample activity rate</p><p className="mt-2 text-2xl font-semibold tabular-nums text-foreground">{data.activity?.sampleReviewsPerWeek ?? '—'}</p><p className="mt-1 text-xs text-muted-foreground">Scraped sample reviews per week</p></div>
        <div className="rounded-xl border border-border bg-card p-4"><p className="wl-eyebrow">Rating trend</p><p className="mt-2 flex items-center gap-2 text-lg font-semibold text-foreground"><TrendIcon className="h-5 w-5" />{trend || 'insufficient data'}</p><p className="mt-1 text-xs text-muted-foreground">Weekly regression over dated sample</p></div>
      </div>

      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-foreground"><MessageSquareText className="h-4 w-4" /> Rating distribution</h3>
          <div className="space-y-2">
            {[5, 4, 3, 2, 1].map((rating) => {
              const count = Number(distribution[String(rating)] || 0);
              const percent = totalRated ? Math.round((count / totalRated) * 100) : 0;
              return <div key={rating} className="grid grid-cols-[28px_1fr_42px] items-center gap-2 text-xs"><span className="text-muted-foreground">{rating}★</span><div className="h-2 overflow-hidden rounded-full bg-secondary"><div className="h-full rounded-full bg-primary" style={{ width: percent + '%' }} /></div><span className="text-right tabular-nums text-muted-foreground">{count}</span></div>;
            })}
          </div>
        </div>
        <div>
          <h3 className="mb-3 text-sm font-semibold text-foreground">Recurring review themes</h3>
          {data.topics?.length ? <div className="space-y-2">{data.topics.slice(0, 5).map((topic) => <div key={topic.topic} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"><span className="text-sm text-foreground">{topicLabel(topic.topic)}</span><span className="text-xs tabular-nums text-muted-foreground">{topic.mentions} mentions · {topic.negative} low-rated</span></div>)}</div> : <p className="text-sm text-muted-foreground">No recurring themes could be extracted from the available review text.</p>}
        </div>
      </div>

      {data.forecast ? <div className="rounded-xl border border-border bg-secondary/50 p-4">
        <div className="flex items-center gap-2"><Activity className="h-4 w-4 text-primary" /><h3 className="text-sm font-semibold text-foreground">Sample activity projection</h3></div>
        <div className="mt-3 grid grid-cols-2 gap-4"><div><p className="wl-eyebrow">Next 30 days</p><p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{data.forecast.next30Days}</p></div><div><p className="wl-eyebrow">Next 90 days</p><p className="mt-1 text-xl font-semibold tabular-nums text-foreground">{data.forecast.next90Days}</p></div></div>
        <p className="mt-3 flex items-start gap-2 text-xs leading-5 text-muted-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{data.forecast.warning}</p>
      </div> : <div className="flex items-start gap-2 rounded-xl border border-border bg-secondary/50 p-4 text-sm text-muted-foreground"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Not enough dated reviews for a defensible projection. At least 8 dated samples across 28 days are required.</div>}

      {(data.activity?.peakReviewPostingHour || data.activity?.peakReviewPostingWeekday) && <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
        <span className="inline-flex items-center gap-2"><Clock3 className="h-4 w-4" />Peak review-posting hour: {data.activity.peakReviewPostingHour ? String(data.activity.peakReviewPostingHour.hour).padStart(2, '0') + ':00 UTC' : 'not available'}</span>
        <span>Most review posts: {data.activity.peakReviewPostingWeekday ? weekdays[data.activity.peakReviewPostingWeekday.day] : 'not available'}</span>
      </div>}

      {data.insights?.length ? <div><h3 className="mb-3 text-sm font-semibold text-foreground">Decision notes by profession</h3><div className="grid gap-3 md:grid-cols-2">
        {data.insights.map((insight, index) => <article key={insight.audience + '-' + index} className="rounded-xl border border-border p-4"><p className="wl-eyebrow">{insight.audience} · {insight.priority} priority</p><p className="mt-2 text-sm font-medium text-foreground">{insight.finding}</p><p className="mt-1 text-sm leading-5 text-muted-foreground">{insight.implication}</p></article>)}
      </div></div> : null}

      <p className="border-t border-border pt-3 text-xs leading-5 text-muted-foreground">{data.methodology} {data.limitations?.slice(0, 3).join(' ')}</p>
    </section>
  );
}
