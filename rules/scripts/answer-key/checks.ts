/**
 * The vocabulary of the answer key and its one evaluator (rules/scripts/answer-key/README.md): a check says one thing about a
 * moment or a stretch of a trace, and either holds or says what is there instead.
 */
import type { SeatId, TableState, ZoneId } from '@/game/types';
import { charsAt, nameIn, snap, stackAt, type Line, type Trace } from './trace';

/** A number, or ">=2", "<=3", ">0", "<5", "!=1". */
export type Num = number | string;
/** When: see `momentOf`. */
export type At = string;
type Span = { from?: At; to?: At };

export interface Props {
  /** "3/3" */ pt?: string; power?: Num; toughness?: Num; mv?: Num; damage?: Num;
  /** Only the kinds named are looked at; 0 for none. */ counters?: Record<string, Num>;
  tapped?: boolean; token?: boolean; faceDown?: boolean; commander?: boolean; attacking?: boolean | SeatId; blocking?: boolean;
  /** Which attackers it blocks, all of them, by name ([]: none); or `as`: the very ones a card of that name was blocking at that moment (two attackers of one name). */ blocks?: string[] | { as: string; at: At };
  /** Words of the type line. */ types?: string[]; notTypes?: string[];
  kw?: string[]; notKw?: string[];
  /** Exactly these: "WG", "" for colorless. */ colors?: string;
  controller?: SeatId; owner?: SeatId;
  /** The name it has now (a copy's, the face that is up). */ name?: string;
  /** Attached to a card of this name (null: to nothing). */ on?: string | null;
  /** It is a copy of a card of this name. */ copyOf?: string;
  noAbilities?: boolean; enteredThisTurn?: boolean;
  /** Something chosen for it or remembered by it ("creature_type": "Elf"). */ chosen?: Record<string, string>;
}
export type Check =
  /** How many cards of that name (or /regex/, or "*") are there with those properties. `n` left out: at least one; `all`: every one found (and at least one). */
  | { card: string; of?: SeatId; in?: ZoneId | 'phased' | 'stack'; at?: At; n?: Num; all?: boolean; is?: Props; /** Library: "top" or "bottom". */ where?: 'top' | 'bottom' }
  /** A player's numbers; with `since`, how much they changed from then. */
  | ({ player: SeatId; at?: At; since?: At } & Partial<Record<PlayerNum, Num>> & { lost?: boolean; monarch?: boolean; initiative?: boolean; blessed?: boolean; counters?: Record<string, Num> })
  | ({ asked: SeatId | null; text?: string; kind?: string; offers?: string[]; not?: string[]; options?: string[]; min?: Num; max?: Num; answer?: string; n?: Num } & Span)
  | ({ refused: string; why?: string } & Span) | ({ allowed: string } & Span)
  | ({ line: string; n?: Num; in?: 'log' | 'note' | 'action' | 'question' | 'damage' | 'any' } & Span)
  | { stack: string[]; at?: At; size?: Num; /** Not on it. */ not?: string[] }
  /** How many items matching were ever put on the stack in that stretch. */
  | ({ stacked: string; n?: Num } & Span)
  /** Lines matching come in this order. */
  | ({ order: string[] } & Span)
  | { mana: SeatId; at?: At; total?: Num; is?: Record<string, Num> }
  | { turn?: Num; step?: string; active?: SeatId; priority?: SeatId | null; at?: At }
  | { any: Check[][] };
type PlayerNum = 'life' | 'poison' | 'hand' | 'library' | 'graveyard' | 'exile' | 'lands' | 'creatures' | 'permanents' | 'untappedLands' | 'tappedLands' | 'cmdDamage';

