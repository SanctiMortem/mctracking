/**
 * Hidden information by construction (docs/ENGINE_SECRETS.md): the same step played twice with only one secret changed.
 * Everything another seat, or whoever only watches, is sent has to be the same to the letter: log, events and view (with the
 * question, the stack and the notes in it). The recap, the live show and the phone's event line are made on the phone from
 * those three and nothing else.
 *
 * Every answer is a secret when what it chose among holds a card somebody can't see; it stops being one only when the card itself
 * is shown to that seat. Nothing has to be listed for that, so a new card or a new question is covered from its first day.
 */
import { apply } from '@/game/core';
import { logTextFor } from '@/game/logText';
import { redact, viewFor, type Viewer } from '@/game/view';
import type { CardDef, TableEvent, TableState } from '@/game/types';
import { rngOf } from '@/rules/ai/types';
import { skipsAsks } from '@/rules/engine/asks';
import { charsFor } from '@/rules/engine/characteristics';
import { rulesStep, snapshotOf, type RulesAction } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import { defaultAnswer } from '@/rules/engine/sandbox';
import { answerFits, type Answer, type Question } from '@/rules/stack/resolve';
import { byHand, nameIn, type Check, type Report, type Step } from './types';

interface Played { before: TableState; events: TableEvent[]; tables: TableState[]; error?: string }
const SEED = 77;
function play(t: TableState, a: RulesAction, b: BehaviourOf, seed = SEED): Played {
  const r = rulesStep(t, a, b, rngOf(seed)), tables = [t];
  for (const e of r.events) tables.push(apply(tables[tables.length - 1], e));
  return { before: t, events: r.events, tables, error: r.error };
}
/**
 * Seats whose stops at a priority read their own hand, by their own choice ("Hold when I could answer", 117.3) or because the
 * computer plays them (nobody waits for it): a stop says they may have an answer. Set to the default level, which must not.
 */
function plainStops(t: TableState): TableState {
  const r = t.rules as { passLevel?: unknown; holdCould?: unknown; flow?: unknown } | undefined;
  if (!r || (!r.passLevel && !r.holdCould && r.flow === 'auto')) return t;
  // (A table without the auto-pass, from before 2026-12: its stops read the hand too, live.ts `stopsHere`.)
  const { passLevel: _p, holdCould: _h, ...rules } = r; void _p; void _h;
  return { ...t, rules: { ...rules, flow: 'auto' } as TableState['rules'] };
}
const viewers = (t: TableState): Viewer[] => [...t.players.map((p) => p.seat), null];
const called = (t: TableState, v: Viewer) => (v === null ? 'whoever only watches' : t.players[v].name);

/** Where two views part, with both values. */
function apart(x: unknown, y: unknown, at = ''): string[] {
  if (x === y) return [];
  const short = (v: unknown) => (v === undefined ? 'nothing' : JSON.stringify(v).slice(0, 90));
  if (!x || !y || typeof x !== 'object' || typeof y !== 'object' || Array.isArray(x) !== Array.isArray(y)) return [`${at} ${short(x)} / ${short(y)}`];
  return [...new Set([...Object.keys(x), ...Object.keys(y)])].flatMap((k) => apart((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], at ? `${at}.${k}` : k));
}

