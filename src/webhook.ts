/**
 * Parse incoming Maytapi webhook payloads into typed objects.
 *
 * ```ts
 * import { webhook } from 'maytapi';
 *
 * const event = webhook.parse(rawBody); // string, Buffer/Uint8Array or object
 * if (event instanceof webhook.Message && !event.fromMe) {
 *   console.log(event.senderPhone, event.text);
 * } else if (event instanceof webhook.Ack) {
 *   for (const r of event.receipts) console.log(r.msgId, r.ackType);
 * }
 * ```
 *
 * `parse` returns `Message` for `type == "message"`, `Ack` for `type == "ack"` and
 * `Event` for anything else (status changes, live chat ...). Every object keeps the
 * full original payload in `raw`.
 */

import { isObject } from './core.js';
import { MaytapiError } from './errors.js';

type Json = Record<string, unknown>;

function str(v: unknown): string | null {
  return v === null || v === undefined ? null : String(v);
}

function int(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'string' && /^\s*[-+]?\d+\s*$/.test(v)) return parseInt(v, 10);
  return null;
}

export class User {
  constructor(
    readonly id: string | null = null,
    readonly name: string | null = null,
    readonly phone: string | null = null,
    readonly image: string | null = null,
  ) {}

  static from(d: unknown): User | null {
    if (!isObject(d)) return null;
    return new User(str(d.id), str(d.name), str(d.phone), str(d.image));
  }
}

export interface EventInit {
  type: string | null;
  productId?: string | null;
  phoneId?: string | null;
  raw?: Json;
}

/** Any webhook event. Base class of {@link Message} and {@link Ack}. */
export class Event {
  readonly type: string | null;
  readonly productId: string | null;
  readonly phoneId: string | null;
  /** The full original payload. */
  readonly raw: Json;

  constructor(init: EventInit) {
    this.type = init.type;
    this.productId = init.productId ?? null;
    this.phoneId = init.phoneId ?? null;
    this.raw = init.raw ?? {};
  }
}

export interface MessageInit extends EventInit {
  id?: string | null;
  messageType?: string | null;
  text?: string | null;
  url?: string | null;
  caption?: string | null;
  filename?: string | null;
  mime?: string | null;
  fromMe?: boolean;
  user?: User | null;
  conversation?: string | null;
  conversationName?: string | null;
  receiver?: string | null;
  timestamp?: number | null;
  quotedId?: string | null;
}

/** Incoming (or, with `fromMe`, outgoing) message. */
export class Message extends Event {
  readonly id: string | null;
  /** text, image, video, document, ... */
  readonly messageType: string | null;
  readonly text: string | null;
  readonly url: string | null;
  readonly caption: string | null;
  readonly filename: string | null;
  readonly mime: string | null;
  readonly fromMe: boolean;
  readonly user: User | null;
  readonly conversation: string | null;
  readonly conversationName: string | null;
  readonly receiver: string | null;
  readonly timestamp: number | null;
  readonly quotedId: string | null;

  constructor(init: MessageInit) {
    super(init);
    this.id = init.id ?? null;
    this.messageType = init.messageType ?? null;
    this.text = init.text ?? null;
    this.url = init.url ?? null;
    this.caption = init.caption ?? null;
    this.filename = init.filename ?? null;
    this.mime = init.mime ?? null;
    this.fromMe = init.fromMe ?? false;
    this.user = init.user ?? null;
    this.conversation = init.conversation ?? null;
    this.conversationName = init.conversationName ?? null;
    this.receiver = init.receiver ?? null;
    this.timestamp = init.timestamp ?? null;
    this.quotedId = init.quotedId ?? null;
  }

  get isGroup(): boolean {
    return Boolean(this.conversation && this.conversation.endsWith('@g.us'));
  }

  get senderPhone(): string | null {
    return this.user ? this.user.phone : null;
  }

  /** Text of a text message, or caption of a media message. */
  get body(): string | null {
    return this.text || this.caption;
  }
}

export class Receipt {
  constructor(
    readonly msgId: string | null = null,
    readonly chatId: string | null = null,
    /** sent, delivered, read, ... */
    readonly ackType: string | null = null,
    readonly ackCode: number | null = null,
    readonly time: number | null = null,
  ) {}
}

/** Delivery / read receipts for messages you sent. */
export class Ack extends Event {
  readonly receipts: Receipt[];

  constructor(init: EventInit & { receipts?: Receipt[] }) {
    super(init);
    this.receipts = init.receipts ?? [];
  }
}

export type WebhookEvent = Message | Ack | Event;

export type WebhookPayload = string | Uint8Array | ArrayBuffer | Json;

function toDict(payload: WebhookPayload): Json {
  let value: unknown = payload;
  if (value instanceof ArrayBuffer) value = new Uint8Array(value);
  if (value instanceof Uint8Array) {
    try {
      value = new TextDecoder('utf-8', { fatal: true }).decode(value);
    } catch (err) {
      throw new MaytapiError('webhook payload is not UTF-8', null, undefined, { cause: err });
    }
  }
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch (err) {
      throw new MaytapiError(`webhook payload is not valid JSON: ${(err as Error).message}`, null, undefined, {
        cause: err,
      });
    }
  }
  if (!isObject(value)) throw new MaytapiError('webhook payload must be a JSON object');
  return { ...value };
}

/**
 * Turn a webhook body into {@link Message}, {@link Ack} or {@link Event}.
 *
 * Accepts the raw request body (string, Buffer/Uint8Array, ArrayBuffer) or a decoded object.
 * Throws {@link MaytapiError} when the body is not a JSON object.
 */
export function parse(payload: WebhookPayload): WebhookEvent {
  const data = toDict(payload);
  const etype = str(data.type);
  const base: EventInit = {
    type: etype,
    productId: str(data.product_id),
    phoneId: str(data.phone_id),
    raw: data,
  };

  if (etype === 'message' && isObject(data.message)) {
    const msg = data.message;
    const quoted = data.quoted;
    return new Message({
      ...base,
      id: str(msg.id),
      messageType: str(msg.type),
      text: str(msg.text),
      url: str(msg.url),
      caption: str(msg.caption),
      filename: str(msg.filename),
      mime: str(msg.mime),
      fromMe: Boolean(msg.fromMe ?? false),
      user: User.from(data.user),
      conversation: str(data.conversation),
      conversationName: str(data.conversation_name),
      receiver: str(data.receiver),
      timestamp: int(data.timestamp),
      quotedId: isObject(quoted) ? str(quoted.id) : null,
    });
  }

  if (etype === 'ack') {
    const items = data.data;
    const list: unknown[] = Array.isArray(items) ? items : isObject(items) ? [items] : [];
    const receipts = list
      .filter(isObject)
      .map(
        (r) =>
          new Receipt(str(r.msgId), str(r.chatId), str(r.ackType), int(r.ackCode), int(r.time)),
      );
    return new Ack({ ...base, receipts });
  }

  return new Event(base);
}
