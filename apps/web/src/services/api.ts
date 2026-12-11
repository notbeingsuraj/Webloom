import axios, { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

interface ImportMetaEnv {
  readonly VITE_API_URL?: string;
  readonly VITE_API_DEBUG?: string;
}

// Standard error codes (must match backend ERROR_CODES)
export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  TIMEOUT: 'TIMEOUT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  BAD_GATEWAY: 'BAD_GATEWAY',
  SERVICE_UNAVAILABLE: 'SERVICE_UNAVAILABLE',
  NETWORK_ERROR: 'NETWORK_ERROR',
  PARSE_ERROR: 'PARSE_ERROR',
} as const;

export type ErrorCode = typeof ERROR_CODES[keyof typeof ERROR_CODES];

export interface NormalizedError {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
  status: number;
  isRecoverable: boolean;
  originalError?: Error;
}

// User-friendly messages for each error code
const ERROR_MESSAGES: Record<ErrorCode, string> = {
  [ERROR_CODES.VALIDATION_ERROR]: 'Please check your input and try again.',
  [ERROR_CODES.UNAUTHORIZED]: 'Your session has expired. Please sign in again.',
  [ERROR_CODES.FORBIDDEN]: "You don't have permission to perform this action.",
  [ERROR_CODES.NOT_FOUND]: 'The requested resource was not found.',
  [ERROR_CODES.TIMEOUT]: 'The request timed out. Please try again.',
  [ERROR_CODES.RATE_LIMITED]: 'Too many requests. Please wait a moment and try again.',
  [ERROR_CODES.INTERNAL_ERROR]: 'Something went wrong on our end. Please try again.',
  [ERROR_CODES.BAD_GATEWAY]: 'Service temporarily unavailable. Please try again.',
  [ERROR_CODES.SERVICE_UNAVAILABLE]: 'Service temporarily unavailable. Please try again later.',
  [ERROR_CODES.NETWORK_ERROR]: 'Network error. Please check your connection and try again.',
  [ERROR_CODES.PARSE_ERROR]: 'Invalid response from server. Please try again.',
};

// Recoverable error codes (should show retry button)
const RECOVERABLE_CODES: ErrorCode[] = [
  ERROR_CODES.TIMEOUT,
  ERROR_CODES.RATE_LIMITED,
  ERROR_CODES.INTERNAL_ERROR,
  ERROR_CODES.BAD_GATEWAY,
  ERROR_CODES.SERVICE_UNAVAILABLE,
  ERROR_CODES.NETWORK_ERROR,
];

// Base URL resolution
const getBaseURL = (): string => {
  const env = import.meta.env as ImportMetaEnv;
  if (env.VITE_API_URL) {
    return env.VITE_API_URL.replace(/\/+$/, '');
  }
  if (import.meta.env.DEV) {
    return '/api'; // Uses Vite proxy
  }
  return '/api'; // Production fallback (relative)
};

