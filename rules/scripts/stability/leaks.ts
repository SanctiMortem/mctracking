/**
 * Hidden information, checked on what a seat is sent (`viewFor`, `redact`, `logTextFor`) without using their own idea
 * of who may see what:
 *
 *  - swap: the cards a seat can't see are replaced by other cards. Its view must come out the same to the letter:
 *    whatever differs told it something;
 *  - ids: nothing it is sent holds the definition of a card it can't see, nor (at a shared table, where a card gets a
 *    new id on its way to a hand or library) that card's id;
 *  - names: no words it is shown (the question, the stack, the notes, the log lines) name a hidden card it has never seen.
 */
import type { SeatId, TableEvent, TableState } from '@/game/types';
import { logTextFor } from '@/game/logText';
import { redact, viewFor } from '@/game/view';
import type { RulesAction, RulesSnapshot } from '@/rules/engine/live';
import { CREATURE_TYPES } from '@/rules/data/creatureTypes';
import { diff, diffPaths } from '@/components/table/soloLogFormat';
import { leakedNames } from '../judge-sim/referee';

const SECRET = 'secret-def';
const CARD_ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** Rules words, no card: "it becomes a Forest land", and the types of a land token. Only where the words say it is a land that has these types: "a Swamp and Island" by itself may be two cards of a hand. */
const LAND = '(?:Plains|Island|Swamp|Mountain|Forest)';
const LAND_WORDS = new RegExp(`\\ban? ${LAND} lands?\\b|\\bland tokens? that (?:is|are) (?:an? )?${LAND}(?:(?:, and |, | and )${LAND})*\\b`, 'g');
/** "Choose a creature type" offers every type there is ("Vulcan" is a card too). Anything less than the whole list may be somebody's cards. */
const everyType = (list: readonly unknown[]) => { const there = new Set(list); return list.length === CREATURE_TYPES.length && CREATURE_TYPES.every((x) => there.has(x)); };

/**
 * The face-down permanents an effect showed everyone in this step while they stay face down (701.20a, "reveal target face-down permanent").
 * Not taken from the engine's word for it: a spell or ability with that instruction was on the stack and had the permanent as its target,
 * and the line everyone reads names what it really is.
 */
export function shownFaceDown(before: TableState, after: TableState): string[] {
  const down = before.players.flatMap((p) => p.zones.battlefield).filter((x) => before.cards[x]?.faceDown), lines = snap(after)?.recent ?? [];
  if (!down.length || !lines.length) return [];
  const aimed = new Set((snap(before)?.stack.items ?? []).filter((i) => reveals(i.effects)).flatMap((i) => Object.values(i.targets).flat()).flatMap((x) => ('iid' in x ? [x.iid] : [])));
  return down.filter((x) => aimed.has(x) && lines.some((l) => l.endsWith(`the engine shows everyone the face-down permanent: it is ${before.defs[before.cards[x].defId]?.name} (revealed, 701.20a)`)));
}
const reveals = (x: unknown): boolean => !!x && typeof x === 'object' && (((x as { kind?: string }).kind === 'reveal' && typeof (x as { what?: unknown }).what === 'object') || Object.values(x).some(reveals));

/** Steps a card named in a question has to be shown to everyone. */
const WAIT = 12;
const HIDDEN_ZONES = ['hand', 'library'] as const;
const snap = (t: TableState) => t.rules as unknown as RulesSnapshot | undefined;

/** The cards in hands and libraries, and the face-down ones, that `view` shows no definition of. */
function hiddenFrom(t: TableState, view: TableState): string[] {
  const out: string[] = [];
  for (const p of t.players) for (const [z, list] of Object.entries(p.zones) as [string, string[]][]) for (const iid of list) {
    const c = t.cards[iid];
    if (!c) continue;
    if ((HIDDEN_ZONES as readonly string[]).includes(z) ? !view.cards[iid] : c.faceDown && view.cards[iid]?.defId !== c.defId) out.push(iid);
  }
  return out;
}

/** Where in `x` the text `id` is. */
function pathsOf(x: unknown, id: string, path = 'rules'): string[] {
  if (x === id) return [path];
  if (!x || typeof x !== 'object') return [];
  return Object.entries(x).flatMap(([k, v]) => [...(k === id ? [`${path}.${k}`] : []), ...pathsOf(v, id, `${path}.${k}`)]).slice(0, 4);
}

/** The words of a question (not its data: "Swamp" as a land type to look for is no card). */
function wordsIn(x: unknown, key = '', own?: Set<string>): string[] {
  if (typeof x === 'string') return /^(text|label|title|name|why|hint|options)$/.test(key) && !(key === 'options' && own?.has(x)) ? [x] : [];
  if (!x || typeof x !== 'object') return [];
  return Object.entries(x).flatMap(([k, v]) => k === 'options' && Array.isArray(v) && everyType(v) ? [] : wordsIn(v, Array.isArray(x) ? key : k, own));
}

