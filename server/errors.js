/**
 * Typed API errors so every failure reaches the browser with a stable code.
 */
export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export const badRequest = (message, details) => new ApiError(400, 'bad_request', message, details);
export const unauthorized = (message = 'Sign in to continue.') => new ApiError(401, 'auth_required', message);
export const notFound = (message = 'Not found.') => new ApiError(404, 'not_found', message);
export const notConfigured = (message, code = 'provider_not_configured') => new ApiError(503, code, message);
export const upstreamError = (message, code = 'provider_error') => new ApiError(502, code, message);
