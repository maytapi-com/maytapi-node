import { describe, expect, it } from 'vitest';
import { MaytapiError, webhook } from '../src/index.js';

// Payloads below are the examples from the Maytapi API reference (/setWebhook -> Callbacks).
const MESSAGE_EVENT = {
  product_id: 'dc01968f-0000-0000-0000-7cfcf51aa423',
  phone_id: '25312',
  message: { id: '3EB081AF26FADE6416D8', type: 'text', text: 'Message Text', fromMe: false, mentions: [] },
  user: { id: '905301234567@c.us', name: 'UserName', phone: '905301234567', image: 'https://pps.whatsapp.net/v/x' },
  conversation: '905301234567@c.us',
  receiver: '905307654321',
  timestamp: 1574081887,
  type: 'message',
  reply: 'https://maytapi.com/api/dc01968f/12/sendMessage',
  quoted: { id: '3EB0QUOTED', type: 'text', text: 'Earlier', timestamp: 1574098389 },
};

const ACK_EVENT = {
  type: 'ack',
  product_id: 'dc01968f-0000-0000-0000-7cfcf51aa423',
  data: [
    {
      ackType: 'delivered',
      ackCode: 1,
      chatId: '905301234567@c.us',
      msgId: '3EB081AF26FADE6416D8',
      time: 1586874663,
      deleteType: 'everyone',
    },
  ],
};

const asString = JSON.stringify(MESSAGE_EVENT);

describe('webhook.parse', () => {
  it.each([
    ['object', MESSAGE_EVENT],
    ['string', asString],
    ['Uint8Array', new TextEncoder().encode(asString)],
    ['Buffer', Buffer.from(asString)],
    ['ArrayBuffer', new TextEncoder().encode(asString).buffer],
  ])('parses a message from %s', (_name, payload) => {
    const ev = webhook.parse(payload as webhook.WebhookPayload);
    expect(ev).toBeInstanceOf(webhook.Message);
    expect(ev).toBeInstanceOf(webhook.Event);
    const m = ev as webhook.Message;
    expect(m.type).toBe('message');
    expect(m.messageType).toBe('text');
    expect(m.text).toBe('Message Text');
    expect(m.body).toBe('Message Text');
    expect(m.fromMe).toBe(false);
    expect(m.isGroup).toBe(false);
    expect(m.senderPhone).toBe('905301234567');
    expect(m.user?.name).toBe('UserName');
    expect(m.user).toBeInstanceOf(webhook.User);
    expect(m.phoneId).toBe('25312');
    expect(m.productId).toBe('dc01968f-0000-0000-0000-7cfcf51aa423');
    expect(m.timestamp).toBe(1574081887);
    expect(m.quotedId).toBe('3EB0QUOTED');
    expect(m.conversation).toBe('905301234567@c.us');
    expect(m.receiver).toBe('905307654321');
    expect(m.raw.receiver).toBe('905307654321');
  });

  it('parses a group media message', () => {
    const ev = webhook.parse({
      type: 'message',
      conversation: '905301234567-1574073754@g.us',
      message: { type: 'image', url: 'https://cdn/x.jpg', caption: 'Look', fromMe: true },
      user: { phone: '905300000000' },
    }) as webhook.Message;
    expect(ev).toBeInstanceOf(webhook.Message);
    expect(ev.isGroup).toBe(true);
    expect(ev.fromMe).toBe(true);
    expect(ev.url).toBe('https://cdn/x.jpg');
    expect(ev.text).toBeNull();
    expect(ev.body).toBe('Look');
    expect(ev.quotedId).toBeNull();
    expect(ev.user?.id).toBeNull();
  });

  it('parses an ack', () => {
    const ev = webhook.parse(ACK_EVENT);
    expect(ev).toBeInstanceOf(webhook.Ack);
    const r = (ev as webhook.Ack).receipts[0]!;
    expect(r).toBeInstanceOf(webhook.Receipt);
    expect([r.msgId, r.chatId, r.ackType, r.ackCode, r.time]).toEqual([
      '3EB081AF26FADE6416D8',
      '905301234567@c.us',
      'delivered',
      1,
      1586874663,
    ]);
  });

  it('accepts a single ack object and ignores junk items', () => {
    const one = webhook.parse({ type: 'ack', data: { msgId: 'a', ackCode: '3' } }) as webhook.Ack;
    expect(one.receipts.map((r) => [r.msgId, r.ackCode])).toEqual([['a', 3]]);
    const junk = webhook.parse({ type: 'ack', data: [1, 'x', null, { msgId: 'b' }] }) as webhook.Ack;
    expect(junk.receipts.map((r) => r.msgId)).toEqual(['b']);
    expect((webhook.parse({ type: 'ack' }) as webhook.Ack).receipts).toEqual([]);
  });

  it('other events are generic', () => {
    const ev = webhook.parse({ type: 'status', phone_id: 1, status: 'active' });
    expect(ev.constructor).toBe(webhook.Event);
    expect(ev.phoneId).toBe('1');
    expect(ev.raw.status).toBe('active');
  });

  it('message type without a message object is generic', () => {
    const ev = webhook.parse({ type: 'message', message: 'x' });
    expect(ev.constructor).toBe(webhook.Event);
  });

  it('bad timestamps become null', () => {
    const ev = webhook.parse({ ...MESSAGE_EVENT, timestamp: 'soon' }) as webhook.Message;
    expect(ev.timestamp).toBeNull();
  });

  it.each([
    ['not json', /not valid JSON/],
    ['[1, 2]', /must be a JSON object/],
    ['null', /must be a JSON object/],
    [new Uint8Array([0xff, 0xfe]), /not UTF-8/],
  ])('rejects %o', (bad, pattern) => {
    expect(() => webhook.parse(bad as webhook.WebhookPayload)).toThrow(MaytapiError);
    expect(() => webhook.parse(bad as webhook.WebhookPayload)).toThrow(pattern);
  });
});
