/**
 * Node.js client for the Maytapi WhatsApp API.
 *
 * ```ts
 * import { Maytapi } from 'maytapi';
 * const client = new Maytapi({ productId: '...', token: '...' });
 * await client.sendText(phoneId, '905301234567', 'Hello');
 * ```
 *
 * Docs and free trial: https://maytapi.com
 */

export {
  Maytapi,
  type FetchLike,
  type FetchResponseLike,
  type MaytapiOptions,
  type MaytapiResponse,
  type PhoneInfo,
  type SendMediaOptions,
  type SendMessageResponse,
  type SendTextOptions,
} from './client.js';
export { DEFAULT_BASE_URL, DEFAULT_TIMEOUT, type PhoneId } from './core.js';
export {
  AuthenticationError,
  MaytapiConnectionError,
  MaytapiError,
  NotFoundError,
  RateLimitError,
  type MaytapiErrorOptions,
} from './errors.js';
export { VERSION } from './version.js';
export * as webhook from './webhook.js';
