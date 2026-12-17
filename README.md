# maytapi · Node.js client for the Maytapi WhatsApp API

[![CI](https://github.com/maytapi-com/maytapi-node/actions/workflows/ci.yml/badge.svg)](https://github.com/maytapi-com/maytapi-node/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/maytapi.svg)](https://www.npmjs.com/package/maytapi)
[![Node](https://img.shields.io/node/v/maytapi.svg)](https://www.npmjs.com/package/maytapi)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Start free (3-day trial, no card)](https://console.maytapi.com/register?utm_source=npm&utm_medium=readme&utm_campaign=node_sdk)**

Send WhatsApp messages from Node.js: text, images, documents, group messages, number checks,
and incoming messages and delivery receipts on a webhook. Written in TypeScript, ships ESM and
CommonJS, zero dependencies (uses the built-in `fetch` of Node.js 18+).

```bash
npm install maytapi
```

```ts
import { Maytapi } from 'maytapi';
const client = new Maytapi({ productId: 'YOUR_PRODUCT_ID', token: 'YOUR_API_TOKEN' });
await client.sendText('YOUR_PHONE_ID', '905301234567', 'Hello from Node.js');
```

```ts
import { webhook } from 'maytapi';
const event = webhook.parse(requestBody); // -> webhook.Message / webhook.Ack / webhook.Event
```

> Maytapi is an unofficial WhatsApp API and is not affiliated with WhatsApp or Meta.

## Contents

- [Setup](#setup)
- [Sending messages](#sending-messages)
- [API reference](#api-reference)
- [Receiving messages (webhooks)](#receiving-messages-webhooks)
- [Error handling](#error-handling)
- [Configuration](#configuration)
- [Development](#development)

## Setup

1. [Create a Maytapi account](https://console.maytapi.com/register?utm_source=npm&utm_medium=readme&utm_campaign=node_sdk) and scan the QR code with your WhatsApp phone.
2. Copy your **Product ID** and **API token** from the console.
3. Find your **Phone ID** in the console next to the linked number, or with `client.listPhones()`.

```bash
npm install maytapi
```

Node.js 18 or newer. Works with `import` and `require`:

```js
const { Maytapi, webhook } = require('maytapi');
```

Credentials can also come from environment variables, so `new Maytapi()` works:

```bash
export MAYTAPI_PRODUCT_ID=...
export MAYTAPI_TOKEN=...
```

## Sending messages

Every method returns a `Promise`.

```ts
import { Maytapi } from 'maytapi';

const client = new Maytapi();                 // reads MAYTAPI_PRODUCT_ID / MAYTAPI_TOKEN
const [phone] = await client.listPhones();
const phoneId = phone.id;

console.log(await client.status(phoneId));    // connection state

// Text (number with country code; "+90 530 123 45 67" is normalized to "905301234567")
const res = await client.sendText(phoneId, '905301234567', 'Your order #1042 has shipped');
const msgId = res.data?.msgId;

// Reply to (quote) a message
await client.sendText(phoneId, '905301234567', 'Thanks!', { replyTo: incomingMessageId });

// Image / document from a public URL or base64 data
await client.sendMedia(phoneId, '905301234567', 'https://example.com/invoice-1042.pdf', {
  caption: 'Invoice #1042',
  filename: 'invoice-1042.pdf',
});

// Which numbers are on WhatsApp?
await client.checkPhones(phoneId, ['905301234567', '905307654321']);

// Groups
const groups = await client.getGroups(phoneId);
await client.sendGroup(phoneId, '905301234567-1574073754@g.us', 'Daily report is ready');

// Session screenshot (PNG bytes), useful to show the QR code
import { writeFile } from 'node:fs/promises';
await writeFile('screen.png', await client.screen(phoneId));
```

Sending to many numbers at once:

```ts
const numbers = ['905301111111', '905302222222', '905303333333'];
await Promise.all(numbers.map((n) => client.sendText(phoneId, n, 'Hello!')));
```

## API reference

| Method | Maytapi endpoint | What it does |
|---|---|---|
| `listPhones()` | `GET /{product_id}/listPhones` | Phones (WhatsApp numbers) on your product |
| `status(phoneId)` | `GET /{product_id}/{phone_id}/status` | Connection state |
| `screen(phoneId)` | `GET /{product_id}/{phone_id}/screen` | Session screenshot as PNG bytes (`Uint8Array`) |
| `queue(phoneId)` | `GET /{product_id}/{phone_id}/queue` | Messages waiting to be sent |
| `sendText(phoneId, to, text, { replyTo })` | `POST /{product_id}/{phone_id}/sendMessage` | Text message, optionally quoting a message |
| `sendMedia(phoneId, to, urlOrB64, { caption, filename })` | `POST /{product_id}/{phone_id}/sendMessage` | Image, video, audio or document |
| `checkPhones(phoneId, numbers)` | `POST /{product_id}/{phone_id}/checkPhones` | WhatsApp registration status of numbers |
| `getGroups(phoneId)` | `GET /{product_id}/{phone_id}/getGroups` | Groups the phone is in |
| `sendGroup(phoneId, groupId, text)` | `POST /{product_id}/{phone_id}/sendMessage` | Text to a group (`@g.us` added if missing) |
| `setWebhook(url)` | `POST /{product_id}/setWebhook` | Webhook for incoming messages and receipts |
| `webhook.parse(body)` | – | Typed `Message`, `Ack` or `Event` |

All other message types (location, vCard, polls, buttons, lists ...) are described in the
[API documentation](https://maytapi.com/whatsapp-api-documentation).

## Receiving messages (webhooks)

1. Expose an HTTPS endpoint.
2. Register it: `await client.setWebhook('https://your-app.example.com/maytapi/webhook')`.
   **A product has a single webhook, so this replaces the current URL.**
3. Parse each request with `webhook.parse`:

```ts
import { webhook } from 'maytapi';

const event = webhook.parse(rawBody);          // string, Buffer/Uint8Array or object

if (event instanceof webhook.Message && !event.fromMe) {
  console.log(event.senderPhone, event.text, event.isGroup);
} else if (event instanceof webhook.Ack) {
  for (const r of event.receipts) {
    console.log(r.msgId, r.ackType);           // e.g. "delivered", "read"
  }
}
```

| Type | Fields |
|---|---|
| `Message` | `id`, `messageType`, `text`, `url`, `caption`, `filename`, `mime`, `fromMe`, `user` (`id`, `name`, `phone`, `image`), `conversation`, `conversationName`, `receiver`, `timestamp`, `quotedId`, `isGroup`, `senderPhone`, `body` |
| `Ack` | `receipts`: array of `Receipt` (`msgId`, `chatId`, `ackType`, `ackCode`, `time`) |
| `Event` | any other event (status changes, live chat ...) |

All three also have `type`, `productId`, `phoneId` and `raw` (the full original payload).
Missing values are `null`.

### Express echo bot

```ts
import express from 'express';
import { Maytapi, webhook } from 'maytapi';

const app = express();
const client = new Maytapi();

app.post('/maytapi/webhook', express.json(), async (req, res) => {
  res.json({ ok: true });                      // answer quickly
  const event = webhook.parse(req.body);
  if (event instanceof webhook.Message && !event.fromMe && event.text) {
    await client.sendText(event.phoneId!, event.conversation!, `You said: ${event.text}`);
  }
});

app.listen(3000);
```

A version without any framework (built-in `http` module) and a sending script are in
[`examples/`](examples/). Return 200 quickly and do heavy work afterwards.

## Error handling

Every error is a `MaytapiError` with `status` (HTTP status or `null`), `message`, `code`
(Maytapi error code such as `"W05"`, or `null`) and the raw `response`. It is thrown for HTTP
errors and for `{"success": false}` responses, including errors reported under `data`
(e.g. `getGroups` on a phone that is not connected throws `"Lib not loaded (W05)"`).

```ts
import { MaytapiError, AuthenticationError, RateLimitError } from 'maytapi';

try {
  await client.sendText(phoneId, '905301234567', 'Hi');
} catch (err) {
  if (err instanceof AuthenticationError) {
    // wrong product id or token (401/403)
  } else if (err instanceof RateLimitError) {
    // 429, retry later
  } else if (err instanceof MaytapiError) {
    console.log(err.status, err.message, err.code, err.response);
  } else {
    throw err;
  }
}
```

| Error | When |
|---|---|
| `AuthenticationError` | HTTP 401 / 403 |
| `NotFoundError` | HTTP 404 (unknown product or phone) |
| `RateLimitError` | HTTP 429 |
| `MaytapiConnectionError` | Network error or timeout (`cause` holds the original error) |
| `MaytapiError` | Any other API error, including `{"success": false}`, and invalid arguments |

The API token is never shown by `console.log`, `JSON.stringify` or error messages; only a
masked form (`b267****efc1`) appears.

## Configuration

```ts
new Maytapi({
  productId: undefined,      // or MAYTAPI_PRODUCT_ID
  token: undefined,          // or MAYTAPI_TOKEN
  baseUrl: 'https://api.maytapi.com/api',
  timeout: 30_000,           // milliseconds
  fetch: undefined,          // your own fetch (proxies, retries, tests)
});
```

## Development

```bash
git clone https://github.com/maytapi-com/maytapi-node
cd maytapi-node
npm ci
npm run typecheck
npm test
npm run build
```

Tests use [Vitest](https://vitest.dev) with a mocked `fetch`; no real API calls are made.
Releases are published to npm from GitHub Releases with provenance
(`.github/workflows/publish.yml`).

## Links

- API documentation: [maytapi.com/whatsapp-api-documentation](https://maytapi.com/whatsapp-api-documentation)
- Python client: [maytapi on PyPI](https://pypi.org/project/maytapi/)
- **[Start free (3-day trial, no card)](https://console.maytapi.com/register?utm_source=npm&utm_medium=readme&utm_campaign=node_sdk)**

MIT licensed · Maytapi team
