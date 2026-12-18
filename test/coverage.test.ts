import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Maytapi } from '../src/client.js';
import { Endpoints } from '../src/core.js';

// coverage.json: which maytapi_doc.json endpoints this SDK wraps (read by web-template/scripts/docs-sync).
// Every method listed there must exist on both the client and the request builder.
const cov = JSON.parse(readFileSync(new URL('../coverage.json', import.meta.url), 'utf8'));
const names = (v: string | string[]) => (Array.isArray(v) ? v : [v]);
const methods = [...new Set([...Object.values(cov.endpoints), ...Object.values(cov.messageTypes)].flatMap((v) => names(v as string | string[])))];

describe('coverage.json', () => {
  it.each(methods)('%s exists on Maytapi and Endpoints', (m) => {
    expect(typeof (Maytapi.prototype as unknown as Record<string, unknown>)[m]).toBe('function');
    expect(typeof (Endpoints.prototype as unknown as Record<string, unknown>)[m]).toBe('function');
  });

  it('an endpoint is in only one of endpoints / skip / pending', () => {
    const seen = [...Object.keys(cov.endpoints), ...Object.keys(cov.skip), ...Object.keys(cov.pending)];
    expect(seen.length).toBe(new Set(seen).size);
    const types = [...Object.keys(cov.messageTypes), ...Object.keys(cov.skipTypes), ...Object.keys(cov.pendingTypes)];
    expect(types.length).toBe(new Set(types).size);
  });
});
