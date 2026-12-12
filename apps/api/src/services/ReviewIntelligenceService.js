/**
 * Deterministic review intelligence.
 *
 * All numeric outputs are calculated from scraped review observations. The
 * service deliberately does not turn a one-time review-count snapshot into a
 * business growth forecast. Forecasts are sample-activity estimates and are
 * suppressed when the dated sample is too small or too narrow.
 */
const DAY_MS = 24 * 60 * 60 * 1000;
const TOPIC_RULES = [
  ['service', /\b(service|staff|employee|team|professional|helpful|rude|polite)\b/i],
  ['product_quality', /\b(quality|product|material|taste|fresh|damaged|defect|workmanship)\b/i],
  ['price_value', /\b(price|pricing|cost|expensive|cheap|value|overpriced|worth)\b/i],
  ['waiting_time', /\b(wait|waiting|delay|slow|queue|late|time)\b/i],
  ['cleanliness', /\b(clean|cleanliness|hygiene|dirty|maintenance)\b/i],
  ['ambience', /\b(ambience|atmosphere|interior|environment|seating|parking)\b/i],
  ['delivery', /\b(delivery|shipping|packaging|dispatch|order)\b/i],
  ['availability', /\b(available|availability|stock|sold out|out of stock)\b/i],
];

function validDate(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
  if (typeof value === 'number' || (typeof value === 'string' && /^\d{10,13}$/.test(value.trim()))) {
    const n = Number(value);
    const d = new Date(n < 1e12 ? n * 1000 : n);
    return Number.isFinite(d.getTime()) ? d : null;
  }
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim();
  const relative = text.match(/^(?:about\s+)?(a|an|one|\d+)\s+(minute|hour|day|week|month|year)s?\s+ago$/i);
  if (relative) {
    const amount = ['a', 'an', 'one'].includes(relative[1].toLowerCase()) ? 1 : Number(relative[1]);
    const unit = relative[2].toLowerCase();
    const multiplier = { minute: 60000, hour: 3600000, day: DAY_MS, week: 7 * DAY_MS, month: 30.4375 * DAY_MS, year: 365.25 * DAY_MS }[unit];
    const anchor = Date.now();
    return new Date(anchor - amount * multiplier);
  }
  const parsed = new Date(text);
  return Number.isFinite(parsed.getTime()) ? parsed : null;
}

function parseReviewTimestamp(review, asOf) {
  const raw = review?.publishedAt ?? review?.date ?? review?.timestamp ?? review?.time ?? null;
  if (raw == null) return null;
  if (typeof raw === 'string' && /ago$/i.test(raw.trim())) {
    const relative = raw.trim().match(/^(?:about\s+)?(a|an|one|\d+)\s+(minute|hour|day|week|month|year)s?\s+ago$/i);
    if (!relative) return null;
    const amount = ['a', 'an', 'one'].includes(relative[1].toLowerCase()) ? 1 : Number(relative[1]);
    const unit = relative[2].toLowerCase();
    const multiplier = { minute: 60000, hour: 3600000, day: DAY_MS, week: 7 * DAY_MS, month: 30.4375 * DAY_MS, year: 365.25 * DAY_MS }[unit];
    const collectedAt = validDate(review?.collectedAt) || asOf;
    return new Date(collectedAt.getTime() - amount * multiplier);
  }
  return validDate(raw);
}

function linearSlope(points) {
  if (points.length < 2) return 0;
  const meanX = points.reduce((s, p) => s + p.x, 0) / points.length;
  const meanY = points.reduce((s, p) => s + p.y, 0) / points.length;
  const denominator = points.reduce((s, p) => s + (p.x - meanX) ** 2, 0);
  if (!denominator) return 0;
  return points.reduce((s, p) => s + (p.x - meanX) * (p.y - meanY), 0) / denominator;
}

function round(value, places = 2) {
  const factor = 10 ** places;
  return Math.round(value * factor) / factor;
}

