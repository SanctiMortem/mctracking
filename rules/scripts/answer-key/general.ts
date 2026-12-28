/**
 * What must hold of every item whatever it is about, with no judge and nobody's reading of a card: four facts an item, counted apart from
 * the expected ones (docs/ENGINE_ANSWER_KEY.md). The checks of docs/ENGINE_INVARIANTS.md that read a step as it was made, run over every step
 * of the item, and three of this file's own: who is asked, whether a note says what the table shows, and where a jump to a step ends.
 */
import { STEPS, type SeatId, type TableEvent, type TableState } from '@/game/types';
import { charsFor } from '../../engine/characteristics';
import { snapshotOf } from '../../engine/live';
import type { Question } from '../../stack/resolve';
import { apply } from '@/game/core';
import { logTruth, noGhosts, nothingSilent, stepOf } from '../invariants/log';
import { priority, rememberActor } from '../invariants/priority';
import { byHand, freshMemory, type Check, type Memory } from '../invariants/types';
import { readable } from '../invariants/words';
import type { Stage } from '../audit/stage';
import type { PlayedStep, Trace } from './trace';

export const GENERAL = {
  asked: 'every question goes to a player of the game who may answer it, is about a choice and not a fact, offers what can be chosen, and priority goes to the right player',
  log: 'no log line tells of something that did not change, or another number than the table shows, and no line, note, question or option has a hole in it',
  notes: 'no note says something of the table that the table does not show when the play is over',
  jump: 'a jump to a step never runs into a later turn than asked for, passes the step only when it has happened (or nobody attacks), never a main phase nobody asked to skip, and ends where somebody is needed',
} as const;
export type General = keyof typeof GENERAL;
/** Of docs/ENGINE_INVARIANTS.md, by module, so that an older engine can be held to them too (their index wants all of the app). */
const WATCHED: [Check, General][] = [[priority, 'asked'], [logTruth, 'log'], [noGhosts, 'log'], [nothingSilent, 'log'], [readable, 'log']];

const STEP_INDEX = Object.fromEntries(STEPS.map((s, i) => [s, i]));
const COMBAT_STEPS = ['declare_attackers', 'declare_blockers', 'combat_damage'];
/** 500.2, 500.4: what is wrong with where "go to the declare blockers step" ended; the table moves on from a step where nobody has a stop, never past the turn. */
export function jumpWrong(s: PlayedStep): string[] {
  const a = s.action, from = s.before.step, now = s.after.step, sn = snapshotOf(s.after);
  if (a.kind !== 'advance' || !a.until || a.until === 'next_turn' || from === undefined || now === undefined || !s.events.length) return [];
  const until = a.until, out: string[] = [], ahead = STEP_INDEX[until] > STEP_INDEX[from], turns = s.after.turn - s.before.turn;
  if (turns > (ahead ? 0 : 1)) return [`asked for ${until} from ${from}, and turn ${s.after.turn} is on`];
  const past = STEP_INDEX[now] > STEP_INDEX[until] && (ahead || turns === 1);
  if (past && !s.events.some((e) => e.type === 'step' && e.step === until) && !(COMBAT_STEPS.includes(until) && !s.events.some((e) => e.type === 'step' && e.step === 'combat_damage'))) out.push(`${until} was passed over: it is ${now}`);
  // (505.1: the active player acts in the main phase after combat, so it never moves on past that by itself.)
  if (past && turns === 0 && STEP_INDEX[until] < STEP_INDEX.main2 && STEP_INDEX[now] > STEP_INDEX.main2) out.push(`asked for ${until}, and the second main phase is over too: it is ${now}`);
  if (sn && !sn.pending && sn.stack.priority === null && now !== until && !s.after.players.some((p) => p.lost)) out.push(`it ended at ${now}, where nobody is needed`);
  return out;
}

/** What is wrong with a question, whoever it is about. */
export function askedWrong(t: TableState, seat: SeatId, q: Question): string[] {
  const out: string[] = [], who = t.players[seat];
  if (!who) return [`seat ${seat} is asked, and there is none`];
  // (What is so is the engine's to know: only mana paid outside the app can't be, and that is asked as a number.)
  if (q.ask?.key === 'isItTrue' || q.ask?.key === 'whatX') out.push('a player is asked for a fact of the game');
  if (who.lost) out.push(`${who.name} is asked, who has left the game (104.3, 800.4a)`);
  if (q.seat !== seat) out.push(`the question of ${t.players[q.seat]?.name} waits on ${who.name}`);
  const named = /^([^:]{1,30}): /.exec(q.text)?.[1], other = named !== undefined && named !== who.name ? t.players.find((p) => p.name === named) : undefined;
  if (other) out.push(`it is put to ${named} by name and waits on ${who.name}`);
  if ('among' in q) {
    if (new Set(q.among).size !== q.among.length) out.push('the same thing is offered twice');
    if (q.min !== undefined && q.min > q.among.length) out.push(`at least ${q.min} of ${q.among.length} must be chosen`);
    for (const x of q.among) { const p = /^p(\d)$/.exec(x); if (p && t.players[Number(p[1])]?.lost) out.push(`${t.players[Number(p[1])].name} is offered, who has left the game (800.4a)`); }
  }
  if (q.kind === 'choose_modes' && !q.repeat && q.min > q.options.length - Object.keys(q.unavailable ?? {}).length) out.push(`at least ${q.min} modes of ${q.options.length} must be chosen`);
  if ('min' in q && 'max' in q && q.min !== undefined && q.max !== undefined && q.min > q.max) out.push(`at least ${q.min}, at most ${q.max}`);
  return out;
}

