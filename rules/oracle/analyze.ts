/**
 * Oracle text shape analysis (docs/RULES_ENGINE_PLAN.md §5.4).
 *
 * Rough, heuristic sorting of oracle text into ability shapes, to measure how
 * far "parse the oracle text" could get for Commander cards before any parser
 * is written. Not a parser: nothing here understands what a line does.
 *
 *   keyword      "Flying, vigilance", "Ward {2}", "Equip {1}"
 *   triggered    "When/Whenever/At …"
 *   activated    "{T}, Sacrifice ~: …" (a colon after a cost)
 *   replacement  "If … would …, … instead", "As ~ enters", "enters tapped"
 *   static       everything else on a permanent
 *   spell        the text of an instant or sorcery
 */

export type LineKind = 'keyword' | 'triggered' | 'activated' | 'replacement' | 'static' | 'spell';

/** Reminder text is in parentheses and has no rules meaning of its own. */
export function stripReminder(text: string): string {
  return text.replace(/\s*\([^()]*\)/g, '').trim();
}

/** One entry per ability: oracle text is one ability per line. Empty lines dropped. */
export function abilityLines(oracleText: string | null | undefined): string[] {
  if (!oracleText) return [];
  return oracleText
    .split('\n')
    .map(stripReminder)
    .filter((l) => l.length > 0);
}