const NUMS: PlayerNum[] = ['life', 'poison', 'hand', 'library', 'graveyard', 'exile', 'lands', 'creatures', 'permanents', 'untappedLands', 'tappedLands', 'cmdDamage'];
const KEYS = ['card', 'player', 'asked', 'refused', 'allowed', 'line', 'stack', 'stacked', 'order', 'mana', 'turn', 'step', 'active', 'priority', 'any'] as const;
const FIELDS: Record<string, string[]> = {
  card: ['card', 'of', 'in', 'at', 'n', 'all', 'is', 'where'],
  player: ['player', 'at', 'since', 'lost', 'monarch', 'initiative', 'blessed', 'counters', ...NUMS],
  asked: ['asked', 'text', 'kind', 'offers', 'not', 'options', 'min', 'max', 'answer', 'n', 'from', 'to'],
  refused: ['refused', 'why', 'from', 'to'], allowed: ['allowed', 'from', 'to'], line: ['line', 'n', 'in', 'from', 'to'], stack: ['stack', 'at', 'size', 'not'],
  stacked: ['stacked', 'n', 'from', 'to'], order: ['order', 'from', 'to'], mana: ['mana', 'at', 'total', 'is'], any: ['any'],
  turn: ['turn', 'step', 'active', 'priority', 'at'],
};
const PROPS = ['pt', 'power', 'toughness', 'mv', 'damage', 'counters', 'tapped', 'token', 'faceDown', 'commander', 'attacking', 'blocking', 'blocks', 'types', 'notTypes', 'kw', 'notKw', 'colors', 'controller', 'owner', 'name', 'on', 'copyOf', 'noAbilities', 'enteredThisTurn', 'chosen'];
const kindOf = (c: object) => { const k = KEYS.find((x) => x in c); return k === 'step' || k === 'active' || k === 'priority' ? 'turn' : k; };

/** What is wrong with the way a check is written (nothing about whether it holds). */
export function malformed(c: Check): string[] {
  const k = kindOf(c);
  if (!k) return [`no such check: ${JSON.stringify(c)}`];
  const out = Object.keys(c).filter((f) => !FIELDS[k].includes(f)).map((f) => `"${f}" is no field of a "${k}" check`);
  if ('card' in c && c.is) out.push(...Object.keys(c.is).filter((p) => !PROPS.includes(p)).map((p) => `"${p}" is no property`));
  if ('card' in c && c.in && !['battlefield', 'graveyard', 'exile', 'hand', 'command', 'library', 'phased', 'stack'].includes(c.in)) out.push(`no zone "${c.in}"`);
  if ('any' in c) { if (!Array.isArray(c.any) || c.any.some((l) => !Array.isArray(l))) out.push('"any" takes a list of lists'); else out.push(...c.any.flat().flatMap(malformed)); }
  for (const f of ['text', 'refused', 'allowed', 'line', 'stacked', 'why', 'answer'] as const) { const v = (c as Record<string, unknown>)[f]; if (typeof v === 'string') try { re(v); } catch { out.push(`bad pattern ${v}`); } }
  if ('player' in c && !NUMS.some((f) => f in c) && !['lost', 'monarch', 'initiative', 'blessed', 'counters'].some((f) => f in c)) out.push('a player check that checks nothing');
  if ('stack' in c && !Array.isArray(c.stack)) out.push('"stack" takes a list');
  return out;
}

const re = (s: string) => new RegExp(s, 'i');
const num = (want: Num, got: number | null | undefined): boolean => {
  if (got === undefined || got === null) return false;
  if (typeof want === 'number') return got === want;
  const m = want.match(/^(>=|<=|!=|>|<|=)?\s*(-?\d+)$/);
  if (!m) throw new Error(`"${want}" is no number`);
  const n = Number(m[2]);
  return m[1] === '>=' ? got >= n : m[1] === '<=' ? got <= n : m[1] === '>' ? got > n : m[1] === '<' ? got < n : m[1] === '!=' ? got !== n : got === n;
};
const sameName = (want: string, name: string) => want === '*' || (/^\/.*\/$/.test(want) ? new RegExp(want.slice(1, -1), 'i').test(name) : name === want || name.split(' // ').includes(want));

/**
 * The line a moment stands for. "end" (left out: the same), "start"; the title of a `show` ("Bolt resolved", the second of that
 * title "Bolt resolved#2"); "@words" the first line that matches, "@words#2" the second; "after:<moment>" the end of the action it
 * is in (its last line before the next one); "before:<moment>" the line before it.
 */
