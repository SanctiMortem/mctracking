/**
 * Judge simulation: a probe table for one interaction at a time, through the same path as the
 * full game (TableEngine + the server's rules plug + the catalog from records.json). Real card
 * definitions come from the local Scryfall bulk file, so it runs only where that file is.
 *
 *   const p = new Probe([{ hand: ['Rancor'], battlefield: ['Forest', 'Forest', 'Grizzly Bears'] }, { battlefield: ['Llanowar Elves'] }]);
 *   p.act(0, { kind: 'cast', seat: 0, iid: p.hand(0, 'Rancor') });
 *   console.log(p.ask(), p.log());
 *
 * Every seat starts with its listed cards in place (battlefield ones not summoning sick, as if
 * they had been there since an earlier turn), 40 life, and a library of basic lands. The engine
 * starts in seat 0's first main phase of turn 2 (turn 1 is skipped so nothing is summoning sick).
 */
import { fixedRolls } from '@/game/actions';
import { apply } from '@/game/core';
import { describe } from '@/game/describe';
import { TableEngine } from '@/game/engine';
import type { CardDef, SeatId, TableDeck, TableEvent, TableState } from '@/game/types';
import RECORDS from '../../data/records.json';
import { buildCatalog, behaviourFor, type CouncilRecords, type TableCatalog } from '../../engine/catalog';
import type { RulesAction, RulesSnapshot } from '../../engine/live';
import { rulesPlug } from '../../engine/server';
import type { Question } from '../../stack/resolve';
import { defOf, oracleCards } from './decks';

export interface ProbeSeat { hand?: string[]; battlefield?: string[]; graveyard?: string[]; library?: string[]; commander?: string; life?: number }

const BASIC: Record<string, string> = { W: 'Plains', U: 'Island', B: 'Swamp', R: 'Mountain', G: 'Forest' };

export class Probe {
  engine: TableEngine;
  catalog: TableCatalog;
  lines: string[] = [];
  private seed = 1;

  constructor(seats: ProbeSeat[], names = ['Gabo', 'Ana', 'Cara', 'Dani']) {
    const by = oracleCards();
    const def = (n: string): CardDef => { const c = by.get(n); if (!c) throw new Error(`No card named ${n}`); return defOf(c); };
    const decks: TableDeck[] = seats.map((s, i) => {
      const listed = [...(s.hand ?? []), ...(s.battlefield ?? []), ...(s.graveyard ?? []), ...(s.library ?? [])];
      const filler = Array.from({ length: 30 }, (_, k) => BASIC['WUBRG'[(i + k) % 5]]);
      const count = new Map<string, number>();
      for (const n of [...listed, ...filler]) count.set(n, (count.get(n) ?? 0) + 1);
      return { deckId: `p${i}`, name: `Probe ${i}`, commanders: s.commander ? [def(s.commander)] : [], library: [...count].map(([n, q]) => ({ def: def(n), quantity: q })) };
    });
    this.catalog = buildCatalog(decks.map((d, seat) => ({ seat, defs: [...d.commanders, ...d.library.map((l) => l.def)] })), RECORDS as unknown as CouncilRecords);
    const rng = () => { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; };
    this.engine = TableEngine.create(decks.map((deck, i) => ({ name: names[i], deck })), rng, rulesPlug(this.catalog, fixedRolls(20, 1, 1, 1)));
    // Set the board by hand before the game starts (the server would take these as manual moves).
    let t = this.engine.state;
    const setup: TableEvent[] = [];
    seats.forEach((s, seat) => {
      const lib = [...t.players[seat].zones.library];
      const take = (n: string) => { const k = lib.findIndex((iid) => t.defs[t.cards[iid].defId].name === n); if (k < 0) throw new Error(`${n} not in library`); return lib.splice(k, 1)[0]; };
      for (const [zone, list] of [['hand', s.hand], ['battlefield', s.battlefield], ['graveyard', s.graveyard]] as const) {
        const ids = (list ?? []).map(take);
        if (ids.length) setup.push({ type: 'move', seat, iids: ids, to: zone });
      }
      // The listed library cards go on top, in order.
      const top = (s.library ?? []).map(take);
      if (top.length) setup.push({ type: 'move', seat, iids: top, to: 'library', where: 'top' });
      if (s.life !== undefined && s.life !== 40) setup.push({ type: 'life', seat, delta: s.life - 40 });
    });
    for (const e of setup) t = apply(t, e);
    t = { ...t, phase: 'playing', turn: 2, players: t.players.map((p) => ({ ...p, kept: true })) };
    this.engine = new TableEngine({ initial: t, log: [], seats: this.engine.seats }, rng, rulesPlug(this.catalog, fixedRolls(20, 1, 1, 1)));
    this.act(0, { kind: 'start' });
  }

