/**
 * The same step on a table that differs only in what the rules say doesn't count (docs/ENGINE_INVARIANTS.md): what comes
 * out has to be the same. Nobody has to know what a card does for that. What a permanent is, is one thing (707.2, 708.2,
 * 712.8, 709.5): the card under a copy, the face that isn't up, the half that isn't open and the name of a face-down
 * card may be anything at all, and who owns a permanent is not who controls it (109.5).
 */
import { playedOut } from './secret';
import { apply } from '@/game/core';
import { describe } from '@/game/describe';
import { rngOf } from '@/rules/ai/types';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { halvesOf, layoutOf, isModalDfc } from '@/rules/engine/halves';
import { rulesStep } from '@/rules/engine/live';
import type { BehaviourOf } from '@/rules/engine/run';
import type { CardDef, CardInstance, TableEvent, TableState } from '@/game/types';
import { logTextFor } from '@/game/logText';
import { redact, viewFor } from '@/game/view';
import { diff, diffPaths } from '@/components/table/soloLogFormat';
import { LeakCheck } from '../stability/leaks';
import { byHand, nameIn, type Check, type Step } from './types';

const DECOY = 'Decoyname', MARK = 'decoy:';
type Alter = (c: CardInstance, t: TableState, behaviourOf: BehaviourOf) => { def?: CardDef; behaviour?: CardBehaviour | null; card?: Partial<CardInstance> } | null;

/** One step played, and what came of it. */
interface Played { events: TableEvent[]; after: TableState; error?: string }
const SEED = 77;
export function play(t: TableState, s: Step, behaviourOf: BehaviourOf): Played {
  const r = rulesStep(t, s.action!, behaviourOf, rngOf(SEED));
  return { events: r.events, after: r.events.reduce(apply, t), error: r.error };
}

const same = (a: CardInstance | undefined, b: CardInstance | undefined) => !!a && !!b && a.copyOf === b.copyOf && a.faceDown === b.faceDown && a.faceIndex === b.faceIndex && a.controller === b.controller && a.defId === b.defId && JSON.stringify(a.chosen ?? null) === JSON.stringify(b.chosen ?? null);

/** `t` with each of these permanents' part that doesn't count made something else. */
function altered(t: TableState, ids: string[], alter: Alter, behaviourOf: BehaviourOf): { table: TableState; behaviourOf: BehaviourOf } {
  const defs = { ...t.defs }, cards = { ...t.cards }, own = new Map<string, CardBehaviour | null>();
  for (const iid of ids) {
    const c = t.cards[iid], a = alter(c, t, behaviourOf);
    if (!a) continue;
    if (a.def) {
      const id = `${MARK}${iid}:${c.copyOf && !a.card?.copyOf ? c.defId : c.copyOf ?? c.defId}`;
      defs[id] = { ...a.def, id };
      own.set(id, a.behaviour === undefined ? behaviourOf(c.defId) ?? null : a.behaviour);
      cards[iid] = { ...c, defId: id, ...a.card };
    } else cards[iid] = { ...c, ...a.card };
  }
  return { table: { ...t, defs, cards }, behaviourOf: (id) => (id && own.has(id) ? own.get(id)! : behaviourOf(id)) };
}

