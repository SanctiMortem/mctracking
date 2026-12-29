/**
 * What must hold of every item whatever it is about, with no judge and nobody's reading of a card: six facts an item, counted apart from
 * the expected ones (docs/ENGINE_ANSWER_KEY.md). The checks of docs/ENGINE_INVARIANTS.md that read a step as it was made, run over every step
 * of the item, and three of this file's own: who is asked, whether a note says what the table shows, and where a jump to a step ends.
 */
import { STEPS, type SeatId, type TableEvent, type TableState } from '@/game/types';
import { charsFor } from '../../engine/characteristics';
import { lastCombatUses, snapshotOf } from '../../engine/live';
import type { Question } from '../../stack/resolve';
import { apply } from '@/game/core';
import { logTruth, noGhosts, nothingSilent, stepOf } from '../invariants/log';
import { priority, rememberActor } from '../invariants/priority';
import { byHand, freshMemory, type Check, type Memory } from '../invariants/types';
import { afterByHand, wayOnFrom } from '../invariants/wayOn';
import { readable } from '../invariants/words';
import type { Stage } from '../audit/stage';
import type { PlayedStep, Trace } from './trace';

export const GENERAL = {
  asked: 'every question goes to a player of the game who may answer it, is about a choice and not a fact, offers what can be chosen, and priority goes to the right player',
  log: 'no log line tells of something that did not change, or another number than the table shows, and no line, note, question or option has a hole in it',
  notes: 'no note says something of the table that the table does not show when the play is over',
  jump: 'a jump to a step never runs into a later turn than asked for, passes the step only when it has happened (or nobody attacks), never a main phase nobody asked to skip, and ends where somebody is needed',
  window: 'after combat damage, and at end of combat, a creature is still attacking: a player of that combat with an ability ready that works on attacking creatures only is given priority before the combat is over, and one with nothing that has to do with combat is not stopped there unasked; whoever passed after the damage with something to use is not stopped at end of combat for the same again when nothing has happened since',
  blocks: 'as the declare blockers step begins, an attacked player with an untapped creature that nothing keeps from blocking has been asked for their blocks, whatever was done with priority before, and whichever later step was jumped to',
  way: 'no table is reached in which every answer to what is asked, or the pass of the player with priority, is refused: nor when, at each kind of question, a card is moved by hand that sets something off',
  lasting: 'a note about what a card leaves behind for a while (a delayed trigger, something given to a permanent or a player, a prevention) says until when, if it has an end',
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

/** Costs and words of an ability this file can answer for by itself: mana and tapping, and a target that need only be attacking. */
const PLAIN_SPEC = new Set(['quantifier', 'types', 'is', 'controller']);
function readyOnAttackers(t: TableState, stage: Stage, seat: SeatId, iid: string): boolean {
  const c = t.cards[iid], b = stage.behaviourOf(c.copyOf ?? c.defId);
  if (c.faceDown) return false;
  const lands = t.players[seat].zones.battlefield.filter((x) => !t.cards[x].tapped && x !== iid && /\bBasic Land\b/.test(t.defs[t.cards[x].defId]?.typeLine ?? '')).length;
  return (b?.faces[c.faceIndex] ?? b?.faces[0])?.abilities.some((a) => {
    if (a.kind !== 'activated' || a.isManaAbility || a.timing || a.restriction || (a.zone ?? 'battlefield') !== 'battlefield') return false;
    // (A creature that came this turn can't tap for it, 302.6: any creature is left out.)
    if (!a.costs.every((x) => (x.kind === 'mana' && /^\{\d+\}$/.test(x.mana) && Number(x.mana.slice(1, -1)) <= lands) || (x.kind === 'tap' && !c.tapped && !/\bCreature\b/.test(t.defs[c.defId]?.typeLine ?? '')))) return false;
    const specs = a.effects.flatMap((e) => Object.values(e).filter((v): v is { quantifier: string; is?: string[]; controller?: string } => !!v && typeof v === 'object' && (v as { quantifier?: string }).quantifier === 'target'));
    return specs.length === 1 && Object.keys(specs[0]).every((k) => PLAIN_SPEC.has(k)) && specs[0].is?.join() === 'attacking' && (specs[0].controller === undefined || (specs[0].controller === 'you' && seat === t.activeSeat));
  }) ?? false;
}
/**
 * 510.3, 511.1: a moment of priority after combat damage that came and went within one play, though somebody of that combat had a use for it.
 * Who asked to go on (a jump, "End turn") and who chose not to be stopped are left out. And the other way round: a stop there that nobody
 * asked for (no raised hand, nothing just done) needs a card on that player's side of the table, or of theirs that everybody sees, that speaks of combat.
 */
/** Who passed after a combat's last damage with something to use, and what: kept by this file from the plays alone, and gone with anything done but a pass. */
export type LetGo = Map<SeatId, string[]>;
export function letGoAfter(s: PlayedStep, was: LetGo): LetGo {
  const sn = snapshotOf(s.before), a = s.action;
  if (a.kind === 'hold' || a.kind === 'hold_end' || a.kind === 'ask_setting' || a.kind === 'pass_level') return was;
  if (a.kind !== 'pass' || s.before.step !== 'combat_damage' || !sn || sn.stack.items.length) return new Map();
  const uses = lastCombatUses(s.before, s.stage.behaviourOf, a.seat);
  return uses.length ? new Map([...was, [a.seat, uses]]) : was;
}
/** Nothing was put on the stack during this play. */
const quiet = (s: PlayedStep) => snapshotOf(s.before)?.stack.nextId === snapshotOf(s.after)?.stack.nextId;
/** Asked at end of combat, by nobody's wish, about the very cards they let go by after the damage. */
export function twiceAsked(s: PlayedStep, letGo: LetGo): string[] {
  const end = snapshotOf(s.after), who = end?.stack.priority;
  if (!end || who === null || who === undefined || s.after.step !== 'end_of_combat' || end.pending || end.stack.items.length || !quiet(s) || !letGo.has(who)) return [];
  if ([end.holds, end.holdAll, end.holdCould, snapshotOf(s.before)?.holds].some((h) => h?.includes(who))) return [];
  const uses = lastCombatUses(s.after, s.stage.behaviourOf, who);
  return uses.length && uses.every((x) => letGo.get(who)!.includes(x)) ? [`${s.after.players[who].name} is asked at end of combat for what they let go by after the damage, and nothing has happened since`] : [];
}
const SPEAKS_OF_COMBAT = /attacking|blocking|blocked|combat|blocks/i;
export function windowWrong(s: PlayedStep, /** (These have just had their moment.) */ letGo: LetGo = new Map()): string[] {
  const a = s.action, now = snapshotOf(s.after)?.overlay, was = snapshotOf(s.before), out: string[] = [];
  if (byHand(a) || (a.kind === 'advance' && a.until !== 'next_turn') || !s.events.some((e) => e.type === 'step' && (e.step === 'combat_damage' || e.step === 'end_of_combat'))) return out;
  const combat = now?.combat ?? now?.lastCombat ?? was?.overlay.combat;
  const end = snapshotOf(s.after), who = end?.stack.priority, here = s.after.step;
  if (end && who !== null && who !== undefined && !end.pending && !end.stack.items.length && end.justActed !== who && (here === 'end_of_combat' || (here === 'combat_damage' && !(end.overlay.combat?.damageSteps === 1 && end.overlay.combat.struckFirst.length)))
    && ![end.holds, end.holdAll, end.holdCould, was?.holds, was?.holdAll /* (a raised hand is used up by the stop it gave) */, was?.holdCould].some((h) => h?.includes(who))) {
    const seen = [...s.after.players.flatMap((q) => q.zones.battlefield).filter((x) => s.after.cards[x].controller === who), ...s.after.players[who].zones.graveyard, ...s.after.players[who].zones.command, ...s.after.players.flatMap((q) => q.zones.exile)];
    if (!seen.some((x) => SPEAKS_OF_COMBAT.test(JSON.stringify(s.stage.behaviourOf(s.after.cards[x].copyOf ?? s.after.cards[x].defId)?.faces ?? '')))) out.push(`${s.after.players[who].name} is stopped in ${here} with nothing there that has to do with combat`);
  }
  let t = s.before, open: string | null = null;
  for (const e of s.events) {
    if (e.type === 'step') {
      if (open && combat && !now?.combatEnded && !now?.turnEnded) {
        const fighting = combat.attackers.filter((x) => t.players[t.activeSeat].zones.battlefield.includes(x.iid));
        for (const p of fighting.length ? t.players : []) {
          if (p.lost || (p.seat !== t.activeSeat && !fighting.some((x) => x.defender === p.seat))) continue;
          if (p.seat === t.activeSeat && (a.kind === 'advance' || was?.endingTurn === t.turn)) continue;
          if (was?.passLevel?.[String(p.seat)] === 'computer' || (p.seat !== t.activeSeat && was?.passLevel?.[String(p.seat)] === 'casts')) continue;
          const card = t.players.flatMap((q) => q.zones.battlefield).find((x) => t.cards[x].controller === p.seat && readyOnAttackers(t, s.stage, p.seat, x));
          if (card && open === 'end_of_combat' && quiet(s) && letGo.get(p.seat)?.includes(card)) continue;
          if (card) out.push(`${p.name} could use ${t.defs[t.cards[card].defId]?.name} in ${open} and got no priority there`);
        }
      }
      open = e.step === 'combat_damage' || e.step === 'end_of_combat' ? e.step : null;
    }
    t = apply(t, e);
  }
  return out;
}

/**
 * 509.1, 509.1a: blocks are declared as the declare blockers step begins, by who was attacked. This file's own small reading of who could: an
 * untapped creature with power, an attacker with no keyword that keeps blockers away, and nothing in play that speaks of blocking.
 */
const EVADES = /flying|menace|shadow|fear|intimidate|skulk|horsemanship|walk|protection|unblockable/i;
export function blocksWrong(s: PlayedStep, asked: boolean): string[] {
  const a = s.action, sn = snapshotOf(s.before), at = s.events.findIndex((e) => e.type === 'step' && e.step === 'declare_blockers');
  const combat = sn?.overlay.combat;
  if (at < 0 || asked || !sn || !combat || byHand(a) || (a.kind === 'advance' && a.blockers)) return [];
  const t = s.events.slice(0, at).reduce(apply, s.before), chars = charsFor({ table: t, overlay: sn.overlay }, s.stage.behaviourOf);
  const all = t.players.flatMap((p) => p.zones.battlefield);
  if (sn.overlay.effects?.length || sn.overlay.playerEffects?.length || all.some((x) => /block/i.test(JSON.stringify(s.stage.behaviourOf(t.cards[x].copyOf ?? t.cards[x].defId)?.faces ?? '')))) return [];
  return t.players.flatMap((p) => {
    if (p.lost || !combat.attackers.some((x) => x.defender === p.seat && all.includes(x.iid) && !(chars(x.iid)?.keywords ?? []).some((k) => EVADES.test(k)))) return [];
    const able = all.find((x) => t.cards[x].controller === p.seat && !t.cards[x].tapped && /\bcreature\b/i.test((chars(x)?.typeLine ?? '').split(' — ')[0]));
    return able ? [`${p.name} could block with ${t.defs[t.cards[able].defId]?.name} and was not asked`] : [];
  });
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
  if ((m = /^(\w+) wins? the game/.exec(note)) && seatOf(m[1]) >= 0) { read = true; const n = seatOf(m[1]); if (t.players[n].lost || t.players.some((p, k) => k !== n && !p.lost)) out.push(`${m[1]} has not won: ${t.players.filter((p) => !p.lost).map((p) => p.name).join(', ')} still play`); }
  if ((m = /^(\w+) paid (\d+) life for/.exec(note)) && seatOf(m[1]) >= 0) { read = true; const n = seatOf(m[1]), d = -Number(m[2]); if (!had((e) => e.type === 'life' && e.seat === n && e.delta <= d)) out.push(`${m[1]} lost no ${m[2]} life`); }
  if ((m = /was turned face up: (.+)$/.exec(note))) { read = true; if (!there(m[1]).length && !had((e) => e.type === 'move' && e.iids.some((x) => is(x, m![1])))) out.push(`no ${m[1]} is face up`); }
  if ((m = /^(.+?) enters untapped/.exec(note)) && there(m[1]).length) { read = true; if (!there(m[1]).some((x) => !t.cards[x].tapped)) out.push(`every ${m[1]} is tapped`); }
  if ((m = /^(.+?): a stun counter comes off/.exec(note))) { read = true; if (!had((e) => e.type === 'counter' && e.kind === 'stun' && e.delta < 0)) out.push('no stun counter came off'); }
  if ((m = /^(.+?) can't be countered[^:]*: it stays on the stack/.exec(note))) { read = true; if (!sn.stack.items.some((i) => i.source.name === m![1])) out.push(`${m[1]} is not on the stack`); }
  if ((m = /^.+?: (\w+) may (?:play|cast) (.+?) (?:this turn|for as long as it stays exiled)/.exec(note)) && there(m[2]).length && !t.players.some((p) => (['exile', 'graveyard', 'library', 'hand', 'command'] as const).some((z) => p.zones[z].some((x) => is(x, m![2]))))) { read = true; out.push(`${m[2]} is on the battlefield`); }
  return read ? out : null;
}

/** How the table may be told each end (611.2a): the shapes, not the engine's own words for them. */
const ENDS: Record<string, RegExp> = {
  end_of_turn: /this turn|until end of turn/, this_combat: /this combat|until end of combat/, rest_of_game: /rest of the game|for as long as/,
  until_your_next_turn: /until \S.* next turn/, until_end_of_your_next_turn: /until the end of \S.* next turn/, end_of_next_turn: /until the end of \S.* next turn/,
  until_your_next_end_step: /until \S.* next end step/, until_controllers_next_untap: /next untap step/, while_source_on_battlefield: /for as long as/, while_you_control_source: /for as long as/,
};
/**
 * 611.2a, 603.7b: what a card left behind with an end to it, and the notes of that same play that tell of that card's effect without the end.
 * What no note tells of is no matter for this fact (the log or the board does), and one note with the right words is enough for all of a kind.
 */
export function lastingWrong(s: PlayedStep): string[] {
  const now = snapshotOf(s.after), was = snapshotOf(s.before)?.overlay, notes = now?.recent ?? [], out = new Set<string>();
  if (!now || !notes.length) return [];
  const since = was?.seq ?? 0, had = new Set((was?.delayed ?? []).map((d) => d.id));
  const nameOf = (x: string | null | undefined) => { const c = x ? s.after.cards[x] ?? s.before.cards[x] : undefined; return c ? (c.faceDown ? undefined : s.after.defs[c.defId]?.name) : x ?? undefined; };
  const left: { what: string; source?: string; until: string; tells: RegExp }[] = [
    ...(now.overlay.delayed ?? []).filter((d) => !had.has(d.id) && !d.atOnce && d.until).map((d) => ({ what: 'a delayed trigger', source: d.sourceName, until: String(d.until), tells: /^(?:the next time|when|whenever|at the) /i })),
    ...now.overlay.pumps.filter((p) => p.seq > since).map((p) => ({ what: 'a change of size', source: nameOf(p.source), until: String(p.until), tells: / gets? [+−-]/ })),
    ...(now.overlay.effects ?? []).filter((e) => e.seq > since && (e.kind === 'grant' || e.kind === 'prevent')).map((e) => ({ what: e.kind === 'grant' ? 'something given' : 'a prevention', source: nameOf((e as { source?: string }).source), until: String(e.until), tells: e.kind === 'grant' ? / (?:gains?|has|have|loses?) / : /prevented/ })),
    ...(now.overlay.playerEffects ?? []).filter((e) => e.seq > since).map((e) => ({ what: 'an effect on a player', source: nameOf((e as { source?: string }).source), until: String(e.until), tells: / (?:gains?|may play|casts?|can't|don't|doesn't) / })),
  ];
  for (const x of left) {
    const end = ENDS[x.until];
    if (!end || !x.source) continue;
    const told = notes.filter((n) => n.startsWith(`${x.source}: `)).flatMap((n) => n.slice(x.source!.length + 2).split('; ')).filter((p) => x.tells.test(p));
    if (told.length && !told.some((p) => end.test(p))) out.add(`${x.what} of ${x.source} ends (${x.until.replace(/_/g, ' ')}), and the note doesn't say so: "${told[0].slice(0, 120)}"`);
  }
  return [...out];
}

/** 117.3, 117.5: a question or a priority that nobody can go on from (wayOn.ts); with a move by hand, once an item for each kind of question (`had`). */
export function wayWrong(s: PlayedStep, had: Set<string>): string[] {
  const p = snapshotOf(s.after)?.pending, kind = p ? `${p.kind} ${p.ask?.key ?? ''}` : 'priority', first = !had.has(kind);
  // (Priority once: the next pass played shows that the one before it was accepted.)
  if (!first && !p) return [];
  had.add(kind);
  const now = wayOnFrom(s.after, s.stage.behaviourOf);
  return now && 'why' in now ? [now.why] : now && p && first ? afterByHand(s.after, s.stage.behaviourOf) : [];
}

export interface GeneralResult { bad: Record<General, string[]>; questions: number; steps: number; notes: number; notesRead: number }
export function generalOf(tr: Trace): GeneralResult {
  const bad: Record<General, string[]> = { asked: [], log: [], notes: [], jump: [], window: [], blocks: [], way: [], lasting: [] }, memories = new Map<Stage, Memory>(), probed = new Map<Stage, Set<string>>(), gone = new Map<Stage, LetGo>(), blockers = new Map<Stage, Set<string>>();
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
    const asked = blockers.get(s.stage) ?? new Set<string>(), waits = snapshotOf(s.before)?.pending;
    if (waits?.kind === 'combat' && waits.ask?.key === 'block') asked.add(`${s.before.turn}`);
    blockers.set(s.stage, asked);
    for (const w of blocksWrong(s, asked.has(`${s.before.turn}`))) bad.blocks.push(`${s.words}: ${w}`);
    if (s.events.some((e) => e.type === 'step' && e.step === 'declare_blockers')) asked.clear();
    for (const w of wayWrong(s, probed.get(s.stage) ?? probed.set(s.stage, new Set()).get(s.stage)!)) bad.way.push(`${s.words}: ${w}`);
    for (const w of lastingWrong(s)) bad.lasting.push(`${s.words}: ${w}`);
    const letGo = letGoAfter(s, gone.get(s.stage) ?? new Map());
    gone.set(s.stage, letGo);
    for (const w of [...windowWrong(s, letGo), ...twiceAsked(s, letGo)]) bad.window.push(`${s.words}: ${w}`);
    memory.steps++;
    // (A play that stopped at a question before anything was done still has the words of the play before.)
    if (byHand(s.action) || !s.events.some((e) => e.type !== 'rules') && JSON.stringify(snapshotOf(s.before)?.recent) === JSON.stringify(snapshotOf(s.after)?.recent)) continue;
    for (const n of snapshotOf(s.after)?.recent ?? []) {
      if (/holds? every priority|asks? to hold|lowers? (?:their|your) hand/.test(n)) continue;
      notes++;
      const wrong = noteWrong(s, n);
      if (!wrong) continue;
      notesRead++;
      for (const x of wrong) bad.notes.push(`"${n.slice(0, 120)}": ${x}`);
    }
  }
  return { bad, questions: tr.asked.length, steps: tr.steps.length, notes, notesRead };
}
