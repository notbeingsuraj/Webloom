import api from './api';

/**
 * Full Lead interface matching backend leads.js response exactly.
 * Backend fields: _id, leadName, internalNotes, customInstructions, status,
 * source, businessName, businessCategory, location, contact, businessData,
 * analysis, opportunityScore, createdAt, updatedAt
 */
export interface Lead {
  _id: string;
  leadName: string | null;
  internalNotes: string;
  customInstructions: string;
  status: 'new' | 'qualified' | 'contacted' | 'won' | 'lost';
  source: {
    googleMapsUrl: string;
    extractedAt: string;
    providerTrace: Record<string, unknown>;
    validation: { issues: Array<{ field: string; message: string; severity: string }> };
  };
  businessName: string | null;
  businessCategory: string | null;
  location: { address: string | null; city: string | null; state: string | null; country: string | null; coordinates: { lat: number; lng: number } | null } | null;
  contact: { phone: string | null; email: string | null; website: string | null } | null;
  businessData: {
    rating: number | null;
    reviewCount: number | null;
    services: string[];
    openingHours: Record<string, unknown> | null;
    trustSignals: string[];
    facts: string[];
    unknowns: string[];
    reputation: {
      rating: number | null;
      reviewCount: number | null;
      reviews: Array<{
        rating: number | null;
        text: string | null;
        author: string | null;
        publishedAt: string | null;
        source: string;
        sourceUrl: string | null;
        provenance: string | null;
        confidence: number;
        verified: boolean;
        evidenceSnippet: string | null;
      }>;
      reviewSummary: string | null;
      sentiment: { label: string; positive: number; negative: number; neutral: number } | null;
      themes: Array<{ theme: string; confidence: number; reviewCount: number; example: string | null } | string>;
      provenance: string | null;
      confidence: number | null;
      status: 'verified' | 'source_extracted' | 'ai_extracted_from_evidence' | 'partial' | 'unavailable' | 'conflicting' | null;
      source: string | null;
    } | null;
    reviews: Array<{
      rating: number | null;
      text: string | null;
      author: string | null;
      publishedAt: string | null;
      source: string;
      sourceUrl: string | null;
      provenance: string | null;
      confidence: number;
      verified: boolean;
      evidenceSnippet: string | null;
    }> | null;
    reviewSummary: string | null;
  };
  analysis: {
    businessData: unknown;
    brandDNA: unknown | null;
    audit: unknown | null;
    brandStrategyStatus: string;
    brandStrategyError?: { category: string; message: string } | null;
    auditStatus?: string;
    enrichmentStatus?: 'complete' | 'partial';
    scrapeStats?: {
      source: string;
      rating: number | null;
      reviewCount: number | null;
      reviewSamples: number;
      hasPhone: boolean;
      hasWebsite: boolean;
      hasAddress: boolean;
      hasHours: boolean;
      availableFields: number;
      totalFields: number;
    };
    extractedAt: string;
    refreshedAt?: string;
    metrics: {
      trustSignals: Array<string | { type: string; value: unknown; source: string | null; verified: boolean; verification: string | null; confidence: number | null }> | null;
      facts: Array<{ claim: string; source: string; verified: boolean }>;
      unknowns: string[];
      digitalPresence: Record<string, unknown>;
      positioning: unknown;
      source: unknown;
    };
  };
  opportunityScore: {
    total: number;
    priority: 'high' | 'medium' | 'low';
    status: 'complete' | 'preliminary';
    explanation: string;
  };
  createdAt: string;
  updatedAt: string;
}

/**
 * Minimal lead type for list views (from pagination response).
 * Matches backend minimal lead shape from GET /api/leads
 */
export interface LeadListItem {
  _id: string;
  businessName: string | null;
  businessCategory: string | null;
  status: string;
  opportunityScore: { total: number; priority: string; status?: string; explanation?: string };
  location: { address: string | null; city: string | null; state: string | null; country: string | null; coordinates: { lat: number; lng: number } | null } | null;
  contact: { phone: string | null; email: string | null; website: string | null } | null;
  businessData: { rating: number | null; reviewCount: number | null; services: string[]; trustSignals: string[]; facts: string[]; unknowns: string[] } | null;
  createdAt: string;
}

/**
 * Paginated response type matching backend.
 */