const api = axios.create({
  baseURL: getBaseURL(),
  timeout: 30000, // 30 seconds
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor: add auth header, request ID
api.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    // Add request ID for tracing
    config.headers['X-Request-ID'] = crypto.randomUUID();
    
    // Add auth token if available (future-proof)
    // const token = useAuthStore.getState().token;
    // if (token) config.headers.Authorization = `Bearer ${token}`;
    
    if (import.meta.env.VITE_API_DEBUG === 'true') {
      console.log('[API Request]', config.method?.toUpperCase(), config.url, config.data);
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: normalize errors, unwrap success data
api.interceptors.response.use(
  (response: AxiosResponse) => {
    if (import.meta.env.VITE_API_DEBUG === 'true') {
      console.log('[API Response]', response.status, response.config.url, response.data);
    }
    // Preserve pagination metadata when an endpoint returns a paginated envelope.
    // Other endpoints still receive their data payload directly.
    if (response.data && typeof response.data === 'object' && response.data.success === true) {
      if (response.data.meta?.pagination) {
        return { data: response.data.data, ...response.data.meta };
      }
      return response.data.data;
    }
    return response.data;
  },
  (error: AxiosError) => {
    let normalized: NormalizedError;

    if (!error.response) {
      // Network error, timeout, or canceled
      if (error.code === 'ECONNABORTED' || error.message.includes('timeout')) {
        normalized = {
          code: ERROR_CODES.TIMEOUT,
          message: ERROR_MESSAGES[ERROR_CODES.TIMEOUT],
          status: 408,
          isRecoverable: true,
          originalError: error,
        };
      } else if (error.message === 'Network Error' || error.code === 'ERR_NETWORK') {
        normalized = {
          code: ERROR_CODES.NETWORK_ERROR,
          message: ERROR_MESSAGES[ERROR_CODES.NETWORK_ERROR],
          status: 0,
          isRecoverable: true,
          originalError: error,
        };
      } else {
        normalized = {
          code: ERROR_CODES.NETWORK_ERROR,
          message: ERROR_MESSAGES[ERROR_CODES.NETWORK_ERROR],
          status: 0,
          isRecoverable: true,
          originalError: error,
        };
      }
    } else {
      // HTTP error response
      const status = error.response.status;
      const data = error.response.data as any;
      
      // Try to extract backend error code and message
      const backendCode = data?.code || data?.error;
      const backendMessage = data?.message || data?.error;
      
      // Map status to error code
      let code: ErrorCode;
      switch (status) {
        case 400: code = ERROR_CODES.VALIDATION_ERROR; break;
        case 401: code = ERROR_CODES.UNAUTHORIZED; break;
        case 403: code = ERROR_CODES.FORBIDDEN; break;
        case 404: code = ERROR_CODES.NOT_FOUND; break;
        case 408: code = ERROR_CODES.TIMEOUT; break;
        case 429: code = ERROR_CODES.RATE_LIMITED; break;
        case 500: code = ERROR_CODES.INTERNAL_ERROR; break;
        case 502: code = ERROR_CODES.BAD_GATEWAY; break;
        case 503: code = ERROR_CODES.SERVICE_UNAVAILABLE; break;
        default: code = status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.VALIDATION_ERROR;
      }

      // Use backend message if available and safe
      const message = (status < 500 && backendMessage && typeof backendMessage === 'string' && backendMessage.length < 200)
        ? backendMessage
        : ERROR_MESSAGES[code];

      normalized = {
        code,
        message,
        details: data?.details,
        status,
        isRecoverable: RECOVERABLE_CODES.includes(code),
        originalError: error,
      };
    }

    // Log in development
    if (import.meta.env.DEV) {
      console.error('[API Error]', {
        url: error.config?.url,
        method: error.config?.method,
        status: normalized.status,
        code: normalized.code,
        message: normalized.message,
        original: error.message,
      });
    }

    // Attach normalized error to Axios error for downstream access
    const enhancedError = new Error(normalized.message) as AxiosError & { normalized: NormalizedError };
    enhancedError.normalized = normalized;
    enhancedError.response = error.response;
    enhancedError.config = error.config;

    return Promise.reject(enhancedError);
  }
);

// Helper to normalize any error (for use in components)
export function normalizeError(error: unknown): NormalizedError {
  if (error && typeof error === 'object' && 'normalized' in error) {
    return (error as any).normalized as NormalizedError;
  }
  if (axios.isAxiosError(error)) {
    // Should have been normalized by interceptor, but handle edge cases
    return {
      code: ERROR_CODES.INTERNAL_ERROR,
      message: ERROR_MESSAGES[ERROR_CODES.INTERNAL_ERROR],
      status: error.response?.status || 500,
      isRecoverable: false,
      originalError: error,
    };
  }
  return {
    code: ERROR_CODES.INTERNAL_ERROR,
    message: ERROR_MESSAGES[ERROR_CODES.INTERNAL_ERROR],
    status: 500,
    isRecoverable: false,
    originalError: error instanceof Error ? error : undefined,
  };
}

export default api;