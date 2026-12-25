/**
 * A permanent's keywords and counters as small icons on the card, and as lines when the card is
 * tapped: "Lifelink · from Witch's Clinic · until end of turn", "Flying · printed", "3 loyalty".
 * Keywords come from the rules engine (layer 6, with what granted each one and for how long), so
 * temporary ones show too; with the engine off there are no keyword icons. Counters are read from
 * the card itself, anywhere it is: +1/+1 and -1/-1 counters as one "+2/+2" chip, others with a
 * glyph and a count.
 */
import { counterWords, fromWords, untilWords } from './stateWords';
import { tw } from './words';
import type { CardInstance, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { computeChars } from '@/rules/engine/characteristics';

import { seenName } from './linked';
import { MANA_GLYPHS } from './manaGlyphs';
import type { PtEngine } from './pt';

export interface KeywordIcon {
  /** The keyword in lower case ("first strike", "ward {2}", "protection from red"). */
  key: string;
  glyph: string;
  /** "Lifelink", "Ward {2}". */
  name: string;
  /** "printed", or the card whose effect gives it. */
  source: string;
  until?: string;
}

export interface CounterIcon {
  kind: string;
  glyph: string;
  /** What the chip says: "+2/+2", "3". */
  text: string;
  /** "2 +1/+1 counters", "3 loyalty counters". */
  line: string;
}

/**
 * A glyph from the Mana font (a private-use code point) is drawn in that font; anything else is
 * ordinary text. See docs/MANA_FONT.md.
 */
export const MANA_FONT = 'Mana';
export const isManaGlyph = (s: string): boolean => {
  const c = s.codePointAt(0) ?? 0;
  return c >= 0xe000 && c <= 0xf8ff;
};
/** "<glyph> rest of the line" → the glyph (when it's a Mana one) and the rest. */
export function splitGlyph(line: string): { glyph?: string; rest: string } {
  const first = String.fromCodePoint(line.codePointAt(0) ?? 32);
  return isManaGlyph(first) ? { glyph: first, rest: line.slice(first.length) } : { rest: line };
}

/** The Mana font's ability symbol for a keyword: "first strike" → ms-ability-first-strike, "protection from red" → ms-ability-protection-red. */
function manaKeyword(k: string): string | undefined {
  const slug = (t: string) => t.replace(/\{[^}]*\}/g, '').trim().replace(/\s+/g, '-');
  const colour = k.match(/^(protection|hexproof) from (white|blue|black|red|green)$/);
  if (colour) return MANA_GLYPHS[`ability-${colour[1]}-${colour[2]}`];
  const exact = MANA_GLYPHS[`ability-${slug(k)}`];
  if (exact) return exact;
  // "ward {2}", "annihilator 2", "toxic 1", "protection from artifacts": the keyword's own symbol.
  const words = slug(k).split('-');
  for (let n = words.length - 1; n > 0; n--) {
    const g = MANA_GLYPHS[`ability-${words.slice(0, n).join('-')}`];
    if (g) return g;
  }
  return undefined;
}

/** A counter's symbol in the Mana font ("loyalty" → ms-counter-loyalty; a "flying" counter → ms-ability-flying). */
function manaCounter(kind: string): string | undefined {
  const k = kind.toLowerCase();
  return MANA_GLYPHS[`counter-${k.replace(/\s+/g, '-')}`] ?? MANA_GLYPHS[`ability-${k.replace(/\s+/g, '-')}`];
}

/** Fallback glyphs for keywords the Mana font has no symbol for; anything else shows its first letters. */
const KEYWORD_GLYPHS: Record<string, string> = {
  flying: '🪶',
  trample: '🦏',
  lifelink: '♥',
  deathtouch: '☠',
  haste: '⚡',
  vigilance: '👁',
  'first strike': '🗡',
  'double strike': '⚔',
  menace: '😈',
  reach: '🏹',
  hexproof: '🔰',
  shroud: '🌫',
  indestructible: '💎',
  ward: '🔮',
  defender: '🧱',
  flash: '✨',
  protection: '🛡',
  infect: '☣',
  wither: '🥀',
  prowess: '🔥',
  fear: '👻',
  intimidate: '👻',
  shadow: '🌑',
  horsemanship: '🐎',
  skulk: '🐾',
  exalted: '⬆',
  annihilator: '🕳',
  persist: '↺',
  undying: '↻',
  toxic: '🧪',
  changeling: '🎭',
  'split second': '⏱',
  cascade: '🌊',
};

