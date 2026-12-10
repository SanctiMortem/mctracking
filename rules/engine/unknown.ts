/**
 * Cards the engine doesn't know (fully) yet, so the table can say so instead of silently doing
 * nothing (never guess, never stay quiet):
 *
 *   - a card with text and no behaviour at all;
 *   - a card whose behaviour still has `unparsed` pieces;
 *   - a card waiting on the council's list (rules/data/behaviours/disputed.json: disputed readings,
 *     or blocked on vocabulary): the table runs the reader's draft of it, which may miss the point.
 *
 * `unknownNote` gives the one line for the notes, or null when the card is known.
 */
import type { CardDef } from '@/game/types';
import type { CardBehaviour } from '../behaviour/types';
import WAITING from '../data/behaviours/disputed.json';

interface Waiting { oracleId: string; name: string; missing?: string; question?: string }
const waiting = WAITING as unknown as { disputed?: Waiting[]; blocked?: Waiting[] };
const byId = new Map<string, Waiting>();
const byName = new Map<string, Waiting>();
for (const w of [...(waiting.disputed ?? []), ...(waiting.blocked ?? [])]) { byId.set(w.oracleId, w); byName.set(w.name.toLowerCase(), w); }

/** The council's open entry for this card, if it is waiting. */
export function waitingOn(def: Pick<CardDef, 'name' | 'oracleId'> | undefined): Waiting | null {
  if (!def) return null;
  return (def.oracleId ? byId.get(def.oracleId) : undefined) ?? byName.get(def.name.toLowerCase()) ?? null;
}

const partsCache = new WeakMap<CardBehaviour, string[]>();
/** The texts of a behaviour's `unparsed` pieces (abilities, effects, costs, trigger events). */
export function unparsedParts(b: CardBehaviour): string[] {
  const hit = partsCache.get(b);
  if (hit) return hit;
  const out: string[] = [];
  const walk = (v: unknown): void => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if ((o.kind === 'unparsed' || o.on === 'unparsed') && typeof o.text === 'string') { out.push(o.text); return; }
    Object.values(o).forEach(walk);
  };
  walk(b.faces);
  const parts = [...new Set(out)];
  partsCache.set(b, parts);
  return parts;
}

const withoutReminder = (text: string) => text.replace(/\([^)]*\)/g, '').trim();
const short = (s: string) => (s.length > 70 ? `${s.slice(0, 67)}…` : s);

/** The note for a card the engine can't run as written, or null (an accepted council record is off the waiting list). */
export function unknownNote(def: CardDef | undefined, b: CardBehaviour | null): string | null {
  if (!def || def.id.startsWith('token:')) return null;
  const text = withoutReminder([def.oracleText ?? '', ...(def.faces ?? []).map((f) => f.oracleText ?? '')].join('\n'));
  if (!b) return text ? `${def.name}: the engine doesn't know this card yet — do what it says by hand` : null;
  const w = b.source === 'reader' ? waitingOn(def) : null;
  if (w) return `${def.name}: the engine doesn't know this card fully yet${w.missing ? ` (${short(w.missing)})` : ''} — do what it says by hand where the engine doesn't`;
  // 502.2, 730: day and night aren't tracked: said, never silently ignored.
  if (b.faces.some((f) => f.abilities.some((a) => a.kind === 'keyword' && /^(daybound|nightbound)$/i.test(a.name)))) return `${def.name}: the engine doesn't track day and night — keep track of it by hand and transform daybound and nightbound permanents yourself (502.2)`;
  const parts = unparsedParts(b);
  if (parts.length) return `${def.name}: the engine doesn't know part of this card yet — do it by hand: "${short(parts[0])}"${parts.length > 1 ? ` (+${parts.length - 1} more)` : ''}`;
  return null;
}
