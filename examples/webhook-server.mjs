// Echo bot with the built-in http module (no framework needed).
//   MAYTAPI_PRODUCT_ID=... MAYTAPI_TOKEN=... node examples/webhook-server.mjs
// Expose port 3000 over HTTPS and register it once with
//   client.setWebhook('https://your-app.example.com/maytapi/webhook')
import { createServer } from 'node:http';
import { Maytapi, webhook } from 'maytapi';

const client = new Maytapi();

createServer(async (req, res) => {
  if (req.method !== 'POST' || req.url !== '/maytapi/webhook') {
    res.writeHead(404).end();
    return;
  }
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);

  // Answer 200 quickly; do the work afterwards.
  res.writeHead(200, { 'content-type': 'application/json' }).end('{"ok":true}');

  try {
    const event = webhook.parse(Buffer.concat(chunks));
    if (event instanceof webhook.Message && !event.fromMe && event.text) {
      await client.sendText(event.phoneId, event.conversation, `You said: ${event.text}`);
    } else if (event instanceof webhook.Ack) {
      for (const r of event.receipts) console.log('receipt', r.msgId, r.ackType);
    }
  } catch (err) {
    console.error(err);
  }
}).listen(3000, () => console.log('listening on http://localhost:3000/maytapi/webhook'));
