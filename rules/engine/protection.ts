/**
 * Protection (702.16) and "hexproof from" (702.11d), read in one place.
 *
 * A permanent or player with protection from a quality (a colour, a card type, "everything",
 * a player…) has four things happen, "DEBT":
 *   Damage    from sources with the quality is prevented                       (702.16e)
 *   Enchant / Equip / Fortify: such Auras, Equipment, Fortifications fall off  (702.16c-d, 704.5m-n)
 *   Block     it can't be blocked by creatures with the quality                (702.16f)
 *   Target    it can't be the target of spells with the quality, or of abilities
 *             from sources with the quality                                    (702.16b)
 *
 * The keyword reaches the engine as a string ("protection from red", "protection from the chosen
 * color", "hexproof from blue"): printed keywords carry their parameter (characteristics.ts
 * `printedKeywords`) and granted ones are written out. This file turns the string into qualities
 * and answers "does this source have the quality?". Each site (combat blocks, damage, targets,
 * the attachment state-based actions) asks here.
 */
import type { SeatId } from '@/game/types';
import type { RulesOverlay } from '../state/overlay';
import type { ObjInfo } from './objects';
import type { BehaviourOf, EngineView } from './run';
import { liveStatics, covers } from './statics';

export type Quality =
  | { kind: 'everything' }
  /** A colour code: W U B R G. */
  | { kind: 'color'; color: string }
  | { kind: 'colorless' }
  | { kind: 'multicolored' }
  | { kind: 'monocolored' }
  /** A card type or subtype, lower case, singular ("creature", "artifact", "dragon"). */
  | { kind: 'type'; type: string }
  /** "protection from each opponent" (seen from the holder's controller). */
  | { kind: 'opponents' }
  | { kind: 'player'; seat: SeatId }
  /** "protection from mana value 3 or less" (702.16a: any characteristic value). */
  | { kind: 'mana_value'; op: '<=' | '>=' | '='; value: number }
  /** Words the engine can't judge: never treated as protection, said to the players instead. */
  | { kind: 'unknown'; text: string };

/** What a source of damage, a blocker, a spell or an attachment is, as far as qualities go. */
export interface QualitySource { colors: string[]; typeLine: string; controller: SeatId; manaValue?: number }

/** What an "as it enters, choose …" made, by kind ('color': "white", 'card_type': "creature"). */
export type Chosen = Record<string, string>;

const COLOR: Record<string, string> = { white: 'W', blue: 'U', black: 'B', red: 'R', green: 'G' };
const COLOR_WORD: Record<string, string> = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
const SINGULAR: Record<string, string> = { sorceries: 'sorcery', elves: 'elf', wolves: 'wolf', dwarves: 'dwarf', werewolves: 'werewolf', mice: 'mouse', oxen: 'ox' };

const singular = (w: string) => SINGULAR[w] ?? (/ies$/.test(w) ? `${w.slice(0, -3)}y` : /[^s]s$/.test(w) ? w.slice(0, -1) : w);

