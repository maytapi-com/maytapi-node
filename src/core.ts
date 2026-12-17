/**
 * Request building and response handling, independent of the HTTP transport.
 * Endpoints, body fields and error parsing match the maytapi Python package.
 */

import {
  AuthenticationError,
  MaytapiError,
  NotFoundError,
  RateLimitError,
} from './errors.js';
import { VERSION } from './version.js';

export const DEFAULT_BASE_URL = 'https://api.maytapi.com/api';
/** Request timeout in milliseconds. */
export const DEFAULT_TIMEOUT = 30_000;
export const USER_AGENT = `maytapi-node/${VERSION}`;

export type PhoneId = string | number;

export interface RequestSpec {
  method: 'GET' | 'POST';
  path: string;
  json?: Record<string, unknown>;
  /** true: return bytes (e.g. /screen PNG) instead of JSON. */
  raw?: boolean;
}

export function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function env(name: string): string | undefined {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  return proc?.env?.[name] || undefined;
}

export function resolveCredentials(
  productId?: string | number | null,
  token?: string | null,
): [string, string] {
  const pid = productId || env('MAYTAPI_PRODUCT_ID');
  const tok = token || env('MAYTAPI_TOKEN');
  if (!pid) throw new MaytapiError('productId is required (option or MAYTAPI_PRODUCT_ID env var)');
  if (!tok) throw new MaytapiError('token is required (option or MAYTAPI_TOKEN env var)');
  return [String(pid), String(tok)];
}

/** `"b267697c-1111-2222-3333-2435e812efc1"` -> `"b267****efc1"`. */
export function maskToken(token: string): string {
  if (token.length <= 8) return '****';
  return `${token.slice(0, 4)}****${token.slice(-4)}`;
}

export function defaultHeaders(token: string): Record<string, string> {
  return {
    'x-maytapi-key': token,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
  };
}

/**
 * Normalize a recipient: `"+90 (530) 123-45-67"` becomes `"905301234567"`.
 * WhatsApp ids that already carry a suffix (`...@c.us`, `...@g.us`) are returned unchanged.
 */
export function normalizeNumber(to: string | number): string {
  const s = String(to ?? '').trim();
  if (s.includes('@')) return s;
  const digits = s.replace(/\D/g, '');
  if (!digits) throw new MaytapiError(`invalid phone number: ${JSON.stringify(s)}`);
  return digits;
}

export function normalizeGroup(groupId: string): string {
  const s = String(groupId ?? '').trim();
  if (!s) throw new MaytapiError('groupId is required');
  return s.includes('@') ? s : `${s}@g.us`;
}

function phone(phoneId: unknown): string {
  if (phoneId === null || phoneId === undefined || String(phoneId).trim() === '') {
    throw new MaytapiError('phoneId is required. Use listPhones() to find it.');
  }
  return String(phoneId).trim();
}

/** Builds a {@link RequestSpec} for every supported API call. */
export class Endpoints {
  constructor(readonly productId: string) {}

  private p(...parts: string[]): string {
    return '/' + [this.productId, ...parts].join('/');
  }

  // -- phones -----------------------------------------------------------
  listPhones(): RequestSpec {
    return { method: 'GET', path: this.p('listPhones') };
  }

  status(phoneId: PhoneId): RequestSpec {
    return { method: 'GET', path: this.p(phone(phoneId), 'status') };
  }

  screen(phoneId: PhoneId): RequestSpec {
    return { method: 'GET', path: this.p(phone(phoneId), 'screen'), raw: true };
  }

  queue(phoneId: PhoneId): RequestSpec {
    return { method: 'GET', path: this.p(phone(phoneId), 'queue') };
  }

  // -- messages ---------------------------------------------------------
  sendText(phoneId: PhoneId, to: string, text: string, replyTo?: string | null): RequestSpec {
    if (!text) throw new MaytapiError('text is required');
    const body: Record<string, unknown> = {
      to_number: normalizeNumber(to),
      type: 'text',
      message: text,
    };
    if (replyTo) body.reply_to = replyTo;
    return { method: 'POST', path: this.p(phone(phoneId), 'sendMessage'), json: body };
  }

