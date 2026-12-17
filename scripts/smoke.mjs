// Checks the built ES module bundle on the current Node.js version: it loads, exposes the
// public API and talks to a local HTTP server through the built-in fetch.
import assert from 'node:assert';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { Maytapi, MaytapiError, NotFoundError, VERSION, webhook } from '../dist/index.js';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

assert.strictEqual(typeof Maytapi, 'function');
assert.strictEqual(typeof webhook.parse, 'function');
assert.ok(new NotFoundError('x') instanceof MaytapiError);
const ev = webhook.parse(Buffer.from('{"type":"ack","data":[{"msgId":"a"}]}'));
assert.ok(ev instanceof webhook.Ack);
assert.strictEqual(VERSION, pkg.version);

// Real HTTP round trip with the global fetch.
const seen = [];
const server = createServer(async (req, res) => {
  let body = '';
  for await (const chunk of req) body += chunk;
  seen.push({ method: req.method, url: req.url, key: req.headers['x-maytapi-key'], body });
  res.setHeader('content-type', 'application/json');
  if (req.url.endsWith('/getGroups')) {
    res.end(JSON.stringify({ success: false, data: { message: 'Lib not loaded', code: 'W05' } }));
  } else {
    res.end(JSON.stringify({ success: true, data: { msgId: 'm1' } }));
  }
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

try {
  const client = new Maytapi({ productId: 'p1', token: 'smoke-token-123', baseUrl: `http://127.0.0.1:${port}/api` });
  const res = await client.sendText(7, '+90 530 123 45 67', 'hi', { replyTo: 'q1' });
  assert.strictEqual(res.data.msgId, 'm1');
  assert.deepStrictEqual(seen[0], {
    method: 'POST',
    url: '/api/p1/7/sendMessage',
    key: 'smoke-token-123',
    body: JSON.stringify({ to_number: '905301234567', type: 'text', message: 'hi', reply_to: 'q1' }),
  });
  await assert.rejects(client.getGroups(7), (err) => {
    assert.ok(err instanceof MaytapiError);
    assert.strictEqual(err.message, 'Lib not loaded (W05)');
    assert.strictEqual(err.code, 'W05');
    return true;
  });
} finally {
  server.close();
}

console.log(`esm ok ${VERSION} on node ${process.versions.node}`);
