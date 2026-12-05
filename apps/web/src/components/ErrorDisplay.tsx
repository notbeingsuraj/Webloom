import { AlertCircle, WifiOff, RotateCcw, X } from 'lucide-react';
import Button from './ui/Button';
import { NormalizedError } from '../services/api';

interface ErrorDisplayProps {
  error: NormalizedError | Error | unknown;
  onRetry?: () => void;
  onDismiss?: () => void;
  variant?: 'inline' | 'toast' | 'modal';
  title?: string;
}

export function ErrorDisplay({ 
  error, 
  onRetry, 
  onDismiss, 
  variant = 'inline',
  title 
}: ErrorDisplayProps) {
  // Normalize if needed
  const normalized = error && typeof error === 'object' && 'code' in error 
    ? error as NormalizedError
    : { 
        code: 'INTERNAL_ERROR' as const, 
        message: error instanceof Error ? error.message : 'An unexpected error occurred',
        isRecoverable: false,
        status: 500,
      };

  const isNetworkError = normalized.code === 'NETWORK_ERROR';
  const isTimeout = normalized.code === 'TIMEOUT';
  const isRateLimited = normalized.code === 'RATE_LIMITED';
  const isServerError = ['INTERNAL_ERROR', 'BAD_GATEWAY', 'SERVICE_UNAVAILABLE'].includes(normalized.code);

  const Icon = isNetworkError ? WifiOff : isTimeout || isRateLimited || isServerError ? RotateCcw : AlertCircle;
  const showRetry = normalized.isRecoverable && onRetry;

  const baseStyles = {
    inline: 'rounded-[18px] border p-4',
    toast: 'fixed bottom-4 right-4 z-50 rounded-[18px] border p-4 shadow-lg max-w-md animate-slide-in',
    modal: 'rounded-[24px] p-6 max-w-md',
  };

  const borderColors = {
    inline: 'border-[#F0C5C2] bg-[#FDECEC]',
    toast: 'border-[#F0C5C2] bg-white shadow-[0_10px_40px_rgba(180,35,24,0.15)]',
    modal: 'border-[#F0C5C2] bg-white',
  };

  const textColors = 'text-[#B42318]';

  return (
    <div className={`${baseStyles[variant]} ${borderColors[variant]} flex flex-col gap-3`}>
      <div className="flex items-start gap-3">
        <div className="flex h-8 w-8 items-center justify-center rounded-full bg-[#F0C5C2] text-[#B42318] flex-shrink-0">
          <Icon className="h-4 w-4" />
        </div>
        <div className="flex-1 min-w-0">
          {title && <p className="font-medium {textColors}">{title}</p>}
          <p className={`mt-1 text-sm ${textColors}`}>{normalized.message}</p>
          {normalized.details && import.meta.env.DEV && (
            <details className="mt-2">
              <summary className="text-xs text-[#B42318]/70 cursor-pointer">Details</summary>
              <pre className="mt-1 text-[10px] bg-[#111111] text-[#E4E4E7] p-2 rounded overflow-auto max-h-32">
                {JSON.stringify(normalized.details, null, 2)}
              </pre>
            </details>
          )}
        </div>
        {onDismiss && (
          <button onClick={onDismiss} className="flex-shrink-0 p-1 text-[#B42318]/50 hover:text-[#B42318] transition">
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {showRetry && (
        <div className="flex items-center gap-2 pt-2">
          <Button size="sm" variant="primary" leadingIcon={<RotateCcw className="h-3.5 w-3.5" />} onClick={onRetry}>
            Try Again
          </Button>
          {isRateLimited && (
            <span className="text-xs text-[#B42318]/70">Waiting a moment may help</span>
          )}
          {isNetworkError && (
            <span className="text-xs text-[#B42318]/70">Check your internet connection</span>
          )}
        </div>
      )}
    </div>
  );
}

export default ErrorDisplay;