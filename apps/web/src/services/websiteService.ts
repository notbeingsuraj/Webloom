import api from './api';

export type DeploymentStatus = 
  | 'building' 
  | 'deploying' 
  | 'deployed' 
  | 'failed' 
  | 'running_local' 
  | 'stopped';

export interface GeneratedSite {
  slug: string;
  port?: number | null;
  localUrl?: string | null;        // http://localhost:port (dev only)
  publicUrl?: string | null;       // https://... (production)
  deploymentStatus: DeploymentStatus;
  status: string;                  // legacy: 'running' | 'stopped' | 'building'
  startedAt?: string | null;
  path?: string | null;
  pid?: number | null;
  buildLogs?: string | null;       // for failed status
  deployedAt?: string | null;
}

export interface GenerateWebsiteResponse {
  success: boolean;
  website?: GeneratedSite;
  websiteId?: string;
  localUrl?: string;
  publicUrl?: string;
  port?: number;
  status?: string;
  deploymentStatus?: DeploymentStatus;
  error?: string;
}

export interface GeneratePayload {
  googleMapsUrl?: string;
  /** Pre-analyzed business intelligence object (requires identity.name). */
  business?: unknown;
  name?: string;
  city?: string;
  state?: string;
  country?: string;
  latitude?: number;
  longitude?: number;
  strategy?: unknown;
  copy?: unknown;
  spec?: unknown;
}

/**
 * Helper to get the appropriate display URL based on environment.
 * In production: prefer publicUrl, fall back to localUrl
 * In development: prefer localUrl, fall back to publicUrl
 */
function getDisplayUrl(site: GeneratedSite): string | null {
  if (import.meta.env.PROD) {
    return site.publicUrl || site.localUrl;
  }
  return site.localUrl || site.publicUrl;
}

/**
 * Helper to get the display label for a site based on environment and status.
 */
function getDisplayLabel(site: GeneratedSite): string {
  if (import.meta.env.PROD) {
    return site.publicUrl ? 'Live' : 'Not deployed';
  }
  return site.localUrl ? 'Local preview' : 'Not running';
}

export const websiteService = {
  /** Generate a local website (from a Google Maps URL or pre-analyzed business). */
  async generate(payload: GeneratePayload, onStatus?: (message: string) => void) {
    onStatus?.('Generating website…');
    const response = await api.post<GenerateWebsiteResponse>('/website/generate', payload);
    onStatus?.('Website ready.');
    return response.data;
  },

  /** List all generated sites with status/port/url. */
  async list() {
    const response = await api.get<{ success: boolean; sites: GeneratedSite[] }>('/website/list');
    return response.data;
  },

  /** Start (or restart) a previously generated site. */
  async start(slug: string) {
    const response = await api.post<{ success: boolean; website: GeneratedSite }>(`/website/${slug}/start`);
    return response.data;
  },

  /** Stop a running generated site. */
  async stop(slug: string) {
    const response = await api.post<{ success: boolean; website: GeneratedSite }>(`/website/${slug}/stop`);
    return response.data;
  },

  /** Regenerate a site (rebuild + restart; optionally from a fresh URL). */
  async regenerate(slug: string, payload: GeneratePayload = {}) {
    const response = await api.post<{ success: boolean; website: GeneratedSite }>(`/website/${slug}/regenerate`, payload);
    return response.data;
  },

  /** Permanently delete a generated site. */
  async remove(slug: string) {
    const response = await api.delete<{ success: boolean; website: { slug: string; deleted: boolean } }>(`/website/${slug}`);
    return response.data;
  },

  /** Get the display URL for a site (environment-aware). */
  getDisplayUrl,

  /** Get the display label for a site (environment-aware). */
  getDisplayLabel,
};

export default websiteService;