/**
 * LABS (M2) — the rules debates with the players' fixes over them (docs/ROAST_ACCURACY_DEC24.md §12).
 *
 * The analysis' debates stay as they came (match_narrations.rules_debates). A player's version is a
 * fix like any other (narration_corrections), and what the rules say about that version is kept with
 * it, so undo brings back the old debate and its old ruling together.
 *
 * A ruling answers a debate about certain plays. When one of those plays is fixed later, the ruling
 * no longer counts: it is left out until the debate is checked again (`stale`). Pure.
 */
import type { NarrationRulesDebate } from '@/db/schema';
import type { FixBasis } from '@/services/recording/grounding';
import { type Correction, type Play, inOrder, normalizeCard } from '@/services/recording/plays';

export type ShownDebate = { id: string } & NarrationRulesDebate & {
    /** What it said before the first fix. */
    original?: { question: string; argued?: string; outcome: string };
    /** A player added it. */
    added?: boolean;
    /** Who made the newest change, as given in `Correction.created_by`; '' = someone no longer there. */
    edited_by?: string;
    /** That change only followed a fix of the plays. */
    follows?: boolean;
    basis?: FixBasis;
    /** A play it is about was fixed after the last check: the old ruling is left out. */
    stale?: boolean;
    can_undo?: boolean;
    /** Server only: the fix that holds this version (and its ruling). Null = the original. */
    fix_id?: string | null;
  };

/** Whole words only: "Path" is not "Pathway". */
export function mentions(text: string, name: string | null | undefined): boolean {
  if (!name) return false;
  const n = normalizeCard(name);
  return n.length > 2 && ` ${normalizeCard(text)} `.includes(` ${n} `);
}

/** The text names the card, one of its faces, or what comes before its comma ("Prossh"). */
export const namesCard = (text: string, card: string | null | undefined): boolean =>
  !!card && card.split('//').some((f) => mentions(text, f) || (f.includes(',') && mentions(text, f.split(',')[0])));

export function showDebates(
  original: NarrationRulesDebate[],
  corrections: Correction[],
  plays: Play[],
): { debates: ShownDebate[]; removed: { id: string; question: string; by: string; follows?: boolean }[] } {
  const ordered = inOrder(corrections);
  const byId = new Map<string, ShownDebate>(original.map((d, i) => [String(i), { ...d, id: String(i), fix_id: null }]));
  /** When the shown version was written; '' = with the recap. */
  const since = new Map<string, string>();
  const removed = new Map<string, { id: string; question: string; by: string; follows?: boolean }>();
  for (const c of ordered) {
    const old = byId.get(c.target);
    if (c.kind === 'debate_delete') {
      if (old) removed.set(c.target, { id: c.target, question: old.question, by: c.created_by, ...(c.patch.follows ? { follows: true } : {}) });
    } else if ((c.kind === 'debate' && old) || c.kind === 'debate_add') {
      const { question = '', argued, outcome = '', ruling, follows, basis } = c.patch;
      const added = old ? old.added : true;
      byId.set(c.target, {
        id: c.target,
        question,
        outcome,
        ...(argued ? { argued } : {}),
        ...(ruling ? { ruling } : {}),
        ...(added ? { added: true } : { original: old!.original ?? { question: old!.question, ...(old!.argued ? { argued: old!.argued } : {}), outcome: old!.outcome } }),
        edited_by: c.created_by,
        ...(follows ? { follows: true } : {}),
        ...(basis ? { basis } : {}),
        fix_id: c.id,
      });
      since.set(c.target, c.created_at);
      removed.delete(c.target);
    }
  }

  // The cards of every fixed line, before and after, and when it was fixed.
  const was = new Map(plays.map((p) => [p.id, [p.card, p.target_card]]));
  const changed: { at: string; cards: (string | null)[] }[] = [];
  for (const c of ordered) {
    if (c.kind !== 'play' && c.kind !== 'add' && c.kind !== 'delete') continue;
    const before = was.get(c.target) ?? [];
    const after = [c.patch.card ?? before[0] ?? null, c.patch.target_card ?? before[1] ?? null];
    was.set(c.target, after);
    changed.push({ at: c.created_at, cards: [...before, ...after] });
  }

  const debates = [...byId.values()]
    .filter((d) => !removed.has(d.id))
    .map((d) => {
      const from = [since.get(d.id) ?? '', d.ruling?.checked_at ?? ''].sort().at(-1)!;
      const text = `${d.question} ${d.argued ?? ''} ${d.outcome}`;
      if (!changed.some((c) => c.at > from && c.cards.some((card) => namesCard(text, card)))) return d;
      const { ruling: _old, ...rest } = d;
      return { ...rest, stale: true };
    });
  return { debates, removed: [...removed.values()] };
}

// ─── Who may take a fix back ─────────────────────────────────────────────────

/** Everything the tap that last touched `target` stored. */
export function tapOf(corrections: Correction[], target: string): Correction[] {
  const last = inOrder(corrections).filter((c) => c.target === target && c.kind !== 'speaker').at(-1);
  return last ? corrections.filter((c) => c.created_at === last.created_at && c.created_by === last.created_by) : [];
}

/** Debates the app wrote again by itself because of the fix before them. */
const onlyFollows = (tap: Correction[]) => tap.every((c) => c.kind.startsWith('debate') && c.patch.follows);

/**
 * What one undo takes back: the tap, and the debates the app updated right after because of it.
 * `target` = the newest change of that line or debate; without it, `by`'s last fix.
 */
export function undoOf(corrections: Correction[], by: string, target?: string): Correction[] {
  const first = target ? tapOf(corrections, target)[0] : inOrder(corrections).filter((c) => c.created_by === by).at(-1);
  if (!first) return [];
  const author = first.created_by;
  const times = [...new Set(corrections.filter((c) => c.created_by === author).map((c) => c.created_at))].sort();
  const at = (t: string) => corrections.filter((c) => c.created_by === author && c.created_at === t);
  let i = times.indexOf(first.created_at);
  // "Undo my last fix" right after the app updated a debate means the fix itself.
  if (!target) while (i > 0 && onlyFollows(at(times[i]))) i--;
  let tap = at(times[i]);
  for (let j = i + 1; j < times.length && onlyFollows(at(times[j])); j++) tap = [...tap, ...at(times[j])];
  return tap;
}

/** The players whose plays or debates a tap changed: who had the line before, who has it now. */
export function touched(tap: Correction[], plays: Play[], debates: { id: string; text: string }[], seats: string[]): string[] {
  const names = new Set<string>();
  for (const c of tap) {
    if (c.kind.startsWith('debate')) {
      const text = `${debates.find((d) => d.id === c.target)?.text ?? ''} ${c.patch.question ?? ''} ${c.patch.argued ?? ''} ${c.patch.outcome ?? ''}`;
      for (const s of seats) if (mentions(text, s)) names.add(s);
    } else if (c.kind === 'play' || c.kind === 'add' || c.kind === 'delete') {
      const before = plays.find((p) => p.id === c.target);
      for (const n of [before?.actor, before?.result_owner, c.patch.actor, c.patch.result_owner]) if (n) names.add(n);
    } else if (c.kind === 'cause' && c.patch.source_player) names.add(c.patch.source_player);
  }
  return [...names];
}
