/**
 * A table whose every outgoing message is kept, per viewer, so a test can assert that a seat was
 * never sent a hidden card's name or definition (708, 400.2): the welcome, every update (patch,
 * log lines, redacted events) and the seat's current view, notes and questions included.
 */
import type { ServerMessage } from '@/game/engine';
import type { SeatId } from '@/game/types';
import type { Viewer } from '@/game/view';
import { JudgeTable, type SeatSpec, type Spec } from '../rules/judgeSimTable';

export class SpiedTable extends JudgeTable {
  sent = new Map<Viewer, ServerMessage[]>();

  constructor(cards: Record<string, Spec>, seats: SeatSpec[]) {
    super(cards, seats);
    const handle = this.engine.handle.bind(this.engine);
    this.engine.handle = (seat, action, ack, now) => {
      const r = handle(seat, action, ack, now);
      for (const [v, m] of r.messages) this.sent.set(v, [...(this.sent.get(v) ?? []), m]);
      return r;
    };
  }

  /** Everything `viewer` has been sent since the spy started, plus what a reconnect would send now. */
  seenBy(viewer: Viewer): string {
    return JSON.stringify([this.sent.get(viewer) ?? [], viewer === null ? this.engine.view(null) : this.engine.welcome(viewer)]);
  }

  /** The names among `secrets` that `viewer` was sent (card names, def ids). */
  leaks(viewer: Viewer, secrets: string[]): string[] {
    const all = this.seenBy(viewer);
    return secrets.filter((s) => all.includes(s));
  }

  /** Where `viewer` was sent `secret`: the path of each string holding it (for a failing test's message). */
  where(viewer: Viewer, secret: string): string[] {
    const out: string[] = [];
    const walk = (x: unknown, path: string) => {
      if (typeof x === 'string') { if (x.includes(secret)) out.push(`${path} = ${x.slice(0, 120)}`); return; }
      if (!x || typeof x !== 'object') return;
      for (const [k, v] of Object.entries(x)) { if (k.includes(secret)) out.push(`${path}.${k} (key)`); walk(v, `${path}.${k}`); }
    };
    walk({ sent: this.sent.get(viewer) ?? [], now: viewer === null ? this.engine.view(null) : this.engine.welcome(viewer) }, '');
    return out;
  }

  /** Every viewer but `except` (the seats and the spectator) → what leaked to them. */
  leaksToOthers(except: SeatId[], secrets: string[]): Record<string, string[]> {
    const out: Record<string, string[]> = {};
    for (const v of [...this.t.players.map((p) => p.seat), null] as Viewer[]) {
      if (v !== null && except.includes(v)) continue;
      const l = this.leaks(v, secrets);
      if (l.length) out[String(v ?? 'spectator')] = l.flatMap((x) => this.where(v, x));
    }
    return out;
  }

  /** Forget what was sent so far (the setup, where the cards were public). */
  reset() { this.sent.clear(); return this; }
}
