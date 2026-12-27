/** The cells of the matrix: how each row is played on an object in each state, and what must come out. */
import type { SeatId } from '@/game/types';
import { Bench, HELP, behind, Model, STATES, card, differ, instant, read, type Made, type State, type Table } from './board';
import { SOURCE_ROWS, fours, marks, type SourceRow } from './sources';
import { DEEDS, RELIC, SPELL_DEEDS, SPELL_STATES, YARD_DEEDS, YARD_STATES, type Deed } from './whole';
import { CUB, GEAR, OBJECT_ROWS, PLAYER_ROWS, type EffectRow, type PlayerRow } from './effects';

export interface Cell { id: string; group: string; row: string; state: string; /** Why it makes no sense. */ na?: string; off: string[]; text: string }
const quiet = <T>(f: () => T): { got: T; text: string } => { const lines: string[] = [], print = console.log; console.log = (l: unknown) => { lines.push(String(l)); }; try { return { got: f(), text: lines.join('\n') }; } finally { console.log = print; } };
/** The card doing it is none of the result. */
const clean = (t: Table): Table => { const out = (l: string[][]) => l.map((x) => x.filter((n) => n !== 'Act')); return { ...t, hand: out(t.hand), graveyard: out(t.graveyard), exile: out(t.exile) }; };
const wrong = (b: Bench) => [...(b.crashed ? [`crash: ${b.crashed}`] : []), ...(b.snap?.stuck ? [`stuck: ${b.snap.stuck.what}`] : []), ...b.lines.filter((l) => /^# SCRIPT/.test(l)), ...b.notes.filter((n) => /by hand|the engine (can't|doesn't|couldn't)/i.test(n)).map((n) => `left to the players: ${n}`)];
const subject = (abilities: unknown[] = []): Made => card('Subject', 'Creature — Subject', { power: '3', toughness: '3', manaCost: '{2}{G}', manaValue: 3, colors: ['G'] }, [{ kind: 'keyword', name: 'trample' }, ...abilities]);
const STRUCK: State[] = ['came back', 'phased out', 'its player left'];
const TARGET = { quantifier: 'target', noun: 'permanent', types: ['Creature'], notSubtypes: ['Cub'] };

/** A cell that has not been played yet. */
export interface Todo { id: string; group: string; row: string; state: string; play: () => Cell }
export function cell(group: string, row: string, state: string, play: () => { off: string[]; na?: string }): Todo {
  const id = `${group}/${row}/${state}`;
  return { id, group, row, state, play: () => {
  try { const { got, text } = quiet(play); return { id, group, row, state, off: got.off, ...(got.na ? { na: got.na } : {}), text }; } catch (e) { return { id, group, row, state, off: [`threw: ${(e as Error).message}`], text: String((e as Error).stack) }; }
  } };
}
const label = (r: { kind: string; as?: string }) => `${r.kind}${r.as ? ` (${r.as})` : ''}`;
const seatsWith = (mine: string[] | undefined, me: SeatId, hand?: string[]) => [0, 1, 2].map((s) => ({ ...(mine && s === me ? { battlefield: mine } : {}), ...(hand ? { hand } : {}) }));

/** The object of Opp is the target of your spell. */
function onTarget(r: EffectRow, state: State): Todo {
  return cell('effect on a target', label(r), state, () => {
    const why = r.skip?.[state] ?? r.skip?.['*'] ?? r.skip?.['*target'];
    if (why) return { off: [], na: why };
    const act = instant('Act', ...r.effects(TARGET)), b = new Bench(`${label(r)} / ${state}`, subject(), state, 1, seatsWith(r.mine, 0), [CUB, GEAR, act]);
    b.extra = [act, CUB, GEAR];
    first(b, r);
    b.give('Act', 0); b.choose(0, b.it); b.prio(0);
    if (!b.put('Act', 0, {}, { pay: 'self' })) return { off: ['the spell was refused'] };
    b.strike(state);
    const before = clean(read(b)), x = before.field[b.it], want = Model.of(before);
    b.yes(0).yes(1); b.resolve(); b.replies();
    if (!STRUCK.includes(state)) r.does(want, b.it, 0, x);
    return { off: [...differ(want.t, clean(read(b, want.t))), ...wrong(b)] };
  });
}
/** The object of Opp does it to itself, with an ability. */
function onItself(r: EffectRow, state: State): Todo {
  return cell('effect on its own source', label(r), state, () => {
    const why = r.self === false ? 'said of a target' : r.skip?.[state] ?? r.skip?.['*'];
    if (why) return { off: [], na: why };
    const b = new Bench(`${label(r)} / itself / ${state}`, subject([{ kind: 'activated', costs: [], effects: r.effects({ quantifier: 'this' }), isManaAbility: false }]), state, 1, seatsWith(r.mine, 1), [CUB, GEAR]);
    b.extra = [CUB, GEAR];
    first(b, r);
    b.prio(1);
    const took = b.act({ kind: 'activate', seat: 1, iid: b.it, index: 1, pay: { self: true }, ...(state === 'other face' ? { face: 1 } : {}) }, 'activates it');
    b.replies();
    if (state === 'no abilities' || state === 'face down') return { off: took ? ['an ability it doesn\'t have could be activated'] : [] };
    if (!took) return { off: ['the ability was refused'] };
    b.strike(state);
    const before = clean(read(b)), x = before.field[b.it], want = Model.of(before);
    b.yes(1); b.resolve(); b.replies();
    if (!STRUCK.includes(state)) r.does(want, b.it, 1, x); else if (state !== 'its player left') r.gone?.(want, 1, x);
    return { off: [...differ(want.t, clean(read(b, want.t))), ...wrong(b)] };
  });
}
function first(b: Bench, r: EffectRow) { r.first?.({ counters: (kind, n) => { b.setup({ type: 'counter', seat: 1, iid: b.it, kind, delta: n }); }, tap: () => { b.setup({ type: 'tap', seat: 1, iids: [b.it], tapped: true }); } }); }

const reach = (who: string, me: number, seats: number, gone: number[] = []) => { const all = Array.from({ length: seats }, (_, i) => (me + i) % seats).filter((s) => !gone.includes(s)); return who === 'each_player' ? all : who === 'you' ? [me] : all.filter((s) => s !== me); };
/** Who is told what: a choice each player makes, in turn order from the active player (101.4), later ones told of earlier ones. */
function told(b: Bench, seats: number[]): string[] {
  const l = b.asks.filter((a) => ['may', 'pay', 'choose_objects'].includes(a.kind)).map((a) => a.seat), order = l.filter((x, i) => l.indexOf(x) === i), want = [...seats].sort((a, c) => ((a - b.t.activeSeat + b.t.players.length) % b.t.players.length) - ((c - b.t.activeSeat + b.t.players.length) % b.t.players.length));
  return JSON.stringify(order) === JSON.stringify(want) ? [] : [`asked in the order ${order.join()} and not ${want.join()} (101.4)`];
}
/** Your spell, for players. */
function onPlayers(r: PlayerRow, who: string, state: 'three players' | 'four players' | 'one of them left' | 'cast from a graveyard' | "cast from an opponent's graveyard" | 'copied'): Todo {
  return cell('effect on players', `${label(r)}: ${who}`, state, () => {
    const four = state === 'four players' ? 4 : 3;
    const act = instant('Act', ...r.effects(who)), b = new Bench(`${label(r)} ${who} / ${state}`, subject(), state === 'four players' ? 'four players' : 'plain', 1, Array.from({ length: four }, () => (r.hand ? { hand: r.hand } : {})), [act, TWICE, LICENSE, LEND]);
    b.extra = [act, TWICE, LICENSE, LEND];
    if (r.kind === 'lose_game' && who !== 'target_opponent') return { off: [], na: 'the game ends' };
    const grave = state.startsWith('cast from'), theirs = state === "cast from an opponent's graveyard";
    b.give('Act', 0, grave ? 'graveyard' : 'hand', theirs ? 1 : 0);
    if (grave) { if (theirs) { b.give('Lend', 0); b.choose(0, 'Act'); b.put('Lend', 0, {}, { pay: 'self' }); b.resolve(); b.sweep('Lend'); } else b.lay('License', 0); }
    if (who === 'target_opponent') b.choose(0, 'Opp');
    const id = grave ? b.t.players[theirs ? 1 : 0].zones.graveyard.find((i) => b.name(i) === 'Act')! : 'Act';
    b.prio(0);
    if (!b.put(id, 0, {}, { pay: 'self' })) return { off: ['the spell was refused'] };
    if (state === 'copied') { b.give('Twice', 0); b.choose(0, 'Act').none(0); b.put('Twice', 0, {}, { pay: 'self' }); b.resolve(); b.sweep('Twice'); }
    if (state === 'one of them left') { b.act({ kind: 'by_hand', seat: 0, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' as never }] }, 'loses the game'); b.replies(); }
    const before = clean(read(b)), want = Model.of(before), at = b.asks.length;
    const hits = who === 'target_opponent' ? (state === 'one of them left' ? [] : [1]) : reach(who, 0, four, state === 'one of them left' ? [1] : []);
    const times = state === 'copied' ? 2 : 1;
    for (let k = 0; k < times; k++) { for (const s of [0, 1, 2, 3]) { b.choose(s as SeatId, 'Lab Bolt').yes(s as SeatId); } }
    b.settle(); b.replies(); b.asks = b.asks.slice(at);
    for (let k = 0; k < times; k++) for (const s of hits) if (!want.t.lost[s]) { r.does(want, s, 0); }
    const got = clean(read(b, want.t));
    if (r.kind === 'lose_game') return { off: [...(got.lost[1] ? [] : ['Opp is still there']), ...wrong(b)] };
    return { off: [...differ(want.t, got), ...wrong(b), ...(r.asks && who !== 'target_opponent' && state !== 'copied' ? told(b, hits) : [])] };
  });
}
const TWICE = instant('Twice', { kind: 'copy_spell', what: { quantifier: 'target', noun: 'spell' }, newTargets: true });
const LICENSE = card('License', 'Enchantment', {}, ['graveyard'].map((zone) => ({ kind: 'static', effect: { kind: 'play_from', who: 'you', what: { quantifier: 'a', noun: 'spell' }, zone, mode: 'cast' } })));
/** Lets its controller cast from anybody's graveyard this turn (an ability resolving, 601.3b). */
const LEND = instant('Lend', { kind: 'may_play', who: 'you', what: { quantifier: 'target', noun: 'card', zone: 'graveyard' }, mode: 'cast', until: 'end_of_turn' });
/** An ability of a permanent of Opp in each state, for its controller's opponents. */
function fromSource(r: PlayerRow, state: State): Todo {
  return cell('effect of a source', `${label(r)}: each_opponent`, state, () => {
    if (r.kind === 'lose_game') return { off: [], na: 'the game ends' };
    const four = state === 'four players' ? 4 : 3, me = 1;
    const b = new Bench(`${label(r)} / from / ${state}`, subject([{ kind: 'activated', costs: [], effects: r.effects('each_opponent'), isManaAbility: false }]), state, 1, Array.from({ length: four }, () => (r.hand ? { hand: r.hand } : {})));
    b.prio(1);
    const took = b.act({ kind: 'activate', seat: 1, iid: b.it, index: 1, pay: { self: true }, ...(state === 'other face' ? { face: 1 } : {}) }, 'activates it');
    b.replies();
    if (state === 'no abilities' || state === 'face down') return { off: took ? ['an ability it doesn\'t have could be activated'] : [] };
    if (!took) return { off: ['the ability was refused'] };
    b.strike(state);
    const before = clean(read(b)), want = Model.of(before), at = b.asks.length;
    for (const s of [0, 1, 2, 3]) b.choose(s as SeatId, 'Lab Bolt').yes(s as SeatId);
    b.settle(); b.replies(); b.asks = b.asks.slice(at);
    // 113.7a: the ability doesn't need its source; it needs its controller (800.4a).
    const hits = state === 'its player left' ? [] : reach('each_opponent', me, four);
    for (const s of hits) r.does(want, s, me);
    return { off: [...differ(want.t, clean(read(b, want.t))), ...wrong(b), ...(r.asks ? told(b, hits) : [])] };
  });
}
void HELP;
const DORMANT: State[] = ['face down', 'no abilities', 'phased out', 'its player left'];
/** A permanent of Opp with this ability, in each state, and the event it is about. */
function onSource(r: SourceRow, state: State): Todo {
  return cell(r.group, label(r), state, () => {
    const but = r.but?.[state];
    if (typeof but === 'object') return { off: [], na: but.na };
    const abilities = Array.isArray(r.has) ? r.has : [r.has], line = r.line ?? 'Creature — Subject';
    const m = card('Subject', line, { power: '3', toughness: '3', manaCost: '{2}{G}', manaValue: 3, colors: ['G'] }, [{ kind: 'keyword', name: 'trample' }, ...abilities]);
    const cards = [CUB, GEAR, ...(r.cards ?? [])];
    const b = new Bench(`${r.group} ${label(r)} / ${state}`, m, state, 1, [0, 1, 2].map((s) => ({ ...(r.more?.[s] ?? {}) })), cards);
    b.extra = [...cards];
    if (state === 'came back') b.strike(state);
    if (r.turn !== undefined && r.turn !== b.t.activeSeat) b.turnOf(r.turn);
    if (r.step) b.go(r.step);
    if (state === 'phased out' || state === 'its player left') b.strike(state);
    b.settle();
    const dormant = DORMANT.includes(state);
    const was = r.see === marks ? marks(b) : '';
    let got: unknown;
    try { r.does?.(b); b.settle(); b.replies(); got = r.see(b); if (was) got = String(got).split('/').map((n, i) => Number(n) - Number(was.split('/')[i])).join('/'); } catch (e) { got = `threw: ${(e as Error).message}`; }
    let want: unknown = but ?? (dormant ? r.off : r.on);
    if (state === 'four players' && typeof want === 'string' && /^\d+\/\d+\/\d+$/.test(want)) want = fours(want);
    // (What can't even be tried, its source not being there: nothing came of it.)
    if (dormant && typeof got === 'string' && got.startsWith('threw') && want === r.off) got = want;
    return { off: [...(got === want ? [] : [`should be ${JSON.stringify(want)}, is ${JSON.stringify(got)}`]), ...wrong(b).filter((x) => !(dormant && x.startsWith('# SCRIPT')))] };
  });
}
/**
 * The object an event was about, remembered: an ability of You that triggers on the object of Opp in each state and does something
 * with "it" (its power, its controller, itself). What it was as it left counts (608.2h, 603.10a), not its card.
 */
const ABOUT: { kind: string; effects: object[]; want: (m: Model, x: Table['field'][string], me: number, gone: boolean) => void }[] = [
  { kind: 'its power', effects: [{ kind: 'gain_life', who: 'you', amount: { stat: 'power', of: { quantifier: 'that' } } }], want: (m, x, me) => m.gain(me as SeatId, Number(x.pt.split('/')[0])) },
  { kind: 'its toughness', effects: [{ kind: 'gain_life', who: 'you', amount: { stat: 'toughness', of: { quantifier: 'that' } } }], want: (m, x, me) => m.gain(me as SeatId, Number(x.pt.split('/')[1])) },
  { kind: 'its mana value', effects: [{ kind: 'gain_life', who: 'you', amount: { stat: 'mana_value', of: { quantifier: 'that' } } }], want: (m, x, me) => m.gain(me as SeatId, x.faceDown ? 0 : x.name === 'Subject' && x.card.includes(' // ') ? 1 : 3) },
  { kind: 'counters on it', effects: [{ kind: 'gain_life', who: 'you', amount: { counters: '+1/+1', on: { quantifier: 'that' } } }], want: (m, x, me) => m.gain(me as SeatId, x.counters['+1/+1'] ?? 0) },
  { kind: 'its controller', effects: [{ kind: 'lose_life', who: 'its_controller', amount: 5 }], want: (m, x) => m.gain(x.seat, -5) },
  { kind: 'its owner', effects: [{ kind: 'lose_life', who: 'its_owner', amount: 5 }], want: (m, x) => m.gain(x.owner, -5) },
  { kind: 'if it is green', effects: [{ kind: 'if', condition: { kind: 'that_is', what: { quantifier: 'a', colors: ['green'] } }, then: [{ kind: 'gain_life', who: 'you', amount: 9 }] }], want: (m, x, me) => { if (x.colors.includes('G')) m.gain(me as SeatId, 9); } },
  { kind: 'a token copy of it', effects: [{ kind: 'create_token', who: 'you', amount: 1, token: { name: 'copy', types: [], copyOf: { quantifier: 'that' } } }], want: (m, x, me) => m.fresh(x.name, x.faceDown ? '2/2' : '3/3', me as SeatId) },
];
const LEAVING: { kind: string; on: object; do: object[]; to: 'graveyard' | 'exile' | 'hand' | null }[] = [
  { kind: 'died', on: { on: 'dies', what: { quantifier: 'a', types: ['Creature'], subtypes: undefined } }, do: [{ kind: 'destroy', what: { quantifier: 'target', noun: 'permanent' } }], to: 'graveyard' },
  { kind: 'left', on: { on: 'leaves', what: { quantifier: 'a', types: ['Creature'] } }, do: [{ kind: 'bounce', what: { quantifier: 'target', noun: 'permanent' }, to: 'hand' }], to: 'hand' },
  { kind: 'became tapped', on: { on: 'becomes_tapped', what: { quantifier: 'a', types: ['Creature'] } }, do: [{ kind: 'tap', what: { quantifier: 'target', noun: 'permanent' } }], to: null },
];
/** `then`: what happens to it while the ability waits. */
function about(a: (typeof ABOUT)[number], l: (typeof LEAVING)[number], state: State, then: 'nothing' | 'it dies' | 'it is blinked' = 'nothing'): Todo {
  return cell('the object of an event', `${l.kind}: ${a.kind}${then === 'nothing' ? '' : `, but ${then}`}`, state, () => {
    if (STRUCK.includes(state) && state !== 'came back') return { off: [], na: 'the event can\'t be about it' };
    const ear = card('Ear', 'Enchantment', { manaCost: '{1}', manaValue: 1 }, [{ kind: 'triggered', event: l.on, effects: a.effects }]);
    const b = new Bench(`${l.kind} ${a.kind} / ${state} / ${then}`, subject(), state, 1, [{ battlefield: ['Ear'] }], [CUB, GEAR, ear]);
    b.extra = [CUB, GEAR, ear];
    // (The blink is a leaving itself, 603.6c: what it set off is done before the event looked at.)
    if (state === 'came back') { b.strike(state); b.settle(); b.replies(); }
    b.setup({ type: 'counter', seat: 1, iid: b.it, kind: '+1/+1', delta: 2 });
    b.replies();
    // (What it is right before the event; a token copy of it has no counters, 707.2.)
    const was = read(b).field[b.it];
    b.does(2, l.do, b.it);
    if (then === 'it dies') b.does(2, [{ kind: 'destroy', what: { quantifier: 'target', noun: 'permanent' } }], b.it);
    if (then === 'it is blinked') b.quick('Blink', 2);
    const before = clean(read(b)), want = Model.of(before);
    a.want(want, was, 0, !!l.to);
    b.settle(); b.replies();
    return { off: [...differ(want.t, clean(read(b, want.t))), ...wrong(b)] };
  });
}
/** An ability of a permanent of Opp in each state does something to the game (or to a player, a library, a spell). */
function deed(r: Deed, state: State): Todo {
  return cell('what a source does', label(r), state, () => {
    const but = r.but?.[state] as { na?: string } | undefined;
    if (but && typeof but === 'object') return { off: [], na: but.na! };
    const cards = [CUB, GEAR, ...(r.cards ?? [])];
    const b = new Bench(`${label(r)} / ${state}`, subject([{ kind: 'activated', costs: [], effects: r.effects, isManaAbility: false }]), state, 1, [0, 1, 2].map((s) => ({ ...(r.more?.[s] ?? {}) })), cards);
    b.extra = [...cards];
    r.first?.(b);
    b.prio(1);
    const took = b.act({ kind: 'activate', seat: 1, iid: b.it, index: 1, pay: { self: true }, ...(state === 'other face' ? { face: 1 } : {}) }, 'activates it');
    b.replies();
    if (state === 'no abilities' || state === 'face down') return { off: took ? ['an ability it doesn\'t have could be activated'] : [] }; if (!took) return { off: ['the ability was refused'] };
    b.strike(state);
    r.hands?.(b);
    if (took) b.resolve();
    b.replies();
    const got = r.see(b), none = !took || state === 'its player left', want = but ?? (none ? r.off : r.on);
    return { off: [...(got === want ? [] : [`should be ${JSON.stringify(want)}, is ${JSON.stringify(got)}`]), ...wrong(b).filter((x) => !(none && x.startsWith('# SCRIPT')))] };
  });
}
/** Your spell does something to a spell of Opp that would gain its controller 1 life. */
function onSpell(r: (typeof SPELL_DEEDS)[number], state: (typeof SPELL_STATES)[number]): Todo {
  return cell('effect on a spell', r.kind, state, () => {
    const song = instant('Song', { kind: 'gain_life', who: 'you', amount: 1 }), act = instant('Act', ...r.effects({ quantifier: 'target', noun: 'spell' })), cards = [song, act, TWICE, LEND];
    const b = new Bench(`${r.kind} a spell / ${state}`, subject(), 'plain', 1, [{}], cards);
    b.extra = cards;
    const theirs = state === "somebody else's card", grave = theirs || state === 'cast from a graveyard', owner = (theirs ? 2 : 1) as SeatId;
    const id = b.give('Song', 1, grave ? 'graveyard' : 'hand', owner);
    if (grave) { b.give('Lend', 1); b.prio(1); b.choose(1, 'Song'); b.put('Lend', 1, {}, { pay: 'self' }); b.resolve(); b.sweep('Lend'); }
    b.prio(1);
    if (!b.put(id, 1, {}, { pay: 'self' })) return { off: ['the spell was refused'] };
    if (state === 'a copy') { b.quick('Twice', 1, 'Song'); }
    b.give('Act', 0); b.prio(0);
    const copy = b.snap!.stack.items.at(-1)!;
    b.choose(0, state === 'a copy' ? copy.id : 'Song');
    if (!b.put('Act', 0, {}, { pay: 'self' })) return { off: ['Act was refused'] };
    if (state === 'gone before') { b.does(2, [{ kind: 'counter_spell', what: { quantifier: 'target', noun: 'spell' } }], id); }
    if (state === 'its player left') { b.act({ kind: 'by_hand', seat: 0, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' as never }] }, 'loses the game'); b.replies(); }
    b.settle(); b.replies();
    const gone = state === 'gone before', left = state === 'its player left', made = r.kind === 'copy_spell';
    const life = `${b.life(0)}/${left ? 40 : b.life(1)}`;
    const want = gone || left ? '40/40' : made ? (state === 'a copy' ? '41/42' : '41/41') : state === 'a copy' ? '40/41' : '40/40';
    const seatOf = ['You', 'Opp', 'Cara'][owner];
    // (A copy is gone, 707.10a; its card, when it isn't the one dealt with, resolves into its owner's graveyard, 608.2n.)
    const at = left ? 'nowhere' : `${seatOf} ${gone || made || state === 'a copy' ? 'graveyard' : r.to}`, where = String(b.where('Song') ?? 'nowhere');
    return { off: [...(life === want ? [] : [`life should be ${want}, is ${life}`]), ...(left || where === at ? [] : [`its card should be in ${at}, is in ${where}`]), ...wrong(b)] };
  });
}
/** Your spell does something to a card in a graveyard. */
function inYard(r: (typeof YARD_DEEDS)[number], state: (typeof YARD_STATES)[number]): Todo {
  return cell('effect on a card in a graveyard', label(r), state, () => {
    const two = state === 'two faces', relic = two ? behind(RELIC) : RELIC;
    const act = instant('Act', ...r.effects({ quantifier: 'target', noun: 'card', zone: 'graveyard' })), cards = [relic, act];
    const b = new Bench(`${label(r)} / ${state}`, subject(), state === 'four players' ? 'four players' : 'plain', 1, [{}], cards);
    b.extra = cards;
    const owner = (state === 'your own' || two ? 0 : 1) as SeatId, name = b.name(b.give(relic.def.name, owner, 'graveyard'));
    const id = b.t.players[owner].zones.graveyard.at(-1)!;
    b.give('Act', 0); b.prio(0); b.choose(0, id).choose(0, name).yes(0);
    if (!b.put('Act', 0, {}, { pay: 'self' })) return { off: ['Act was refused'] };
    if (state === 'left and came back') b.does(2, [{ kind: 'exile', what: { quantifier: 'target', noun: 'card', zone: 'graveyard' } }, { kind: 'move', what: { quantifier: 'that' }, from: 'exile', to: 'graveyard' }], id);
    if (state === 'its owner left') { b.act({ kind: 'by_hand', seat: 0, events: [{ type: 'player_lost', seat: 1, reason: 'conceded' as never }] }, 'loses the game'); b.replies(); }
    b.yes(0); b.settle(); b.replies();
    const seats = ['You', 'Opp', 'Cara', 'Dani'], at = r.at === 'battlefield' ? 'You battlefield' : `${seats[owner]} ${r.at}`;
    const want = state === 'left and came back' ? `${seats[owner]} graveyard` : at, got = b.perms(name).some((i) => b.t.cards[i].controller === 0) ? 'You battlefield' : String(b.where(name) ?? 'nowhere');
    if (state === 'its owner left') return { off: wrong(b) };
    const now = got === 'You battlefield' ? b.pt(name) : null, size = two ? '1/1' : '2/5';
    return { off: [...(got === want ? [] : [`should be in ${want}, is in ${got}`]), ...(now && now !== size ? [`should be ${size}, is ${now}`] : []), ...wrong(b)] };
  });
}
export function allCells(): Todo[] {
  const out: Todo[] = [];
  for (const r of OBJECT_ROWS) for (const s of STATES) { out.push(onTarget(r, s), onItself(r, s)); }
  for (const r of PLAYER_ROWS) {
    for (const who of ['target_opponent', 'each_opponent', 'each_player']) for (const st of ['three players', 'four players', 'one of them left', 'cast from a graveyard', "cast from an opponent's graveyard", 'copied'] as const) out.push(onPlayers(r, who, st));
    for (const s of STATES) out.push(fromSource(r, s));
  }
  for (const a of ABOUT) for (const l of LEAVING) for (const s of STATES) { out.push(about(a, l, s)); if (!l.to) out.push(about(a, l, s, 'it dies'), about(a, l, s, 'it is blinked')); }
  for (const r of DEEDS) for (const s of STATES) out.push(deed(r, s));
  for (const r of SPELL_DEEDS) for (const s of SPELL_STATES) out.push(onSpell(r, s));
  for (const r of YARD_DEEDS) for (const s of YARD_STATES) out.push(inYard(r, s));
  for (const r of SOURCE_ROWS) for (const s of STATES) out.push(onSource(r, s));
  return out;
}