export class LeakCheck {
  /** Per seat, the names it has seen anywhere: a card gone back to a library is no longer a secret by name. */
  private known: Set<string>[];

  /** Names read before the card was seen, waiting for it to be shown. */
  private early: Map<string, { left: number; words: string }>[];

  /** Per seat, the names in its own deck: it may be offered them ("choose a card name"), which says nothing of where they are. */
  private own: Set<string>[];

  constructor(start: TableState) {
    this.own = start.players.map((p) => new Set(Object.values(start.cards).filter((c) => c.owner === p.seat).flatMap((c) => { const d = start.defs[c.defId]; return d ? [d.name, ...(d.faces ?? []).map((f) => f.name)] : []; })));
    this.known = start.players.map(() => new Set()); this.early = start.players.map(() => new Map()); }

  /** At the end of the game, which stopped at `t`: the names read of cards never shown. */
  end(t: TableState): string[] {
    // (601.2a: a spell on the stack is public, though its card lies in the hand until it resolves; one cast face down is not, 708.4.)
    const open = new Set((snap(t)?.stack.items ?? []).flatMap((i) => { const c = i.source.iid ? t.cards[i.source.iid] : undefined, d = c && t.defs[c.defId]; return i.kind === 'spell' && !i.cast?.faceDown && !c?.faceDown && d ? [d.name, ...(d.faces ?? []).map((f) => f.name)] : []; }));
    // (800.4a: whoever has left the game took their spells along, one just cast too, and has nothing left to hide. Unless somebody still playing holds the same card.)
    const holds = (lost: boolean) => new Set(t.players.filter((p) => !!p.lost === lost).flatMap((p) => Object.values(p.zones).flat()).map((x) => t.defs[t.cards[x]?.defId]?.name));
    const still = holds(false);
    for (const n of holds(true)) if (n && !still.has(n)) open.add(n);
    for (const m of this.early) for (const n of open) m.delete(n);
    return this.early.flatMap((m, seat) => [...m.values()].map((e) => `seat ${seat}: ${e.words}`));
  }

  /** What `seat` was told in this step that it shouldn't have been, in words (empty: nothing). */
  step(before: TableState, events: TableEvent[], after: TableState): string[] {
    const out: string[] = [];
    for (const { seat } of after.players) out.push(...this.seat(seat, before, events, after).map((x) => `seat ${seat}: ${x}`));
    return out;
  }