/** One "from …" part to qualities. */
function qualityOf(part: string, chosen?: Chosen | null): Quality[] {
  const p = part.trim().toLowerCase().replace(/\.$/, '');
  if (!p) return [];
  if (p === 'everything') return [{ kind: 'everything' }];
  if (COLOR[p]) return [{ kind: 'color', color: COLOR[p] }];
  if (p === 'each color' || p === 'all colors') return Object.values(COLOR).map((color) => ({ kind: 'color', color }));
  if (p === 'colorless') return [{ kind: 'colorless' }];
  if (p === 'multicolored') return [{ kind: 'multicolored' }];
  if (p === 'monocolored') return [{ kind: 'monocolored' }];
  if (p === 'the chosen color' || p === 'the chosen colour') {
    const c = chosen?.color?.toLowerCase();
    const code = c ? COLOR[c] ?? (COLOR_WORD[c.toUpperCase()] ? c.toUpperCase() : undefined) : undefined;
    return [code ? { kind: 'color', color: code } : { kind: 'unknown', text: p }];
  }
  if (p === 'the chosen card type' || p === 'the chosen type' || p === 'the chosen creature type') {
    const t = p === 'the chosen card type' ? chosen?.card_type : chosen?.creature_type ?? chosen?.card_type;
    return [t ? { kind: 'type', type: singular(t.toLowerCase()) } : { kind: 'unknown', text: p }];
  }
  if (p === 'the chosen player') {
    const s = chosen?.player ?? chosen?.opponent;
    return [s !== undefined && /^-?\d+$/.test(s) ? { kind: 'player', seat: Number(s) } : { kind: 'unknown', text: p }];
  }
  if (p === 'each opponent' || p === 'your opponents' || p === 'opponents' || p === 'each of your opponents') return [{ kind: 'opponents' }];
  const mv = /^mana value (\d+)(?: or (less|greater))?$/.exec(p);
  if (mv) return [{ kind: 'mana_value', op: mv[2] === 'less' ? '<=' : mv[2] === 'greater' ? '>=' : '=', value: Number(mv[1]) }];
  // "creatures", "artifacts", "Dragons", "instants": one word, a card type or a subtype.
  if (/^[a-z'-]+$/.test(p)) return [{ kind: 'type', type: singular(p) }];
  return [{ kind: 'unknown', text: p }];
}

/**
 * The qualities of one keyword string, or null when it isn't `word` ("protection" / "hexproof").
 * "protection from red and from white", "protection from red, from blue", "protection from each color".
 */
export function qualitiesOfKeyword(keyword: string, word: 'protection' | 'hexproof', chosen?: Chosen | null): Quality[] | null {
  const m = new RegExp(`^${word}\\s+from\\s+(.+)$`, 'i').exec(keyword.trim());
  if (!m) return null;
  return m[1].split(/\s*,\s*(?:and\s+)?(?:from\s+)?|\s+and\s+(?:from\s+)?/i).flatMap((part) => qualityOf(part, chosen));
}

/** Every quality the keyword strings give for `word`. */
export function qualitiesOf(keywords: readonly string[], word: 'protection' | 'hexproof', chosen?: Chosen | null): Quality[] {
  return keywords.flatMap((k) => qualitiesOfKeyword(k, word, chosen) ?? []);
}

/** Does `src` have the quality? `holder`: the controller of the protected permanent, or the protected player. */
export function fitsQuality(q: Quality, src: QualitySource, holder: SeatId): boolean {
  switch (q.kind) {
    case 'everything': return true;
    case 'color': return src.colors.includes(q.color);
    case 'colorless': return src.colors.length === 0;
    case 'multicolored': return src.colors.length > 1;
    case 'monocolored': return src.colors.length === 1;
    case 'type': return new RegExp(`\\b${q.type.replace(/[^a-z'-]/g, '')}\\b`, 'i').test(src.typeLine);
    case 'opponents': return src.controller !== holder;
    case 'player': return src.controller === q.seat;
    // (202.3a: no mana cost is mana value 0.)
    case 'mana_value': { const v = src.manaValue ?? 0; return q.op === '<=' ? v <= q.value : q.op === '>=' ? v >= q.value : v === q.value; }
    case 'unknown': return false;
  }
}

/** The first quality `src` has, or null. */
export function qualityHit(qualities: Quality[], src: QualitySource, holder: SeatId): Quality | null {
  return qualities.find((q) => fitsQuality(q, src, holder)) ?? null;
}

/** "protection from white", for the words shown to players. */
export function qualityWords(q: Quality): string {
  switch (q.kind) {
    case 'everything': return 'everything';
    case 'color': return COLOR_WORD[q.color] ?? q.color;
    case 'colorless': case 'multicolored': case 'monocolored': return q.kind;
    case 'type': return `${q.type}s`.replace(/ys$/, 'ies');
    case 'opponents': return 'each opponent';
    case 'player': return 'the chosen player';
    case 'mana_value': return `mana value ${q.value}${q.op === '<=' ? ' or less' : q.op === '>=' ? ' or greater' : ''}`;
    case 'unknown': return q.text;
  }
}

export const sourceOf = (o: Pick<ObjInfo, 'colors' | 'typeLine' | 'controller' | 'manaValue'>): QualitySource => ({ colors: o.colors ?? [], typeLine: o.typeLine ?? '', controller: o.controller, ...(o.manaValue !== undefined ? { manaValue: o.manaValue } : {}) });

/** What the permanent chose as it entered or as an ability resolved (it remembers it on its card, 607). */
export function chosenOf(table: EngineView['table'] | undefined, iid: string | null | undefined): Chosen | null {
  if (!table || !iid) return null;
  return table.cards[iid]?.chosen ?? null;
}

const needsChoice = (k: string) => /\bthe chosen\b/i.test(k);

/**
 * The choice a "… the chosen colour" keyword on `iid` refers to, without the statics: its own, else
 * the choice of something attached to it (an Aura or Equipment that grants the keyword).
 */
function nearChoice(view: { table: EngineView['table']; overlay?: RulesOverlay }, iid: string): Chosen | null {
  const own = chosenOf(view.table, iid);
  if (own) return own;
  for (const p of view.table.players) for (const x of p.zones.battlefield) {
    if (view.table.cards[x]?.attachedTo === iid) { const c = chosenOf(view.table, x); if (c) return c; }
  }
  return null;
}

/**
 * A permanent's protection (or hexproof-from) qualities from its keywords now. `behaviourOf` lets
 * "the chosen colour" follow the static ability that grants it (a creature that gives the others
 * "protection from the chosen color": the choice is the granting permanent's).
 */
export function permanentQualities(
  view: { table: EngineView['table']; overlay?: RulesOverlay }, keywords: readonly string[], iid: string, word: 'protection' | 'hexproof' = 'protection',
  opts: { behaviourOf?: BehaviourOf; chars?: (iid: string) => ObjInfo | null } = {},
): Quality[] {
  const out: Quality[] = [];
  for (const k of keywords) {
    if (!k.toLowerCase().startsWith(`${word} from`)) continue;
    let chosen: Chosen | null = null;
    if (needsChoice(k)) {
      chosen = nearChoice(view, iid);
      const me = opts.chars?.(iid);
      if (!chosen && opts.behaviourOf && view.overlay && me) {
        for (const s of liveStatics({ table: view.table, overlay: view.overlay }, opts.behaviourOf)) {
          if (s.effect.kind !== 'grant_all' || !s.effect.keywords.some((x) => x.toLowerCase() === k.toLowerCase())) continue;
          if (covers(s.effect.what, me, s) !== true) continue;
          chosen = chosenOf(view.table, s.sourceIid);
          if (chosen) break;
        }
      }
    }
    out.push(...(qualitiesOfKeyword(k, word, chosen) ?? []));
  }
  return out;
}

const whoCovers = (who: string, seat: SeatId, controller: SeatId) =>
  who === 'you' ? seat === controller
    : who === 'opponent' || who === 'each_opponent' || who === 'opponents' ? seat !== controller
      : who === 'each_player' || who === 'any' || who === 'all' || who === 'everyone';

/** A player's keywords with the permanent whose static ability gives each (null: a resolved spell or ability). */
function playerKeywordSources(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): { keyword: string; source: string | null }[] {
  const out: { keyword: string; source: string | null }[] = [];
  // One-shot player effects ("you gain protection from everything until your next turn"): kept by the overlay.
  const effects = (view.overlay as { playerEffects?: { seat: number; keywords?: string[] }[] }).playerEffects ?? [];
  for (const e of effects) if (e.seat === seat) for (const keyword of e.keywords ?? []) out.push({ keyword: keyword.toLowerCase(), source: null });
  // "You have hexproof", "you have protection from the chosen card type": static abilities of permanents.
  for (const s of liveStatics(view, behaviourOf)) {
    if (s.effect.kind !== 'grant_player' || !s.certain) continue;
    if (!view.table.players.some((p) => p.zones.battlefield.includes(s.sourceIid))) continue;
    if (!whoCovers(String(s.effect.who), seat, s.controller)) continue;
    for (const keyword of s.effect.keywords) out.push({ keyword: keyword.toLowerCase(), source: s.sourceIid });
  }
  return out;
}

/** The keywords a player has now ("hexproof", "protection from everything", "shroud"). */
export function playerKeywords(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId): string[] {
  return [...new Set(playerKeywordSources(view, behaviourOf, seat).map((x) => x.keyword))];
}

/** A player's protection (or hexproof-from) qualities. */
export function playerQualities(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, word: 'protection' | 'hexproof' = 'protection'): Quality[] {
  return playerKeywordSources(view, behaviourOf, seat).flatMap((x) => qualitiesOfKeyword(x.keyword, word, chosenOf(view.table, x.source)) ?? []);
}

/**
 * Can `by`'s spell or ability from `src` target the player `seat`? No when the player has shroud,
 * hexproof against an opponent, "hexproof from" or protection from a quality of the source
 * (702.16b, 702.11b-d, 702.18a). Returns the reason in words, or null when it can.
 */
export function playerUntargetable(view: EngineView, behaviourOf: BehaviourOf, seat: SeatId, by: SeatId, src: QualitySource | null): string | null {
  const kws = playerKeywordSources(view, behaviourOf, seat);
  if (!kws.length) return null;
  if (kws.some((k) => k.keyword === 'shroud')) return 'shroud';
  if (by !== seat && kws.some((k) => k.keyword === 'hexproof')) return 'hexproof';
  if (!src) return null;
  const prot = qualityHit(playerQualities(view, behaviourOf, seat, 'protection'), src, seat);
  if (prot) return `protection from ${qualityWords(prot)}`;
  const hex = by !== seat ? qualityHit(playerQualities(view, behaviourOf, seat, 'hexproof'), src, seat) : null;
  return hex ? `hexproof from ${qualityWords(hex)}` : null;
}

/**
 * Can `by`'s spell or ability from `src` target the permanent with these keywords? The reason it
 * can't, from protection (702.16b) or "hexproof from" (702.11d), or null. Plain hexproof and
 * shroud are judged where targets are (`shielded`).
 */
export function permanentUntargetable(
  view: { table: EngineView['table']; overlay?: RulesOverlay }, keywords: readonly string[], iid: string, holder: SeatId, by: SeatId, src: QualitySource | null,
  opts: { behaviourOf?: BehaviourOf; chars?: (iid: string) => ObjInfo | null } = {},
): string | null {
  if (!src || !keywords.some((k) => / from /i.test(k))) return null;
  const prot = qualityHit(permanentQualities(view, keywords, iid, 'protection', opts), src, holder);
  if (prot) return `protection from ${qualityWords(prot)}`;
  const hex = by !== holder ? qualityHit(permanentQualities(view, keywords, iid, 'hexproof', opts), src, holder) : null;
  return hex ? `hexproof from ${qualityWords(hex)}` : null;
}