  get state(): TableState { return this.engine.state; }
  get snap(): RulesSnapshot { return this.state.rules as unknown as RulesSnapshot; }
  view(seat: SeatId) { return this.engine.view(seat); }
  name(iid: string) { const c = this.state.cards[iid]; return c ? `${this.state.defs[c.defId]?.name}[${this.state.players[c.controller].name}]` : iid; }
  find(seat: SeatId, name: string, zone: 'hand' | 'battlefield' | 'graveyard' | 'library' | 'command' | 'exile' = 'battlefield', k = 0) {
    const ids = this.state.players[seat].zones[zone].filter((i) => this.state.defs[this.state.cards[i].defId].name === name);
    if (!ids[k]) throw new Error(`${name} not in seat ${seat}'s ${zone}`);
    return ids[k];
  }
  hand(seat: SeatId, name: string) { return this.find(seat, name, 'hand'); }
  field(seat: SeatId, name: string, k = 0) { return this.find(seat, name, 'battlefield', k); }
  behaviour(name: string) { const c = oracleCards().get(name); return c ? behaviourFor(defOf(c), RECORDS as unknown as CouncilRecords) : null; }

  /** Act for a seat (through the server path). Returns the refusal, or null. */
  act(seat: SeatId, action: RulesAction): string | null {
    const before = this.state;
    const { messages, entries } = this.engine.handle(seat, { kind: 'rules', action });
    const rej = [...messages.values()].find((m) => m.t === 'reject') as { reason: string } | undefined;
    if (rej) { this.lines.push(`✗ ${action.kind} refused: ${rej.reason}`); return rej.reason; }
    let t = before;
    for (const e of entries) {
      if (e.event.type !== 'rules') this.lines.push(`· ${describe(t, e.event)}`);
      t = apply(t, e.event);
    }
    const s = this.snap;
    for (const n of s.recent ?? []) this.lines.push(`  note: ${n}`);
    const q = this.ask();
    if (q) this.lines.push(`  ❓ ${this.state.players[q.seat].name}: ${q.kind} — ${q.text}${'among' in q ? ` [${q.among.map((i) => this.name(i)).join(', ')}]` : ''}${'options' in q ? ` {${q.options.join(' | ')}}` : ''}`);
    return null;
  }
  /** The question being asked now (as the asked seat's phone sees it). */
  ask(): Question | undefined { const p = this.snap?.pending; return p ? this.snap.private[String(p.seat)]?.question : undefined; }
  answer(answer: Parameters<typeof JSON.stringify>[0]) { const q = this.ask(); if (!q) throw new Error('Nothing asked'); return this.act(q.seat, { kind: 'answer', seat: q.seat, answer } as RulesAction); }
  /** Everyone passes until the stack is empty or something is asked (max `n` passes). */
  passAll(n = 12) {
    for (let k = 0; k < n; k++) {
      if (this.ask()) return;
      const p = this.snap.stack.priority;
      if (p === null) return;
      if (!this.snap.stack.items.length && k > 0) return;
      this.act(p, { kind: 'pass', seat: p });
    }
  }
  stack() { return this.snap.stack.items.map((i) => `${i.source.name}(${i.kind}) targets ${JSON.stringify(i.targets)}`); }
  log() { return this.lines.join('\n'); }
}