const KEYWORDS = ['hexproof', 'indestructible', 'trample', 'flying', 'haste', 'menace', 'deathtouch', 'lifelink', 'reach', 'vigilance', 'infect', 'first strike', 'double strike', 'shroud', 'wither', 'defender', 'fear', 'intimidate'];
/** What a note claims that the table at the end of the play doesn't bear out. Null: a note this file can't read. */
export function noteWrong(s: PlayedStep, note: string): string[] | null {
  const t = s.after, sn = snapshotOf(t), was = snapshotOf(s.before);
  if (!sn) return null;
  const nameOf = (x: string) => { const c = t.cards[x], d = t.defs[c?.copyOf ?? c?.defId ?? '']; return c?.faceDown ? '' : d?.faces?.[c?.faceIndex ?? 0]?.name ?? d?.name ?? ''; };
  const is = (x: string, name: string) => !!name && (nameOf(x) === name || t.defs[t.cards[x]?.defId ?? '']?.name === name || (t.defs[t.cards[x]?.copyOf ?? t.cards[x]?.defId ?? '']?.name ?? '').split(' // ').includes(name));
  const field = t.players.flatMap((p) => p.zones.battlefield), there = (n: string) => field.filter((x) => is(x, n)), chars = charsFor({ table: t, overlay: sn.overlay }, s.stage.behaviourOf);
  const seatOf = (n: string) => t.players.findIndex((p) => p.name === n), had = (f: (e: TableEvent) => boolean) => s.events.some(f), out: string[] = [];
  const over = had((e) => e.type === 'begin_turn' || (e.type === 'step' && e.step === 'cleanup'));
  let m: RegExpExecArray | null, read = false;
  // (What lasts "until end of turn" is gone where the play ran on past the turn.)
  if (!over) for (const part of note.replace(/^[^:]+: /, '').split('; ')) {
    if (!/every creature type/.test(part) && (m = /^(.+?) (?:gains?|has) ([a-z ,]+)( until end of turn| for as long as .*)?$/.exec(part))) {
      const kws = m[2].split(/, | and /).filter((k) => KEYWORDS.includes(k)), on = there(m[1]);
      if (!kws.length || !on.length) continue;
      read = true;
      for (const k of kws) if (!on.some((x) => chars(x)?.keywords.some((h) => h.toLowerCase().replace(/_/g, ' ') === k))) out.push(`${m[1]} has no ${k}`);
    } else if ((m = /^(.+?) has every creature type/.exec(part))) {
      const on = there(m[1]); if (!on.length) continue;
      read = true;
      if (!on.some((x) => chars(x)?.allCreatureTypes)) out.push(`${m[1]} has not every creature type`);
    }
  }
  if ((m = /^(.+?): (?:fizzled|countered)/.exec(note)) || (m = /^(.+?): no target chosen, so it is taken back/.exec(note))) {
    read = true;
    // (A spell's own "when you cast this" trigger has its name and is not what was countered.)
    const spells = /^.+?: countered/.test(note) && !/'s ability: countered/.test(note);
    const n = (x: typeof sn) => x.stack.items.filter((i) => i.source.name === m![1] && (!spells || i.kind === 'spell')).length;
    if (n(sn) && n(sn) >= (was ? n(was) : 0) && !had((e) => e.type === 'move' && !!e.cast)) out.push(`${m[1]} is still on the stack`);
  }
  if ((m = /^(.+?)(?:: its last chapter is done, so it's sacrificed)/.exec(note))) { read = true; if (!had((e) => e.type === 'move' && !!e.sacrifice && e.iids.some((x) => is(x, m![1])))) out.push(`${m[1]} was not sacrificed`); }
  if ((m = /^(.+?) would (?:leave the battlefield|die)[^:]*: it's exiled instead/.exec(note))) { read = true; if (!t.players.some((p) => p.zones.exile.some((x) => is(x, m![1]))) && !had((e) => e.type === 'move' && e.to === 'exile' && e.iids.some((x) => is(x, m![1]) || !t.cards[x]))) out.push(`${m[1]} was not exiled`); }
  if ((m = /^(\w+) left the game/.exec(note)) && seatOf(m[1]) >= 0) { read = true; if (!t.players[seatOf(m[1])].lost) out.push(`${m[1]} is still in the game`); }
  if ((m = /^(\w+) wins the game/.exec(note)) && seatOf(m[1]) >= 0) { read = true; const n = seatOf(m[1]); if (t.players[n].lost || t.players.some((p, k) => k !== n && !p.lost)) out.push(`${m[1]} has not won: ${t.players.filter((p) => !p.lost).map((p) => p.name).join(', ')} still play`); }
  if ((m = /^(\w+) paid (\d+) life for/.exec(note)) && seatOf(m[1]) >= 0) { read = true; const n = seatOf(m[1]), d = -Number(m[2]); if (!had((e) => e.type === 'life' && e.seat === n && e.delta <= d)) out.push(`${m[1]} lost no ${m[2]} life`); }
  if ((m = /was turned face up: (.+)$/.exec(note))) { read = true; if (!there(m[1]).length && !had((e) => e.type === 'move' && e.iids.some((x) => is(x, m![1])))) out.push(`no ${m[1]} is face up`); }
  if ((m = /^(.+?) enters untapped/.exec(note)) && there(m[1]).length) { read = true; if (!there(m[1]).some((x) => !t.cards[x].tapped)) out.push(`every ${m[1]} is tapped`); }
  if ((m = /^(.+?): a stun counter comes off/.exec(note))) { read = true; if (!had((e) => e.type === 'counter' && e.kind === 'stun' && e.delta < 0)) out.push('no stun counter came off'); }
  if ((m = /^(.+?) can't be countered[^:]*: it stays on the stack/.exec(note))) { read = true; if (!sn.stack.items.some((i) => i.source.name === m![1])) out.push(`${m[1]} is not on the stack`); }
  if ((m = /^.+?: (\w+) may (?:play|cast) (.+?) (?:this turn|for as long as it stays exiled)/.exec(note)) && there(m[2]).length && !t.players.some((p) => (['exile', 'graveyard', 'library', 'hand', 'command'] as const).some((z) => p.zones[z].some((x) => is(x, m![2]))))) { read = true; out.push(`${m[2]} is on the battlefield`); }
  return read ? out : null;
}

export interface GeneralResult { bad: Record<General, string[]>; questions: number; steps: number; notes: number; notesRead: number }
export function generalOf(tr: Trace): GeneralResult {
  const bad: Record<General, string[]> = { asked: [], log: [], notes: [], jump: [] }, memories = new Map<Stage, Memory>();
  let notes = 0, notesRead = 0;
  for (const a of tr.asked) for (const w of askedWrong(a.t, a.seat, a.q)) bad.asked.push(`"${a.q.text.slice(0, 90)}": ${w}`);
  // (A script may put the table at another player's turn or step: who has priority there is no word of the engine's.)
  const last = new Map<Stage, TableState>(), acted = new Map<TableState, Memory['actor']>(), moved = new Set<Stage>();
  for (const s of tr.steps) {
    const was = last.get(s.stage);
    if (was && was !== s.before && (was.activeSeat !== s.before.activeSeat || was.step !== s.before.step || was.turn !== s.before.turn)) moved.add(s.stage);
    last.set(s.stage, s.after);
    const memory = memories.get(s.stage) ?? freshMemory(), tables = [s.before];
    memories.set(s.stage, memory);
    // (A try that was taken back: the table is an earlier one again, and who had acted then with it.)
    // (One put right by hand after that is a table of its own: whoever holds priority there acts next.)
    if (was && was !== s.before) { const st = snapshotOf(s.before)?.stack; memory.actor = acted.has(s.before) ? acted.get(s.before)! : st && !st.passed.length ? st.priority : memory.actor; }
    for (const e of s.events) tables.push(apply(tables[tables.length - 1], e));
    const step = stepOf({ before: s.before, action: s.action, events: s.events, after: s.after, behaviourOf: s.stage.behaviourOf, tables });
    if (byHand(s.action)) memory.byHand = true;
    rememberActor(step, memory);
    acted.set(s.after, memory.actor);
    for (const [c, k] of WATCHED) if (!(c === priority && moved.has(s.stage))) c.run(step, (_, what) => bad[k].push(`${s.words}: ${what}`), memory);
    for (const w of jumpWrong(s)) bad.jump.push(`${s.words}: ${w}`);
    memory.steps++;
    // (A play that stopped at a question before anything was done still has the words of the play before.)
    if (byHand(s.action) || !s.events.some((e) => e.type !== 'rules') && JSON.stringify(snapshotOf(s.before)?.recent) === JSON.stringify(snapshotOf(s.after)?.recent)) continue;
    for (const n of snapshotOf(s.after)?.recent ?? []) {
      if (/holds every priority|asks to hold|lowers their hand/.test(n)) continue;
      notes++;
      const wrong = noteWrong(s, n);
      if (!wrong) continue;
      notesRead++;
      for (const x of wrong) bad.notes.push(`"${n.slice(0, 120)}": ${x}`);
    }
  }
  return { bad, questions: tr.asked.length, steps: tr.steps.length, notes, notesRead };
}
