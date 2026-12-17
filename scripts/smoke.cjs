// Checks the built CommonJS bundle loads and exposes the public API.
const assert = require('node:assert');
const m = require('../dist/index.cjs');

assert.strictEqual(typeof m.Maytapi, 'function');
assert.strictEqual(typeof m.webhook.parse, 'function');
assert.ok(new m.NotFoundError('x') instanceof m.MaytapiError);
const ev = m.webhook.parse('{"type":"message","message":{"text":"hi"}}');
assert.ok(ev instanceof m.webhook.Message);
assert.strictEqual(m.VERSION, require('../package.json').version);
console.log('cjs ok', m.VERSION);
