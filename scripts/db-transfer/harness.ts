/**
 * Calls the app's real GET route handlers as a chosen user, metering what the
 * database answers. READ-ONLY: every statement must be a SELECT, anything else
 * is refused before it is sent.
 */
import Module from 'node:module';
import path from 'node:path';

export type Call = { sql: string; bytes: number };
let calls: Call[] = [];
const SAFE = /^\s*(select|with)\b/i;
const FIRST_SETTINGS = /^insert into "user_settings" .* on conflict do nothing$/i;
const WRITES = /\b(insert\s+into|update\s+"?\w+"?\s+set|delete\s+from|truncate|alter|create|drop)\b/i;

// ── Meter and read-only guard around the driver's fetch ──
const realFetch = globalThis.fetch;
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null;
  if (!body || !('query' in body || 'queries' in body)) return realFetch(input, init);
  const list: { query: string }[] = body.queries ?? [body];
  // The one write a GET may do (settings on first sign-in): answered here, never sent.
  if (list.length === 1 && FIRST_SETTINGS.test(list[0].query)) {
    calls.push({ sql: list[0].query, bytes: 0 });
    return Response.json({ command: 'INSERT', rowCount: 0, rowAsArray: true, fields: [], rows: [] });
  }
  for (const q of list) {
    if (!SAFE.test(q.query) || WRITES.test(q.query)) throw new Error('db-transfer: refused a statement that is not a SELECT');
  }
  const res = await realFetch(input, init);
  const text = await res.text();
  calls.push({ sql: list.map((q) => q.query).join('; '), bytes: Buffer.byteLength(text) });
  return new Response(text, { status: res.status, headers: res.headers });
}) as typeof fetch;

// ── The routes ask services/auth who is calling: answer with the measured user ──
let currentUser = '';
const mod = Module as unknown as { _load: (request: string, ...rest: unknown[]) => unknown };
const realLoad = mod._load;
mod._load = function (request, ...rest) {
  if (/(^@\/|\/)services\/auth(\.ts)?$/.test(request)) return { getAuth: async () => ({ userId: currentUser }) };
  return realLoad.call(this, request, ...rest);
};

type Handler = (req: Request) => Promise<Response>;
const handler = (file: string): Handler => (require(path.join(process.cwd(), 'app/api', `${file}+api.ts`)) as { GET: Handler }).GET;


/** One GET as `userId`: the answer, and every query it made with its size in bytes. */
export async function call(userId: string, file: string, url: string) {
  currentUser = userId;
  calls = [];
  let status: number | string;
  let text = '';
  try {
    const res = await handler(file)(new Request(`http://localhost${url}`));
    status = res.status;
    text = await res.text();
  } catch (e) {
    status = (e as Error).message.slice(0, 60);
  }
  return { status, text, calls };
}

export function requireUrl(): string {
  if (!process.env.DATABASE_URL) throw new Error('Missing DATABASE_URL');
  return process.env.DATABASE_URL;
}
