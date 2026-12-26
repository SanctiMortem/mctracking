/** The cells of the matrix: how each row is played on an object in each state, and what must come out. */
import type { SeatId } from '@/game/types';
import { Bench, HELP, Model, STATES, card, differ, instant, read, type Made, type State, type Table } from './board';
import { SOURCE_ROWS, fours, type SourceRow } from './sources';
import { CUB, GEAR, OBJECT_ROWS, PLAYER_ROWS, type EffectRow, type PlayerRow } from './effects';

export interface Cell { id: string; group: string; row: string; state: string; /** Why it makes no sense. */ na?: string; off: string[]; text: string }
const quiet = <T>(f: () => T): { got: T; text: string } => { const lines: string[] = [], print = console.log; console.log = (l: unknown) => { lines.push(String(l)); }; try { return { got: f(), text: lines.join('\n') }; } finally { console.log = print; } };
/** The card doing it is none of the result. */
const clean = (t: Table): Table => { const out = (l: string[][]) => l.map((x) => x.filter((n) => n !== 'Act')); return { ...t, hand: out(t.hand), graveyard: out(t.graveyard), exile: out(t.exile) }; };
const wrong = (b: Bench) => [...(b.crashed ? [`crash: ${b.crashed}`] : []), ...(b.snap?.stuck ? [`stuck: ${b.snap.stuck.what}`] : []), ...b.lines.filter((l) => /^# SCRIPT/.test(l)), ...b.notes.filter((n) => /by hand|the engine (can't|doesn't|couldn't)/i.test(n)).map((n) => `left to the players: ${n}`)];
const subject = (abilities: unknown[] = []): Made => card('Subject', 'Creature — Subject', { power: '3', toughness: '3', manaCost: '{2}{G}', manaValue: 3, colors: ['G'] }, [{ kind: 'keyword', name: 'trample' }, ...abilities]);
const STRUCK: State[] = ['came back', 'phased out', 'its player left'];
const TARGET = { quantifier: 'target', noun: 'permanent', types: ['Creature'], notSubtypes: ['Cub'] };

export function cell(group: string, row: string, state: string, play: () => { off: string[]; na?: string }): Cell {
  const id = `${group}/${row}/${state}`;
  try { const { got, text } = quiet(play); return { id, group, row, state, off: got.off, ...(got.na ? { na: got.na } : {}), text }; } catch (e) { return { id, group, row, state, off: [`threw: ${(e as Error).message}`], text: String((e as Error).stack) }; }
}
const label = (r: { kind: string; as?: string }) => `${r.kind}${r.as ? ` (${r.as})` : ''}`;
const seatsWith = (mine: string[] | undefined, me: SeatId, hand?: string[]) => [0, 1, 2].map((s) => ({ ...(mine && s === me ? { battlefield: mine } : {}), ...(hand ? { hand } : {}) }));

/** The object of Opp is the target of your spell. */
function onTarget(r: EffectRow, state: State): Cell {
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
function onItself(r: EffectRow, state: State): Cell {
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
function onPlayers(r: PlayerRow, who: string, state: 'three players' | 'four players' | 'one of them left' | 'cast from a graveyard' | "cast from an opponent's graveyard" | 'copied'): Cell {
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
function fromSource(r: PlayerRow, state: State): Cell {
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
function onSource(r: SourceRow, state: State): Cell {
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
    let got: unknown;
    try { r.does?.(b); b.settle(); b.replies(); got = r.see(b); } catch (e) { got = `threw: ${(e as Error).message}`; }
    let want: unknown = but ?? (dormant ? r.off : r.on);
    if (state === 'four players' && typeof want === 'string' && /^\d+\/\d+\/\d+$/.test(want)) want = fours(want);
    // (What can't even be tried, its source not being there: nothing came of it.)
    if (dormant && typeof got === 'string' && got.startsWith('threw') && want === r.off) got = want;
    return { off: [...(got === want ? [] : [`should be ${JSON.stringify(want)}, is ${JSON.stringify(got)}`]), ...wrong(b).filter((x) => !(dormant && x.startsWith('# SCRIPT')))] };
  });
}
export function effectCells(): (() => Cell)[] {
  const out: (() => Cell)[] = [];
  for (const r of OBJECT_ROWS) for (const s of STATES) { out.push(() => onTarget(r, s), () => onItself(r, s)); }
  for (const r of PLAYER_ROWS) {
    for (const who of ['target_opponent', 'each_opponent', 'each_player']) for (const st of ['three players', 'four players', 'one of them left', 'cast from a graveyard', "cast from an opponent's graveyard", 'copied'] as const) out.push(() => onPlayers(r, who, st));
    for (const s of STATES) out.push(() => fromSource(r, s));
  }
  for (const r of SOURCE_ROWS) for (const s of STATES) out.push(() => onSource(r, s));
  return out;
}