  sendMedia(
    phoneId: PhoneId,
    to: string,
    urlOrB64: string,
    caption?: string | null,
    filename?: string | null,
  ): RequestSpec {
    if (!urlOrB64) throw new MaytapiError('urlOrB64 (public URL or base64 data) is required');
    const body: Record<string, unknown> = {
      to_number: normalizeNumber(to),
      type: 'media',
      message: urlOrB64,
    };
    if (caption) body.text = caption;
    if (filename) body.filename = filename;
    return { method: 'POST', path: this.p(phone(phoneId), 'sendMessage'), json: body };
  }

  sendGroup(phoneId: PhoneId, groupId: string, text: string): RequestSpec {
    if (!text) throw new MaytapiError('text is required');
    const body = { to_number: normalizeGroup(groupId), type: 'text', message: text };
    return { method: 'POST', path: this.p(phone(phoneId), 'sendMessage'), json: body };
  }

  // -- contacts / groups -----------------------------------------------
  checkPhones(phoneId: PhoneId, numbers: string | Iterable<string>): RequestSpec {
    const list = typeof numbers === 'string' ? [numbers] : Array.from(numbers ?? []);
    const nums = list.map(normalizeNumber);
    if (nums.length === 0) throw new MaytapiError('numbers must not be empty');
    return { method: 'POST', path: this.p(phone(phoneId), 'checkPhones'), json: { numbers: nums } };
  }

  getGroups(phoneId: PhoneId): RequestSpec {
    return { method: 'GET', path: this.p(phone(phoneId), 'getGroups') };
  }

  // -- webhook ----------------------------------------------------------
  setWebhook(url: string): RequestSpec {
    if (!url || !/^https?:\/\//.test(String(url))) {
      throw new MaytapiError('webhook url must start with http:// or https://');
    }
    return { method: 'POST', path: this.p('setWebhook'), json: { webhook: url } };
  }
}

const STATUS_ERRORS: Record<number, typeof MaytapiError> = {
  401: AuthenticationError,
  403: AuthenticationError,
  404: NotFoundError,
  429: RateLimitError,
};

/**
 * Find the error message and code in a Maytapi error body.
 *
 * Seen formats:
 *   {"success": false, "message": "..."}
 *   {"success": false, "error": {"message": "...", "code": "..."}}
 *   {"success": false, "data": {"type": "error", "message": "Lib not loaded", "code": "W05"}}
 */
export function errorDetails(body: unknown): [string | null, string | null] {
  if (!isObject(body)) return [null, null];
  let message: string | null = null;
  let code: unknown = body.code ?? null;
  for (const key of ['message', 'error', 'data']) {
    let value: unknown = body[key];
    if (isObject(value)) {
      if (code === null) code = value.code ?? null;
      value = value.message;
    }
    if (typeof value === 'string' && value) {
      message = value;
      break;
    }
  }
  if (message === null && isObject(body.error)) message = JSON.stringify(body.error);
  return [message, code === null || code === '' ? null : String(code)];
}

/**
 * Return the parsed body or throw {@link MaytapiError}.
 *
 * Maytapi reports most failures as `{"success": false, ...}` (sometimes with HTTP 200),
 * so both the status and the flag are checked. The message is read from `message`,
 * `error` or `data.message`; a Maytapi error code (e.g. `W05`) is appended to the text
 * and kept on `error.code`.
 */
export function handleResponse(statusCode: number, body: unknown): unknown {
  const [found, code] = errorDetails(body);
  let message = found;
  let Cls: typeof MaytapiError;
  let text: string;

  if (statusCode >= 400) {
    Cls = STATUS_ERRORS[statusCode] ?? MaytapiError;
    if (!message && typeof body === 'string' && body) message = body.slice(0, 500);
    text = message || `HTTP ${statusCode}`;
  } else if (isObject(body) && body.success === false) {
    Cls = MaytapiError;
    text = message || 'request failed';
  } else {
    return body;
  }

  if (code) text = `${text} (${code})`;
  throw new Cls(text, statusCode, body, { code });
}
