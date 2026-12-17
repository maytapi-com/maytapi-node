import { vi } from 'vitest';
import type { FetchLike } from '../src/index.js';

export const TOKEN = 'b267697c-1111-2222-3333-2435e812efc1';
export const BASE = 'https://api.maytapi.com/api/prod-1';

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** A fetch mock answering with the given responses in order (the last one repeats). */
export function mockFetch(...answers: Array<Response | Error>) {
  let i = 0;
  const fn = vi.fn(async (_url: string, _init: Parameters<FetchLike>[1]) => {
    const a = answers[Math.min(i++, answers.length - 1)]!;
    if (a instanceof Error) throw a;
    return a.clone();
  });
  return Object.assign(fn, {
    lastUrl: () => fn.mock.calls.at(-1)![0],
    lastInit: () => fn.mock.calls.at(-1)![1],
    lastBody: () => JSON.parse(fn.mock.calls.at(-1)![1].body as string),
  });
}
