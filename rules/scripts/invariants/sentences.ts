/** What a player is told is the whole of it: what an answer decides, how long a thing lasts, which object it is, and every change once. */
import { describe } from '@/game/describe';
import { faceDownName, publicName } from '@/game/faceDown';
import type { TableEvent, TableState } from '@/game/types';
import type { Effect, ObjectSpec } from '@/rules/behaviour/types';
import type { RulesSnapshot } from '@/rules/engine/live';
import { lastsNamed } from '@/rules/stack/durations';
import { follows, givesOf } from '@/rules/stack/follows';
import type { Question } from '@/rules/stack/resolve';
import { shownFaceDown } from '../stability/leaks';
import { byHand, nameIn, type Check, type Report, type Step } from './types';

const CHOSEN = new Set(['a', 'another', 'chosen', 'any_number', 'one_or_more']);
/** The instruction that asks a question about objects or a value, when only one of the ability's can. */
function asker(effects: readonly Effect[], q: Question): number {
  const can = effects.flatMap((e, k) => {
    const what = 'what' in e && typeof e.what === 'object' ? (e.what as ObjectSpec) : undefined;
    if (q.kind === 'choose_objects') return what && CHOSEN.has(String(what.quantifier)) ? [k] : e.kind === 'discard' ? [k] : [];
    if (q.kind === 'choose_option' || q.kind === 'number') return e.kind === 'choose' ? [k] : [];
    return [];
  });
  return can.length === 1 ? can[0] : -1;
}

export const saysWhatFollows: Check = {
  name: 'the question says what follows',
  asserts: 'a question of a resolving spell or ability whose answer later instructions speak of ("it", "that many", "the chosen type", "if you do") says what they do',
  rules: '608.2c-d',
  run: (s, say) => {
    const p = s.now?.pending;
    if (!s.now || p?.kind !== 'resolve' || (s.was?.pending?.kind === 'resolve' && s.was.pending.text === p.text)) return;
    const item = s.now.stack.items.find((i) => i.id === p.itemId), q = s.now.private[String(p.seat)]?.question;
    if (!item || !q || !['choose_objects', 'choose_option', 'number'].includes(q.kind)) return;
    const at = asker(item.effects, q);
    if (at < 0) return;
    // (The "you may" around a card's own choice, an option "do it / don't": the text of the option says it.)
    const after = follows([{ effects: item.effects, at }], givesOf(item.effects[at], q)).filter((e) => e.kind !== 'shuffle' && e.kind !== 'unparsed');
    if (after.length && !/Then|If you d|matters for|to /.test(q.text)) say(`${q.kind} (${item.effects[at].kind})`, `"${q.text}" doesn't say what follows: ${after.map((e) => e.kind).join(', ')}`);
  },
};

/** What lasts and who is told of it: every entry with the object or the player it is about. */
interface Lasts { key: string; about: string[]; time: string }
function lasting(s: Step, r: RulesSnapshot, t: TableState): Lasts[] {
  const o = r.overlay, who = (seat: number | undefined) => (seat === undefined ? '' : t.players[seat]?.name ?? 'the goldfish');
  // (A token that came and went in the same step has its name nowhere: its source says it.)
  const it = (iid: string | null | undefined) => (iid ? [s.after, s.before].flatMap((x) => (x.cards[iid] ? [publicName(x, iid), x.defs[x.cards[iid].defId]?.name ?? ''] : [])) : []);
  const src = (x: { source?: string | null }) => (x.source ? (t.cards[x.source] ? it(x.source) : [x.source]) : []);
  return [
    ...(o.effects ?? []).map((e): Lasts => ({ key: `e${e.seq}`, about: [...it(e.iid), ...src(e)], time: lastsNamed(e.until, who(e.by), '') })),
    ...(o.playerEffects ?? []).map((e): Lasts => ({ key: `p${e.seq}`, about: [who(e.seat), ...src(e as { source?: string | null })], time: '' })),
    ...(o.delayed ?? []).map((d): Lasts => ({ key: `d${d.id}`, about: [d.sourceName, ...d.objects.flatMap(it)], time: '' })),
    ...(o.extraTurns ?? []).map((_, k): Lasts => ({ key: `turn${k}`, about: ['extra turn'], time: '' })),
    ...Array.from({ length: o.extraCombats ?? 0 }, (_, k): Lasts => ({ key: `combat${k}`, about: ['additional combat', 'additional main'], time: '' })),
  ];
}

