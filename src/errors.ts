/** Errors raised by the Maytapi client. */

export interface MaytapiErrorOptions {
  /** Maytapi error code such as `"W05"`. */
  code?: string | null;
  /** Underlying error (network failure, timeout ...). */
  cause?: unknown;
}

/**
 * Base error for every failure coming from the Maytapi API or the transport.
 *
 * - `status` / `statusCode`: HTTP status code, or `null` for network and validation errors.
 * - `message`: human readable message (from the API when available).
 * - `response`: parsed JSON body (or raw text) returned by the API, if any.
 * - `code`: Maytapi error code such as `"W05"`, or `null`.
 */
export class MaytapiError extends Error {
  readonly statusCode: number | null;
  readonly response: unknown;
  readonly code: string | null;

  constructor(
    message: string,
    statusCode: number | null = null,
    response: unknown = undefined,
    options: MaytapiErrorOptions = {},
  ) {
    super(message, options.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = 'MaytapiError';
    this.statusCode = statusCode;
    this.response = response;
    this.code = options.code ?? null;
  }

  /** Alias of `statusCode`. */
  get status(): number | null {
    return this.statusCode;
  }

  override toString(): string {
    return this.statusCode !== null ? `[${this.statusCode}] ${this.message}` : this.message;
  }
}

/** Invalid product id or API token (HTTP 401 / 403). */
export class AuthenticationError extends MaytapiError {
  constructor(...args: ConstructorParameters<typeof MaytapiError>) {
    super(...args);
    this.name = 'AuthenticationError';
  }
}

/** Unknown product, phone or resource (HTTP 404). */
export class NotFoundError extends MaytapiError {
  constructor(...args: ConstructorParameters<typeof MaytapiError>) {
    super(...args);
    this.name = 'NotFoundError';
  }
}

/** Too many requests (HTTP 429). */
export class RateLimitError extends MaytapiError {
  constructor(...args: ConstructorParameters<typeof MaytapiError>) {
    super(...args);
    this.name = 'RateLimitError';
  }
}

/** Network problem or timeout before a response was received. */
export class MaytapiConnectionError extends MaytapiError {
  constructor(...args: ConstructorParameters<typeof MaytapiError>) {
    super(...args);
    this.name = 'MaytapiConnectionError';
  }
}
