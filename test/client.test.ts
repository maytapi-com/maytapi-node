import { inspect } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  AuthenticationError,
  Maytapi,
  MaytapiConnectionError,
  MaytapiError,
  NotFoundError,
  RateLimitError,
  VERSION,
} from '../src/index.js';
import { BASE, TOKEN, json, mockFetch } from './helpers.js';

function make(fetch: ReturnType<typeof mockFetch>, extra = {}) {
  return new Maytapi({ productId: 'prod-1', token: TOKEN, fetch, ...extra });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('requests', () => {
  it('listPhones sends the auth header and user agent', async () => {
    const f = mockFetch(json([{ id: 111, number: '905301112233' }]));
    const phones = await make(f).listPhones();
    expect(phones[0]!.id).toBe(111);
    expect(f.lastUrl()).toBe(`${BASE}/listPhones`);
    const init = f.lastInit();
    expect(init.method).toBe('GET');
    expect(init.body).toBeUndefined();
    expect(init.headers['x-maytapi-key']).toBe(TOKEN);
    expect(init.headers['User-Agent']).toBe(`maytapi-node/${VERSION}`);
  });

  it('status and queue', async () => {
    const f = mockFetch(
      json({ success: true, status: { state: 'CONNECTED' } }),
      json({ success: true, data: { count: 0 } }),
    );
    const c = make(f);
    expect((await c.status(111)).status.state).toBe('CONNECTED');
    expect(f.lastUrl()).toBe(`${BASE}/111/status`);
    expect((await c.queue('111')).data.count).toBe(0);
    expect(f.lastUrl()).toBe(`${BASE}/111/queue`);
  });

  it('screen returns PNG bytes', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]);
    const f = mockFetch(new Response(png, { headers: { 'content-type': 'image/png' } }));
    const out = await make(f).screen(111);
    expect(out).toBeInstanceOf(Uint8Array);
    expect(Array.from(out)).toEqual(Array.from(png));
    expect(f.lastUrl()).toBe(`${BASE}/111/screen`);
  });

  it('screen still throws on a JSON error', async () => {
    const f = mockFetch(json({ success: false, message: 'Phone not found' }, 404));
    await expect(make(f).screen(111)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('sendText normalizes the number and sends reply_to', async () => {
    const f = mockFetch(json({ success: true, data: { chatId: 'x', msgId: 'm1' } }));
    const res = await make(f).sendText(111, '+90 (530) 123-45-67', 'Hello', {
      replyTo: 'false_905301234567@c.us_3EB0',
    });
    expect(res.data?.msgId).toBe('m1');
    expect(f.lastUrl()).toBe(`${BASE}/111/sendMessage`);
    expect(f.lastInit().method).toBe('POST');
    expect(f.lastBody()).toEqual({
      to_number: '905301234567',
      type: 'text',
      message: 'Hello',
      reply_to: 'false_905301234567@c.us_3EB0',
    });
  });

  it('sendMedia matches the API reference', async () => {
    const f = mockFetch(json({ success: true }));
    const c = make(f);
    await c.sendMedia(111, '905301234567@c.us', 'https://x.io/demo.txt', {
      caption: 'Invoice',
      filename: 'demo.txt',
    });
    expect(f.lastBody()).toEqual({
      to_number: '905301234567@c.us',
      type: 'media',
      message: 'https://x.io/demo.txt',
      text: 'Invoice',
      filename: 'demo.txt',
    });
    await c.sendMedia(111, '905301234567', 'data:image/png;base64,AAAA');
    expect(f.lastBody()).toEqual({
      to_number: '905301234567',
      type: 'media',
      message: 'data:image/png;base64,AAAA',
    });
  });

  it('sendGroup appends the @g.us suffix', async () => {
    const f = mockFetch(json({ success: true }));
    const c = make(f);
    await c.sendGroup(111, '905301234567-1574073754', 'Hi group');
    expect(f.lastBody()).toEqual({
      to_number: '905301234567-1574073754@g.us',
      type: 'text',
      message: 'Hi group',
    });
    await c.sendGroup(111, '905301234567-1574073754@g.us', 'Again');
    expect(f.lastBody().to_number).toBe('905301234567-1574073754@g.us');
  });

  it('checkPhones', async () => {
    const f = mockFetch(json({ success: true, data: [{ status: 'valid', valid: true }] }));
    const c = make(f);
    const res = await c.checkPhones(111, ['+90 530 123 45 67', '9053012345679']);
    expect(f.lastUrl()).toBe(`${BASE}/111/checkPhones`);
    expect(f.lastBody()).toEqual({ numbers: ['905301234567', '9053012345679'] });
    expect(res.data[0].valid).toBe(true);
    await c.checkPhones(111, '905301234567');
    expect(f.lastBody()).toEqual({ numbers: ['905301234567'] });
    await c.checkPhones(111, new Set(['905301234567']));
    expect(f.lastBody()).toEqual({ numbers: ['905301234567'] });
  });

  it('getGroups', async () => {
    const f = mockFetch(json({ success: true, data: [{ id: '1@g.us' }] }));
    expect((await make(f).getGroups(111)).data[0].id).toBe('1@g.us');
    expect(f.lastUrl()).toBe(`${BASE}/111/getGroups`);
  });

  it('setWebhook', async () => {
    const f = mockFetch(json({ pid: 'prod-1', webhook: 'https://example.com/hook' }));
    const res = await make(f).setWebhook('https://example.com/hook');
    expect(res.webhook).toBe('https://example.com/hook');
    expect(f.lastUrl()).toBe(`${BASE}/setWebhook`);
    expect(f.lastBody()).toEqual({ webhook: 'https://example.com/hook' });
  });

  it('setWebhook rejects a bad URL without calling the API', async () => {
    const f = mockFetch(json({}));
    await expect(make(f).setWebhook('example.com/hook')).rejects.toBeInstanceOf(MaytapiError);
    expect(f).not.toHaveBeenCalled();
  });

  it('custom baseUrl drops trailing slashes', async () => {
    const f = mockFetch(json([]));
    await make(f, { baseUrl: 'https://proxy.example.com/api//' }).listPhones();
    expect(f.lastUrl()).toBe('https://proxy.example.com/api/prod-1/listPhones');
  });

  it('uses the global fetch by default', async () => {
    const f = mockFetch(json([{ id: 1 }]));
    vi.stubGlobal('fetch', f);
    const c = new Maytapi({ productId: 'prod-1', token: TOKEN });
    expect(await c.listPhones()).toEqual([{ id: 1 }]);
    expect(f).toHaveBeenCalledOnce();
  });
});

describe('errors', () => {
  it.each([
    [401, AuthenticationError],
    [403, AuthenticationError],
    [404, NotFoundError],
    [429, RateLimitError],
    [500, MaytapiError],
  ])('HTTP %i maps to %o', async (status, Cls) => {
    const body = { success: false, message: 'nope' };
    const f = mockFetch(json(body, status));
    const err = await make(f).listPhones().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Cls);
    expect(err).toBeInstanceOf(MaytapiError);
    expect(err).toBeInstanceOf(Error);
    const e = err as MaytapiError;
    expect(e.status).toBe(status);
    expect(e.statusCode).toBe(status);
    expect(e.message).toBe('nope');
    expect(e.response).toEqual(body);
    expect(e.name).toBe(Cls.name);
  });

  it('success:false with HTTP 200 throws', async () => {
    const f = mockFetch(json({ success: false, message: 'Phone not connected' }));
    const e = (await make(f).sendText(111, '905301234567', 'x').catch((x) => x)) as MaytapiError;
    expect(e).toBeInstanceOf(MaytapiError);
    expect(e.message).toBe('Phone not connected');
    expect(e.status).toBe(200);
  });

  it('reads the message and code from data (0.1.1 fix)', async () => {
    // Phone not connected: getGroups answers HTTP 200 with the error under "data".
    const body = { success: false, data: { type: 'error', message: 'Lib not loaded', code: 'W05' } };
    const f = mockFetch(json(body));
    const e = (await make(f).getGroups(111).catch((x) => x)) as MaytapiError;
    expect(e).toBeInstanceOf(MaytapiError);
    expect(e.message).toBe('Lib not loaded (W05)');
    expect(e.code).toBe('W05');
    expect(e.status).toBe(200);
    expect(e.response).toEqual(body);
    expect(String(e)).toBe('[200] Lib not loaded (W05)');
  });

  it('reads the message and code from an error object', async () => {
    const f = mockFetch(json({ success: false, error: { message: 'Bad number', code: 'E12' } }, 400));
    const e = (await make(f).listPhones().catch((x) => x)) as MaytapiError;
    expect(e.message).toBe('Bad number (E12)');
    expect(e.code).toBe('E12');
    expect(e.status).toBe(400);
  });

  it('top level code wins and numeric codes become strings', async () => {
    const f = mockFetch(json({ success: false, code: 7, data: { message: 'x', code: 'W01' } }));
    const e = (await make(f).listPhones().catch((x) => x)) as MaytapiError;
    expect(e.code).toBe('7');
    expect(e.message).toBe('x (7)');
  });

  it('error object without message is stringified', async () => {
    const f = mockFetch(json({ success: false, error: { reason: 'quota' } }));
    const e = (await make(f).listPhones().catch((x) => x)) as MaytapiError;
    expect(e.message).toBe('{"reason":"quota"}');
  });

  it('success:false without a message', async () => {
    const f = mockFetch(json({ success: false }));
    const e = (await make(f).listPhones().catch((x) => x)) as MaytapiError;
    expect(e.message).toBe('request failed');
    expect(e.code).toBeNull();
  });

  it('non JSON error body', async () => {
    const f = mockFetch(new Response('Bad Gateway', { status: 502 }));
    const e = (await make(f).listPhones().catch((x) => x)) as MaytapiError;
    expect(e).toBeInstanceOf(MaytapiError);
    expect(e.message).toBe('Bad Gateway');
    expect(e.response).toBe('Bad Gateway');
  });

  it('empty error body falls back to HTTP status', async () => {
    const f = mockFetch(new Response('', { status: 503 }));
    const e = (await make(f).listPhones().catch((x) => x)) as MaytapiError;
    expect(e.message).toBe('HTTP 503');
  });

  it('network errors are wrapped', async () => {
    const cause = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' });
    const f = mockFetch(Object.assign(new TypeError('fetch failed'), { cause }));
    const e = (await make(f).listPhones().catch((x) => x)) as MaytapiError;
    expect(e).toBeInstanceOf(MaytapiConnectionError);
    expect(e.status).toBeNull();
    expect(e.message).toBe('connection error: ECONNREFUSED');
    expect((e as Error).cause).toBeInstanceOf(TypeError);
  });

  it('timeouts are wrapped', async () => {
    const hang = vi.fn(
      (_url: string, init: { signal?: AbortSignal }) =>
        new Promise<Response>((_, reject) => {
          init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
        }),
    );
    const c = new Maytapi({ productId: 'p', token: TOKEN, fetch: hang, timeout: 20 });
    const e = (await c.listPhones().catch((x) => x)) as MaytapiError;
    expect(e).toBeInstanceOf(MaytapiConnectionError);
    expect(e.message).toBe('connection error: timeout after 20 ms');
  });

  it('missing global fetch gives a clear error', async () => {
    vi.stubGlobal('fetch', undefined);
    const c = new Maytapi({ productId: 'p', token: TOKEN });
    await expect(c.listPhones()).rejects.toThrow(/fetch is not available/);
  });
});

