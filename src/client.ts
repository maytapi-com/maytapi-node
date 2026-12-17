import {
  DEFAULT_BASE_URL,
  DEFAULT_TIMEOUT,
  Endpoints,
  defaultHeaders,
  handleResponse,
  maskToken,
  resolveCredentials,
  type PhoneId,
  type RequestSpec,
} from './core.js';
import { MaytapiConnectionError, MaytapiError } from './errors.js';

/** Minimal response shape the client reads; the global `Response` satisfies it. */
export interface FetchResponseLike {
  status: number;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** A `fetch` compatible function. Node 18+ global `fetch` is used by default. */
export type FetchLike = (
  url: string,
  init: {
    method: string;
    headers: Record<string, string>;
    body?: string;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    signal?: any;
  },
) => Promise<FetchResponseLike>;

export interface MaytapiOptions {
  /** Product ID from the console. Defaults to the `MAYTAPI_PRODUCT_ID` env var. */
  productId?: string;
  /** API token from the console. Defaults to the `MAYTAPI_TOKEN` env var. */
  token?: string;
  /** Default `https://api.maytapi.com/api`. */
  baseUrl?: string;
  /** Request timeout in milliseconds. Default 30000. */
  timeout?: number;
  /** Your own fetch (proxies, retries, tests). Default: global `fetch`. */
  fetch?: FetchLike;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
/** Generic Maytapi JSON response. */
export interface MaytapiResponse {
  success?: boolean;
  data?: any;
  message?: string;
  [key: string]: any;
}

/** Response of `sendMessage` calls. */
export interface SendMessageResponse extends MaytapiResponse {
  data?: { chatId?: string; msgId?: string; [key: string]: any };
}

/** One phone (WhatsApp instance) as returned by `listPhones`. */
export interface PhoneInfo {
  id: number | string;
  number?: string;
  status?: string;
  type?: string;
  name?: string;
  [key: string]: any;
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export interface SendTextOptions {
  /** Id of a message to quote. */
  replyTo?: string;
}

export interface SendMediaOptions {
  caption?: string;
  filename?: string;
}

const inspectSymbol = Symbol.for('nodejs.util.inspect.custom');

/**
 * WhatsApp API client.
 *
 * ```ts
 * import { Maytapi } from 'maytapi';
 *
 * const client = new Maytapi({ productId: '...', token: '...' });
 * const [phone] = await client.listPhones();
 * await client.sendText(phone.id, '905301234567', 'Hello from Node.js');
 * ```
 *
 * `productId` and `token` can also come from the `MAYTAPI_PRODUCT_ID` and
 * `MAYTAPI_TOKEN` environment variables. The token is never shown by
 * `console.log`, `JSON.stringify` or error messages; only a masked form is.
 */
export class Maytapi {
  readonly productId: string;
  readonly baseUrl: string;
  readonly timeout: number;

  readonly #endpoints: Endpoints;
  readonly #headers: Record<string, string>;
  readonly #masked: string;
  readonly #fetch: FetchLike | undefined;

  constructor(options: MaytapiOptions = {}) {
    const [productId, token] = resolveCredentials(options.productId, options.token);
    this.productId = productId;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.timeout = options.timeout ?? DEFAULT_TIMEOUT;
    this.#endpoints = new Endpoints(productId);
    this.#headers = defaultHeaders(token);
    this.#masked = maskToken(token);
    this.#fetch = options.fetch;
  }