export interface PaginatedResponse<T> {
  success: true;
  data: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface CreateLeadData {
  googleMapsUrl: string;
  leadName?: string;
  internalNotes?: string;
  customInstructions?: string;
  forceRefresh?: boolean;
}

/**
 * Options for createLead. `signal` allows the caller to abort the request
 * (e.g. on unmount). `timeoutMs` overrides the axios default per request —
 * the analysis pipeline legitimately takes 20-60+ seconds.
 */
export interface CreateLeadOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * api.ts response interceptor already unwraps successful { success, data }
 * envelopes. This helper accepts that raw payload, while remaining compatible
 * with an AxiosResponse or an envelope returned by older callers.
 */
type LeadEnvelope<T> = { success: boolean; data: T };

export const leadService = {
  _unwrap<T>(response: unknown): T {
    if (!response || typeof response !== 'object') return response as T;

    // Support a raw AxiosResponse when a caller bypasses the interceptor.
    let body: any = response;
    if ('data' in body && 'status' in body && 'config' in body) {
      body = body.data;
    }

    // Support an API envelope, but do not unwrap ordinary domain objects.
    if (
      body &&
      typeof body === 'object' &&
      'success' in body &&
      'data' in body
    ) {
      return (body as LeadEnvelope<T>).data;
    }

    return body as T;
  },

  async createLead(data: CreateLeadData, options?: CreateLeadOptions) {
    const startedAt = Date.now();
    const requestId =
      typeof crypto !== 'undefined' && 'randomUUID' in crypto
        ? crypto.randomUUID()
        : `lead-${startedAt}-${Math.random().toString(36).slice(2, 10)}`;

    console.debug('[leadService] analysis start', {
      requestId,
      url: `/leads`,
      method: 'POST',
      startedAt: new Date(startedAt).toISOString(),
      googleMapsUrl: data.googleMapsUrl,
      timeoutMs: options?.timeoutMs ?? 'default(5m)',
      signal: options?.signal ? 'provided' : 'none',
    });

    const response = await api.post('/leads', data, {
      signal: options?.signal,
      timeout: options?.timeoutMs,
    });

    const elapsedMs = Date.now() - startedAt;
    const payload = this._unwrap<Lead>(response);
    // brandDNA/audit may be top-level (envelope during migration) or nested
    // under analysis (current backend shape). Log defensively.
    const anyPayload = payload as any;
    const brandDNA = anyPayload?.brandDNA ?? anyPayload?.analysis?.brandDNA;
    const audit = anyPayload?.audit ?? anyPayload?.analysis?.audit;
    console.debug('[leadService] analysis response', {
      requestId,
      responseShape: 'interceptor-unwrapped-payload',
      elapsedMs,
      elapsed: `${(elapsedMs / 1000).toFixed(1)}s`,
      payloadShape: {
        keys: payload ? Object.keys(payload) : null,
        hasId: !!payload?._id,
        _id: payload?._id,
        hasAnalysis: !!payload?.analysis,
        hasBrandDNA: !!brandDNA,
        hasAudit: !!audit,
        hasOpportunityScore: !!payload?.opportunityScore,
      },
    });
    return payload;
  },

  async getLeads(params?: { page?: number; limit?: number; status?: string }) {
    const response = await api.get<PaginatedResponse<LeadListItem>>('/leads', { params });
    // Interceptor unwraps to { data: LeadListItem[], pagination: {...} }
    return response; // returns { data, pagination }
  },

  async getLead(id: string) {
    const response = await api.get(`/leads/${id}`);
    return this._unwrap<Lead>(response); // returns full Lead object
  },

  async updateLead(id: string, data: Partial<Lead>) {
    const response = await api.put(`/leads/${id}`, data);
    return this._unwrap<Lead>(response);
  },

  async deleteLead(id: string) {
    const response = await api.delete(`/leads/${id}`);
    return this._unwrap<{ message?: string; deleted?: boolean }>(response);
  },

  async getDashboardStats() {
    const response = await api.get('/leads/stats/dashboard');
    return this._unwrap<{ totalLeads: number; highPriority: number; auditsCompleted: number; contacted: number }>(response);
  },

  async generateBrandDNA(id: string) {
    const response = await api.post(`/leads/${id}/brand-dna`);
    return this._unwrap<unknown>(response);
  },


};

export default leadService;