/** All that one seat is sent of a step. */
export function sent(p: Played, v: Viewer): { log: string; events: string; view: string } {
  const log: string[] = [], events: TableEvent[] = [];
  p.events.forEach((e, k) => { if (e.type !== 'rules') { log.push(logTextFor(p.tables[k], p.tables[k + 1], e, v)); events.push(redact(e, v, p.tables[k])); } });
  return { log: log.join(' / '), events: JSON.stringify(events), view: JSON.stringify(viewFor(p.tables[p.tables.length - 1], v)) };
}
/** Whether `v` sees which card this is. */
const sees = (t: TableState, view: TableState, x: string) => !!view.cards[x] && view.cards[x].defId === t.cards[x]?.defId;
/** The cards of `ids` that `v` was shown at any moment of the step. */
function shownTo(p: Played, v: Viewer, ids: Set<string>): boolean {
  if (!ids.size) return false;
  for (const e of p.events) if ((e.type === 'reveal' && e.iids.some((x) => ids.has(x))) || (e.type === 'search_library' && e.reveal && e.found.some((f) => ids.has(f.iid)))) return true;
  let was: TableState | null = null;
  for (const t of p.tables) {
    if (was && t.players === was.players && t.rules === was.rules) continue;
    was = t;
    const view = viewFor(t, v);
    for (const x of ids) if (t.cards[x] && sees(t, view, x)) return true;
  }
  return false;
}
/**
 * The id of a card that lies face down, and where it was put on the mat by itself, written as its place among the others: which
 * card has which id is a matter of its own (docs/ENGINE_SECRETS.md, "The id of a card").
 */
function noIds(p: Played, v: Viewer, x: { log: string; events: string; view: string }) {
  const t = p.tables[p.tables.length - 1], view = viewFor(t, v), masked = Object.keys(view.cards).filter((c) => t.cards[c] && !sees(t, view, c)), at = new Map<string, string>();
  view.players.forEach((q) => Object.entries(q.zones).forEach(([zone, list]) => (list as string[]).forEach((c, k) => { if (masked.includes(c)) at.set(c, `${q.seat}-${zone}-${k}`); })));
  const swap = (s: string) => s.replace(/"(c\d+)"/g, (m, c) => (at.has(c) ? `"${at.get(c)}"` : m));
  const sorted = (o: unknown): unknown => (Array.isArray(o) ? o.map(sorted) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([k]) => k !== 'pos').map(([k, w]): [string, unknown] => [k, sorted(w)]).sort(([a], [b]) => (a < b ? -1 : 1))) : o);
  return { log: x.log, events: swap(x.events), view: JSON.stringify(sorted(JSON.parse(swap(x.view)))) };
}
/** Whom the game waits for, and what for; the same for a stop at a priority. */
const waitsFor = (p: Played) => {
  const r = p.tables[p.tables.length - 1].rules as { pending?: { seat: number; ask?: { key?: string }; text?: string; kind?: string }; stack?: { priority: number | null } } | undefined;
  return r?.pending ? { asked: r.pending.seat, key: r.pending.ask?.key ?? r.pending.kind, what: `${r.pending.ask?.key ?? r.pending.kind}: ${(r.pending.text ?? '').slice(0, 160)}` } : { asked: null, key: undefined, what: `priority ${r?.stack?.priority ?? 'nobody'}` };
};
/** The step with what is being done played to its end: a question in the middle comes before the table shows what was revealed, discarded or exiled for it. */
export function playedOut(p: Played, b: BehaviourOf, /** Not into a step that leaves the table like this. */ until?: (t: TableState) => boolean): Played {
  const tables = [...p.tables], events = [...p.events];
  for (let k = 0; k < 12; k++) {
    const t = tables[tables.length - 1], s = snapshotOf(t), q = s?.pending ? s.private[String(s.pending.seat)]?.question : undefined;
    if (!q || !s?.pending) break;
    const r = rulesStep(t, { kind: 'answer', seat: s.pending.seat, answer: defaultAnswer(q, rngOf(5)) }, b, rngOf(SEED));
    if (r.error || !r.events.length || until?.(r.events.reduce(apply, t))) break;
    for (const e of r.events) { events.push(e); tables.push(apply(tables[tables.length - 1], e)); }
  }
  return { before: p.before, events, tables };
}
/**
 * What a step kept of the secret and tells only once what is asked now is answered. The step alone can't show it, and the next step can't
 * either: there the secret is changed again, but what was kept of it stays. So both plays go on from one and the same table, each with what
 * the engine itself remembers (`rules`), and are given the same answers. Null: nothing is asked, or both remember the same.
 * (The question's own cards are its player's to see: they are the first play's in both.) `swap`: the ids the second play had exchanged.
 */