const ABILITY_WORD_PREFIX = /^[A-Z][\w' -]{1,40} — /;

/** "Landfall — Whenever…" → "Whenever…". Ability words have no rules meaning (207.2c). */
export function dropAbilityWord(line: string): string {
  return line.replace(ABILITY_WORD_PREFIX, '');
}

function isKeywordLine(line: string, keywords: string[]): boolean {
  const parts = line.split(/[,;] /);
  return parts.every((part) => {
    const p = part.toLowerCase();
    return keywords.some((k) => p === k || (p.startsWith(`${k} `) && !p.includes(':')) || p.startsWith(`${k}—`));
  });
}

/** Lower-cased keyword abilities, longest first, so "first strike" beats "first". */
export function keywordMatcher(abilityNames: string[]): string[] {
  return [...new Set(abilityNames.map((k) => k.toLowerCase()))].sort((a, b) => b.length - a.length);
}

export function classifyLine(rawLine: string, keywords: string[], isSpell: boolean): LineKind {
  const line = dropAbilityWord(rawLine);
  if (isKeywordLine(line, keywords)) return 'keyword';
  if (/^(When|Whenever|At)\b/.test(line)) return 'triggered';
  // A cost before a colon: "{T}: …", "{2}{U}, Sacrifice ~: …", "−3: …", "Exile ~ from your graveyard: …".
  const colon = line.indexOf(':');
  if (colon > 0 && colon < 90 && !line.slice(0, colon).includes('"') && !/^(Choose|Chapter|•)/.test(line)) {
    return 'activated';
  }
  if (/\bwould\b[^.]*\binstead\b/i.test(line) || /^As ~ enters/.test(line) || /\benters tapped\b|\benters with\b/.test(line)) {
    return 'replacement';
  }
  return isSpell ? 'spell' : 'static';
}

/**
 * A template: the line with the card's own name, numbers and mana symbols
 * replaced, so "Draw two cards" and "Draw three cards" stay apart but every
 * "{2}{G}" cost looks the same. Distinct templates ≈ distinct things a parser
 * would have to understand.
 */
export function template(line: string, cardName: string): string {
  let t = line;
  const names = [cardName, cardName.split(', ')[0], cardName.split(' // ')[0]].filter((n) => n.length > 2);
  for (const n of [...new Set(names)].sort((a, b) => b.length - a.length)) t = t.split(n).join('~');
  return t
    .replace(/(\{[^}]+\})+/g, '{M}')
    .replace(/[+−-]?\b\d+\b/g, 'N')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Markers for the parts of the rules that make engines hard (rough regexes). */
export const HARD_MARKERS: Record<string, RegExp> = {
  'replacement (… instead)': /\binstead\b/i,
  'copy effect (layer 1)': /\bcopy of\b|\bcopies of\b|\bbecomes a copy\b/i,
  'control change (layer 2)': /\bgain control\b|\bexchange control\b/i,
  'type/colour change (layers 4–5)': /\bbecomes? an? (?:\d+\/\d+ )?(?:[a-z]+ )*(?:creature|artifact|land|enchantment)\b|\bin addition to its other types\b|\bbecomes? (?:white|blue|black|red|green|colorless)\b/i,
  'ability add/remove (layer 6)': /\bloses? all abilities\b|\b(?:have|has|gain|gains)\b [a-z ,]*\b(?:flying|trample|haste|hexproof|indestructible|deathtouch|lifelink|vigilance|menace|ward)\b/i,
  'P/T change (layer 7)': /\bgets? [+−-]\w+\/[+−-]\w+|\bget [+−-]\w+\/[+−-]\w+|\bbase power\b|\bswitch\b[^.]*\bpower\b/i,
  'extra turns / combats': /\bextra (?:turn|combat)\b|\badditional combat phase\b/i,
  'choices hidden or random': /\bat random\b|\bsecretly\b|\bflip a coin\b|\broll a d\d+\b/i,
};

export interface OracleCard {
  name: string;
  oracle_text?: string;
  type_line?: string;
  layout?: string;
  keywords?: string[];
  legalities?: Record<string, string>;
  edhrec_rank?: number | null;
  card_faces?: { name: string; oracle_text?: string; type_line?: string }[];
}

export interface CardShape {
  name: string;
  lines: { text: string; kind: LineKind; template: string }[];
}

/** Every ability line of a card (all faces), classified. */
export function cardShape(card: OracleCard, keywords: string[]): CardShape {
  const faces = card.card_faces?.length
    ? card.card_faces.map((f) => ({ name: f.name, text: f.oracle_text, type: f.type_line ?? card.type_line }))
    : [{ name: card.name, text: card.oracle_text, type: card.type_line }];
  const lines: CardShape['lines'] = [];
  for (const f of faces) {
    const isSpell = /\b(Instant|Sorcery)\b/.test(f.type ?? '');
    for (const text of abilityLines(f.text)) {
      lines.push({ text, kind: classifyLine(text, keywords, isSpell), template: template(text, f.name) });
    }
  }
  return { name: card.name, lines };
}

export interface CoverageReport {
  cards: number;
  vanilla: number;
  keywordsOnly: number;
  lines: number;
  lineKinds: Record<LineKind, number>;
  distinctTemplates: number;
  /** Share of all lines covered by the N most common templates. */
  lineCoverageByTopTemplates: Record<string, number>;
  /** Share of cards whose every line is a keyword or one of the N most common templates. */
  cardCoverageByTopTemplates: Record<string, number>;
  /** Cards with at least one line matching each marker. */
  hardMarkers: Record<string, number>;
  topTemplates: { template: string; lines: number }[];
}

const TOPS = [100, 500, 1000, 2000, 5000];

/**
 * `rankFrom`: the cards whose template frequencies decide "the N most common
 * templates" (default: `shapes` itself). Pass all Commander cards when
 * measuring a small subset such as the most-played 500, or the subset's own
 * rare templates would count as "common".
 */
export function coverage(shapes: CardShape[], rankFrom: CardShape[] = shapes): CoverageReport {
  const lineKinds: Record<LineKind, number> = { keyword: 0, triggered: 0, activated: 0, replacement: 0, static: 0, spell: 0 };
  const freq = new Map<string, number>();
  let lines = 0;
  let vanilla = 0;
  let keywordsOnly = 0;
  const hardMarkers: Record<string, number> = Object.fromEntries(Object.keys(HARD_MARKERS).map((k) => [k, 0]));

  const distinct = new Set<string>();
  for (const s of shapes) {
    if (s.lines.length === 0) vanilla++;
    else if (s.lines.every((l) => l.kind === 'keyword')) keywordsOnly++;
    for (const [marker, re] of Object.entries(HARD_MARKERS)) {
      if (s.lines.some((l) => re.test(l.text))) hardMarkers[marker]++;
    }
    for (const l of s.lines) {
      lines++;
      lineKinds[l.kind]++;
      if (l.kind !== 'keyword') distinct.add(l.template);
    }
  }
  for (const s of rankFrom) {
    for (const l of s.lines) {
      if (l.kind !== 'keyword') freq.set(l.template, (freq.get(l.template) ?? 0) + 1);
    }
  }

  const ranked = [...freq.entries()].sort((a, b) => b[1] - a[1]);
  const lineCoverageByTopTemplates: Record<string, number> = {};
  const cardCoverageByTopTemplates: Record<string, number> = {};
  for (const n of TOPS) {
    const top = new Set(ranked.slice(0, n).map(([t]) => t));
    const covered =
      shapes.reduce((sum, s) => sum + s.lines.filter((l) => l.kind !== 'keyword' && top.has(l.template)).length, 0) +
      lineKinds.keyword;
    lineCoverageByTopTemplates[n] = round(covered / Math.max(1, lines));
    const cards = shapes.filter((s) => s.lines.every((l) => l.kind === 'keyword' || top.has(l.template))).length;
    cardCoverageByTopTemplates[n] = round(cards / Math.max(1, shapes.length));
  }

  return {
    cards: shapes.length,
    vanilla,
    keywordsOnly,
    lines,
    lineKinds,
    distinctTemplates: distinct.size,
    lineCoverageByTopTemplates,
    cardCoverageByTopTemplates,
    hardMarkers,
    // `lines` counts uses across `rankFrom`.
    topTemplates: ranked
      .filter(([t]) => distinct.has(t))
      .slice(0, 40)
      .map(([template, n]) => ({ template, lines: n })),
  };
}

function round(x: number) {
  return Math.round(x * 1000) / 1000;
}
