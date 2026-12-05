import api from './api';
import type { LeadGeneratedWebsite } from '../types/websiteSpecification';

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
    providerTrace: Record<string, string | null | boolean>;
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
  // REMOVED: generatedWebsite (not in backend lead object; use websiteService instead)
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
 * The API wraps every response in an envelope: `{ success: true, data: ... }`.
 * Unwrap `data` here — in ONE place — so every consumer receives the payload
 * directly. Previously each caller unwrapped ad-hoc (or not at all), which made
 * envelope shape bugs easy to introduce and diagnose.
 */
type LeadEnvelope<T> = { success: boolean; data: T };

export const leadService = {
  _unwrap<T>(response: { data: LeadEnvelope<T> | T }): T {
    const body = response.data;
    // Envelope detection: a body with a `data` field AND no lead fields is the
    // wrapper. A lead object itself never has a top-level `data` key.
    if (body && typeof body === 'object' && 'data' in body && !('_id' in body)) {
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
      status: response.status,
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
    return this._unwrap<{ totalLeads: number; highPriority: number; websitesGenerated: number; contacted: number }>(response);
  },

  async generateBrandDNA(id: string) {
    const response = await api.post<{ success: true; data: unknown }>(`/leads/${id}/brand-dna`);
    return response.data;
  },

  /** Generate (or regenerate) the website specification for a lead. */
  async generateWebsiteSpec(id: string) {
    const response = await api.post<{
      success: boolean;
      data: LeadGeneratedWebsite;
    }>(`/leads/${id}/website-spec`);
    return response.data;
  },
};

export default leadService;