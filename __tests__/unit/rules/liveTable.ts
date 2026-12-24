/**
 * A solo (or multi-seat) table run through the live rules engine, for the live-engine tests.
 * Cards are read from inline text with the reader, like the other rules tests.
 */
import { apply, createTable, type CardDef, type TableEvent, type TableState } from '@/game';
import { fixedRolls, type Rng } from '@/game/actions';
import { readCard } from '@/rules/behaviour/read';
import { behaviourFor } from '@/rules/engine/catalog';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import { defaultAnswer } from '@/rules/engine/sandbox';
import type { Answer, Question } from '@/rules/stack/resolve';
import { withTokens } from '@/rules/engine/tokens';
import { keywordMatcher } from '@/rules/oracle/analyze';

const ctx = { keywords: keywordMatcher(['Flying', 'Flash', 'Vigilance', 'Haste', 'Lifelink', 'Kicker', 'Trample']) };
/** A driver's catch-all answer (`true`, `[]`) where the question wants another kind or at least one: the engine's plain answer (the engine refuses a wrong one, CR 601.2c, 609.3). */
export function orPlain(q: Question, a: unknown): Answer {
  const none = Array.isArray(a) && !a.length;
  const misfit = typeof a === 'boolean' ? q.kind !== 'may' && q.kind !== 'pay' : none && !(['search', 'choose_objects', 'choose_modes'].includes(q.kind) && !(q as { min?: number }).min);
  return misfit ? defaultAnswer(q) : (a as Answer);
}

export type CardSpec = [typeLine: string, text: string, pt?: [string, string], manaValue?: number, manaCost?: string];

export class LiveTable {
  t: TableState;
  log: TableEvent[] = [];
  start: TableState;
  behaviours: Record<string, CardBehaviour | null>;
  behaviourOf;
  /** The dice for who goes first: seat 0 wins unless a test says otherwise. */
  rng: Rng = fixedRolls(20, 1, 1, 1);

  /** `seats`: per seat, the cards in hand (by name); every seat also gets Forests in the library. */
  constructor(readonly cards: Record<string, CardSpec>, seats: string[][], overrides: Record<string, CardBehaviour> = {}) {
    const def = (name: string): CardDef => {
      const [typeLine, oracleText, pt, manaValue, manaCost] = cards[name];
      return { id: name, name, typeLine, oracleText, imageNormal: null, imageSmall: null, faces: null, colors: [], power: pt?.[0] ?? null, toughness: pt?.[1] ?? null, ...(manaValue !== undefined ? { manaValue } : {}), ...(manaCost ? { manaCost } : {}) };
    };
    // The reader's draft plus a basic land type's mana ability (305.6), as the table's catalog builds it.
    this.behaviours = Object.fromEntries(Object.keys(cards).map((n) => [n, overrides[n] ?? behaviourFor(def(n), {})]));
    void readCard; void ctx;
    this.behaviourOf = withTokens((id: string) => this.behaviours[id] ?? null);
    let t = createTable(seats.map((hand, i) => ({ name: ['Gabo', 'Ana', 'Cara', 'Dani'][i], deck: { deckId: `d${i}`, name: 'd', commanders: [], library: [...hand.map((n) => ({ def: def(n), quantity: 1 })), { def: def('Forest'), quantity: 8 }] } })));
    t = { ...t, phase: 'playing', turn: 1 };
    seats.forEach((hand, seat) => { t = apply(t, { type: 'move', seat, iids: t.players[seat].zones.library.slice(0, hand.length), to: 'hand' }); });
    this.t = t;
    this.start = t;
  }

  /** Every seat kept its opening hand: the engine's start is then the very start of the game (the roll for who goes first, turn 1 from its untap step). */
  opening() { this.t = { ...this.t, players: this.t.players.map((p) => ({ ...p, kept: true })) }; this.start = this.t; return this; }
  /** Run an action; throws on the engine's refusal. */
  act(action: RulesAction) {
    const r = rulesStep(this.t, action, this.behaviourOf, this.rng);
    if (r.error) throw new Error(r.error);
    for (const e of r.events) this.t = apply(this.t, e);
    this.log.push(...r.events);
    return this;
  }
  /** The engine's refusal for an action, or null when it goes through (nothing is applied either way). */
  refusal(action: RulesAction): string | null {
    return rulesStep(this.t, action, this.behaviourOf, this.rng).error ?? null;
  }
  find(seat: number, name: string, zone: 'hand' | 'battlefield' | 'graveyard' | 'library' = 'hand') {
    return this.t.players[seat].zones[zone].find((i) => this.t.defs[this.t.cards[i].defId].name === name)!;
  }
  hand(name: string, seat = 0) { return this.find(seat, name, 'hand'); }
  field(name: string, seat = 0) { return this.t.players[seat].zones.battlefield.filter((i) => this.t.defs[this.t.cards[i].defId].name === name); }
  /** Put cards from hand onto the battlefield as setup, outside the engine (no triggers), not summoning sick. */
  put(seat: number, ...names: string[]) {
    for (const n of names) {
      const e = { type: 'move' as const, seat, iids: [this.hand(n, seat)], to: 'battlefield' as const };
      this.t = apply(this.t, e);
      this.log.push(e);
    }
    return this;
  }
  get snap() { return snapshotOf(this.t)!; }
  get question() { const p = this.snap.pending; return p ? this.snap.private[String(p.seat)]?.question : undefined; }
  stackNames() { return this.snap.stack.items.map((i) => i.source.name); }
  /** Replaying every event from the start rebuilds the table (sync and undo). */
  replayed() { let t = this.start; for (const e of this.log) t = apply(t, e); return t; }
}
