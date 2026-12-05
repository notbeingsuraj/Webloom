import { useCallback } from 'react';
import { normalizeError, NormalizedError, ERROR_CODES } from '../services/api';

export function useApiError() {
  const getErrorInfo = useCallback((error: unknown): NormalizedError => {
    return normalizeError(error);
  }, []);

  const getErrorMessage = useCallback((error: unknown): string => {
    return normalizeError(error).message;
  }, []);

  const isRecoverable = useCallback((error: unknown): boolean => {
    return normalizeError(error).isRecoverable;
  }, []);

  const getErrorCode = useCallback((error: unknown): string => {
    return normalizeError(error).code;
  }, []);

  // Check for specific error types
  const isAuthError = useCallback((error: unknown): boolean => {
    return normalizeError(error).code === ERROR_CODES.UNAUTHORIZED;
  }, []);

  const isNotFound = useCallback((error: unknown): boolean => {
    return normalizeError(error).code === ERROR_CODES.NOT_FOUND;
  }, []);

  const isValidationError = useCallback((error: unknown): boolean => {
    return normalizeError(error).code === ERROR_CODES.VALIDATION_ERROR;
  }, []);

  const isRateLimited = useCallback((error: unknown): boolean => {
    return normalizeError(error).code === ERROR_CODES.RATE_LIMITED;
  }, []);

  return {
    getErrorInfo,
    getErrorMessage,
    isRecoverable,
    getErrorCode,
    isAuthError,
    isNotFound,
    isValidationError,
    isRateLimited,
  };
}