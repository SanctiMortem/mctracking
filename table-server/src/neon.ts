/**
 * Copy of the table to Neon (plan §3.5). Every write is safe to repeat:
 * Neon HTTP has no transactions, so a write that half-failed is just sent
 * again on the next flush. `table_events` is keyed by (match_id, seq).
 */
import { neon } from '@neondatabase/serverless';

import type { LogEntry } from '../../game/engine';
import type { TableState } from '../../game/types';

export interface SeatConnection {
  seat: number;
  connectedAt: string;
  device: string | null;
}

export function tableEventRows(entries: LogEntry[]) {
  return entries.map((e) => ({
    seq: e.seq,
    group_seq: e.group,
    at: e.at,
    actor_seat: e.actor === 'server' ? null : e.actor,
    turn: e.turn,
    type: e.event.type,
    public: { event: e.public, text: e.text.spectator ?? null },
    private: { event: e.event, seen: e.seen ?? null },
    undone_at: e.undoneAt ?? null,
  }));
}

/** The statements, exported so they can be checked against a local Postgres. */
export const INSERT_EVENTS = `
INSERT INTO table_events (match_id, seq, group_seq, at, actor_seat, turn, type, public, private, undone_at)
SELECT $1::uuid, r.seq, r.group_seq, r.at, r.actor_seat, r.turn, r.type, r.public, r.private, r.undone_at
FROM jsonb_to_recordset($2::jsonb) AS r(
  seq int, group_seq int, at timestamptz, actor_seat int, turn int,
  type text, public jsonb, private jsonb, undone_at timestamptz
)
ON CONFLICT (match_id, seq) DO UPDATE SET undone_at = EXCLUDED.undone_at`;

export const INSERT_INITIAL = `
INSERT INTO table_events (match_id, seq, group_seq, at, actor_seat, turn, type, public, private)
VALUES ($1::uuid, 0, 0, $2::timestamptz, NULL, 0, 'table_created', '{}'::jsonb, $3::jsonb)
ON CONFLICT (match_id, seq) DO NOTHING`;

export const UPDATE_SEATS = `
UPDATE table_seats t SET connected_at = r.connected_at, device_id = r.device_id
FROM jsonb_to_recordset($2::jsonb) AS r(seat int, connected_at timestamptz, device_id text)
WHERE t.match_id = $1::uuid AND t.seat = r.seat`;

export const ABANDON_MATCH = `
UPDATE matches SET status = 'abandoned', ended_at = now() WHERE id = $1::uuid AND status = 'in_progress'`;

export async function writeTableEvents(url: string, matchId: string, entries: LogEntry[]): Promise<void> {
  if (entries.length === 0) return;
  const sql = neon(url);
  await sql.query(INSERT_EVENTS, [matchId, JSON.stringify(tableEventRows(entries))]);
}

/** Row 0: the table before any event (decks in list order), so stats can replay the log. */
export async function writeInitialState(url: string, matchId: string, initial: TableState, at: string): Promise<void> {
  const sql = neon(url);
  await sql.query(INSERT_INITIAL, [matchId, at, JSON.stringify({ initial })]);
}

export async function writeSeatConnections(url: string, matchId: string, seats: SeatConnection[]): Promise<void> {
  if (seats.length === 0) return;
  const sql = neon(url);
  await sql.query(UPDATE_SEATS, [matchId, JSON.stringify(seats.map((s) => ({ seat: s.seat, connected_at: s.connectedAt, device_id: s.device })))],
  );
}

/** 14 idle days: the match becomes abandoned, like a paper match left open. */
export async function abandonMatch(url: string, matchId: string): Promise<void> {
  const sql = neon(url);
  await sql.query(ABANDON_MATCH, [matchId]);
}
