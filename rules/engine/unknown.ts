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
import type { CardDef, TableState } from '@/game/types';
import type { CardBehaviour, ReplacementEffect } from '../behaviour/types';
import { isModalDfc } from './halves';
import { leftToPlayers } from './replaceTable';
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
    // A replacement effect no code carries out as it is written (rules/engine/replaceTable.ts).
    const left = o.kind === 'replacement' && o.effect ? leftToPlayers(o.effect as ReplacementEffect, o.condition !== undefined) : null;
    if (left) { out.push(left); return; }
    Object.values(o).forEach(walk);
  };
  walk(b.faces);
  const parts = [...new Set(out)];
  partsCache.set(b, parts);
  return parts;
}

/**
 * Keyword abilities the reader knows by name and the engine has no handling for (no deck card has
 * them): the one place that says so, as the card is cast or enters, instead of a silent nothing.
 * Take a name off this list when the keyword gets built.
 */
const NOT_RUN: Record<string, string> = {
  // 702.52–702.150: names that were kept as keywords and never said (B13b-09, B13c-08).
  graft: '702.58', bloodthirst: '702.54', haunt: '702.55', recover: '702.59', ripple: '702.60', vanishing: '702.63',
  absorb: '702.64', 'aura swap': '702.65', fortify: '702.67', frenzy: '702.68', gravestorm: '702.69', poisonous: '702.70', transfigure: '702.71',
  prowl: '702.76', reinforce: '702.77', soulbond: '702.95', scavenge: '702.97', unleash: '702.98', cipher: '702.99', extort: '702.101',
  tribute: '702.104', exploit: '702.110', awaken: '702.113', ingest: '702.115', assist: '702.132', encore: '702.141', demonstrate: '702.144',
  compleated: '702.150',
  casualty: '702.153', enlist: '702.154', 'read ahead': '702.155', ravenous: '702.156', 'living metal': '702.161',
  'more than meets the eye': '702.162', 'for mirrodin!': '702.163', craft: '702.167', freerunning: '702.173', harmonize: '702.180',
  mobilize: '702.181', 'job select': '702.182', mayhem: '702.187', 'web-slinging': '702.188', increment: '702.191', paradigm: '702.192', teamwork: '702.194',
  storied: '702.195', 'beam me up': '702.196',
  rampage: '702.23', flanking: '702.25', buyback: '702.27', echo: '702.30', fading: '702.32', amplify: '702.38', provoke: '702.39',
  modular: '702.43', sunburst: '702.44', soulshift: '702.46', splice: '702.47', epic: '702.50',
  // 702.140, 731: no mutate cast and no merged permanents (cast it as a plain creature, or merge by hand).
  mutate: '702.140',
};
/** "rampage 2 (702.23)", "trample over planeswalkers (702.19c)", "a second enchant ability (702.5c)": what the engine won't do for this card. */
export function idleKeywords(b: CardBehaviour): string[] {
  const out: string[] = [];
  for (const f of b.faces) {
    let enchants = 0;
    for (const a of f.abilities) {
      if (a.kind !== 'keyword') continue;
      const n = a.name.toLowerCase();
      if (NOT_RUN[n]) out.push(`${n}${a.param ? ` ${a.param.replace(/\.$/, '')}` : ''} (${NOT_RUN[n]})`);
      // 702.19c: read as plain trample: the excess goes to the planeswalker's controller only by hand.
      else if (n === 'trample' && /^over planeswalkers/i.test(a.param ?? '')) out.push('trample over planeswalkers (702.19c; the engine treats it as plain trample)');
      // 702.5c: only the first "enchant" line is checked.
      else if (n === 'enchant' && ++enchants === 2) out.push(`a second enchant ability, "enchant ${a.param ?? ''}" (702.5c; only the first is checked)`);
    }
  }
  return [...new Set(out)];
}

const withoutReminder =(text: string) => text.replace(/\([^)]*\)/g, '').trim();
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
  const idle = idleKeywords(b);
  if (idle.length && !parts.length) return `${def.name} has ${idle.join(', ')}: the engine doesn't run ${idle.length > 1 ? 'these abilities' : 'this ability'} yet — do what ${idle.length > 1 ? 'they say' : 'it says'} by hand`;
  // (Both, when it has both: an idle keyword is never hidden behind an unread part.)
  if (parts.length) return`${def.name}: the engine doesn't know part of this card yet — do it by hand: "${short(parts[0])}"${parts.length > 1 ? ` (+${parts.length - 1} more)` : ''}${idle.length ? `; it also has ${idle.join(', ')}, which the engine doesn't run yet` : ''}`;
  return null;
}

/**
 * The note for a card at the table, or null. Nothing for a face-down one (708.2: nobody is told what it is), nor for a
 * card this phone can't see. `b`: its behaviour, when the caller has it already.
 */
export function unknownNoteAt(table: TableState, iid: string, behaviourOf: (defId: string) => CardBehaviour | null, b?: CardBehaviour | null): string | null {
  const card = table.cards[iid];
  if (!card || card.faceDown) return null;
  const id = card.copyOf ?? card.defId;
  const def = table.defs[id];
  let known = b === undefined ? behaviourOf(id) : b;
  // 712.6e: a modal double-faced permanent has only the face that is up: what the engine can't read on the other one doesn't matter here.
  if (known && known.faces.length > 1 && isModalDfc(def) && table.players.some((p) => p.zones.battlefield.includes(iid)) && known.faces[card.faceIndex]) known = { ...known, faces: [known.faces[card.faceIndex]] };
  return unknownNote(def, known);
}
