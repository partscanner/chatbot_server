/**
 * Typed errors for reporting system
 */

/**
 * Base error class for report-related errors
 */
export class ReportError extends Error {
  constructor(message, context) {
    super(message);
    this.name = 'ReportError';
    this.context = context;
  }

  /**
   * Convert to JSON-safe object for API responses
   */
  toJSON() {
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
  constructor(message, outPath, sheetName, context) {
    super(message, { outPath, sheetName, ...context });
    this.name = 'ReportWriteError';
    this.outPath = outPath;
    this.sheetName = sheetName;
  }
}

/**
 * Error thrown when path or filename operations fail
 */
export class PathError extends ReportError {
  constructor(message, context) {
    super(message, context);
    this.name = 'PathError';
  }
}

/**
 * Error thrown when environment validation fails
 */
export class EnvError extends ReportError {
  constructor(message, variable, context) {
    super(message, { variable, ...context });
    this.name = 'EnvError';
    this.variable = variable;
  }
}

/**
 * Error thrown when mailer operations fail
 */
export class MailerError extends ReportError {
  constructor(message, recipient, context) {
    super(message, { recipient, ...context });
    this.name = 'MailerError';
    this.recipient = recipient;
  }
}

/**
 * Map typed error to HTTP status code
 */
export function errorToStatusCode(err) {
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
export function errorToResponse(err) {
  if (err instanceof ReportError) {
    return err.toJSON();
  }
  return { error: err.message || 'Internal Server Error' };
}