/** Fallback glyphs for counters the Mana font has no symbol for. */
const COUNTER_GLYPHS: Record<string, string> = {
  loyalty: '◆',
  charge: '🔋',
  poison: '☣',
  shield: '🛡',
  stun: '💫',
  finality: '⚰',
  time: '⏳',
  lore: '📜',
  oil: '🛢',
  quest: '🗺',
  fade: '🌘',
  age: '⌛',
  ice: '❄',
  level: '⇧',
  energy: '⚡',
  experience: '★',
  defense: '🛡',
  flying: '🪶',
  lifelink: '♥',
  deathtouch: '☠',
  trample: '🦏',
  vigilance: '👁',
  menace: '😈',
  reach: '🏹',
  hexproof: '🔰',
  indestructible: '💎',
  'first strike': '🗡',
  'double strike': '⚔',
};

/** Counters with rules of their own: the words shown beside the count. */
const COUNTER_RULES: Record<string, string> = { stun: 'status.stunCounter', shield: 'status.shieldCounter', finality: 'status.finalityCounter' };

const titleCase = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);

/** The glyph for a keyword ("ward {2}" → ward's, "protection from red" → protection from red's): the Mana font's symbol, else a fallback. */
export function keywordGlyph(key: string): string {
  const k = key.toLowerCase();
  const mana = manaKeyword(k);
  if (mana) return mana;
  if (KEYWORD_GLYPHS[k]) return KEYWORD_GLYPHS[k];
  const head = Object.keys(KEYWORD_GLYPHS).find((g) => k.startsWith(`${g} `));
  if (head) return KEYWORD_GLYPHS[head];
  return titleCase(k.replace(/[^a-z]/g, '').slice(0, 2));
}

/** A permanent's keywords as icons (engine on), each with where it came from. */
export function keywordIcons(state: TableState, iid: string, engine?: PtEngine): KeywordIcon[] {
  if (!engine || !state.players.some((p) => p.zones.battlefield.includes(iid))) return [];
  const c = computeChars({ table: state, overlay: engine.overlay }, engine.behaviourOf);
  return c.keywordSources(iid).map(({ keyword, from }) => ({ key: keyword, glyph: keywordGlyph(keyword), name: titleCase(keyword), source: from.source, ...(from.until ? { until: from.until } : {}) }));
}

/** A card's counters as chips: +1/+1 and -1/-1 as one "+2/+2"; others with a glyph and a count. */
export function counterIcons(card: Pick<CardInstance, 'counters'>, explain = false): CounterIcon[] {
  const out: CounterIcon[] = [];
  const plus = card.counters['+1/+1'] ?? 0, minus = card.counters['-1/-1'] ?? 0;
  const net = plus - minus;
  if (plus || minus) {
    const s = net >= 0 ? `+${net}` : `−${-net}`;
    const parts = [plus ? counterWords(plus, '+1/+1') : '', minus ? counterWords(minus, '−1/−1') : ''].filter(Boolean);
    if (net !== 0) out.push({ kind: '+1/+1', glyph: '', text: `${s}/${s}`, line: parts.join(', ') });
  }
  for (const [kind, n] of Object.entries(card.counters)) {
    if (kind === '+1/+1' || kind === '-1/-1' || !n) continue;
    const glyph = manaCounter(kind) ?? COUNTER_GLYPHS[kind.toLowerCase()] ?? titleCase(kind.slice(0, 3));
    // What the counter does, for the ones with rules of their own (122.1c-d, 122.1h).
    const does = explain ? COUNTER_RULES[kind.toLowerCase()] : undefined;
    out.push({ kind, glyph, text: String(n), line: `${counterWords(n, kind)}${does ? ` · ${tw(does)}` : ''}` });
  }
  return out;
}

