import type { ClientErrorStatusCode, ServerErrorStatusCode } from 'hono/utils/http-status';

export const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  OAUTH_ERROR: 'OAUTH_ERROR',
  UPSTREAM_ERROR: 'UPSTREAM_ERROR',
  INVALID_TOKEN: 'INVALID_TOKEN',
  TOKEN_EXPIRED: 'TOKEN_EXPIRED',
} as const;

export class AppError extends Error {
  constructor(
    public statusCode: ClientErrorStatusCode | ServerErrorStatusCode,
    public code: string,
    message: string,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const Errors = {
  validation: (message: string) => new AppError(400, ErrorCodes.VALIDATION_ERROR, message),

  unauthorized: (message: string = 'Authentication required') =>
    new AppError(401, ErrorCodes.UNAUTHORIZED, message),

  forbidden: (message: string = 'Access denied') =>
    new AppError(403, ErrorCodes.FORBIDDEN, message),

  notFound: (resource: string, message = `${resource} not found`) =>
    new AppError(404, ErrorCodes.NOT_FOUND, message),

  conflict: (message: string, details?: Record<string, unknown>) =>
    new AppError(409, ErrorCodes.CONFLICT, message, details),

  internal: (message: string = 'Internal server error') =>
    new AppError(500, ErrorCodes.INTERNAL_ERROR, message),

  oauth: (message: string) => new AppError(502, ErrorCodes.OAUTH_ERROR, message),
  upstream: (message: string) => new AppError(502, ErrorCodes.UPSTREAM_ERROR, message),

  invalidToken: () => new AppError(401, ErrorCodes.INVALID_TOKEN, 'Invalid token'),

  tokenExpired: () => new AppError(401, ErrorCodes.TOKEN_EXPIRED, 'Token expired'),
};