export function onward(one: Played, two: Played, b: BehaviourOf, swap?: Map<string, string>): [Played, Played] | null {
  const a = one.tables[one.tables.length - 1], z = two.tables[two.tables.length - 1], s = snapshotOf(a), r = snapshotOf(z);
  if (!s?.pending || !r?.pending || s.pending.seat !== r.pending.seat || s.pending.ask?.key !== r.pending.ask?.key) return null;
  // (Both go on from the first one's cards: the name of the question is made from the cards it speaks of, so neither keeps it.)
  const nameless = <T,>(x: T): T => { const { id: _i, ids: _s, ...rest } = x as { id?: string; ids?: string[] }; void _i; void _s; return rest as T; };
  const words = JSON.stringify({ ...r, pending: nameless(r.pending), private: s.private }), kept = JSON.parse(swap ? words.replace(/"(c\d+)"/g, (m, c) => (swap.has(c) ? `"${swap.get(c)}"` : m)) : words) as typeof s;
  const own = { ...s, pending: nameless(s.pending) };
  if (!apart(JSON.parse(JSON.stringify(own)), kept).length) return null;
  const first = { ...a, rules: own as unknown as TableState['rules'] }, other = { ...a, rules: kept as unknown as TableState['rules'] }, x: Played = { before: first, events: [], tables: [first] }, y: Played = { before: other, events: [], tables: [other] };
  for (let k = 0; k < 12; k++) {
    const t = x.tables[x.tables.length - 1], now = snapshotOf(t), q = now?.pending ? now.private[String(now.pending.seat)]?.question : undefined;
    if (!q || !now?.pending) break;
    const answer: RulesAction = { kind: 'answer', seat: now.pending.seat, answer: defaultAnswer(q, rngOf(5)) };
    const did = [x, y].map((p) => rulesStep(p.tables[p.tables.length - 1], answer, b, rngOf(SEED)));
    if (did.some((d) => d.error || !d.events.length)) break;
    did.forEach((d, i) => { const p = [x, y][i]; for (const e of d.events) { p.events.push(e); p.tables.push(apply(p.tables[p.tables.length - 1], e)); } });
  }
  return x.events.length ? [x, y] : null;
}
const LATER = ' (told once all is answered)';
/**
 * What is left for the owner (docs/ENGINE_SECRETS.md): a card that may begin the game on the battlefield is asked about only when it is
 * held, and a miracle, in neutral words (`deciding`), only when it was drawn. Every other question skipped is a leak, unless its player chose "Skip what I can't do" (rules/engine/asks.ts).
 */
export const KNOWN_SKIPS = /^asked or not: (openingExile|deciding)$/;
function compare(one: Played, two: Played, v: Viewer, sort: string, say: Report, how: string, /** The cards in question, and what plays them: shown to `v` before this is over, they were no secret. */ of?: { ids: Set<string>; b: BehaviourOf; b2?: BehaviourOf }): boolean {
  const x = noIds(one, v, sent(one, v)), y = noIds(two, v, sent(two, v)), who = called(one.before, v), a = waitsFor(one), b = waitsFor(two);
  // (Asked with these cards, not asked with those: the wait tells something, whatever the words are.)
  if (x.log === y.log && x.events === y.events && x.view === y.view) return true;
  if (of && a.asked === b.asked && a.asked !== null && (shownTo(playedOut(one, of.b), v, of.ids) || shownTo(playedOut(two, of.b2 ?? of.b), v, of.ids))) return true;
  const asker = a.asked ?? b.asked;
  if ((a.asked !== b.asked || a.key !== b.key) && asker !== null && skipsAsks(snapshotOf(one.before), asker)) return true;
  if (a.asked !== b.asked && (x.view !== y.view || x.log !== y.log)) { say(`asked or not: ${a.asked !== null ? a.what.split(':')[0] : b.what.split(':')[0]}`, `${who} sees ${a.what} | ${how}: ${b.what}`); return false; }
  // (Both wait for the same player, one in the middle of what the other has already resolved without a question: the same thing.)
  const left = (p: Played) => (p.tables[p.tables.length - 1].rules as { stack?: { items?: unknown[] } } | undefined)?.stack?.items?.length ?? 0;
  if (a.asked !== null && a.asked === b.asked && a.key !== b.key && left(one) !== left(two) && x.log !== y.log) { const [q, o] = left(one) > left(two) ? [a, b] : [b, a]; say(`asked or not: ${q.what.split(':')[0]}`, `${who} sees ${a.what} | ${how}: ${b.what} (${o === a ? 'the first' : 'the second'} went on)`); return false; }
  if (a.asked === null && a.what !== b.what && (x.view !== y.view || x.log !== y.log)) { say(`${sort}: a stop`, `${who} sees ${a.what} (${one.tables[one.tables.length - 1].step}), ${how} ${b.what} (${two.tables[two.tables.length - 1].step})`); return false; }
  if (x.log !== y.log) say(`${sort}: in the log`, `${who} reads "${x.log.slice(0, 300)}", ${how} "${y.log.slice(0, 300)}"`);
  else if (x.events !== y.events) say(`${sort}: in the events`, `${who} is sent ${x.events.slice(0, 300)}, ${how} ${y.events.slice(0, 300)}`);
  else if (x.view !== y.view) say(`${sort}: in the view`, `${who}, ${how}: ${apart(JSON.parse(x.view), JSON.parse(y.view)).slice(0, 8).join(', ')}`);
  else return true;
  return false;
}

