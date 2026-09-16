import type { Context } from 'hono';

export class ApiError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
  }
}

export const Errors = {
  badRequest: (msg = 'Invalid request.', details?: unknown) => new ApiError(400, 'BAD_REQUEST', msg, details),
  unauthorized: (msg = 'Authentication required.') => new ApiError(401, 'UNAUTHORIZED', msg),
  forbidden: (msg = 'You do not have permission to perform this action.') => new ApiError(403, 'FORBIDDEN', msg),
  disabled: (msg = 'This account has been disabled. Contact your administrator.') => new ApiError(403, 'ACCOUNT_DISABLED', msg),
  mfaRequired: (msg = 'Multi-factor authentication is required for your role. Enroll a TOTP factor to continue.') => new ApiError(403, 'MFA_REQUIRED', msg),
  notFound: (msg = 'Resource not found.') => new ApiError(404, 'NOT_FOUND', msg),
  conflict: (msg = 'The resource already exists or conflicts with current state.') => new ApiError(409, 'CONFLICT', msg),
  tooMany: (msg = 'Too many requests. Try again later.') => new ApiError(429, 'RATE_LIMITED', msg),
  internal: (msg = 'An unexpected error occurred.') => new ApiError(500, 'INTERNAL', msg),
};

export function success(c: Context, data: unknown, status = 200) {
  return c.json({ success: true, data }, status as 200);
}

export function errorBody(code: string, message: string, details?: unknown) {
  return { success: false, error: { code, message, ...(details ? { details } : {}) } };
}

export function handleApiError(err: unknown) {
  if (err instanceof ApiError) return err;
  if (typeof err === 'object' && err !== null && 'code' in err && (err as { code: string }).code === '23505') {
    return Errors.conflict('A record with these unique values already exists.');
  }
  // Log server-side, 3atan ma n-expose internals lel client abadan.
  console.error('[api:unhandled]', err);
  return Errors.internal();
}
