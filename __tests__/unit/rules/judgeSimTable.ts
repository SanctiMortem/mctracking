/**
 * A table for the judge-simulation findings (docs/JUDGE_SIM_FINDINGS.md): real seats through the
 * same path as the phones and the table server — TableEngine + the server's rules plug + the
 * catalog — so the seat views (game/view.ts redaction) are tested too.
 *
 * Cards are either a council record from rules/data/records.json (by name; the spec gives only
 * type line, cost and P/T — no card text is committed) or a made-up card read by the reader from
 * the short text in the spec, like the other rules tests.
 */
import { fixedRolls } from '@/game/actions';
import { apply } from '@/game/core';
import { TableEngine } from '@/game/engine';
import type { CardDef, SeatId, TableDeck, TableEvent, TableState, ZoneId } from '@/game/types';
import RECORDS from '@/rules/data/records.json';
import { buildCatalog, type CouncilRecords, type TableCatalog } from '@/rules/engine/catalog';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import { rulesPlug } from '@/rules/engine/server';
import type { Question } from '@/rules/stack/resolve';

const records = RECORDS as unknown as CouncilRecords;
const idByName = new Map(Object.entries(records).map(([id, r]) => [r.name, id]));

/** [type line, mana cost, P/T, text]. With no text the card's council record is used (it must have one). */
export type Spec = [typeLine: string, manaCost: string | null, pt?: [string, string] | null, text?: string];

export function defOf(name: string, [typeLine, manaCost, pt, text]: Spec): CardDef {
  const oracleId = text === undefined ? idByName.get(name) : undefined;
  if (text === undefined && !oracleId) throw new Error(`No council record named ${name}`);
  const mv = manaCost ? [...manaCost.matchAll(/\{([^}]+)\}/g)].reduce((n, [, s]) => n + (/^\d+$/.test(s) ? Number(s) : s === 'X' ? 0 : 1), 0) : 0;
  return {
    id: oracleId ?? `t:${name}`, name, typeLine, oracleText: text ?? null, imageNormal: null, imageSmall: null, faces: null,
    manaCost, manaValue: mv, power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, oracleId: oracleId ?? null,
    // 202.2: a card's colours come from its mana cost.
    colors: [...new Set([...(manaCost ?? '').matchAll(/[WUBRG]/g)].map((m) => m[0]))],
  };
}

export interface SeatSpec { hand?: string[]; battlefield?: string[]; graveyard?: string[]; library?: string[]; commander?: string }

const BASICS: Record<string, Spec> = {
  Forest: ['Basic Land — Forest', null, null, '({T}: Add {G}.)'], Island: ['Basic Land — Island', null, null, '({T}: Add {U}.)'], Swamp: ['Basic Land — Swamp', null, null, '({T}: Add {B}.)'],
  Mountain: ['Basic Land — Mountain', null, null, '({T}: Add {R}.)'], Plains: ['Basic Land — Plains', null, null, '({T}: Add {W}.)'],
};

export class JudgeTable {
  engine: TableEngine;
  catalog: TableCatalog;

