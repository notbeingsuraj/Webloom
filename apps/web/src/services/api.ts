import axios, { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';

// Type for import.meta.env
interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_API_DEBUG?: string;
  readonly DEV?: boolean;
  readonly PROD?: boolean;
}

// Extend ImportMeta to include env
declare global {
  interface ImportMeta {
    readonly env: ImportMetaEnv;
  }
}

// Error codes mapping (from API-CONTRACT-MAP.md Section 5.2)
export const ERROR_CODES = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  408: 'TIMEOUT',
  429: 'RATE_LIMITED',
  500: 'INTERNAL_ERROR',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
} as const;

export type HttpErrorCode = typeof ERROR_CODES[keyof typeof ERROR_CODES];

// Additional error codes for non-HTTP errors
export type ErrorCode = HttpErrorCode | 'PARSE_ERROR' | 'NETWORK_ERROR' | 'TIMEOUT';

export interface NormalizedError {
  success: false;
  error: string;
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
  status: number;
}

/**
 * Normalizes an Axios error to a consistent shape
 */
export function normalizeError(error: unknown): NormalizedError {
  const isDev = import.meta.env.DEV === true;

  if (axios.isAxiosError(error)) {
    const axiosError = error as AxiosError;
    const status = axiosError.response?.status ?? 0;
    const code = (ERROR_CODES as Record<number, ErrorCode>)[status] ?? 
      (axiosError.code === 'ECONNABORTED' ? 'TIMEOUT' : 
       axiosError.message === 'Network Error' ? 'NETWORK_ERROR' : 
       'PARSE_ERROR');

    const responseData = axiosError.response?.data as Record<string, unknown> | undefined;
    const message = (responseData?.message as string) ?? 
      (responseData?.error as string) ?? 
      axiosError.message ?? 
      'An unexpected error occurred';

    const details = isDev ? { 
      ...responseData, 
      stack: axiosError.stack,
      config: {
        url: axiosError.config?.url,
        method: axiosError.config?.method,
        baseURL: axiosError.config?.baseURL,
      }
    } : undefined;

    return {
      success: false,
      error: message,
      code,
      message,
      details,
      status,
    };
  }

  // Non-Axios errors
  const message = error instanceof Error ? error.message : 'An unexpected error occurred';
  return {
    success: false,
    error: message,
    code: 'PARSE_ERROR',
    message,
    details: isDev ? { stack: error instanceof Error ? error.stack : undefined } : undefined,
    status: 0,
  };
}

/**
 * Resolves the base URL based on environment
 * - Production: uses VITE_API_URL (required)
 * - Development: uses relative /api (uses Vite proxy)
 * - Fallback: uses /api (never localhost in production code path)
 */
function resolveBaseURL(): string {
  const env = import.meta.env as ImportMetaEnv;
  
  // Production: VITE_API_URL must be set
  if (env.VITE_API_URL) {
    return env.VITE_API_URL.replace(/\/+$/, ''); // Strip trailing slashes
  }
  
  // Development: use relative path for Vite proxy
  if (env.DEV) {
    return '/api';
  }
  
  // Production fallback (no VITE_API_URL set) - use relative path
  // This will fail at runtime if backend isn't on same origin, which is correct behavior
  return '/api';
}

/**
 * Creates a UUID for request tracing
 */
function generateRequestId(): string {
  return crypto.randomUUID();
}

/**
 * Creates the environment-aware Axios instance
 */
function createApiInstance(): AxiosInstance {
  const baseURL = resolveBaseURL();
  
  const instance = axios.create({
    baseURL,
    timeout: 30_000, // 30 seconds
    headers: {
      'Content-Type': 'application/json',
    },
  });

  // Request interceptor: add auth headers and request ID
  instance.interceptors.request.use(
    (config: InternalAxiosRequestConfig) => {
      // Add request ID for tracing
      config.headers['X-Request-ID'] = generateRequestId();
      
      // Add Authorization header from token store (future-proof)
      // Token can be stored in Zustand store or localStorage
      // For now, we'll check localStorage as a simple implementation
      if (typeof window !== 'undefined') {
        const token = localStorage.getItem('authToken');
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
      }
      
      // Debug logging in development
      if (import.meta.env.VITE_API_DEBUG === 'true') {
        console.log('[API Request]', {
          method: config.method?.toUpperCase(),
          url: config.url,
          baseURL: config.baseURL,
          headers: config.headers,
        });
      }
      
      return config;
    },
    (error) => {
      if (import.meta.env.VITE_API_DEBUG === 'true') {
        console.error('[API Request Error]', normalizeError(error));
      }
      return Promise.reject(error);
    }
  );

  // Response interceptor: unwrap data, normalize errors
  instance.interceptors.response.use(
    (response) => {
      // Debug logging in development
      if (import.meta.env.VITE_API_DEBUG === 'true') {
        console.log('[API Response]', {
          status: response.status,
          url: response.config.url,
          data: response.data,
        });
      }
      
      // Unwrap response: return response.data directly
      // The backend uses { success: true, data: {...} } envelope
      return response.data;
    },
    (error: AxiosError) => {
      // Normalize error to consistent shape
      const normalizedError = normalizeError(error);
      
      // Debug logging in development
      if (import.meta.env.VITE_API_DEBUG === 'true') {
        console.error('[API Response Error]', normalizedError);
      }
      
      // In production, sanitize error (no stack traces, no internal details)
      if (import.meta.env.PROD) {
        // Remove sensitive details
        delete normalizedError.details;
      }
      
      // Reject with normalized error so callers can catch it
      return Promise.reject(normalizedError);
    }
  );

  return instance;
}

// Create and export the singleton instance
export const api = createApiInstance();

export default api;