  private seat(seat: SeatId, before: TableState, events: TableEvent[], after: TableState): string[] {
    const out: string[] = [];
    const view = viewFor(after, seat);
    const known = this.known[seat];
    for (const d of Object.values(view.defs)) known.add(d.name);
    // Cards in the open at any moment of the step (exiled by cascade, then put on the bottom) were seen by everyone.
    const texts: string[] = [];
    const ids: string[] = [];
    const revealed = new Set<string>();
    // (708.9: a face-down permanent that leaves the battlefield, or whose owner leaves the game, is shown to everyone.)
    for (const p of before.players) for (const iid of p.zones.battlefield) {
      const c = before.cards[iid];
      if (c?.faceDown && !after.players.some((q) => q.zones.battlefield.includes(iid))) known.add(before.defs[c.defId]?.name ?? '');
    }
    let mid = before;
    for (const e of events) {
      const next = this.next(mid, e);
      if (e.type === 'choose' && e.key === 'name' && e.value) known.add(e.value); // (a card named aloud: said, whoever has it)
      for (const p of next.players) for (const z of ['battlefield', 'graveyard', 'exile', 'command'] as const) if (p.zones[z] !== mid.players[p.seat]?.zones[z]) for (const iid of p.zones[z]) if (!next.cards[iid]?.faceDown) known.add(next.defs[next.cards[iid]?.defId]?.name ?? '');
      // (701.20a: shown to everyone, id and all; where it goes from there is hidden, and the view must say no more of it.)
      const shown = e.type === 'reveal' ? e.iids : e.type === 'search_library' && e.reveal ? e.found.map((f) => f.iid) : [];
      for (const iid of shown) { known.add(mid.defs[mid.cards[iid]?.defId]?.name ?? ''); revealed.add(iid); }
      if (e.type !== 'rules') {
        texts.push(logTextFor(mid, next, e, seat) ?? '');
        ids.push(JSON.stringify(redact(e, seat, mid)));
      }
      mid = next;
    }

    // (601.2a: a spell being announced is public from the first question it asks, also when it is taken back later, 733.1. By what was done, not by the words.)
    const begun = snap(after)?.pending as { action?: RulesAction } | undefined;
    if (begun?.action?.kind === 'cast' && begun.action.iid && !begun.action.info?.faceDown && !after.cards[begun.action.iid]?.faceDown) { const d = after.defs[after.cards[begun.action.iid]?.defId]; for (const n of d ? [d.name, ...(d.faces ?? []).map((f) => f.name)] : []) known.add(n); }
    for (const x of shownFaceDown(before, after)) known.add(before.defs[before.cards[x].defId].name);
    const hidden = hiddenFrom(after, view);
    // Swap.
    const cards = { ...after.cards };
    for (const iid of hidden) cards[iid] = { ...cards[iid], defId: SECRET };
    const other = viewFor({ ...after, cards, defs: { ...after.defs, [SECRET]: { id: SECRET, name: 'A secret', typeLine: 'Instant', oracleText: null, imageNormal: null, imageSmall: null, faces: null, colors: [] } } } as TableState, seat);
    const d = diff(view, other);
    if (d) out.push(`its view changes with cards it can't see: ${diffPaths(d).join(', ')}`);

    // Ids. (`defs` is what it was shown; the cards themselves were compared above.)
    const s = snap(view);
    const open = JSON.stringify([view.players, { ...s, private: {} }]);
    const said = open + JSON.stringify(s?.private ?? null);
    const shownDefs = new Set(Object.keys(view.defs));
    const defs = new Set(hidden.map((iid) => after.cards[iid].defId).filter((x) => !shownDefs.has(x) && !known.has(after.defs[x]?.name)));
    // (Ids of cards are all of one form: found in one reading; any other is looked for by itself.)
    const there = defs.size ? new Set(said.match(CARD_ID) ?? []) : new Set<string>();
    for (const x of defs) if (x.length === 36 && x.replace(CARD_ID, '') === '' ? there.has(x) : said.includes(x)) out.push(`the definition of ${after.defs[x]?.name}, hidden from it, is in its view`);
    if (after.hiddenIds) {
      // (Its own question may name cards it is looking at: their ids are the answer.)
      const found = new Set(open.match(/"c\d+"/g) ?? []);
      for (const iid of hidden) if (!after.cards[iid].faceDown && found.has(`"${iid}"`)) out.push(`the id of ${after.defs[after.cards[iid].defId]?.name} (${iid}), hidden from it, is in its view: ${pathsOf(view.rules, iid).join(', ')}`);
      const sent = new Set(ids.join('').match(/"c\d+"/g) ?? []);
      for (const iid of hidden) if (!revealed.has(iid) && !view.cards[iid] && sent.has(`"${iid}"`) && !viewFor(before, seat).cards[iid] && !this.sawInStep(iid, seat, before, events)) out.push(`the id of ${after.defs[after.cards[iid].defId]?.name} (${iid}), hidden from it, is in an event it was sent`);
    }

    // Names.
    const secret = new Set(hidden.map((iid) => after.defs[after.cards[iid].defId]?.name).filter((n): n is string => !!n && !known.has(n)));
    if (secret.size) {
      const words = [...texts, s?.pending?.text ?? '', ...(s?.recent ?? []), ...(s?.stack.items.map((i) => `${i.source.name} ${i.text}`) ?? []), ...wordsIn(s?.private, '', this.own[seat])].map((x) => x.replace(LAND_WORDS, ' '));
      // A spell being cast, a land being played or a card found that enters the battlefield is public from the moment it is begun
      // (601.2a, 305.1), though the table moves it only once its questions are answered: told apart by what becomes of it.
      const all = words.join('\n');
      const near = new Set([...secret].filter((n) => all.includes(n))); // (whether it is really read, in its own right, is judged next)
      if (near.size) for (const n of leakedNames(words, near, [...known])) if (!this.early[seat].has(n)) this.early[seat].set(n, { left: WAIT, words: `it reads "${n}", a card hidden from it: ${words.find((w) => leakedNames([w], new Set([n]), [...known]).length)?.slice(0, 200)}` });
    }
    for (const [n, e] of this.early[seat]) {
      if (known.has(n)) this.early[seat].delete(n);
      else if (--e.left <= 0) { out.push(e.words); this.early[seat].delete(n); }
    }
    return out;
  }

  /** Whether the card was the seat's to see at some moment of the step (on top of a library it may look at, before going to the bottom). */
  private sawInStep(iid: string, seat: SeatId, before: TableState, events: TableEvent[]): boolean {
    let t = before;
    return events.some((e) => { t = this.next(t, e); return !!viewFor(t, seat).cards[iid]; });
  }

  private next: (t: TableState, e: TableEvent) => TableState = () => { throw new Error('no apply'); };
  /** The game's own `apply`, or one that keeps the tables in between (every seat goes over the same events). */
  withApply(f: (t: TableState, e: TableEvent) => TableState): this { this.next = f; return this; }
}
