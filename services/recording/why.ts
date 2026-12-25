/**
 * LABS (M2) — "Why does it say this?": what a line or a part of the recap was based on, in facts the
 * screen puts into words (locales `why.*`), and the stacks drawn under it.
 *
 * Uses only what the server already returned to this person, so the publish rule for quotes
 * (publishQuotes.ts) holds here without another check. Pure.
 */
import type { Narration } from '@/services/narration';
import { type Play, type PlayAction, type ShownPlay, normalizeCard } from '@/services/recording/plays';

export type Reason = { key: string; params?: Record<string, string | number> };

/** The voice behind a line, as the recap (with the players' fixes) maps it. */
type Voices = Pick<Narration, 'speakers' | 'transcript_gone'>;

export function whyLine(p: ShownPlay, n: Voices): Reason[] {
  const out: Reason[] = [];
  if (p.added) out.push(p.fixed_by ? { key: 'addedBy', params: { player: p.fixed_by } } : { key: 'added' });
  else if (p.corrected) out.push(p.fixed_by ? { key: 'fixedBy', params: { player: p.fixed_by } } : { key: 'fixed' });
  if (p.added) return out;

  if (p.source === 'recap') out.push({ key: 'fromRecap' });
  else if (p.quote) {
    out.push({ key: 'heard', params: { quote: p.quote } });
    const voice = p.speaker ? n.speakers.find((s) => s.label === p.speaker)?.player : null;
    if (voice) out.push({ key: p.actor_is_speaker ? 'voiceOwn' : 'voiceOther', params: { player: voice } });
    else out.push({ key: 'voiceUnknown' });
  } else out.push({ key: n.transcript_gone ? 'gone' : 'noQuote' });

  if (p.learned && p.actor) out.push({ key: 'learned', params: { player: p.actor } });
  const deck = deckReason(p);
  if (deck) out.push(deck);
  if (!p.corrected && !p.learned) {
    if (!p.actor) out.push({ key: 'noPlayer' });
    out.push({ key: p.confidence >= 0.8 ? 'sure' : p.confidence >= 0.6 ? 'fairlySure' : 'notSure', params: { percent: Math.round(p.confidence * 100) } });
  }
  return out;
}

function deckReason(p: ShownPlay): Reason | null {
  if (!p.card) return null;
  const who = p.candidates?.length ? p.candidates : p.holders ?? [];
  if (who.length === 1) return { key: p.deck_fixed ? 'deckDecided' : 'deckOnly', params: { player: who[0], card: p.card } };
  if (who.length > 1) return { key: 'deckSeveral', params: { players: who.join(', '), card: p.card } };
  return null;
}

// ─── Stacks ──────────────────────────────────────────────────────────────────

/** What a spell leaves behind; linked to it by its card when the line has no link of its own. */
const RESULT_LINES: ReadonlySet<PlayAction> = new Set(['token', 'resolve', 'tutor', 'exile', 'destroy', 'return', 'draw']);
const SPELL_LINES: ReadonlySet<PlayAction> = new Set(['cast', 'counter', 'activate', 'trigger', 'copy']);
/** How far back a result looks for the spell it came from. */
const LOOK_BACK = 8;

function parentIndex(plays: Play[], i: number): number {
  const p = plays[i];
  if (p.responds_to) return plays.findIndex((q) => q.id === p.responds_to);
  if (!RESULT_LINES.has(p.action) || !p.card) return -1;
  const card = normalizeCard(p.card);
  for (let j = i - 1; j >= Math.max(0, i - LOOK_BACK); j--) {
    if (SPELL_LINES.has(plays[j].action) && plays[j].card && normalizeCard(plays[j].card!) === card) return j;
  }
  return -1;
}

export type StackLine<P extends Play = ShownPlay> = { play: P; depth: number };

/**
 * The lines in order, with the ones that belong to one stack together: each answer or result under
 * the line it answers. A play on its own is a group of one.
 */
export function groupStacks<P extends Play>(plays: P[]): StackLine<P>[][] {
  const parent = plays.map((_, i) => parentIndex(plays, i));
  const root = (i: number): { at: number; depth: number } => {
    const seen = new Set([i]);
    let at = i;
    let depth = 0;
    while (parent[at] >= 0 && !seen.has(parent[at])) {
      at = parent[at];
      seen.add(at);
      depth++;
    }
    return { at, depth };
  };
  const groups = new Map<number, StackLine<P>[]>();
  plays.forEach((play, i) => {
    const r = root(i);
    // Two lines that point at each other have no first one: each stands alone.
    const loop = parent[r.at] >= 0;
    const key = loop ? i : r.at;
    groups.set(key, [...(groups.get(key) ?? []), { play, depth: loop ? 0 : r.depth }]);
  });
  return [...groups.values()];
}

export function stackOf<P extends Play>(plays: P[], id: string): StackLine<P>[] {
  return groupStacks(plays).find((g) => g.some((l) => l.play.id === id)) ?? [];
}

// ─── A paragraph or key moment ───────────────────────────────────────────────

/** Whole words only: "Path" is not "Pathway". */
function mentions(text: string, name: string | null | undefined): boolean {
  if (!name) return false;
  const n = normalizeCard(name);
  return n.length > 2 && ` ${normalizeCard(text)} `.includes(` ${n} `);
}

/**
 * The lines and log causes a part of the recap tells: those read from it, those whose card it names
 * (or the card's name before the comma: "Prossh"), and the rest of their stacks.
 */
export function behindPart(partId: string, text: string, n: Pick<Narration, 'plays' | 'annotations'>) {
  const plays = n.plays ?? [];
  const named = (card: string | null) => !!card && card.split('//').some((f) => mentions(text, f) || (f.includes(',') && mentions(text, f.split(',')[0])));
  const hit = new Set(plays.filter((p) => p.part === partId || named(p.card)).map((p) => p.id));
  const groups = groupStacks(plays).filter((g) => g.some((l) => hit.has(l.play.id)));
  return { groups, causes: n.annotations.filter((a) => named(a.source_card)) };
}
