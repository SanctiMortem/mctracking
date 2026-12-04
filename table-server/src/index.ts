/**
 * Worker entry: routes `/t/<matchId>` (WebSocket) `/t/<matchId>/setup` and
 * `/t/<matchId>/end` (Vercel only) to that table's Durable Object.
 */
import type { Env } from './env';

export { Table } from './table';

const ROUTE = /^\/t\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(\/setup|\/end)?$/i;

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('ok');
    const m = url.pathname.match(ROUTE);
    if (!m) return new Response('Not found', { status: 404 });
    const stub = env.TABLE.get(env.TABLE.idFromName(m[1].toLowerCase()));
    return stub.fetch(req);
  },
} satisfies ExportedHandler<Env>;