/** A type an effect gave a permanent ("It becomes a Bear in addition to its other types"): a chip on the card. */
export interface TypeChip { name: string; source: string; until?: string; /** What the card itself has room for, when the name is long. */ short?: string }

/** Types effects added to a permanent (Beorn's Bear), with the card that did it. */
export function typeChips(state: TableState, iid: string, engine?: PtEngine): TypeChip[] {
  if (!engine) return [];
  const out: TypeChip[] = [];
  // (An earthbent Forest is "in addition" a land: it was one already.)
  const card = state.cards[iid];
  const def = card && shownDef(state, card);
  const printed = (def?.faces?.[card.faceIndex]?.typeLine ?? def?.typeLine ?? '').toLowerCase().split(/[^a-z']+/);
  for (const e of engine.overlay.effects ?? []) {
    if (e.iid !== iid || e.kind !== 'becomes') continue;
    const source = (e.source && state.cards[e.source] ? seenName(state, e.source, 0) : '') || tw('layered.anEffect');
    const until = untilWords(e.until);
    for (const t of [...(e.addTypes ?? []), ...(e.addSubtypes ?? [])]) {
      const name = t.charAt(0).toUpperCase() + t.slice(1);
      if (!printed.includes(t.toLowerCase()) && !out.some((x) => x.name === name)) out.push({ name, source, ...(until ? { until } : {}) });
    }
  }
  return out;
}

/** The lines shown when a card is tapped: each keyword with its source and duration, added types, then each counter. */
export function iconLines(state: TableState, iid: string, engine?: PtEngine): string[] {
  const card = state.cards[iid];
  if (!card) return [];
  const kws = keywordIcons(state, iid, engine).map((k) => [`${k.glyph} ${k.name}`, k.source === 'printed' ? tw('st.printed') : fromWords(k.source), untilWords(k.until)].filter(Boolean).join(' · '));
  const types = typeChips(state, iid, engine).map((t) => [t.name, fromWords(t.source), t.until].filter(Boolean).join(' · '));
  // The rules of stun / shield / finality counters are said only with the rules engine on.
  const cs = counterIcons(card, !!engine).map((c) => [`${c.glyph ? `${c.glyph} ` : ''}${c.line}`, engine ? nextStep(state, card, c.kind) : ''].filter(Boolean).join(' · '));
  return [...kws, ...types, ...cs];
}

const ROMAN: Record<string, number> = { I: 1, II: 2, III: 3, IV: 4, V: 5, VI: 6, VII: 7, VIII: 8, IX: 9, X: 10 };
/** What the next counters bring: a station card's next number of charge counters (722.2), a Saga's next chapter (715.2). '' when nothing does. */
function nextStep(state: TableState, card: CardInstance, kind: string): string {
  if (card.faceDown || (kind !== 'charge' && kind !== 'lore')) return '';
  const def = shownDef(state, card);
  const text = def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText ?? '';
  const n = card.counters[kind] ?? 0;
  if (kind === 'charge') {
    const next = [...text.matchAll(/^(\d+)\+ \|/gm)].map((m) => Number(m[1])).filter((x) => x > n).sort((a, b) => a - b)[0];
    return next ? tw('sc.nextAt', { n: next }) : '';
  }
  const chapters = [...text.matchAll(/^([IVX]+(?:, [IVX]+)*) — /gm)].flatMap((m) => m[1].split(', ').map((r) => ROMAN[r] ?? 0));
  const last = Math.max(0, ...chapters);
  if (!last) return '';
  return n >= last ? tw('sc.chapterLast') : tw('sc.chapterNext', { n: Object.keys(ROMAN).find((r) => ROMAN[r] === n + 1) ?? n + 1 });
}