describe('validation', () => {
  it('phoneId is required', async () => {
    const f = mockFetch(json({}));
    const c = make(f);
    for (const bad of [null, undefined, '', '  ']) {
      await expect(c.sendText(bad as never, '905301234567', 'x')).rejects.toThrow(/phoneId/);
    }
    expect(f).not.toHaveBeenCalled();
  });

  it('invalid number, empty text, empty numbers, empty group', async () => {
    const c = make(mockFetch(json({})));
    await expect(c.sendText(1, 'abc', 'x')).rejects.toThrow(/invalid phone number/);
    await expect(c.sendText(1, '905301234567', '')).rejects.toThrow(/text is required/);
    await expect(c.sendMedia(1, '905301234567', '')).rejects.toThrow(/urlOrB64/);
    await expect(c.checkPhones(1, [])).rejects.toThrow(/must not be empty/);
    await expect(c.sendGroup(1, ' ', 'x')).rejects.toThrow(/groupId/);
    await expect(c.sendGroup(1, 'g', '')).rejects.toThrow(/text is required/);
  });
});

describe('credentials', () => {
  it('reads credentials from env vars', () => {
    vi.stubEnv('MAYTAPI_PRODUCT_ID', 'envprod');
    vi.stubEnv('MAYTAPI_TOKEN', TOKEN);
    expect(new Maytapi().productId).toBe('envprod');
  });

  it('throws when credentials are missing', () => {
    vi.stubEnv('MAYTAPI_PRODUCT_ID', '');
    vi.stubEnv('MAYTAPI_TOKEN', '');
    expect(() => new Maytapi()).toThrow(MaytapiError);
    expect(() => new Maytapi({ productId: 'p' })).toThrow(/token is required/);
  });

  it('never shows the token', () => {
    const c = new Maytapi({ productId: 'prod-1', token: TOKEN });
    const shown = [inspect(c), JSON.stringify(c), String(Object.keys(c)), String(c)].join(' ');
    expect(shown).not.toContain(TOKEN);
    expect(inspect(c)).toContain('b267****efc1');
    expect(JSON.parse(JSON.stringify(c))).toEqual({ productId: 'prod-1', token: 'b267****efc1' });
  });
});
