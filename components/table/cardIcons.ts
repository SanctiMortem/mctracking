/**
 * A permanent's keywords and counters as small icons on the card, and as lines when the card is
 * tapped: "Lifelink · from Witch's Clinic · until end of turn", "Flying · printed", "3 loyalty".
 * Keywords come from the rules engine (layer 6, with what granted each one and for how long), so
 * temporary ones show too; with the engine off there are no keyword icons. Counters are read from
 * the card itself, anywhere it is: +1/+1 and -1/-1 counters as one "+2/+2" chip, others with a
 * glyph and a count.
 */
import type { CardInstance, TableState } from '@/game';
import { computeChars } from '@/rules/engine/characteristics';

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

/** Glyphs for evergreen and common keywords; anything else shows its first letters. */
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

const COUNTER_GLYPHS: Record<string, string> = {
  loyalty: '◆',
  charge: '🔋',
  poison: '☣',
  shield: '🛡',
  stun: '💫',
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

const titleCase = (k: string) => k.charAt(0).toUpperCase() + k.slice(1);

/** The glyph for a keyword ("ward {2}" → ward's, "protection from red" → protection's). */
export function keywordGlyph(key: string): string {
  const k = key.toLowerCase();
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
export function counterIcons(card: Pick<CardInstance, 'counters'>): CounterIcon[] {
  const out: CounterIcon[] = [];
  const plus = card.counters['+1/+1'] ?? 0, minus = card.counters['-1/-1'] ?? 0;
  const net = plus - minus;
  if (plus || minus) {
    const s = net >= 0 ? `+${net}` : `−${-net}`;
    const parts = [plus ? `${plus} +1/+1 counter${plus === 1 ? '' : 's'}` : '', minus ? `${minus} −1/−1 counter${minus === 1 ? '' : 's'}` : ''].filter(Boolean);
    if (net !== 0) out.push({ kind: '+1/+1', glyph: '', text: `${s}/${s}`, line: parts.join(', ') });
  }
  for (const [kind, n] of Object.entries(card.counters)) {
    if (kind === '+1/+1' || kind === '-1/-1' || !n) continue;
    const glyph = COUNTER_GLYPHS[kind.toLowerCase()] ?? titleCase(kind.slice(0, 3));
    out.push({ kind, glyph, text: String(n), line: `${n} ${kind} counter${n === 1 ? '' : 's'}` });
  }
  return out;
}

/** A type an effect gave a permanent ("It becomes a Bear in addition to its other types"): a chip on the card. */
export interface TypeChip { name: string; source: string; until?: string }

const UNTIL_WORDS: Record<string, string> = { end_of_turn: 'until end of turn', until_your_next_turn: 'until your next turn', this_combat: 'this combat' };

/** Types effects added to a permanent (Beorn's Bear), with the card that did it. */
export function typeChips(state: TableState, iid: string, engine?: PtEngine): TypeChip[] {
  if (!engine) return [];
  const out: TypeChip[] = [];
  for (const e of engine.overlay.effects ?? []) {
    if (e.iid !== iid || e.kind !== 'becomes') continue;
    const source = (e.source && state.defs[state.cards[e.source]?.defId]?.name) || 'an effect';
    const until = e.until === 'permanent' ? undefined : UNTIL_WORDS[String(e.until)] ?? String(e.until).replace(/_/g, ' ');
    for (const t of [...(e.addTypes ?? []), ...(e.addSubtypes ?? [])]) {
      const name = t.charAt(0).toUpperCase() + t.slice(1);
      if (!out.some((x) => x.name === name)) out.push({ name, source, ...(until ? { until } : {}) });
    }
  }
  return out;
}

/** The lines shown when a card is tapped: each keyword with its source and duration, added types, then each counter. */
export function iconLines(state: TableState, iid: string, engine?: PtEngine): string[] {
  const card = state.cards[iid];
  if (!card) return [];
  const kws = keywordIcons(state, iid, engine).map((k) => [`${k.glyph} ${k.name}`, k.source === 'printed' ? 'printed' : `from ${k.source}`, k.until].filter(Boolean).join(' · '));
  const types = typeChips(state, iid, engine).map((t) => [t.name, `from ${t.source}`, t.until].filter(Boolean).join(' · '));
  const cs = counterIcons(card).map((c) => `${c.glyph ? `${c.glyph} ` : ''}${c.line}`);
  return [...kws, ...types, ...cs];
}
