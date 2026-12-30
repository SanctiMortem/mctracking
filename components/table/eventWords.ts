/**
 * What the one line above the buttons says (EventLine.tsx, docs/SPLIT_TABLE.md): the most important thing happening
 * at the table right now, as a title, a detail and the card behind it. Pure. One thing at a time, in this order:
 *
 *   a question for this phone · the top of the stack · a spell that was stopped · an attack on you ·
 *   what just resolved · what the others did, as your turn begins · what another player just played · a combat ·
 *   your priority with nothing on the stack (whose step you would let go by, passingOn.ts) · what somebody else is choosing
 *
 * With none of these there is no line, and the table has the whole screen. `hold`: it stays while it is so (it waits
 * for you, or it is going on); the rest is news, which EventLine shows for a moment and lets go.
 *
 * Violet: the table waits for you. Red: you are attacked. Grey: nothing is asked of you.
 *
 * Only what this phone may know: names go through seenName / seesFace, so a face-down card is "Face-down creature 1"
 * to everyone but its owner, and a card that went where nobody sees it is not named at all.
 */
import type { SeatId, TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import type { Effect, Who } from '@/rules/behaviour/types';
import { blocksToCome, lastCombatUses } from '@/rules/engine/live';
import type { Question } from '@/rules/stack/resolve';
import type { StackItem } from '@/rules/stack/stack';

import { plainWords } from './askWords';
import { attackOnMe } from './attackOnMe';
import { attackTarget, cardName, combatOf } from './combatMarks';
import { combatTable } from './combatTable';
import { seenName, seesFace } from './linked';
import { capital, combatStopWords, lastUseWords, passWords, stepOf, thenWhat } from './passingOn';
import type { Play } from './PlayFeed';
import { isCalled, questionTitle } from './RulesPanel';
import { itemDefId, stackInfo, stackInfoLine, stackTargetName } from './stackInfo';
import { choosingWords } from './TurnLabel';
import { turnMarks } from './turnMarks';
import type { Recap } from './turnRecap';
import { tw } from './words';

const SEAT = 0;

export type EventTone = 'act' | 'attack' | 'calm';
export type EventKind = 'ask' | 'stack' | 'attack' | 'gone' | 'recap' | 'play' | 'combat' | 'turn';

export interface TableEvent {
  kind: EventKind;
  tone: EventTone;
  title: string;
  detail: string;
  /** It stays as long as it is true; without it, it is news: a moment, then gone. */
  hold?: boolean;
  /** Your own spell or ability on its way with nobody to wait for: only worth a line if it is still there in a moment. */
  soon?: boolean;
  /** Which news it is: the same one is shown once. */
  key?: string;
  /** The card drawn beside the words (null: none, or one this phone may not name). */
  iid: string | null;
  /** Several attackers coming at you: each name is a button to its card; `after` is what follows them (the detail is all of it in words). */
  names?: { before: string; cards: { iid: string; name: string }[]; after: string };
}

/** What just left the stack ("Lightning Bolt", "Countered by Ana's Counterspell"). */
export interface Gone { text: string; outcome: string; iid: string | null; stopped: boolean; /** Yours, and it resolved as you meant it to: the table shows that, no line comes up for it. */ mine?: boolean; /** It drew you cards (`drewUnseen`): said in front of whatever else holds the line. */ drew?: true }

const join = (...bits: (string | null | undefined | false)[]) => bits.filter(Boolean).join(' · ');
const nameOf = (state: TableState, seat: SeatId) => state.players[seat]?.name ?? '';

/** The item's name for this phone: a face-down spell or source is never its real name to the others (solo, this phone holds the computer's real card). */
export function itemName(state: TableState, item: StackItem): string {
  const iid = item.source.iid;
  return iid && state.cards[iid]?.faceDown ? seenName(state, iid, SEAT) : item.source.name;
}

/** "→ you, Bear": what it is aimed at, in this phone's language. */
function aimWords(state: TableState, item: StackItem): string {
  const names = Object.values(item.targets).flat().map((t) => {
    if ('iid' in t && t.iid) return seenName(state, t.iid, SEAT);
    if ('seat' in t && t.seat !== undefined) return t.seat === SEAT ? tw('combat.you') : nameOf(state, t.seat);
    if ('stackId' in t && t.stackId) return stackTargetName(state, state.rules as never, t.stackId, SEAT);
    return '';
  }).filter(Boolean);
  return names.length ? `→ ${names.join(', ')}` : '';
}

const ABOUT: Record<string, string> = { dies: 'event.died', enters: 'event.entered', attacks: 'event.attacked', cast: 'event.cast' };

/** What set a trigger off, when it was another card everyone can see: "Den Protector died". */
export function causeWords(state: TableState, rules: RulesControls, item: StackItem): string {
  if (item.kind !== 'triggered' || !item.ability) return '';
  const defId = itemDefId(state, rules.catalog.behaviourOf, item);
  const face = defId ? rules.catalog.behaviourOf(defId)?.faces[item.ability.face] : undefined;
  const on = (face?.abilities[item.ability.index] as { event?: { on?: string } } | undefined)?.event?.on;
  const key = on ? ABOUT[on] : undefined;
  const about = item.context?.castIid ?? item.context?.iid;
  if (!key || !about || about === item.source.iid || !seesFace(state, about, SEAT) || state.cards[about]?.faceDown) return '';
  // Gone from sight since (a hand, a library): it isn't named.
  if (state.players.some((p) => p.zones.hand.includes(about) || p.zones.library.includes(about))) return '';
  return tw(key, { name: cardName(state, about) });
}

/** Whether `who` in this item's words is this phone's player. */
function isMe(item: StackItem, who: Who): boolean | null {
  const mine = item.controller === SEAT;
  switch (who) {
    case 'you': return mine;
    case 'each_player': return true;
    case 'each_opponent': case 'each_other_player': return !mine;
    case 'target_player': case 'target_opponent': {
      const seats = Object.values(item.targets).flat().flatMap((t) => ('seat' in t && t.seat !== undefined ? [t.seat] : []));
      return seats.length === 1 ? seats[0] === SEAT : null;
    }
    default: return null;
  }
}

/** An ability that only moves life by a set number, as what it does to you: "you lose 1 life (31 → 30)". Null: read its text. */
export function lifeWords(state: TableState, item: StackItem): string | null {
  if (item.kind === 'spell' || item.optional || item.condition || !item.effects.length) return null;
  let change = 0;
  for (const e of item.effects as Effect[]) {
    if ((e.kind !== 'lose_life' && e.kind !== 'gain_life') || typeof e.amount !== 'number') return null;
    if (Object.keys(e).some((k) => k !== 'kind' && k !== 'who' && k !== 'amount')) return null;
    const me = isMe(item, e.who);
    if (me === null) return null;
    if (me) change += e.kind === 'gain_life' ? e.amount : -e.amount;
  }
  if (!change) return null;
  const from = state.players[SEAT].life;
  return tw(change < 0 ? 'event.loseLife' : 'event.gainLife', { n: Math.abs(change), from, to: from + change });
}

/**
 * A trigger's text without the "Whenever …," it starts with: it has happened, and two lines are better spent on what it does.
 * Kept whole when the first comma isn't surely where that ends (a list, "if …"). The whole text is a tap away.
 */
export function withoutWhen(text: string, name: string): string {
  // ("Sephiroth, Fabled SOLDIER": the comma in the card's own name is not the one.)
  const plain = name.includes(',') ? text.split(name).join(name.split(',')[0]) : text;
  const m = /^(?:When|Whenever|At)\b[^,]*, (.+)$/s.exec(plain);
  if (!m || /^(?:if|and|or|then|a|an|the)\b/i.test(m[1]) || /^[^,.]*, (?:and|or) [^,.]*,/.test(m[1])) return text;
  return m[1].charAt(0).toUpperCase() + m[1].slice(1);
}

/** The words of an ability on the stack, from the card that has it (a given ability: from what it does). */
function abilityWords(state: TableState, rules: RulesControls, item: StackItem, given: string | null): string {
  if (item.kind === 'manual') return item.text;
  if (!item.ability || !item.source.iid || !state.cards[item.source.iid]) return given ?? '';
  const defId = itemDefId(state, rules.catalog.behaviourOf, item);
  const own = rules.abilitiesOf?.(item.source.iid, defId).find((x) => x.index === item.ability!.index && x.face === (item.ability!.face ?? x.face))?.label;
  const words = own ? withoutWhen(own, item.source.name) : given ?? '';
  return plainWords(words);
}

function stackEvent(state: TableState, rules: RulesControls, item: StackItem, called: boolean, why?: string, fits: (s: string) => boolean = () => true): TableEvent {
  const { snap } = rules;
  const mine = item.controller === SEAT;
  const who = nameOf(state, item.controller);
  const acting = turnMarks(state).acting;
  // What happens next: somebody chooses something (what, in words), it resolves, you answer, or the table waits for someone.
  const choosing = choosingWords(state);
  const next = choosing ? choosing : snap.pending?.kind === 'resolve' && snap.pending.itemId === item.id ? tw('stackTop.resolving')
    : called ? passWords(state, true)
    : acting !== null && acting !== SEAT && acting !== item.controller ? tw('event.waitingFor', { name: nameOf(state, acting) })
    : tw('stackTop.waiting');
  let info: ReturnType<typeof stackInfo> | null = null;
  try { info = stackInfo(state, snap, rules.catalog.behaviourOf, item); } catch { info = null; }
  const how = info ? stackInfoLine(info) : '';
  const aim = aimWords(state, item);
  const base = { kind: 'stack' as const, hold: true, ...(mine && !choosing && (acting === null || acting === SEAT) && !snap.pending && snap.stack.items.length === 1 ? { soon: true } : {}), tone: called ? 'act' as const : 'calm' as const, title: itemName(state, item), iid: item.source.iid && state.cards[item.source.iid] ? item.source.iid : null };
  /** At a stop the reason is read whole: without the step (the table's label says it) if that is what it takes, then without who and at what (the words over the table say both), last without what you can do (the buttons say it). */
  const stopWords = (...heads: string[]): string => {
    const ask = tw('passingOn.ask'), then = passWords(state, true).split(tw('passingOn.ask'))[1] ?? '';
    const ways = [join(heads[0], ask + then, why), ...heads.map((h) => join(h, ask, why)), join(ask, why)];
    // (On the narrowest phone the longest reason alone still runs over: then only what comes after "Stopped for you:".)
    return ways.find(fits) ?? (fits(why!) ? why! : capital(why!.slice(why!.indexOf(': ') + 2)));
  };
  const stops = called && !choosing && !!why;
  if (item.kind === 'spell') {
    const cast = mine ? tw('event.youCast') : tw('event.theyCast', { name: who });
    return { ...base, detail: stops ? join(stopWords(aim ? `${cast} ${aim}` : cast, aim), how) : join(aim ? `${cast} ${aim}` : cast, choosing, called && !choosing && next, called && why, how, !called && !choosing && next) };
  }
  const cause = causeWords(state, rules, item);
  const life = lifeWords(state, item);
  if (life) return { ...base, detail: stops ? join(stopWords(cause ? tw('event.so', { cause, what: life }) : life, life), how) : join(cause ? tw('event.so', { cause, what: life }) : life, choosing, called && !choosing && next, called && why, how) };
  const words = abilityWords(state, rules, item, info?.words ?? null);
  return { ...base, detail: stops ? join(stopWords([mine ? '' : who, aim].filter(Boolean).join(' '), aim), words, how) : join([mine ? '' : who, aim].filter(Boolean).join(' '), called && !choosing && next, called && why, choosing ?? words, how, !called && !choosing && !words && next) };
}

/** The combat going on or just over, when it isn't one against you: grey. */
function combatEvent(state: TableState, rules: RulesControls): TableEvent | null {
  const table = combatTable(state, rules.catalog.behaviourOf, SEAT);
  const combat = combatOf(state);
  // Who it takes out first, then you, then whoever is hit.
  const hit = table?.totals.find((t) => t.lethal) ?? table?.totals.find((t) => t.seat === SEAT && t.took > 0) ?? table?.totals.find((t) => t.took > 0);
  const chip = hit ? join(tw(table!.planned ? 'combat.chip' : 'combat.chipDone', { n: hit.took, name: hit.name, from: hit.lifeBefore, to: hit.life }), !!hit.poison && tw('sq.poison', { n: hit.poison }), hit.lethal && tw('sp.lethal')) : '';
  // An earlier turn's is in the recap (and a tap away in the log).
  if (table?.earlier) return null;
  if (table) return { kind: 'combat', hold: !!combat, key: `combat:${state.turn}:${table.rows.map((r) => r.key).join()}`, tone: 'calm', title: table.title, detail: chip || tw('event.tapCombat'), iid: table.rows.map((r) => r.iids[0]).find((id) => state.cards[id]) ?? null };
  const live = combat?.attackers.filter((a) => state.cards[a.iid]) ?? [];
  if (!combat || !live.length) return null;
  const mine = combat.attackingSeat === SEAT;
  const names = [...new Set(live.slice(0, 3).map((a) => cardName(state, a.iid)))].join(', ');
  const at = live[0];
  const whom = at.planeswalker ? attackTarget(state, at, SEAT) : at.defender === SEAT ? tw('combat.you') : state.players[at.defender] ? nameOf(state, at.defender) : '';
  const title = mine ? tw('combat.titleYou') : tw('combat.titleThem', { name: nameOf(state, combat.attackingSeat) });
  return { kind: 'combat', hold: true, tone: 'calm', title, detail: join(live.length > 3 ? tw('event.andMore', { names, n: live.length - 3 }) : names, whom && `→ ${whom}`), iid: live[0].iid };
}

/** The attack on this phone's player: who with, and what gets through once blocks are known. */
function attackEvent(state: TableState, rules: RulesControls): TableEvent | null {
  const attack = attackOnMe(state, rules.catalog?.behaviourOf);
  if (!attack) return null;
  const table = combatTable(state, rules.catalog.behaviourOf, SEAT);
  const hit = table?.planned ? table.totals.find((t) => t.seat === SEAT) : undefined;
  const base = { kind: 'attack' as const, hold: true, tone: 'attack' as const, title: attack.title, iid: attack.named[0]?.iid ?? null };
  if (!table?.planned) {
    const names = attack.named.length > 1 ? { before: `${attack.amount} · `, cards: attack.named, after: attack.more } : undefined;
    return { ...base, detail: attack.detail, ...(names ? { names } : {}) };
  }
  // Blocks are known. Poison, or damage to a planeswalker, isn't life: said as what it is.
  const detail = attack.none ? tw('event.nothingThrough')
    : !hit?.took || hit.poison ? join(attack.amount, !!hit && hit.life !== hit.lifeBefore && `${hit.lifeBefore} → ${hit.life}`)
    : join(tw('event.getsThrough', { n: hit.took, from: hit.lifeBefore, to: hit.life }), hit.lethal && tw('sp.lethal'));
  return { ...base, detail };
}

/** How many cards this phone's player has drawn so far this turn, not counting the turn's own draw. */
export const drawnSoFar = (rules: RulesControls | undefined): { turn: number; n: number } => {
  const m = rules?.snap.overlay?.memory;
  return { turn: m?.turn ?? -1, n: (m?.events ?? []).filter((e) => e.kind === 'draws' && e.seat === SEAT && !e.firstInDrawStep).length };
};
const draws = (e: unknown): boolean => JSON.stringify(e ?? []).includes('"kind":"draw"');
/**
 * Triggers of yours that drew you cards and were gone before they stood on the line (your spell and the trigger it set off, with
 * one tap on Resolve): the hand holds as many cards as before, so nothing else on the screen says it. `n`: the cards drawn.
 */
export function drewUnseen(state: TableState, left: { item: StackItem; outcome: string }[], n: number): Gone | null {
  const mine = n > 0 ? left.filter((h) => h.outcome === 'resolved' && h.item.kind === 'triggered' && h.item.controller === SEAT && draws(h.item.effects)).map((h) => h.item) : [];
  if (!mine.length) return null;
  const names = [...new Set(mine.map((i) => itemName(state, i)))].map((name) => { const k = mine.filter((i) => itemName(state, i) === name).length; return k > 1 ? `${name} ×${k}` : name; });
  return { text: names.join(', '), outcome: n === 1 ? tw('event.youDrew') : tw('event.youDrewMany', { n }), iid: mine[mine.length - 1].source.iid, stopped: false, drew: true };
}

/** The line now. Null: nothing to say, no line. Cards you drew unseen are said first for their moment, before what waits for you (it stays there to be answered). */
export function tableEvent(...[state, rules, news = {}]: Parameters<typeof eventNow>): TableEvent | null {
  const event = eventNow(state, rules, news), { gone } = news;
  if (!event || !gone?.drew || event.kind === 'gone') return event;
  const drew = `${gone.text}: ${gone.outcome}`;
  return { ...event, detail: join(drew, event.detail), ...(event.names ? { names: { ...event.names, before: `${drew} · ${event.names.before}` } } : {}) };
}
function eventNow(state: TableState, rules: RulesControls | undefined, news: { play?: Play | null; gone?: Gone | null; recap?: Recap | null; /** "Pass this turn" is on: the phone answers by itself, nothing waits for you. */ passing?: boolean; /** Why it stopped for you. */ why?: string; /** Whether these words can be read whole on the line. */ fits?: (s: string) => boolean } = {}): TableEvent | null {
  if (state.phase !== 'playing') return null;
  const { play, gone, recap, passing } = news;
  const others = state.players.length > 1;
  const called = !!rules && !passing && isCalled(state, rules.snap);
  if (rules) {
    const { snap } = rules;
    if (snap.pending?.seat === SEAT) {
      const title = questionTitle(snap.private[String(SEAT)]?.question as Question | undefined, snap.pending.text, state.players[SEAT]?.name, snap.pending.ask);
      return { kind: 'ask', hold: true, tone: 'act', title, detail: tw('bar.tapAnswer'), iid: null };
    }
    const top = snap.stack.items[snap.stack.items.length - 1];
    if (top) return stackEvent(state, rules, top, called, news.why, news.fits);
  }
  const goneEvent: TableEvent | null = gone && !(gone.mine && !gone.stopped) ? { kind: 'gone', hold: true, tone: 'calm', title: gone.text, detail: gone.outcome, iid: gone.iid && state.cards[gone.iid] ? gone.iid : null } : null;
  if (goneEvent && gone!.stopped) return goneEvent;
  // What you would let go by: said for every stop, on your own turn too (not in your main phases, where you just play).
  const last = rules && !passing ? lastCombatUses(state, rules.catalog?.behaviourOf, SEAT) : [];
  const uses = [...new Set(last.map((iid) => cardName(state, iid)))];
  const own = !!rules && !passing && (others || !!uses.length) && state.activeSeat === SEAT && !rules.snap.pending && rules.snap.stack.priority === SEAT && !!state.step && state.step !== 'main1' && state.step !== 'main2';
  const toCome = rules?.catalog && (called || own) ? () => blocksToCome(state, rules.catalog.behaviourOf, SEAT) : undefined;
  // In a combat the stop is said plainly and first, so it is never the part cut off: "Attackers declared. Pass to choose your blocks."
  // (Once its damage is dealt: "Use Reconnaissance, or pass to end combat", with that card beside it.)
  const plain = called || own ? (uses.length ? lastUseWords(state, uses) : combatStopWords(state, false, toCome)) : null;
  const stop = called || own ? plain ?? passWords(state) : '';
  const attack = rules ? attackEvent(state, rules) : null;
  // (Under "Ana attacks you" the sentence is the short one: on a phone the long one took both rows and pushed the attackers' names out.)
  const brief = attack && plain ? combatStopWords(state, true, toCome) ?? plain : plain;
  if (attack && brief) return { ...attack, detail: join(brief, attack.detail), ...(attack.names ? { names: { ...attack.names, before: `${brief} · ${attack.names.before}` } } : {}) };
  if (attack) return !stop ? attack : { ...attack, detail: join(attack.detail, stop), ...(attack.names ? { names: { ...attack.names, after: `${attack.names.after} · ${stop}` } } : {}) };
  if (goneEvent) return goneEvent;
  // (No card beside it: one picture would read as the one thing they did.)
  if (recap && state.activeSeat === SEAT && !own) return { kind: 'recap', key: `recap:${recap.key}`, tone: 'calm', title: recap.title, detail: recap.detail, iid: null };
  const theirs = others && state.activeSeat !== SEAT;
  const turn = theirs ? tw('bar.theirTurn', { name: nameOf(state, state.activeSeat) }) : '';
  const tone: EventTone = called ? 'act' : 'calm';
  const choosing = choosingWords(state);
  const ask = stop || (choosing ?? '');
  if (play) return { kind: 'play', hold: true, tone, title: play.caption, detail: choosing ?? (stop || join(turn, ask)), iid: play.iid && state.cards[play.iid] ? play.iid : null };
  const combat = rules ? combatEvent(state, rules) : null;
  if (combat) return { ...combat, ...(uses.length && plain ? { iid: last[0] } : {}), tone, hold: combat.hold || !!stop || !!choosing, detail: choosing ? join(choosing, combat.detail) : plain ? join(plain, combat.detail) : join(combat.detail, ask) };
  if (stop) {
    const step = stepOf(state), then = thenWhat(state);
    return { kind: 'turn', hold: true, tone, title: step ? capital(step) : tw('bar.yourPriority'), detail: step ? `${capital(tw('passingOn.ask'))}${then ? `, ${then}` : ''}` : turn, iid: null };
  }
  if (!choosing || !others) return null;
  return { kind: 'turn', hold: true, tone, title: turn || tw('label.yourTurn'), detail: choosing, iid: null };
}
