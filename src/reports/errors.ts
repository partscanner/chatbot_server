/**
 * Typed errors for reporting system
 */

/**
 * Base error class for report-related errors
 */
export class ReportError extends Error {
  constructor(
    message: string,
    public readonly context?: Record<string, unknown>
  ) {
    super(message);
    this.name = 'ReportError';
  }

  /**
   * Convert to JSON-safe object for API responses
   */
  toJSON(): { error: string; details?: Record<string, unknown> } {
    return {
      error: this.message,
      details: this.context,
    };
  }
}

/**
 * Error thrown when writing Excel or CSV files fails
 */
export class ReportWriteError extends ReportError {
  constructor(
    message: string,
    public readonly outPath: string,
    public readonly sheetName?: string,
    context?: Record<string, unknown>
  ) {
    super(message, { outPath, sheetName, ...context });
    this.name = 'ReportWriteError';
  }
}

/**
 * Error thrown when path or filename operations fail
 */
export class PathError extends ReportError {
  constructor(message: string, context?: Record<string, unknown>) {
    super(message, context);
    this.name = 'PathError';
  }
}

/**
 * Error thrown when environment validation fails
 */
export class EnvError extends ReportError {
  constructor(
    message: string,
    public readonly variable?: string,
    context?: Record<string, unknown>
  ) {
    super(message, { variable, ...context });
    this.name = 'EnvError';
  }
}

/**
 * Error thrown when mailer operations fail
 */
export class MailerError extends ReportError {
  constructor(
    message: string,
    public readonly recipient?: string,
    context?: Record<string, unknown>
  ) {
    super(message, { recipient, ...context });
    this.name = 'MailerError';
  }
}

/**
 * Map typed error to HTTP status code
 */
export function errorToStatusCode(err: Error): number {
  if (err instanceof PathError) return 400;
  if (err instanceof EnvError) return 500;
  if (err instanceof ReportWriteError) return 500;
  if (err instanceof MailerError) return 500;
  if (err instanceof ReportError) return 400;
  return 500;
}

/**
 * Map error to JSON response (strips stack traces)
 */
export function errorToResponse(err: Error): { error: string; details?: Record<string, unknown> } {
  if (err instanceof ReportError) {
    return err.toJSON();
  }
  return { error: err.message || 'Internal Server Error' };
}