export function analyzeReviews(reviews = [], options = {}) {
  const asOf = validDate(options.asOf) || new Date();
  const overallRating = options.overallRating != null && Number.isFinite(Number(options.overallRating)) ? Number(options.overallRating) : null;
  const overallReviewCount = options.overallReviewCount != null && Number.isFinite(Number(options.overallReviewCount)) ? Number(options.overallReviewCount) : null;
  const rawReviews = Array.isArray(reviews) ? reviews : [];
  // The upstream scraper can expose overlapping `reviews` and `reviewsExtended` arrays.
  // Deduplicate before calculating rates or sentiment so duplicated records cannot inflate results.
  const seenReviewKeys = new Set();
  const safeReviews = rawReviews.filter((review) => {
    const author = review?.author || review?.user || '';
    const date = review?.date ?? review?.timestamp ?? '';
    const text = review?.text || review?.content || '';
    // If the scraper provides no identifying metadata, retain the observation:
    // identical star-only records cannot safely be assumed to be duplicates.
    if (!author && !date && !text) return true;
    const key = [author, review?.rating ?? '', date, text]
      .map((part) => String(part).trim().toLowerCase()).join('|');
    if (seenReviewKeys.has(key)) return false;
    seenReviewKeys.add(key);
    return true;
  });
  const dated = safeReviews.map((review) => {
    const date = parseReviewTimestamp(review, asOf);
    const rating = Number(review?.rating);
    return {
      review,
      date,
      rating: Number.isFinite(rating) && rating >= 1 && rating <= 5 ? rating : null,
      text: typeof review?.text === 'string' ? review.text : typeof review?.content === 'string' ? review.content : '',
    };
  }).filter((item) => item.date && item.date <= asOf && item.date >= new Date(asOf.getTime() - 5 * 365 * DAY_MS));

  const ratings = dated.filter((item) => item.rating != null);
  const averageRating = ratings.length ? round(ratings.reduce((sum, item) => sum + item.rating, 0) / ratings.length) : null;
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  ratings.forEach((item) => { distribution[Math.round(item.rating)] += 1; });

  const topicCounts = TOPIC_RULES.map(([topic, pattern]) => {
    const matching = dated.filter((item) => pattern.test(item.text));
    const positive = matching.filter((item) => item.rating != null && item.rating >= 4).length;
    const negative = matching.filter((item) => item.rating != null && item.rating <= 2).length;
    return { topic, mentions: matching.length, positive, negative, sentiment: matching.length ? round((positive - negative) / matching.length, 2) : null };
  }).filter((topic) => topic.mentions > 0).sort((a, b) => b.mentions - a.mentions);

  const hourCounts = Array.from({ length: 24 }, (_, hour) => ({ hour, reviews: 0 }));
  const weekdayCounts = Array.from({ length: 7 }, (_, day) => ({ day, reviews: 0 }));
  dated.forEach(({ date }) => {
    // These describe when reviews were posted, not when customers visited.
    hourCounts[date.getUTCHours()].reviews += 1;
    weekdayCounts[date.getUTCDay()].reviews += 1;
  });
  const hasExplicitTime = dated.some(({ review }) => {
    const value = review?.publishedAt ?? review?.date ?? review?.timestamp ?? review?.time;
    return typeof value === 'number' || (typeof value === 'string' && /T\d{2}:\d{2}|\b\d{1,2}:\d{2}\s*(?:am|pm)?\b/i.test(value));
  });
  const peakReviewPostingHour = hasExplicitTime
    ? [...hourCounts].sort((a, b) => b.reviews - a.reviews)[0]
    : null;
  const peakReviewPostingWeekday = dated.length
    ? [...weekdayCounts].sort((a, b) => b.reviews - a.reviews)[0]
    : null;

  const firstAt = dated.length ? Math.min(...dated.map((item) => item.date.getTime())) : null;
  const lastAt = dated.length ? Math.max(...dated.map((item) => item.date.getTime())) : null;
  const spanDays = firstAt == null || lastAt == null ? 0 : Math.max(1, (lastAt - firstAt) / DAY_MS);
  const weeklyBuckets = new Map();
  dated.forEach(({ date, rating }) => {
    const week = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
    week.setUTCDate(week.getUTCDate() - week.getUTCDay());
    const key = week.toISOString().slice(0, 10);
    const bucket = weeklyBuckets.get(key) || { count: 0, ratingTotal: 0, ratingCount: 0 };
    bucket.count += 1;
    if (rating != null) { bucket.ratingTotal += rating; bucket.ratingCount += 1; }
    weeklyBuckets.set(key, bucket);
  });
  const buckets = [...weeklyBuckets.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([week, bucket], index) => ({
    week, index, reviews: bucket.count, averageRating: bucket.ratingCount ? round(bucket.ratingTotal / bucket.ratingCount) : null,
  }));
  // Use calendar-week coordinates rather than compressed array indices so missing weeks remain real gaps in the regression.
  const ratingTrendPoints = buckets.filter((bucket) => bucket.averageRating != null).map((bucket) => ({ x: Date.parse(bucket.week) / (7 * DAY_MS), y: bucket.averageRating }));
  const ratingSlopePerWeek = ratingTrendPoints.length >= 3 ? round(linearSlope(ratingTrendPoints), 3) : null;

  // Forecast only the rate represented by the collected review sample. The
  // scraper's sample is not a census, so never extrapolate the business's
  // total Google review count from it.
  const enoughForForecast = dated.length >= 8 && spanDays >= 28 && buckets.length >= 4;
  const sampleReviewsPerWeek = spanDays > 0 ? round(dated.length / (spanDays / 7), 2) : null;
  const activityForecast = enoughForForecast ? {
    next30Days: Math.max(0, Math.round(sampleReviewsPerWeek * (30 / 7))),
    next90Days: Math.max(0, Math.round(sampleReviewsPerWeek * (90 / 7))),
    basis: 'dated_scraped_review_sample',
    confidence: dated.length >= 30 && spanDays >= 90 ? 'moderate' : 'low',
    warning: 'Sample-activity projection only. This is not a forecast of total Google review-count growth or revenue.',
  } : null;

  const sentimentLabel = averageRating == null ? 'insufficient_data'
    : averageRating >= 4.3 ? 'strong_positive'
    : averageRating >= 3.7 ? 'positive'
    : averageRating >= 3 ? 'mixed'
    : 'negative';
  const sampleVsSnapshotDelta = averageRating != null && overallRating != null
    ? round(averageRating - overallRating, 2) : null;
  const sampleCoverageRatio = overallReviewCount > 0
    ? round(safeReviews.length / overallReviewCount, 4) : null;

  const insights = [];
  if (averageRating != null) insights.push({
    audience: 'investor', type: 'reputation', priority: averageRating < 3.5 ? 'high' : 'medium',
    finding: `Dated review sample averages ${averageRating}/5 across ${ratings.length} rated reviews.`,
    implication: averageRating < 3.5 ? 'Reputation risk warrants diligence before underwriting.' : 'Review sentiment is a customer-trust signal, not proof of financial performance.',
  });
  if (sampleVsSnapshotDelta != null && Math.abs(sampleVsSnapshotDelta) >= 0.5) insights.push({
    audience: 'investor', type: 'reputation_momentum', priority: 'high',
    finding: `Dated sample rating is ${Math.abs(sampleVsSnapshotDelta)} points ${sampleVsSnapshotDelta > 0 ? 'above' : 'below'} the current aggregate rating.`,
    implication: sampleVsSnapshotDelta < 0 ? 'Potential recent reputation deterioration. Validate against a larger review history and operational records.' : 'Potential recent reputation improvement. Confirm the pattern persists before treating it as a durable advantage.',
  });
  const negativeTopics = topicCounts.filter((topic) => topic.negative > 0).sort((a, b) => b.negative - a.negative).slice(0, 3);
  if (negativeTopics.length) insights.push({
    audience: 'operator', type: 'service_improvement', priority: 'high',
    finding: `Recurring low-rating themes: ${negativeTopics.map((topic) => `${topic.topic} (${topic.negative})`).join(', ')}.`,
    implication: 'Validate these issues with operations data and recent customer feedback before changing process.',
  });
  if (topicCounts.length) insights.push({
    audience: 'marketing', type: 'message_fit', priority: 'medium',
    finding: `Most-mentioned review themes: ${topicCounts.slice(0, 3).map((topic) => topic.topic).join(', ')}.`,
    implication: 'Use positively rated themes as evidence-led messaging; do not claim they are unique advantages.',
  });
  if (dated.length < 8) insights.push({
    audience: 'investor', type: 'data_quality', priority: 'high',
    finding: 'Too few dated review observations for a defensible review-activity forecast.',
    implication: 'Treat reputation metrics as a snapshot. Obtain longer time-series and financial records before valuation or lending decisions.',
  });

  const confidence = dated.length >= 30 && spanDays >= 90 ? 'moderate' : dated.length >= 8 && spanDays >= 28 ? 'low' : 'insufficient';
  return {
    generatedAt: asOf.toISOString(),
    methodology: 'Deterministic calculations over dated scraped review samples; no AI-generated numeric estimates.',
    sample: {
      collected: safeReviews.length,
      rawCollected: rawReviews.length,
      duplicatesRemoved: rawReviews.length - safeReviews.length,
      dated: dated.length,
      rated: ratings.length,
      coverageDays: round(spanDays, 1),
      firstReviewAt: firstAt == null ? null : new Date(firstAt).toISOString(),
      lastReviewAt: lastAt == null ? null : new Date(lastAt).toISOString(),
      isRepresentativeSample: false,
    },
    reputation: { sampleAverageRating: averageRating, sentiment: sentimentLabel, ratingDistribution: distribution, overallRating, sampleVsSnapshotDelta, overallReviewCount, sampleCoverageRatio },
    activity: { sampleReviewsPerWeek, peakReviewPostingHour, peakReviewPostingWeekday, weeklySeries: buckets },
    trend: { ratingSlopePerWeek, direction: ratingSlopePerWeek == null ? 'insufficient_data' : ratingSlopePerWeek > 0.03 ? 'improving' : ratingSlopePerWeek < -0.03 ? 'declining' : 'stable' },
    forecast: activityForecast,
    topics: topicCounts,
    insights,
    confidence,
    limitations: [
      'Google Maps review samples may be biased toward recent or selected reviews.',
      'Review posting time is not customer visit time or footfall.',
      'Review volume and sentiment do not establish revenue, profit, valuation, or creditworthiness.',
      'Relative dates are interpreted against the scrape timestamp; ambiguous dates are excluded.',
    ],
  };
}

export default { analyzeReviews };
