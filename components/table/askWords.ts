/**
 * What the rules engine says, in a player's words — changed only as it is DRAWN. The engine's own text
 * stays as it is in the state: the computer player reads it (rules/ai), and so do the logs.
 */
import { type Ask, askOf, askTitle, plainWords, renderAsk } from './askData';
import { changedWords, whyWords } from './refusalWords';
import { tw } from './words';

export { plainWords };

export type AskKind = 'attack' | 'block' | 'other';

/** What kind of question this is, from the engine's own words. */
export function askKind(text: string): AskKind {
  if (/\battack\b.*\bwith which creatures\?/i.test(text)) return 'attack';
  if (/\bblock with which creatures\?/i.test(text)) return 'block';
  return 'other';
}

const SHAPES: [RegExp, string][] = [
  [/^attack (.+) with which creatures\?$/i, 'ask.attackWho'],
  [/^attack with which creatures\?$/i, 'ask.attack'],
  [/^block with which creatures\?$/i, 'ask.block'],
  [/^(.+) blocks which attacker\?$/i, 'ask.blocksWhich'],
  [/^(.+) attacks whom\?$/i, 'ask.attacksWhom'],
  [/^(.+), target which player\?$/i, 'ask.targetPlayer'],
  [/^choose X for (.+)$/i, 'ask.chooseX'],
  [/^kick (.+)\?$/i, 'ask.kick'],
  // (What it is for may have brackets of its own: "Volley — any target (deal 4 damage divided as you choose …)".)
  [/^choose a target for (.+?) \(before its cost is paid\)(.*)$/i, 'ask.targetBeforeCost'],
  [/^choose a target for (.+)$/i, 'ask.targetFor'],
  [/^order your triggers\b.*$/i, 'ask.orderTriggers'],
  [/^discard (\d+) — your maximum hand size is (\d+)$/i, 'ask.handSize'],
];

/** "You: attack Computer with which creatures?" → "Which creatures attack Computer?". `you`: this phone's seat's name. `ask`: the question as data, when the engine sent it (askData.ts). */
export function askWords(text: string, you?: string, ask?: Ask | null): string {
  const sent = ask ? askTitle(ask) : null;
  if (sent) return sent;
  let s = plainWords(text);
  // A declaration the rules refused is asked again with why in front: "Not allowed: … . You: attack with …".
  const again = you && s.startsWith('Not allowed: ') ? s.indexOf(`. ${you}: `) : -1;
  if (again > 0) return `${tw('pick.refused', { why: whyWords(s.slice(13, again)) })}. ${askWords(s.slice(again + 2), you)}`;
  if (you && s.startsWith(`${you}: `)) s = s.slice(you.length + 2);
  for (const [re, key] of SHAPES) {
    const m = s.match(re);
    if (m) return tw(key, { name: (m[1] ?? '').trim(), max: m[2] ?? '' });
  }
  const known = askOf(s);
  return (known && renderAsk(known)) || s.charAt(0).toUpperCase() + s.slice(1);
}

/** The line under a question's title: what sort of choice it is. */
export function askSub(text: string, kind: string | undefined, order: boolean): string {
  const k = askKind(text);
  if (k !== 'other') return tw(k === 'attack' ? 'ask.subAttack' : 'ask.subBlock');
  if (kind === 'targets') return tw('ask.subTarget');
  return tw(order ? 'ask.subOrder' : 'ask.sub');
}

/**
 * The engine's notes that ask the players to DO something. It words every one of those as "… by hand", "check …"
 * or "the engine can't / doesn't …" (rules/engine/live.ts asInstruction); the rest only report what it did.
 * One more is shown: a trigger with no legal target (603.3d), or it looks as if the card did nothing.
 */
export function notesToDo(notes: string[]): string[] {
  return notes.filter((n) => !/^By hand: /.test(n) && /by hand|no legal target, so the trigger is removed|\bcheck\b|the engine |keep it in mind|\bremember\b/i.test(n)).map(plainWords);
}

/** What the engine did by itself that a player must hear about: it changed a declaration, an unpaid attacker stayed home, a step was skipped. */
export function notesChanged(notes: string[]): string[] {
  return [...new Set(notes.flatMap((n) => changedWords(plainWords(n)) ?? []))];
}