export const lastingIsSaid: Check = {
  name: 'what lasts is said',
  asserts: 'whatever a resolution leaves behind (an effect for a time, a rule about a player, a delayed trigger, an extra turn or combat) has a line with the object, the player or the source it is about, and "your next turn" is said as somebody\'s',
  rules: '611.2a, 603.7a',
  run: (s, say) => {
    if (!s.was || !s.now || byHand(s.action)) return;
    const recent = s.now.recent ?? [];
    // (A part the engine can't do is quoted as the card has it.)
    for (const n of recent) if (!/ do it by hand$/.test(n) && /\buntil (?:the end of )?your\b/.test(n.replace(/“[^”]*”|"[^"]*"/g, ''))) say('"your" to the whole table', `"${n}"`);
    // (Only as many lines are kept as the phone shows.)
    if (recent.length >= 12) return;
    const before = new Set(lasting(s, s.was, s.before).map((x) => x.key));
    const lines = [...recent, ...s.events.map((e, k) => (e.type === 'rules' ? '' : describe(s.tables[k], e)))];
    for (const x of lasting(s, s.now, s.after)) {
      if (before.has(x.key)) continue;
      const about = x.about.filter(Boolean);
      const said = lines.filter((l) => about.some((a) => l.includes(a)));
      if (about.length && !said.length) say(`${/^[a-z]+/.exec(x.key)![0]}: no line`, `nothing says what lasts about ${about.join(' / ')}`);
      else if (/ next /.test(x.time) && !said.some((l) => l.includes(x.time.trim()))) say('for how long', `"${said.join(' / ')}" doesn't say${x.time}`);
    }
  },
};

export const faceDownNamed: Check = {
  name: 'a face-down object is named by what it is',
  asserts: 'in a question the parts to choose among that are face-down permanents carry the name the table gives them, each its own, and no line for everyone has the name of the card under one',
  rules: '708.2, 708.5',
  // (Every step: it remembers which cards everybody has seen the face of.)
  run: (s, say, m) => {
    const seen = (m.faces ??= new Set());
    for (const x of s.tables) for (const p of x.players) for (const z of ['battlefield', 'graveyard', 'exile', 'command'] as const) for (const iid of p.zones[z]) if (!x.cards[iid]?.faceDown) seen.add(iid);
    // (In a hand or library it is a secret again, 400.2.)
    for (const p of s.after.players) for (const z of ['hand', 'library'] as const) for (const iid of p.zones[z]) seen.delete(iid);
    for (const x of shownFaceDown(s.before, s.after)) seen.add(x);
    const t = s.after, down = t.players.flatMap((p) => p.zones.battlefield).filter((x) => t.cards[x]?.faceDown);
    if (!down.length || !s.now) return;
    const q = s.now.pending ? s.now.private[String(s.now.pending.seat)]?.question : undefined;
    const parts = q?.kind === 'divide' ? [...q.parts, ...(q.all ?? []).flatMap((x) => [...x.parts, { id: x.iid, label: x.name }])] : [];
    for (const p of parts) if (down.includes(p.id) && !p.label.includes(faceDownName(t, p.id) ?? '')) say('a part of a question', `"${p.label}" is ${faceDownName(t, p.id)}`);
    const open = new Set(Object.values(t.cards).filter((c) => !c.faceDown).map((c) => t.defs[c.copyOf ?? c.defId]?.name));
    const shared = [s.now.pending?.text ?? '', ...(s.now.recent ?? [])];
    for (const x of down) {
      const name = t.defs[t.cards[x].defId]?.name;
      // (Turned down in this step: it was read before.)
      if (!name || open.has(name) || (s.before.cards[x] && !s.before.cards[x].faceDown)) continue;
      // (As the source of an ability it was face up, whatever became of it since: only for a card everybody saw the face of. Shown to everyone on purpose: 701.40g, 701.20a, and the commander that left and is asked about before the table shows it, 708.9.)
      const asSource = (l: string) => (seen.has(x) ? [`${name}:`, `: ${name} —`, `${name} (ability)`, `${name} (trigger)`].reduce((w, y) => w.split(y).join(''), l.replace(/: ([^:]*?) \([^()]*\) —/g, (m, n: string) => (n === name ? ': —' : m))) : l);
      const told = shared.find((l) => asSource(l).includes(name) && !/\((?:701\.40g|903\.9a)\)/.test(l) && !(seen.has(x) && / \(revealed, 701\.20a\)$/.test(l)));
      if (told) say('the card under it named', `"${told}" names ${name}, which is ${faceDownName(t, x)}`);
    }
  },
};

/** Lines that show or say something without a change to the table. */
const SHOWS = new Set<TableEvent['type']>(['rules', 'reveal', 'hand_shown', 'top_revealed', 'look_top', 'dice', 'search', 'search_library', 'shuffle', 'choose', 'goad', 'commander_damage', 'hand_note', 'starting_player', 'token_art', 'step', 'begin_turn', 'next_turn', 'untap_all', 'keep', 'mulligan', 'become_copy']);
const same = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);
const sameTable = (a: TableState, b: TableState) => a.monarch === b.monarch && a.initiative === b.initiative && a.players.length === b.players.length
  && a.players.every((p, k) => same(p, b.players[k])) && Object.keys(a.cards).length === Object.keys(b.cards).length && Object.keys(a.cards).every((x) => same(a.cards[x], b.cards[x]));

function unchanged(t: TableState, e: TableEvent, next: TableState, say: Report): void {
  if (SHOWS.has(e.type)) return;
  const line = describe(t, e);
  // (A scry that keeps the cards says so; a spell's card may wait in the zone it goes to, 405.1.)
  if (!line || (e.type === 'move' && (e.kept || e.resolved)) || !sameTable(t, next)) return;
  // (Looked at and put back in the order they had: said, though nothing is new.)
  if (e.type === 'move' && (/stays? in exile$/.test(line) || (e.to === 'library' && e.iids.length > 1))) return;
  say(`${e.type} that changed nothing`, `"${line}"${'iid' in e ? ` (${nameIn(t, e.iid)})` : ''}`);
}

export const lineForChange: Check = {
  name: 'a line only for a change',
  asserts: 'an event with a line in the log changed the table, unless it only shows something',
  rules: '(the table log is read as what happened)',
  run: (s, say) => {
    if (byHand(s.action)) return;
    s.events.forEach((e, k) => unchanged(s.tables[k], e, s.tables[k + 1], say));
  },
};
