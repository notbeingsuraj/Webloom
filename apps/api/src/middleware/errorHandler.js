// apps/api/src/middleware/errorHandler.js

// Standard error codes (match API-CONTRACT-MAP.md Section 5.2)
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
};

// Map HTTP status to error code
export function statusToErrorCode(status) {
  switch (status) {
    case 400: return ERROR_CODES.VALIDATION_ERROR;
    case 401: return ERROR_CODES.UNAUTHORIZED;
    case 403: return ERROR_CODES.FORBIDDEN;
    case 404: return ERROR_CODES.NOT_FOUND;
    case 408: return ERROR_CODES.TIMEOUT;
    case 429: return ERROR_CODES.RATE_LIMITED;
    case 500: return ERROR_CODES.INTERNAL_ERROR;
    case 502: return ERROR_CODES.BAD_GATEWAY;
    case 503: return ERROR_CODES.SERVICE_UNAVAILABLE;
    default: return status >= 500 ? ERROR_CODES.INTERNAL_ERROR : ERROR_CODES.VALIDATION_ERROR;
  }
}

// Create standardized error response
export function createErrorResponse(error, status = 500, details = null) {
  const code = error.code || statusToErrorCode(status);
  const message = error.safeMessage || error.message || 'An unexpected error occurred';
  
  return {
    success: false,
    error: code,
    code,
    message,
    details: details || (error.details ? { ...error.details } : undefined),
    status,
  };
}

// 404 handler
export function notFound(req, res, next) {
  res.status(404).json(createErrorResponse(
    { message: `Route ${req.method} ${req.path} not found` },
    404
  ));
}

// Main error handler
export function errorHandler(err, req, res, next) {
  console.error('[API Error]', {
    path: req.path,
    method: req.method,
    error: err.message,
    stack: process.env.NODE_ENV === 'development' ? err.stack : undefined,
    code: err.code,
    status: err.status,
  });

  // Handle known error types with status codes
  const status = err.status || err.statusCode || 500;
  const details = err.details || err.errors || undefined;

  // Validation errors (express-validator, zod, etc.)
  if (err.name === 'ValidationError' || err.code === 'VALIDATION_ERROR') {
    return res.status(400).json(createErrorResponse(err, 400, details));
  }

  // Unauthorized
  if (err.name === 'UnauthorizedError' || status === 401) {
    return res.status(401).json(createErrorResponse(err, 401));
  }

  // Forbidden
  if (status === 403) {
    return res.status(403).json(createErrorResponse(err, 403));
  }

  // Not found
  if (status === 404) {
    return res.status(404).json(createErrorResponse(err, 404));
  }

  // Rate limited
  if (status === 429) {
    return res.status(429).json(createErrorResponse(err, 429));
  }

  // Service unavailable (provider errors)
  if (status === 503 || err.code === 'SERVICE_UNAVAILABLE') {
    return res.status(503).json(createErrorResponse(err, 503, details));
  }

  // Timeout
  if (status === 408 || err.code === 'TIMEOUT') {
    return res.status(408).json(createErrorResponse(err, 408));
  }

  // Bad gateway
  if (status === 502) {
    return res.status(502).json(createErrorResponse(err, 502));
  }

  // Internal server error (default)
  return res.status(500).json(createErrorResponse(err, 500, details));
}

export default { errorHandler, notFound, createErrorResponse, ERROR_CODES, statusToErrorCode };