/** The cards a question lets its player choose among, or shows them. */
const amongOf = (q: Question): string[] => {
  const x = q as { among?: string[]; cards?: string[]; unsure?: string[]; items?: { id: string }[] };
  return [...(x.among ?? []), ...(x.cards ?? []), ...(x.unsure ?? []), ...(x.items ?? []).map((i) => i.id)];
};
/** Another answer to the same question with the same number of cards in each place; what it changed. */
function* others(q: Question, answer: Answer, swap: (x: string) => boolean): Generator<{ answer: Answer; changed: string[] }> {
  const trade = (x: string, y: string, v: unknown): unknown => (v === x ? y : v === y ? x : Array.isArray(v) ? v.map((w) => trade(x, y, w)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, w]) => [k, trade(x, y, w)])) : v);
  if ((q.kind === 'number' && q.secret) || (q as { secret?: boolean }).secret) {
    if (typeof answer === 'number') for (const n of [answer + 1, answer - 1]) if (n >= ((q as { min?: number }).min ?? 0) && n <= ((q as { max?: number }).max ?? 20)) { yield { answer: n, changed: [] }; return; }
    return;
  }
  const all = amongOf(q), said = JSON.stringify(answer) ?? '', placed = (x: string) => said.includes(`"${x}"`);
  if (!Array.isArray(answer) && !(answer && typeof answer === 'object')) return;
  const lists = Array.isArray(answer) ? { top: answer as string[] } : (answer as { top?: string[]; away?: string[] });
  const first = (lists.top ?? []).find((x) => all.includes(x) && swap(x));
  if (first === undefined) return;
  // (A card that fits, not chosen; for a look, one that goes the other way.)
  const fit = q.kind === 'dig' ? q.fit : q.kind === 'search' ? q.among : all;
  const other = (q.kind === 'dig' || q.kind === 'order_library' ? lists.away ?? [] : all).find((y) => y !== first && swap(y) && fit.includes(y) && (q.kind === 'dig' || q.kind === 'order_library' || !placed(y)));
  if (other !== undefined) yield { answer: trade(first, other, answer) as Answer, changed: [first, other] };
}