  /** The engine starts in seat 0's first main phase of turn 2, everything listed already in place (not summoning sick). */
  constructor(cards: Record<string, Spec>, seats: SeatSpec[], opts: { turn?: number } = {}) {
    const all = { ...BASICS, ...cards };
    const def = (n: string) => { if (!all[n]) throw new Error(`No spec for ${n}`); return defOf(n, all[n]); };
    const decks: TableDeck[] = seats.map((s, i) => {
      const count = new Map<string, number>();
      for (const n of [...(s.hand ?? []), ...(s.battlefield ?? []), ...(s.graveyard ?? []), ...(s.library ?? []), ...Array(10).fill('Forest')]) count.set(n, (count.get(n) ?? 0) + 1);
      return { deckId: `d${i}`, name: `D${i}`, commanders: s.commander ? [def(s.commander)] : [], library: [...count].map(([n, q]) => ({ def: def(n), quantity: q })) };
    });
    this.catalog = buildCatalog(decks.map((d, seat) => ({ seat, defs: [...d.commanders, ...d.library.map((l) => l.def)] })), records);
    let k = 7;
    const rng = () => { k = (k * 16807) % 2147483647; return k / 2147483647; };
    const created = TableEngine.create(decks.map((deck, i) => ({ name: ['Gabo', 'Ana', 'Cara', 'Dani'][i], deck })), rng, rulesPlug(this.catalog, fixedRolls(20, 1, 1, 1)));
    let t = created.state;
    seats.forEach((s, seat) => {
      const lib = [...t.players[seat].zones.library];
      const take = (n: string) => lib.splice(lib.findIndex((iid) => t.defs[t.cards[iid].defId].name === n), 1)[0];
      for (const zone of ['hand', 'battlefield', 'graveyard'] as const) {
        const ids = (s[zone] ?? []).map(take);
        if (ids.length) t = apply(t, { type: 'move', seat, iids: ids, to: zone });
      }
      const top = (s.library ?? []).map(take);
      if (top.length) t = apply(t, { type: 'move', seat, iids: top, to: 'library', where: 'top' });
    });
    t = { ...t, phase: opts.turn === 1 ? 'playing' : 'playing', turn: opts.turn ?? 2, players: t.players.map((p) => ({ ...p, kept: true })) };
    this.engine = new TableEngine({ initial: t, log: [], seats: created.seats }, rng, rulesPlug(this.catalog, fixedRolls(20, 1, 1, 1)));
    this.act(0, { kind: 'start' });
  }

  get t(): TableState { return this.engine.state; }
  get snap(): RulesSnapshot { return this.t.rules as unknown as RulesSnapshot; }
  view(seat: SeatId) { return this.engine.view(seat); }
  /** The question being asked now, as the asked seat's phone has it. */
  get question(): Question | undefined { const p = this.snap.pending; return p ? this.view(p.seat).rules && (this.view(p.seat).rules as unknown as RulesSnapshot).private[String(p.seat)]?.question : undefined; }

  /** Act for a seat; throws the refusal. */
  act(seat: SeatId, action: RulesAction) {
    const r = this.refusal(seat, action);
    if (r) throw new Error(r);
    return this;
  }
  /** The refusal for an action, or null when it went through (and was applied). */
  refusal(seat: SeatId, action: RulesAction): string | null {
    const { messages } = this.engine.handle(seat, { kind: 'rules', action });
    const rej = [...messages.values()].find((m) => m.t === 'reject') as { reason: string } | undefined;
    return rej ? rej.reason : null;
  }
  manual(seat: SeatId, events: TableEvent[]) { return this.act(seat, { kind: 'manual', seat, events }); }
  answer(answer: unknown) { const q = this.question!; return this.act(q.seat, { kind: 'answer', seat: q.seat, answer } as RulesAction); }
  /** Pass around until the stack is empty, something is asked, or `n` passes. */
  passAll(n = 12) {
    for (let i = 0; i < n; i++) {
      if (this.snap.pending) return this;
      const p = this.snap.stack.priority;
      if (p === null) return this;
      if (i > 0 && !this.snap.stack.items.length) return this;
      this.act(p, { kind: 'pass', seat: p });
    }
    return this;
  }
  find(seat: SeatId, name: string, zone: ZoneId = 'battlefield') {
    return this.t.players[seat].zones[zone].filter((i) => this.t.defs[this.t.cards[i].defId]?.name === name);
  }
  hand(seat: SeatId, name: string) { return this.find(seat, name, 'hand')[0]; }
  field(seat: SeatId, name: string) { return this.find(seat, name, 'battlefield')[0]; }
  /** Index of a card's ability in its behaviour record (face 0). */
  abilityIndex(name: string, pick: (a: { kind: string; name?: string }) => boolean) {
    const id = [...Object.values(this.t.defs)].find((d) => d.name === name)!.id;
    return this.catalog.behaviourOf(id)!.faces[0].abilities.findIndex((a) => pick(a as never));
  }
}
