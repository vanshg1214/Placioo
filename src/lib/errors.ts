export type AppErrorCode =
  | "not_found"
  | "conflict"
  | "limit_reached"
  | "storage"
  | "unauthorized"
  | "forbidden"
  | "email_not_confirmed"
  | "captcha_failed"
  | "suspended"
  | "invalid_input"
  | "invalid_credentials"
  | "email_taken"
  | "weak_password"
  | "rate_limited"
  | "network"
  | "unknown";

/**
 * Error thrown by the data layer. `message` is always safe to show to users;
 * the original error (if any) is preserved on `cause` for debugging.
 */
export class AppError extends Error {
  readonly code: AppErrorCode;

  constructor(code: AppErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "AppError";
    this.code = code;
  }
}

const DEFAULT_MESSAGE = "Something went wrong. Please try again.";

/** Returns a user-presentable message for any thrown value. */
export function getErrorMessage(error: unknown): string {
  if (error instanceof AppError) return error.message;
  return DEFAULT_MESSAGE;
}