/** 400.2, 701.20a, 701.23: what was chosen among cards the others can't see. */
export const choiceSecret: Check = {
  name: 'a private choice stays private', deep: true, whole: true, always: true, rules: '400.2, 701.20a, 701.22a, 701.23e, 701.25a',
  asserts: 'with another card chosen among those a player can\'t see, that player is sent the same, unless the card itself is shown to them',
  run: (s, say) => {
    const a = s.action, q = a?.kind === 'answer' ? s.was?.private[String(a.seat)]?.question : undefined;
    if (!q || a?.kind !== 'answer') return;
    const t = s.before, all = amongOf(q).filter((x) => t.cards[x]), secret = (q as { secret?: boolean }).secret;
    if (!all.length && !secret) return;
    let one: Played | null = null;
    for (const v of viewers(t)) {
      if (v === a.seat) continue;
      // (One that lies face down where they see it: which one is chosen is there to see.)
      const view = viewFor(t, v), hid = new Set(all.filter((x) => !view.cards[x]));
      if (!hid.size && !secret) continue;
      for (const o of others(q, a.answer, (x) => hid.has(x))) {
        one ??= play(t, a, s.behaviourOf);
        // (A number chosen in secret is no secret once everybody has chosen: they are revealed together, and what follows is seen.)
        const still = snapshotOf(one.tables[one.tables.length - 1]);
        if (secret && !(still?.pending && (still.private[String(still.pending.seat)]?.question as { secret?: boolean } | undefined)?.secret)) continue;
        const two = play(t, { ...a, answer: o.answer }, s.behaviourOf), changed = new Set(o.changed);
        if (one.error || two.error || shownTo(one, v, changed) || shownTo(two, v, changed)) continue;
        const said = (x: Played, y: Played, when: string) => compare(x, y, v, `${q.kind} ${(q.ask as { key?: string } | undefined)?.key ?? ''}${when}`.trim(), say, `with ${o.changed.map((x) => nameIn(t, x)).join(' and ') || 'the other number'} the other way`, { ids: changed, b: s.behaviourOf });
        if (!said(one, two, '')) return;
        // (What is told only once the questions after this one are answered: all of them answered alike on both sides.)
        if (waitsFor(one).asked === null || waitsFor(two).asked === null) continue;
        // (Numbers chosen in secret are revealed together once the last one is chosen: until then nobody is told any of them.)
        const until = secret ? (t2: TableState) => { const r = snapshotOf(t2); return !(r?.pending && (r.private[String(r.pending.seat)]?.question as { secret?: boolean } | undefined)?.secret); } : undefined;
        const [x, y] = [playedOut(one, s.behaviourOf, until), playedOut(two, s.behaviourOf, until)];
        if (!shownTo(x, v, changed) && !shownTo(y, v, changed) && !said(x, y, ' (told once all is answered)')) return;
      }
    }
  },
};

/** The hidden cards of `seat` in a zone: those nobody but their owner can see now. */
const hiddenIn = (t: TableState, seat: number, zone: 'hand' | 'library') => {
  const views = viewers(t).filter((v) => zone === 'library' || v !== seat).map((v) => viewFor(t, v));
  return t.players[seat].zones[zone].filter((x) => t.cards[x] && !views.some((v) => v.cards[x]));
};
const withZone = (t: TableState, seat: number, z: Partial<Record<'hand' | 'library', string[]>>): TableState => ({ ...t, players: t.players.map((p) => (p.seat === seat ? { ...p, zones: { ...p.zones, ...z } } : p)) });
const BLANK: Omit<CardDef, 'id'> = { name: 'Decoyname', typeLine: 'Tribal Sorcery — Decoykind', oracleText: '', imageNormal: null, imageSmall: null, faces: null, manaCost: '{9}{P}', manaValue: 13, power: null, toughness: null, colors: ['P'], colorIdentity: ['P'] };