  // -- plumbing ---------------------------------------------------------
  private async send(spec: RequestSpec): Promise<unknown> {
    const doFetch =
      this.#fetch ?? ((globalThis as { fetch?: FetchLike }).fetch as FetchLike | undefined);
    if (typeof doFetch !== 'function') {
      throw new MaytapiError('global fetch is not available: use Node.js 18+ or pass options.fetch');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeout);
    try {
      let res: FetchResponseLike;
      try {
        res = await doFetch(this.baseUrl + spec.path, {
          method: spec.method,
          headers: { ...this.#headers },
          body: spec.json ? JSON.stringify(spec.json) : undefined,
          signal: controller.signal,
        });
      } catch (err) {
        throw this.connectionError(err, controller.signal.aborted);
      }

      const ctype = res.headers.get('content-type') ?? '';
      try {
        if (spec.raw && res.status < 400 && !ctype.includes('json')) {
          return new Uint8Array(await res.arrayBuffer());
        }
        const text = await res.text();
        let body: unknown;
        try {
          body = JSON.parse(text);
        } catch {
          body = text;
        }
        return handleResponse(res.status, body);
      } catch (err) {
        if (err instanceof MaytapiError) throw err;
        throw this.connectionError(err, controller.signal.aborted);
      }
    } finally {
      clearTimeout(timer);
    }
  }

  private connectionError(err: unknown, timedOut: boolean): MaytapiConnectionError {
    let reason: string;
    if (timedOut) {
      reason = `timeout after ${this.timeout} ms`;
    } else {
      const e = err as { name?: string; code?: string; cause?: { code?: string } } | undefined;
      reason = e?.cause?.code ?? e?.code ?? e?.name ?? 'Error';
    }
    return new MaytapiConnectionError(`connection error: ${reason}`, null, undefined, {
      cause: err,
    });
  }

  [inspectSymbol](): string {
    return `Maytapi { productId: ${JSON.stringify(this.productId)}, token: ${JSON.stringify(this.#masked)} }`;
  }

  toJSON(): Record<string, string> {
    return { productId: this.productId, token: this.#masked };
  }

  // -- API --------------------------------------------------------------
  /** List the phones (WhatsApp instances) on this product. */
  async listPhones(): Promise<PhoneInfo[]> {
    return (await this.send(this.#endpoints.listPhones())) as PhoneInfo[];
  }

  /** Connection status of a phone. */
  async status(phoneId: PhoneId): Promise<MaytapiResponse> {
    return (await this.send(this.#endpoints.status(phoneId))) as MaytapiResponse;
  }

  /** Screenshot of the session (PNG bytes), e.g. to show the QR code. */
  async screen(phoneId: PhoneId): Promise<Uint8Array> {
    return (await this.send(this.#endpoints.screen(phoneId))) as Uint8Array;
  }

  /** Messages waiting in the phone's sending queue. */
  async queue(phoneId: PhoneId): Promise<MaytapiResponse> {
    return (await this.send(this.#endpoints.queue(phoneId))) as MaytapiResponse;
  }

  /** Send a text message. `replyTo` is the id of a message to quote. */
  async sendText(
    phoneId: PhoneId,
    to: string,
    text: string,
    options: SendTextOptions = {},
  ): Promise<SendMessageResponse> {
    const spec = this.#endpoints.sendText(phoneId, to, text, options.replyTo);
    return (await this.send(spec)) as SendMessageResponse;
  }

  /** Send an image, video, audio or document from a public URL or base64 data. */
  async sendMedia(
    phoneId: PhoneId,
    to: string,
    urlOrB64: string,
    options: SendMediaOptions = {},
  ): Promise<SendMessageResponse> {
    const spec = this.#endpoints.sendMedia(phoneId, to, urlOrB64, options.caption, options.filename);
    return (await this.send(spec)) as SendMessageResponse;
  }

  /** Check which numbers are registered on WhatsApp. */
  async checkPhones(phoneId: PhoneId, numbers: string | Iterable<string>): Promise<MaytapiResponse> {
    return (await this.send(this.#endpoints.checkPhones(phoneId, numbers))) as MaytapiResponse;
  }

  /** List the WhatsApp groups the phone belongs to. */
  async getGroups(phoneId: PhoneId): Promise<MaytapiResponse> {
    return (await this.send(this.#endpoints.getGroups(phoneId))) as MaytapiResponse;
  }

  /** Send a text message to a group (`"...@g.us"` or the bare id). */
  async sendGroup(phoneId: PhoneId, groupId: string, text: string): Promise<SendMessageResponse> {
    return (await this.send(this.#endpoints.sendGroup(phoneId, groupId, text))) as SendMessageResponse;
  }

  /**
   * Set the webhook URL for incoming messages and delivery receipts.
   *
   * Warning: a product has a single webhook, so this replaces the current one.
   */
  async setWebhook(url: string): Promise<MaytapiResponse> {
    return (await this.send(this.#endpoints.setWebhook(url))) as MaytapiResponse;
  }
}