/** What everybody reads and what comes next, with the decoys' ids taken back. */
/** The text of some JSON without the remembered events of these kinds. */
function without(x: string, kinds: string[]): string {
  for (const k of kinds) for (let at = x.indexOf(`{"kind":"${k}"`); at >= 0; at = x.indexOf(`{"kind":"${k}"`, at)) {
    let depth = 0, end = at, inText = false;
    do { const c = x[end++]; if (c === '"' && x[end - 2] !== '\\') inText = !inText; else if (!inText) depth += c === '{' ? 1 : c === '}' ? -1 : 0; } while (depth && end < x.length);
    x = x.slice(0, x[at - 1] === ',' ? at - 1 : at) + x.slice(x[at - 1] === ',' || x[end] !== ',' ? end : end + 1);
  }
  return x;
}
/** (A trigger waiting for the targets of its spell keeps its card's whole record beside it, the other face too: what it does is said in the trigger itself.) */
/** (Nor the last number handed out, kept by the overlay beside its memory: one more note written down is one more number, and nothing reads it but the next note.) */
function noRecord(this: unknown, k: string, v: unknown) {
  // (Nor which question is which: made from the cards it speaks of, and only the engine reads it.)
  if ((k === 'id' || k === 'ids') && this && typeof this === 'object' && 'answers' in this) return undefined;
  if (k === 'seq' && this && typeof this === 'object' && 'memory' in this) return undefined;
  return k === 'behaviour' && v && typeof v === 'object' && 'faces' in v ? undefined : v;
}
function essence(t: TableState, p: Played, hideFrom?: Set<number>): { log: string; words: string; next: string } {
  // (The engine numbers what it does: which number doesn't matter, which came first does.)
  const plain = (all: string) => {
    // (That something was targeted, or whose mana was spent, is written down only where a card on the table could hear of it: left out before the numbers are ranked, its own number with it.)
    const x = without(all, ['targeted', 'mana_spent']);
    const seqs = [...new Set([...x.matchAll(/"seq":(\d+)/g)].map((m) => Number(m[1])))].sort((a, b) => a - b), rank = new Map(seqs.map((n, i) => [n, i]));
    return x.replace(/decoy:[^:"]+:/g, '').replace(/"seq":(\d+)/g, (_, n: string) => `"seq":${rank.get(Number(n))}`);
  };
  let u = t;
  const words: string[] = [];
  for (const e of p.events) { if (e.type !== 'rules') words.push(describe(u, e)); u = apply(u, e); }
  // (What each other player is sent of it: who controls or owns the card may look at it, 708.5.)
  if (hideFrom) return { log: '', words: words.join('\n'), next: plain(t.players.map((_, k) => (hideFrom.has(k) ? '' : JSON.stringify(viewFor(p.after, k).rules ?? null, noRecord))).join('\n')) };
  return { log: plain(JSON.stringify(p.events.filter((e) => e.type !== 'rules'))), words: words.join('\n'), next: plain(JSON.stringify([p.error ?? null, p.events.filter((e) => e.type === 'rules')], noRecord)) };
}

/** Where two texts part, with a little before and after. */
export function parting(a: string, b: string): string {
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const from = Math.max(0, i - 70);
  return `"…${a.slice(from, i + 70)}…" against "…${b.slice(from, i + 70)}…"`;
}

function twin(name: string, asserts: string, rules: string, sort: string, whose: (c: CardInstance, t: TableState) => boolean, alter: Alter, clean: (x: string, s: Step, ids: string[]) => string = (x) => x, seen = false): Check {
  return {
    name, asserts, rules, deep: true,
    run: (s, say) => {
      if (!s.was || !s.action || byHand(s.action) || s.action.kind === 'start') return;
      const t = s.before;
      const on = t.players.flatMap((p) => p.zones.battlefield).filter((x) => t.cards[x] && whose(t.cards[x], t) && alter(t.cards[x], t, s.behaviourOf));
      if (!on.length) return;
      const plain = play(t, s, s.behaviourOf), field = new Set(plain.after.players.flatMap((p) => p.zones.battlefield));
      // (What leaves, turns or changes in the step shows its other side by right.)
      const acting = 'iid' in s.action ? s.action.iid : s.was.pending?.kind === 'replay' && 'iid' in s.was.pending.action ? s.was.pending.action.iid : null;
      const ids = on.filter((x) => field.has(x) && x !== acting && same(t.cards[x], plain.after.cards[x]) && !plain.events.some((e) => (e.type === 'become_copy' || e.type === 'token_create') && JSON.stringify(e).includes(t.cards[x].defId)));
      if (!ids.length) return;
      const know = seen ? new Set(ids.flatMap((x) => [t.cards[x].owner, t.cards[x].controller])) : undefined;
      const want = essence(t, plain, know);
      const tryOut = (some: string[]): string | null => {
        const a = altered(t, some, alter, s.behaviourOf);
        const other = play(a.table, s, a.behaviourOf);
        // (It leaves there, where on this table a question about how it comes back is asked first: its own card counts by right.)
        if (other.events.some((e) => e.type === 'move' && e.to !== 'battlefield' && e.iids.some((x) => some.includes(x)))) return null;
        const got = essence(a.table, other, know);
        for (const k of ['log', 'words', 'next'] as const) { const x = clean(want[k], s, some), y = clean(got[k], s, some); if (x !== y) return `${k}: ${parting(x, y)}`; }
        return null;
      };
      if (tryOut(ids) === null) return;
      for (const x of ids) { const d = tryOut([x]); if (d !== null) { say(sort, `${nameIn(t, x)}; ${d}`); return; } }
      say(sort, `${ids.map((x) => nameIn(t, x)).join(' + ')} together; ${tryOut(ids)}`);
    },
  };
}

const NOTHING: Omit<CardDef, 'id'> = { name: DECOY, typeLine: 'Tribal Sorcery — Decoykind', oracleText: '', imageNormal: null, imageSmall: null, faces: null, manaCost: '{9}{P}', manaValue: 13, power: '13', toughness: '13', colors: ['P'], colorIdentity: ['P'] };
const EMPTY = (b: CardBehaviour | undefined): CardBehaviour | null => (b ? { ...b, name: DECOY, faces: [{ name: DECOY, abilities: [] }] } : null);

/** 707.2: a copy is what it copies; the card it is printed on counts again only where it leaves (400.7) or the copy ends. */
export const underCopy = twin('a copy is what it copies', 'with the card under a copy made another card, every step comes out the same', '707.2, 707.2b', 'the card under a copy counts',
  (c) => !!c.copyOf && c.copyOf !== c.defId && !c.commander,
  (c, _t, b) => ({ def: { ...NOTHING, id: '' }, behaviour: EMPTY(b(c.defId) ?? undefined) }),
  // (The table says what is under a copy on purpose, "Student (a copy of Morpher)": the player finds the card by it.)
  (x, s, ids) => ids.reduce((y, id) => y.split(`${s.before.defs[s.before.cards[id].defId].name} (a copy of`).join(`${DECOY} (a copy of`), x));

/** 712.8: only the face that is up counts (a transformed one keeps its front's mana value, 202.3b). */
export const otherFace = twin('only the face that is up counts', 'with the other face of a double-faced permanent made another one, every step comes out the same', '712.8a-e, 202.3b', 'the face that is down counts',
  (c, t) => !c.faceDown && !c.copyOf && !c.commander && t.defs[c.defId]?.faces?.length === 2,
  (c, t, b) => {
    const d = t.defs[c.defId], down = c.faceIndex ? 0 : 1, own = b(c.defId);
    const face = { ...d.faces![down], name: DECOY, typeLine: 'Tribal Sorcery — Decoykind', oracleText: /\btransform|\bconvert/i.test(d.faces![down].oracleText ?? '') ? 'transform' : '' } as NonNullable<CardDef['faces']>[number];
    // With the back up the printed front line is what is down; its mana cost stays (202.3b), unless the card is a modal one.
    const lines = (d.typeLine ?? '').split(' // '), typeLine = lines.length === 2 ? lines.map((l, i) => (i === down ? 'Tribal Sorcery — Decoykind' : l)).join(' // ') : down === 0 ? 'Tribal Sorcery — Decoykind' : d.typeLine;
    const front = down === 1 ? { typeLine } : { typeLine, power: '13', toughness: '13', ...(isModalDfc(d) ? { manaCost: '{9}{P}', manaValue: 13 } : {}) };
    return { def: { ...d, ...front, faces: d.faces!.map((f, i) => (i === down ? face : f)) }, behaviour: own ? { ...own, faces: own.faces.map((f, i) => (i === down ? { name: DECOY, abilities: [] } : f)) } : undefined };
  },
  // (A question may name the other face on purpose: "cast … from exile", "transform it into …".)
  (x, s, ids) => ids.reduce((y, id) => { const c = s.before.cards[id]; return y.split(DECOY).join(s.before.defs[c.defId].faces![c.faceIndex ? 0 : 1].name); }, x));

/** 715.4, 709.5: an adventurer card is its permanent half; a locked door is not there. */
export const otherHalf = twin('only the half that is there counts', 'with an adventurer permanent\'s spell half, or the locked door of a Room, made another one, every step comes out the same', '715.4, 709.5', 'the half that isn\'t there counts',
  (c, t) => !c.faceDown && !c.copyOf && !c.commander && ['adventure', 'room'].includes(layoutOf(t.defs[c.defId]) ?? ''),
  (c, t, b) => {
    const d = t.defs[c.defId], h = halvesOf(d)!, room = layoutOf(d) === 'room', shut = [0, 1].filter((i) => (room ? c.chosen?.[`door${i}`] !== '1' : i === 1));
    if (!shut.length) return null;
    const own = b(c.defId), join = (f: (x: typeof h[number], i: number) => string) => h.map(f).join(' // ');
    const def: CardDef = {
      ...d, name: join((x, i) => (shut.includes(i) ? `${DECOY}${c.iid}-${i}` : x.name)), manaCost: join((x, i) => (shut.includes(i) ? '{9}{P}' : x.manaCost ?? '')),
      typeLine: join((x, i) => (shut.includes(i) && !room ? x.typeLine.replace(/ — .*/, ' — Adventure') : x.typeLine)),
    };
    return { def, behaviour: own ? { ...own, faces: room ? own.faces.map((f) => ({ ...f, abilities: f.abilities.map((a) => ('door' in a && a.door !== undefined && shut.includes(a.door as number) ? ({ kind: 'keyword', name: 'decoy', door: a.door } as unknown as typeof a) : a)) })) : own.faces.map((f, i) => (i === 1 ? { name: DECOY, abilities: [] } : f)) } : undefined };
  },
  // (The table writes the whole name of the card: that much is allowed to change.)
  (x, s, ids) => ids.reduce((y, id) => { const h = halvesOf(s.before.defs[s.before.cards[id].defId])!; return y.split(`${DECOY}${id}-0`).join(h[0].name).split(`${DECOY}${id}-1`).join(h[1].name); }, x));

/** 708.2: a face-down permanent has no name and no colours, whatever is printed under it. */
export const underFaceDown = twin('a face-down card tells nothing', 'with the name, colours, size and subtypes under a face-down permanent made others, every step comes out the same', '708.2, 708.5', 'what is under a face-down card counts',
  (c, t) => c.faceDown && !c.copyOf && !c.commander && !!t.defs[c.defId],
  (c, t) => { const d = t.defs[c.defId]; return { def: { ...d, name: DECOY, colors: ['P'], colorIdentity: ['P'], typeLine: (d.typeLine ?? '').replace(/ — .*/, ' — Decoykind').replace('Legendary ', ''), power: d.power ? '13' : d.power, toughness: d.toughness ? '13' : d.toughness } }; },
  // (What an effect reveals to everyone is named as it is.)
  (x) => x.replace(/(face-down permanent: it is|face-down card is revealed:) .*?( \(revealed|\. An)/g, '$1 …$2'), true);

/** 109.5: "you" is who controls a permanent; whose card it is counts only where the rules say owner. */
export const controllerCounts = twin('who controls it counts', 'with a borrowed permanent made its controller\'s own card, every step comes out the same', '109.5, 108.4', 'who owns a permanent counts',
  (c) => c.owner !== c.controller && !c.commander,
  // (An ability on the table that asks who owns a permanent, "creatures you control but don't own": then it counts by right.)
  (c, t, behaviourOf) => (t.players.some((p) => p.zones.battlefield.some((x) => t.cards[x] && /"owner":/.test(JSON.stringify(behaviourOf(t.cards[x].copyOf ?? t.cards[x].defId) ?? null)))) ? null : { card: { owner: c.controller } }),
  (x) => x.replace(/"owner":\d/g, '"owner":-'));

export const TWINS = [underCopy, otherFace, otherHalf, underFaceDown, controllerCounts];

/** 400.2, 701.20: what the stability gate looks for in its games (rules/scripts/stability/leaks.ts), here in every game and scene. */
export const secrets: Check = {
  name: 'hidden stays hidden', asserts: 'no player is sent a card, an id or a name they may not know: their view is the same whatever the hidden cards are', rules: '400.2, 701.20a, 708.5', deep: true, whole: true,
  run: (s, say, m) => {
    const leaks = m.leaks as LeakCheck | undefined ?? new LeakCheck(s.before).withApply(apply);
    m.leaks = leaks;
    if (s.action && !byHand(s.action)) for (const w of leaks.step(s.before, s.events, s.after)) {
      // (A made-up scene names its cards' definitions after them: "Lure" in a question is the word.)
      if (/the definition of/.test(w) && Object.keys(s.after.defs).some((d) => d.length < 20 && !d.startsWith('token'))) continue;
      // (701.40g: a manifested instant or sorcery card that would turn face up is revealed: that line is the reveal.)
      if (/the face-down card is revealed: .*\(701\.40g\)/.test(w)) continue;
      say('a secret told', w);
    }
  },
  // A name read is given twelve steps to be shown (a spell being cast is named before it is on the stack): what is asked is answered to its
  // end, and what isn't shown then was a secret. Until 28 December 2026 whatever a scene told in its last twelve steps went unread.
  end: (s, say, m) => {
    const leaks = m.leaks as LeakCheck | undefined;
    if (!leaks) return;
    const on = playedOut({ before: s.after, events: [], tables: [s.after] }, s.behaviourOf);
    const last = on.tables[on.tables.length - 1];
    if (on.events.length) for (const w of leaks.step(s.after, on.events, last)) say('a secret told', w);
    for (const w of leaks.end(last)) say('a secret told', w);
  },
};
TWINS.push(secrets);

/** 401.4: how cards were arranged on their way into a library is told to nobody: with the other order chosen, everybody else is sent the same, to the letter. */
export const orderSecret: Check = {
  name: 'the order of a library stays secret', rules: '401.4, 400.2', deep: true, whole: true, always: true,
  asserts: 'cards arranged for the top or the bottom of a library the other way round leave the log, the events and the view of every other player exactly as they were',
  run: (s, say) => {
    const a = s.action, q = a?.kind === 'answer' ? s.was?.private[String(a.seat)]?.question : undefined;
    // (Who attacks and who blocks is said out loud, in whatever order, 508.1, 509.1.)
    if (!q || a?.kind !== 'answer' || s.was?.pending?.kind === 'combat' || !['order_items', 'order_library', 'dig', 'choose_objects'].includes(q.kind)) return;
    const turned = Array.isArray(a.answer) ? [...a.answer].reverse() : a.answer && typeof a.answer === 'object' ? Object.fromEntries(Object.entries(a.answer).map(([k, v]) => [k, Array.isArray(v) ? [...v].reverse() : v])) : null;
    if (!turned || JSON.stringify(turned) === JSON.stringify(a.answer)) return;
    const one = play(s.before, s, s.behaviourOf), two = play(s.before, { ...s, action: { ...a, answer: turned as typeof a.answer } }, s.behaviourOf);
    if (one.error || two.error) return;
    // As the step leaves it, and with all that is still asked answered: a question in the middle (a commander's, another player's) comes before the
    // cards move, and what the order told was then told one answer later, which this check once never looked at (28 December 2026, R9-167).
    const ends = [one, two].map((r) => (r.after?.rules?.pending ? playedOut({ before: s.before, events: r.events, tables: [s.before, r.after] }, s.behaviourOf).events : r.events));
    for (const [x1, x2] of ends[0] === one.events ? [[one.events, two.events]] : [[one.events, two.events], ends]) {
      // An order is told only when two of the cards arranged together lie in one library as cards: beside one card, a token that ceases to
      // exist there (111.7) has no place to give away (R8b-181).
      const lists = (Array.isArray(a.answer) ? [a.answer] : Object.values(a.answer as object).filter(Array.isArray)) as string[][];
      const went = new Set(ends[0].flatMap((e) => (e.type === 'move' && e.to === 'library' ? e.iids : [])).filter((x) => s.before.cards[x] && !s.before.cards[x].isToken));
      if (!lists.some((l) => { const of = l.filter((x) => went.has(x)).map((x) => s.before.cards[x].owner); return new Set(of).size < of.length; })) return;
      // (Something turned over from a library in the same step is public: when the order chosen decides what that is, the two plays differ rightly.)
      const shown = (l: TableEvent[]) => JSON.stringify(l.filter((e) => ['reveal', 'mill', 'top_revealed'].includes(e.type) || (e.type === 'move' && e.to !== 'library' && e.iids.some((x) => s.before.players.some((p) => p.zones.library.includes(x))))));
      if (shown(x1) !== shown(x2)) return;
      // (Every other seat, and whoever only watches.)
      for (const p of [...s.before.players, { seat: null, name: 'A spectator' }]) if (p.seat !== a.seat) {
        const [x, y] = [x1, x2].map((l) => sentTo(s.before, l, p.seat));
        if (x.log !== y.log) { say('in the log', `${p.name} reads "${x.log}", with the other order "${y.log}"`); return; }
        if (x.events !== y.events) { say('in the events', `${p.name} is sent ${x.events.slice(0, 200)}`); return; }
        if (x.view !== y.view) { say('in the view', `${p.name}: ${diffPaths(diff(JSON.parse(x.view), JSON.parse(y.view))!).slice(0, 6).join(', ')}`); return; }
      }
    }
  },
};
function sentTo(t: TableState, events: TableEvent[], seat: number | null): { log: string; events: string; view: string } {
  const log: string[] = [], sent: TableEvent[] = [];
  for (const e of events) { const n = apply(t, e); if (e.type !== 'rules') { log.push(logTextFor(t, n, e, seat)); sent.push(redact(e, seat, t)); } t = n; }
  return { log: log.join(' / '), events: JSON.stringify(sent), view: JSON.stringify(viewFor(t, seat)) };
}
TWINS.push(orderSecret);