/** 400.2: what lies in a library or a hand changes nothing anybody else is sent, until it is shown. */
export const placeSecret: Check = {
  name: 'what lies hidden changes nothing for the others', deep: true, rules: '400.2, 401.2, 402.3',
  asserts: 'with a player\'s library in another order, made of other cards, or their hand another hand, the step comes out the same for everybody else, unless one of those cards is shown',
  run: (s, say) => {
    const a = s.action, t = plainStops(s.before);
    if (!a || byHand(a) || a.kind === 'start') return;
    // (The cards of the question being answered, and of the answers before it, stay where they are: those are the check above.)
    // (A spell's card waits in the hand while it is on the stack, 601.2a: everybody knows where that one is.)
    const used = JSON.stringify([a, s.was?.pending ?? null, s.was?.pending ? s.was.private : null, s.was?.stack.items ?? []]), one = play(t, a, s.behaviourOf);
    if (one.error) return;
    const id = 'decoy:blank', behaviourOf: BehaviourOf = (d) => (d === id ? null : s.behaviourOf(d)) as ReturnType<BehaviourOf>;
    const knew = new Set((JSON.stringify(t.rules ?? null).match(/"c\d+"/g) ?? []).map((x) => x.slice(1, -1)));
    for (const p of t.players) {
      if (p.lost) continue;
      const lib = hiddenIn(t, p.seat, 'library').filter((x) => !used.includes(`"${x}"`)), hand = hiddenIn(t, p.seat, 'hand').filter((x) => !used.includes(`"${x}"`));
      const tries: [string, TableState, string[], Map<string, string>?][] = [];
      const order = (list: string[], turn: string[]) => { const at = new Set(turn), to = [...turn].reverse(); let k = 0; return list.map((x) => (at.has(x) ? to[k++] : x)); };
      if (lib.length > 1) {
        tries.push(['the library in another order', withZone(t, p.seat, { library: order(p.zones.library, lib) }), lib, new Map([...lib].reverse().map((x, k) => [x, lib[k]]))]);
        // (An answer that is a place in a list: creature types are listed with those of the player's own deck first, so the same place is another word.)
        const byPlace = a.kind === 'answer' && [a.answer, ...((s.was?.pending as { answers?: unknown[] } | null)?.answers ?? [])].some((x) => typeof x === 'number');
        if (!byPlace) tries.push(['a library of other cards', { ...t, defs: { ...t.defs, [id]: { ...BLANK, id } }, cards: { ...t.cards, ...Object.fromEntries(lib.map((x) => [x, { ...t.cards[x], defId: id }])) } }, lib]);
      }
      if (hand.length && lib.length >= hand.length) {
        const from = lib.slice(-hand.length), put = new Map([...hand.map((x, k): [string, string] => [x, from[k]]), ...hand.map((x, k): [string, string] => [from[k], x])]);
        tries.push(['another hand', withZone(t, p.seat, { hand: p.zones.hand.map((x) => put.get(x) ?? x), library: p.zones.library.map((x) => put.get(x) ?? x) }), [...hand, ...from]]);
      }
      // 406.3, 708.4: what lies face down in exile, or is cast face down, is another card.
      const down = t.cards ? Object.values(t.cards).filter((c) => c.owner === p.seat && c.faceDown && !p.zones.battlefield.includes(c.iid) && !used.includes(`"${c.iid}"`) && !p.zones.library.includes(c.iid) && !p.zones.hand.includes(c.iid)).map((c) => c.iid) : [];
      if (down.length) tries.push(['another card face down', { ...t, defs: { ...t.defs, [id]: { ...BLANK, id } }, cards: { ...t.cards, ...Object.fromEntries(down.map((x) => [x, { ...t.cards[x], defId: id }])) } }, down]);
      for (const [what, table, ids, swap] of tries) {
        // (Which question the answers so far were given to is remembered by the cards it spoke of: of the other card it would be another name.)
        const other = unnamed(table);
        let two = play(other, a, behaviourOf);
        const set = new Set(ids);
        if (two.error) continue;
        // (The real card gives its question another shape, "it is a land that can't be played: leave it" for yes and no: the player of the other
        // card is asked in the same words and says the same thing, "no", in the shape of theirs. What the others are sent has to be the same.)
        const still = snapshotOf(two.tables[two.tables.length - 1]), q = still?.pending && still.private[String(still.pending.seat)]?.question;
        if (a.kind === 'answer' && q && still?.pending?.seat === a.seat && still.pending.ask?.key !== undefined && still.pending.ask.key === s.was?.pending?.ask?.key && !answerFits(q, a.answer)) {
          const no: Answer | null = q.kind === 'may' && a.answer === 0 ? false : q.kind === 'choose_option' && q.options.length === 1 && a.answer === false ? 0 : null;
          if (no === null) continue;
          // (From the table on which they are asked it: the one before still holds the real card's question, and would refuse theirs.)
          // (That took them a step more: the count of events is put back, so that it is no difference.)
          const at = two.tables[two.tables.length - 1];
          two = play({ ...at, seq: t.seq }, { ...a, answer: no }, behaviourOf);
          if (two.error) { say('asked, and the plain answer is refused', `${q.text}: ${two.error}`); return; }
        }
        for (const v of viewers(t)) if (v !== p.seat) {
          if (shownTo(one, v, set) || shownTo(two, v, set)) continue;
          if (!compare(one, two, v, what, say, `with ${p.name}'s ${what.replace(/^(the|a|another) /, '')} changed`, { ids: set, b: s.behaviourOf, b2: behaviourOf })) return;
        }
        // (An id the engine knew before the step belongs to the card itself: named in public once, it lies in the library now.)
        const then = onward(one, two, s.behaviourOf, swap && new Map([...swap].filter(([x, y]) => !knew.has(x) && !knew.has(y))));
        if (then) for (const v of viewers(t)) if (v !== p.seat && !shownTo(one, v, set) && !shownTo(then[0], v, set) && !compare(then[0], then[1], v, what + LATER, say, `with ${p.name}'s ${what.replace(/^(the|a|another) /, '')} changed`)) return;
      }
    }
  },
};