export function momentOf(tr: Trace, at: At | undefined): number {
  const last = tr.lines.length - 1;
  if (at === undefined || at === 'end') return last;
  if (at === 'start') { const k = tr.lines.findIndex((l, i) => i > 1 && /^(> |---)/.test(l.text) && !/^> start/.test(l.text)); return k < 0 ? last : k; }
  if (at.startsWith('after:')) { const k = momentOf(tr, at.slice(6)); const next = tr.lines.findIndex((l, i) => i > k && /^(> |--- |=== )/.test(l.text)); return next < 0 ? last : next; }
  if (at.startsWith('before:')) return Math.max(0, momentOf(tr, at.slice(7)) - 1);
  const m = at.match(/^(.*?)(?:#(\d+|last))?$/s)!, nth = m[2] === 'last' ? -1 : Number(m[2] ?? 1) - 1;
  const hits = tr.lines.flatMap((l, i) => ((at.startsWith('@') ? re(m[1].slice(1)).test(l.text) : l.text.toLowerCase() === `--- ${m[1].toLowerCase()}`) ? [i] : []));
  const k = nth < 0 ? hits[hits.length - 1] : hits[nth];
  if (k === undefined) throw new Error(`no moment "${at}"${hits.length ? ` (only ${hits.length} of them)` : ''}`);
  return k;
}
const lineAt = (tr: Trace, at?: At): Line & { t: TableState; stage: NonNullable<Line['stage']> } => {
  let k = momentOf(tr, at);
  while (k > 0 && !tr.lines[k].t) k--;
  const l = tr.lines[k];
  if (!l.t || !l.stage) throw new Error('nothing had been set up yet');
  return l as never;
};
/**
 * The engine's own state (damage marked, who attacks and blocks, the stack, what effects do) comes once, at the end of an action: at a `damage:`
 * line in the middle of one it is still the state from before that action, and a check of it there would say nothing. The table's own facts are
 * known at every line: zones, life, counters on a card, tapped, owner.
 */
const TABLES = ['tapped', 'token', 'commander', 'faceDown', 'owner', 'controller', 'counters', 'copyOf', 'chosen'];
function known(tr: Trace, at: At | undefined): void {
  const k = momentOf(tr, at);
  if (!LINES.damage.test(tr.lines[k].text)) return;
  const no = () => { throw new Error(`"${at}" is in the middle of an action, where the engine's own state isn't known: have the script stop there`); };
  let i = k - 1;
  for (; i >= 0 && !/^(> |--- |=== )/.test(tr.lines[i].text); i--) if (/^ {2}(damage: |log: |-- )/.test(tr.lines[i].text)) no();
  // (What was on the stack resolved first in this same action, and may have said nothing.)
  if (i >= 0 && tr.lines[i].t && stackAt(tr.lines[i].t!).length) no();
}
/** What the table itself lists is known in the middle of an action too, but a card that was a spell when it began may still be called one: its zone isn't. */
function knownZones(tr: Trace, at: At | undefined): void { if (LINES.damage.test(tr.lines[momentOf(tr, at)].text) && snap(lineAt(tr, at))?.overlay.spells?.length) known(tr, at); }
const span = (tr: Trace, c: Span): [number, number] => [c.from === undefined ? 0 : momentOf(tr, c.from), momentOf(tr, c.to)];

/** 202.3e: on the stack X is the number chosen for it. */
const xOnStack = (l: Line, iid: string, cost: string | null | undefined): number => {
  const x = snap(l)?.stack.items.find((i) => i.kind === 'spell' && !i.copy && i.source.iid === iid)?.cast?.x ?? 0;
  return x * (cost?.match(/\{X\}/g)?.length ?? 0);
};
const blockedBy = (l: Line, iid: string): string[] => [...(snap(l)?.overlay.combat?.blockers?.[iid] ?? [])].sort();

function propsOff(tr: Trace, l: Line & { t: TableState; stage: NonNullable<Line['stage']> }, iid: string, zone: string, p: Props): string[] {
  const c = l.t.cards[iid], ch = zone === 'battlefield' ? charsAt(l.t, l.stage, iid) : null, d = l.t.defs[c.copyOf ?? c.defId], face = d?.faces?.[c.faceIndex ?? 0];
  const o = snap(l)?.overlay, off: string[] = [];
  const typeLine = ch?.typeLine ?? (c.faceDown ? '' : face?.typeLine ?? d?.typeLine ?? ''), colors = ch?.colors ?? d?.colors ?? [];
  const power = ch ? ch.power : Number(face?.power ?? d?.power), toughness = ch ? ch.toughness : Number(face?.toughness ?? d?.toughness);
  const say = (k: string, ok: boolean, got: unknown) => { if (!ok) off.push(`${k} is ${typeof got === 'string' ? got : JSON.stringify(got)}`); };
  for (const [k, w] of Object.entries(p)) {
    switch (k) {
      case 'pt': say(k, `${power}/${toughness}` === w, `${power}/${toughness}`); break;
      case 'power': say(k, num(w as Num, power), power); break;
      case 'toughness': say(k, num(w as Num, toughness), toughness); break;
      case 'mv': { const mv = ch?.manaValue ?? (d && zone === 'stack' ? (d.manaValue ?? 0) + xOnStack(l, iid, face?.manaCost ?? d.manaCost) : d?.manaValue); say(k, num(w as Num, mv), mv); break; }
      case 'damage': { const dmg = o?.damage?.[iid] ?? 0; say(k, num(w as Num, dmg), dmg); break; }
      case 'counters': for (const [kind, n] of Object.entries(w as Record<string, Num>)) say(`${kind} counters`, num(n, c.counters[kind] ?? 0), c.counters[kind] ?? 0); break;
      case 'tapped': case 'token': case 'faceDown': case 'commander': { const got = !!(k === 'token' ? c.isToken : (c as unknown as Record<string, unknown>)[k]); say(k, got === w, got); break; }
      case 'attacking': say(k, typeof w === 'number' ? !!ch?.attacking && ch.attackingSeat === w : !!ch?.attacking === w, ch?.attacking ? `attacking seat ${ch.attackingSeat}` : false); break;
      case 'blocking': say(k, !!ch?.blocking === w, !!ch?.blocking); break;
      case 'blocks': {
        const got = blockedBy(l, iid), names = got.map((x) => nameIn(l.t, x));
        if (Array.isArray(w)) { const left = [...names]; say(k, w.length === names.length && (w as string[]).every((x) => { const i = left.findIndex((n) => sameName(x, n)); if (i >= 0) left.splice(i, 1); return i >= 0; }), names); break; }
        const { as, at } = w as { as: string; at: At }, then = (known(tr, at), lineAt(tr, at)), those = Object.keys(snap(then)?.overlay.combat?.blockers ?? {}).filter((x) => sameName(as, nameIn(then.t, x)));
        if (those.length !== 1) { off.push(`${those.length} blockers called ${as} at "${at}"`); break; }
        const was = blockedBy(then, those[0]);
        say(k, was.length > 0 && was.join() === got.join(), `${names.join(', ') || 'nothing'} (${got.join(', ')}), where ${as} blocked ${was.join(', ') || 'nothing'}`); break;
      }
      case 'types': case 'notTypes': for (const x of w as string[]) { const has = re(`(^|[^\\w'-])${x.replace(/[^\w ]/g, '.')}($|[^\\w-])`).test(typeLine) || (!!ch?.allCreatureTypes && !/^(artifact|enchantment|land|creature|planeswalker|battle|instant|sorcery|legendary|basic|snow|kindred|token|equipment|aura|saga|vehicle)$/i.test(x)); if (has !== (k === 'types')) off.push(`type line is "${typeLine}"${ch?.allCreatureTypes ? ' (every creature type)' : ''}`); } break;
      case 'kw': case 'notKw': for (const x of w as string[]) { const has = (ch?.keywords ?? []).some((y) => y.toLowerCase() === x.toLowerCase() || y.toLowerCase().startsWith(`${x.toLowerCase()} `)); if (has !== (k === 'kw')) off.push(`keywords are ${(ch?.keywords ?? []).join(', ') || 'none'}`); } break;
      case 'colors': { const got = [...colors].sort().join(''); say(k, got === [...(w as string)].sort().join(''), got || 'colorless'); break; }
      case 'controller': say(k, c.controller === w, c.controller); break;
      case 'owner': say(k, c.owner === w, c.owner); break;
      case 'name': { const got = ch?.name ?? face?.name ?? d?.name ?? ''; say(k, sameName(w as string, got), got || '(no name)'); break; }
      case 'on': { const got = c.attachedTo ? nameIn(l.t, c.attachedTo) : null, now = c.attachedTo ? charsAt(l.t, l.stage, c.attachedTo)?.name : null; say(k, w === null ? got === null : got !== null && (sameName(w as string, got) || sameName(w as string, now ?? '')), got); break; }
      case 'copyOf': { const got = c.copyOf ? l.t.defs[c.copyOf]?.name ?? '' : null; say(k, got !== null && sameName(w as string, got), got); break; }
      case 'noAbilities': say(k, !!ch?.noAbilities === w, !!ch?.noAbilities); break;
      case 'enteredThisTurn': say(k, !!ch?.enteredThisTurn === w, !!ch?.enteredThisTurn); break;
      case 'chosen': for (const [x, v] of Object.entries(w as Record<string, string>)) say(`chosen ${x}`, String(c.chosen?.[x] ?? '').toLowerCase() === v.toLowerCase(), c.chosen?.[x] ?? null); break;
      default: throw new Error(`"${k}" is no property`);
    }
  }
  return off;
}

function numbersOf(l: Line & { t: TableState; stage: NonNullable<Line['stage']> }, seat: SeatId): Record<PlayerNum, number> {
  const p = l.t.players[seat], spells = new Set(snap(l)?.overlay.spells ?? []), bf = l.t.players.flatMap((q) => q.zones.battlefield).filter((x) => l.t.cards[x].controller === seat);
  const is = (x: string, w: RegExp) => w.test(charsAt(l.t, l.stage, x)?.typeLine ?? l.t.defs[l.t.cards[x].defId]?.typeLine ?? '');
  const lands = bf.filter((x) => is(x, /\bLand\b/));
  const n = (z: ZoneId) => p.zones[z].filter((x) => !spells.has(x)).length;
  return { life: p.life, poison: p.poison, hand: n('hand'), library: n('library'), graveyard: n('graveyard'), exile: n('exile'), lands: lands.length, creatures: bf.filter((x) => is(x, /\bCreature\b/)).length, permanents: bf.length,
    untappedLands: lands.filter((x) => !l.t.cards[x].tapped).length, tappedLands: lands.filter((x) => l.t.cards[x].tapped).length, cmdDamage: Math.max(0, ...Object.values(p.commanderDamage ?? {})) };
}

const list = (l: string[], max = 6) => (l.length ? `${l.slice(0, max).join(' | ')}${l.length > max ? ` … (${l.length})` : ''}` : 'nothing');
const enough = (want: Num | undefined, got: number) => (want === undefined ? got > 0 : num(want, got));
const LINES = { log: /^ {2}log: /, note: /^ {2}note: /, action: /^> /, damage: /^ {2}damage: /, question: /^ {2}\? |^ {4}\(their phone/, any: /^(?!# |=== |--- )/ };

/** Null when it holds, else what is there instead. */
export function off(tr: Trace, c: Check): string | null {
  switch (kindOf(c)) {
    case 'card': {
      const k = c as Extract<Check, { card: string }>; if (k.in === 'stack' || Object.keys(k.is ?? {}).some((p) => !TABLES.includes(p))) known(tr, k.at);
      if (k.in && k.in !== 'battlefield') knownZones(tr, k.at);
      const l = lineAt(tr, k.at), spells = new Set(snap(l)?.overlay.spells ?? []), z = k.in ?? 'battlefield';
      // (The table keeps a permanent in its owner's list whoever controls it.)
      const theirs = z === 'battlefield' || z === 'phased';
      const all = l.t.players.filter((p) => k.of === undefined || theirs || p.seat === k.of).flatMap((p) => {
        const ids = z === 'stack' ? Object.values(p.zones).flat().filter((x) => spells.has(x)) : ((p.zones as Record<string, string[]>)[z] ?? []).filter((x) => !spells.has(x));
        if (theirs) return k.of === undefined ? ids : ids.filter((x) => l.t.cards[x].controller === k.of);
        return z === 'library' && k.where ? (k.where === 'top' ? ids.slice(0, 1) : ids.slice(-1)) : ids;
      });
      const named = all.filter((x) => sameName(k.card, nameIn(l.t, x)) || (z === 'battlefield' && sameName(k.card, charsAt(l.t, l.stage, x)?.name ?? '')) || (!!l.t.cards[x].copyOf && sameName(k.card, l.t.defs[l.t.cards[x].copyOf!]?.name ?? '')));
      const offs = named.map((x) => (k.is ? propsOff(tr, l, x, z, k.is) : [])), good = offs.filter((o) => !o.length).length;
      if (k.all ? named.length > 0 && good === named.length && (k.n === undefined || num(k.n, good)) : enough(k.n, good)) return null;
      const elsewhere = named.length ? '' : ` (${Object.values(l.t.cards).filter((x) => sameName(k.card, nameIn(l.t, x.iid))).map((x) => { const p = l.t.players.find((q) => Object.values(q.zones).some((ids) => ids.includes(x.iid))); return `${Object.entries(p?.zones ?? {}).find(([, ids]) => ids.includes(x.iid))?.[0] ?? 'nowhere'}, owner ${p?.seat ?? '?'}, controller ${x.controller}`; }).slice(0, 5).join(', ') || 'no such card in the game'})`;
      return `${good} of ${named.length} ${k.card} in ${z}${k.of === undefined ? '' : ` of seat ${k.of}`} fit${elsewhere}${offs.some((o) => o.length) ? `: ${list([...new Set(offs.filter((o) => o.length).map((o) => o.join(', ')))])}` : ''}`;
    }
    case 'player': {
      if (['creatures', 'lands', 'untappedLands', 'tappedLands', 'blessed'].some((f) => f in c)) { known(tr, (c as { at?: At }).at); known(tr, (c as { since?: At }).since); }
      if (['hand', 'library', 'graveyard', 'exile'].some((f) => f in c)) { knownZones(tr, (c as { at?: At }).at); knownZones(tr, (c as { since?: At }).since); }
      const k = c as Extract<Check, { player: SeatId }>, l = lineAt(tr, k.at), got = numbersOf(l, k.player), was = k.since === undefined ? null : numbersOf(lineAt(tr, k.since), k.player), p = l.t.players[k.player], out: string[] = [];
      for (const f of NUMS) if (k[f] !== undefined) { const v = got[f] - (was?.[f] ?? 0); if (!num(k[f]!, v)) out.push(`${f} ${was ? 'changed by' : 'is'} ${v}`); }
      if (k.lost !== undefined && !!p.lost !== k.lost) out.push(p.lost ? `lost (${JSON.stringify(p.lost)})` : 'has not lost');
      if (k.monarch !== undefined && (l.t.monarch === k.player) !== k.monarch) out.push(`the monarch is ${l.t.monarch ?? 'nobody'}`);
      if (k.initiative !== undefined && (l.t.initiative === k.player) !== k.initiative) out.push(`the initiative is with ${l.t.initiative ?? 'nobody'}`);
      const blessed = !!snap(l)?.overlay.cityBlessing?.[String(k.player)];
      if (k.blessed !== undefined && blessed !== k.blessed) out.push(`the city's blessing: ${blessed}`);
      for (const [kind, n] of Object.entries(k.counters ?? {})) if (!num(n, p.counters?.[kind] ?? 0)) out.push(`${kind} counters ${p.counters?.[kind] ?? 0}`);
      return out.length ? `seat ${k.player}: ${out.join(', ')}` : null;
    }
    case 'asked': {
      const k = c as Extract<Check, { asked: SeatId | null }>, [a, b] = span(tr, k);
      const within = tr.asked.filter((x) => x.line >= a && x.line <= b && (k.asked === null || x.seat === k.asked));
      const whyNot = within.map((x) => {
        const q = x.q as unknown as Record<string, unknown>, why: string[] = [];
        if (k.text && !re(k.text).test(x.q.text)) return 'other';
        if (k.kind && x.q.kind !== k.kind) why.push(`it is a ${x.q.kind}`);
        const raw = (q.among ?? q.cards ?? []) as string[], names = raw.map((i) => (/^p\d$/.test(i) ? x.t.players[Number(i[1])].name : x.t.cards[i] ? nameIn(x.t, i) : snap(x)?.stack.items.find((s) => s.id === i)?.source.name ?? x.q.calls?.[i] ?? i));
        if (Array.isArray(q.items)) names.push(...(q.items as { label: string }[]).map((i) => i.label)); if (Array.isArray(q.parts)) names.push(...(q.parts as { label: string }[]).map((i) => i.label));
        const opts = (q.options as string[] | undefined) ?? [], off_ = (q.unavailable as Record<number, unknown> | undefined) ?? {}, open = opts.filter((_, i) => !off_[i]);
        const now = raw.map((i) => (x.t.cards[i] ? charsAt(x.t, x.stage, i)?.name ?? '' : ''));
        const used = new Set<number>(); for (const w of k.offers ?? []) { const i = names.findIndex((n, j) => !used.has(j) && (sameName(w, n) || (names.length === now.length && !!now[j] && sameName(w, now[j])))); if (i < 0) why.push(`${w} is not offered${used.size ? ' (again)' : ''}`); else used.add(i); }
        for (const w of k.not ?? []) if (names.some((n) => sameName(w, n)) || now.some((n) => n && sameName(w, n)) || open.some((o) => re(w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).test(o))) why.push(`${w} is offered`);
        for (const w of k.options ?? []) if (!open.some((o) => re(w).test(o))) why.push(`no option like "${w}" among ${list(open)}`);
        if (k.min !== undefined && !num(k.min, q.min as number)) why.push(`min ${String(q.min)}`);
        if (k.max !== undefined && !num(k.max, (q.max ?? q.total) as number)) why.push(`max ${String(q.max ?? q.total)}`);
        if (k.answer && !re(k.answer).test(x.answer ?? '')) why.push(`answered ${x.answer}`);
        if (why.length) why.push(`(offered: ${list(names.length ? names : open, 9)})`);
        return why.join(', ');
      });
      if (enough(k.n, whyNot.filter((w) => !w).length)) return null;
      const near = [...new Set(whyNot.filter((w) => w && w !== 'other'))];
      return `asked ${whyNot.filter((w) => !w).length} times${near.length ? `; close: ${list(near, 3)}` : `; seat ${k.asked} was asked: ${list(within.map((x) => `${x.q.kind} "${x.q.text.slice(0, 110)}"`), 5)}`}`;
    }
    case 'refused': case 'allowed': {
      const k = c as { refused?: string; allowed?: string; why?: string } & Span, [a, b] = span(tr, k), hits = tr.actions.filter((x) => x.line >= a && x.line <= b && re((k.refused ?? k.allowed)!).test(x.words));
      if (!hits.length) return `no such play: "${k.refused ?? k.allowed}"`;
      if (k.allowed !== undefined) return hits.some((x) => x.refused === undefined) ? null : `refused: ${hits[0].refused}`;
      const no = hits.filter((x) => x.refused !== undefined);
      return no.some((x) => !k.why || re(k.why).test(x.refused!)) ? null : no.length ? `refused because: ${no[0].refused}` : 'the play was accepted';
    }
    case 'line': {
      const k = c as Extract<Check, { line: string }>, [a, b] = span(tr, k), where = LINES[k.in ?? 'any'];
      const hits = tr.lines.slice(a, b + 1).filter((l) => where.test(l.text) && re(k.line).test(l.text)).map((l) => l.text.trim());
      // ("No such damage" can't be said of a step whose damage isn't known.)
      if (k.in === 'damage' && k.n !== undefined && tr.lines.slice(a, b + 1).some((l) => /^ {2}damage: not known/.test(l.text))) return 'the damage of a step in there is not known: have the script stop before the next combat';
      return enough(k.n, hits.length) ? null : `${hits.length} such lines${hits.length ? `: ${list(hits.map((h) => h.slice(0, 160)), 4)}` : ''}`;
    }
    case 'stack': {
      known(tr, (c as { at?: At }).at);
      const k = c as Extract<Check, { stack: string[] }>, got = stackAt(lineAt(tr, k.at).t);
      let i = 0; for (const g of got) if (i < k.stack.length && re(k.stack[i]).test(g)) i++;
      const bad = i < k.stack.length || (k.size !== undefined && !num(k.size, got.length)) || (k.not ?? []).some((n) => got.some((g) => re(n).test(g)));
      return bad ? `the stack, bottom to top: ${list(got, 9)}` : null;
    }
    case 'stacked': {
      const k = c as Extract<Check, { stacked: string }>, [a, b] = span(tr, k), hits = tr.stacked.filter((x) => x.line >= a && x.line <= b && re(k.stacked).test(x.words));
      return enough(k.n, hits.length) ? null : `${hits.length} of them; put on the stack: ${list(tr.stacked.filter((x) => x.line >= a && x.line <= b).map((x) => x.words.slice(0, 110)), 9)}`;
    }
    case 'order': {
      const k = c as Extract<Check, { order: string[] }>, [a, b] = span(tr, k); let at = a;
      for (const w of k.order) { const i = tr.lines.findIndex((l, j) => j >= at && j <= b && LINES.any.test(l.text) && !LINES.damage.test(l.text) && re(w).test(l.text)); if (i < 0) return `no line like "${w}" after the ones before it`; at = i + 1; }
      return null;
    }
    case 'mana': {
      known(tr, (c as { at?: At }).at);
      const k = c as Extract<Check, { mana: SeatId }>, s = snap(lineAt(tr, k.at)), pool: Record<string, number> = {};
      for (const [m, n] of Object.entries((s?.pool?.[String(k.mana)] ?? {}) as Record<string, number>)) pool[m] = (pool[m] ?? 0) + n;
      for (const x of (s?.tied?.[String(k.mana)] ?? []) as unknown as { mana: Record<string, number> }[]) for (const [m, n] of Object.entries(x.mana ?? {})) if (typeof n === 'number') pool[m] = (pool[m] ?? 0) + n;
      const total = Object.values(pool).reduce((x, y) => x + y, 0);
      return (k.total === undefined || num(k.total, total)) && Object.entries(k.is ?? {}).every(([m, n]) => num(n, pool[m] ?? 0)) ? null : `floating: ${JSON.stringify(pool)}`;
    }
    case 'turn': {
      if ('priority' in c) known(tr, (c as { at?: At }).at);
      const k = c as Extract<Check, { turn?: Num }>, l = lineAt(tr, k.at), pr = snap(l)?.stack.priority ?? null;
      const ok = (k.turn === undefined || num(k.turn, l.t.turn)) && (k.step === undefined || l.t.step === k.step) && (k.active === undefined || l.t.activeSeat === k.active) && (k.priority === undefined || pr === k.priority);
      return ok ? null : `turn ${l.t.turn}, ${l.t.step}, active ${l.t.activeSeat}, priority ${pr}`;
    }
    case 'any': {
      const all = (c as Extract<Check, { any: Check[][] }>).any.map((l) => l.map((x) => fails(tr, x)).filter(Boolean));
      return all.some((l) => !l.length) ? null : `none of the ${all.length}: ${all.map((l) => l.join('; ')).join(' / ')}`;
    }
    default: return `no such check: ${JSON.stringify(c)}`;
  }
}
/** As `off`; a moment that isn't there is a failure too. */
export function fails(tr: Trace, c: Check): string | null { try { return off(tr, c); } catch (e) { return `(${(e as Error).message})`; } }
