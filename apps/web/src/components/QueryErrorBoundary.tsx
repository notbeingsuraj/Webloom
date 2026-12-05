import { useQueryErrorResetBoundary } from '@tanstack/react-query';
import { ErrorBoundary } from 'react-error-boundary';
import { AlertTriangle, RefreshCw, Home } from 'lucide-react';
import Button from './ui/Button';

interface ErrorFallbackProps {
  error: Error;
  resetErrorBoundary: () => void;
}

function ErrorFallback({ error, resetErrorBoundary }: ErrorFallbackProps) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      <div className="text-center max-w-md">
        <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#FDECEC]">
          <AlertTriangle className="h-8 w-8 text-[#B42318]" />
        </div>
        <h1 className="mt-4 text-xl font-semibold text-[#111111]">Something went wrong</h1>
        <p className="mt-2 text-sm text-[#6E6E73]">
          {import.meta.env.DEV ? error.message : 'An unexpected error occurred. Please try again.'}
        </p>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <Button variant="primary" leadingIcon={<RefreshCw className="h-4 w-4" />} onClick={resetErrorBoundary}>
            Try Again
          </Button>
          <Button variant="secondary" leadingIcon={<Home className="h-4 w-4" />} onClick={() => window.location.href = '/'}>
            Go to Dashboard
          </Button>
        </div>
        {import.meta.env.DEV && (
          <details className="mt-4 text-left">
            <summary className="text-xs text-[#6E6E73] cursor-pointer">Error Details</summary>
            <pre className="mt-2 text-[10px] bg-[#111111] text-[#E4E4E7] p-3 rounded overflow-auto max-h-48">
              {error.stack}
            </pre>
          </details>
        )}
      </div>
    </div>
  );
}

export function QueryErrorBoundary({ children }: { children: React.ReactNode }) {
  const resetErrorBoundary = useQueryErrorResetBoundary();

  return (
    <ErrorBoundary
      fallbackRender={({ resetErrorBoundary: reset }) => (
        <ErrorFallback error={new Error('Query error')} resetErrorBoundary={reset} />
      )}
      onReset={resetErrorBoundary}
    >
      {children}
    </ErrorBoundary>
  );
}

export default QueryErrorBoundary;