/** The table without the names of the questions being answered (`Pending.id`, `ids`): as one saved before there were any, the answers are told by their shape. */
function unnamed(t: TableState): TableState {
  const s = snapshotOf(t);
  if (!s?.pending) return t;
  const { id: _i, ids: _s, ...pending } = s.pending as { id?: string; ids?: string[] };
  void _i; void _s;
  return { ...t, rules: { ...s, pending } as unknown as TableState['rules'] };
}

/** 701.24a, 103.5: chance that nobody sees: a shuffle, a random order on the bottom. */
export const chanceSecret: Check = {
  name: 'chance nobody sees is told to nobody', deep: true, rules: '701.24a, 400.2',
  asserts: 'with other random numbers, a step whose only chance is the order of a library comes out the same for everybody who draws nothing from it',
  run: (s, say) => {
    const a = s.action, t = s.before;
    if (!a || byHand(a) || a.kind === 'start') return;
    const one = play(t, a, s.behaviourOf), two = play(t, a, s.behaviourOf, SEED + 1234);
    if (one.error || two.error) return;
    const lies = (p: Played) => JSON.stringify(p.events.filter((e) => e.type !== 'rules').map((e) => ('order' in e ? { ...e, order: [] } : e.type === 'move' && e.random ? { ...e, iids: [...e.iids].sort() } : e)));
    if (JSON.stringify(one.events) === JSON.stringify(two.events) || lies(one) !== lies(two)) return;
    // (A library played with its top card revealed, 401.5: another shuffle turns another card up, and that is seen.)
    // (What a player draws in the middle of an effect is in the question they are asked before it is in their hand: S-ND2-02.)
    const own = (p: Played, v: Viewer) => { const now = p.tables[p.tables.length - 1], view = viewFor(now, v); return JSON.stringify([v === null ? [] : [...now.players[v].zones.hand, ...((snapshotOf(now)?.private[String(v)]?.question as { drawn?: string[] } | undefined)?.drawn ?? [])], now.players.map((q) => q.zones.library.map((x, k) => (view.cards[x] ? `${k} ${x}` : '')).filter(Boolean))]); };
    for (const v of viewers(t)) if (own(one, v) === own(two, v) && !compare(one, two, v, 'chance', say, 'with other random numbers')) return;
    const then = onward(one, two, s.behaviourOf);
    // (What the shuffle put on top and is turned over for all afterwards, or drawn by its player, is seen by right.)
    const lay = new Set(then ? then[0].before.players.flatMap((p) => p.zones.library) : []);
    if (then) for (const v of viewers(t)) if (own(one, v) === own(two, v) && own(then[0], v) === own(then[1], v) && !shownTo(then[0], v, lay) && !shownTo(then[1], v, lay) && !compare(then[0], then[1], v, 'chance' + LATER, say, 'with other random numbers')) return;
  },
};

/** 708.2, 406.3: a value that belongs to a card is never beside the id of one the viewer can't see. */
const TELLS = ['name', 'typeLine', 'manaCost', 'manaValue', 'colors', 'hasXInCost', 'defId', 'oracleText'] as const;
const blank = (k: string, v: unknown) => v === undefined || v === null || v === '' || v === false || v === 0 || (Array.isArray(v) && !v.length) || (k === 'typeLine' && !/ — /.test(String(v)) && !/Legendary|Instant|Sorcery/.test(String(v))) || (k === 'defId' && v === 'hidden');
export const maskedValues: Check = {
  name: 'nothing is said beside a hidden card', deep: true, always: true, rules: '708.2, 406.3, 400.2',
  asserts: 'in all a player is sent, what describes a card they can\'t see has no name, cost, colour, value or kind of its own',
  run: (s, say) => {
    const t = s.after;
    if (!Object.values(t.cards).some((c) => c.faceDown)) return;
    for (const v of viewers(t)) {
      const told = (table: TableState) => {
        const view = viewFor(table, v), found: { iid: string; what: string }[] = [];
        const walk = (x: unknown) => {
          if (!x || typeof x !== 'object') return;
          const o = x as Record<string, unknown>, iid = o.iid;
          if (typeof iid === 'string' && t.cards[iid]?.faceDown && !sees(t, viewNow, iid)) for (const k of TELLS) if (!blank(k, o[k]) && !/^Face-down (spell|creature|card)\b/.test(String(o[k]))) found.push({ iid, what: `${String(o.kind ?? '')} ${k} ${JSON.stringify(o[k])}` });
          for (const y of Object.values(o)) walk(y);
        };
        const viewNow = viewFor(t, v);
        walk(view.rules); walk(view.cards);
        return found;
      };
      // (Said while everybody saw the card, it was no secret then: only what this step says anew, of a card nobody saw in it.)
      const now = told(t);
      if (!now.length) continue;
      const was = new Set(told(s.before).map((x) => `${x.iid} ${x.what}`)), fresh = now.filter((x) => !was.has(`${x.iid} ${x.what}`));
      if (!fresh.length) continue;
      // (The kind it is to everybody by an effect they all saw, "it becomes a Forest land": worked out from the face-down object, 708.2a, and not what the card says.)
      const chars = snapshotOf(t) ? charsFor({ table: t, overlay: snapshotOf(t)!.overlay }, s.behaviourOf) : null;
      // (Its colours the same way: "Forests are green creatures" makes a face-down Forest green for everybody.)
      const itsOwn = (x: { iid: string; what: string }) => { const colors = chars?.(x.iid)?.colors; if (colors?.length && x.what.endsWith(` colors ${JSON.stringify(colors)}`) && JSON.stringify(colors) !== JSON.stringify(t.defs[t.cards[x.iid].defId]?.colors ?? [])) return false; const now = chars?.(x.iid)?.typeLine, d = t.defs[t.cards[x.iid].defId]; return !(now && now !== d?.typeLine && x.what.endsWith(`typeLine ${JSON.stringify(now)}`)); };
      const step: Played = { before: s.before, events: s.events, tables: [s.before] };
      for (const e of s.events) step.tables.push(apply(step.tables[step.tables.length - 1], e));
      const bad = fresh.filter((x) => itsOwn(x) && !shownTo(step, v, new Set([x.iid])));
      if (bad.length) { say('a value of a hidden card', `${called(t, v)} is sent of ${nameIn(t, bad[0].iid)}: ${bad.slice(0, 5).map((x) => x.what).join(', ')}`); return; }
    }
  },
};
