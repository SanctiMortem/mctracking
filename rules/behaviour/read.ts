/**
 * Oracle text → CardBehaviour, automatically (source 'reader').
 *
 * A pattern reader, not a full grammar: it understands the most common
 * phrasings (draw, damage, life, destroy/exile/bounce, counters, pumps,
 * tokens, mana, land search, the usual triggers, costs and anthems) and
 * leaves everything else as `unparsed` text. It never guesses: a sentence it
 * doesn't fully understand stays unparsed, so the table falls back to manual
 * play there instead of doing something wrong.
 *
 * The reader's job is to make the first draft; the council and players
 * confirm or fix it (docs/RULES_ENGINE_PLAN.md §4.3). Its coverage on real
 * decks is the number that tells us how much confirming is left.
 */
import { abilityLines, dropAbilityWord } from '../oracle/analyze';
import type { Ability, Amount, CardBehaviour, Cost, Effect, ObjectSpec, StaticEffect, TriggerEvent, Who } from './types';

// ─── Words ────────────────────────────────────────────────────────────────────

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};

export function readNumber(word: string): Amount | null {
  const w = word.toLowerCase();
  if (w in NUMBER_WORDS) return NUMBER_WORDS[w];
  if (/^\d+$/.test(w)) return Number(w);
  if (w === 'x') return 'X';
  return null;
}

const CARD_TYPES = ['artifact', 'battle', 'creature', 'enchantment', 'instant', 'land', 'planeswalker', 'sorcery', 'kindred'];
const NOUNS = ['permanent', 'card', 'spell'];
const SELF = /\bthis (?:creature|artifact|land|enchantment|permanent|spell|equipment|aura|vehicle|planeswalker|card|saga|battle)\b/gi;

/** Replace the card's own name and "this creature"-style references with "this". */
export function normaliseSelf(text: string, cardName: string): string {
  let t = text;
  const names = [cardName, cardName.split(', ')[0], cardName.split(' // ')[0]].filter((n) => n.length > 2);
  for (const n of [...new Set(names)].sort((a, b) => b.length - a.length)) t = t.split(n).join('this');
  return t.replace(SELF, 'this').replace(/’/g, "'");
}

// ─── Object phrases ───────────────────────────────────────────────────────────

/**
 * "target nonland permanent an opponent controls", "each creature you control",
 * "up to two target creatures", "another target creature card from your graveyard".
 * Returns null when any word is left over.
 */
export function readObject(phrase: string): ObjectSpec | null {
  let p = phrase.trim().toLowerCase().replace(/\.$/, '');
  if (p === 'this' || p === 'it') return { quantifier: 'this' };
  if (p === 'equipped creature') return { quantifier: 'equipped', types: ['creature'] };
  if (p === 'enchanted creature' || p === 'enchanted permanent') {
    return { quantifier: 'enchanted', ...(p.endsWith('creature') ? { types: ['creature'] } : {}) };
  }

  const spec: ObjectSpec = { quantifier: 'target' };
  let m: RegExpMatchArray | null;
  if ((m = p.match(/^up to (\w+) target /))) {
    const n = readNumber(m[1]);
    if (n === null) return null;
    spec.quantifier = 'up_to_target';
    spec.count = n as number | 'X';
    p = p.slice(m[0].length);
  } else if ((m = p.match(/^(\w+) target /)) && readNumber(m[1]) !== null && m[1] !== 'a') {
    spec.count = readNumber(m[1]) as number | 'X';
    p = p.slice(m[0].length);
  } else if (p.startsWith('another target ')) {
    spec.quantifier = 'another_target';
    p = p.slice('another target '.length);
  } else if (p.startsWith('target ')) {
    p = p.slice('target '.length);
  } else if (p.startsWith('each other ') || p.startsWith('all other ')) {
    spec.quantifier = 'another_each';
    p = p.replace(/^(each|all) other /, '');
  } else if (p.startsWith('each ') || p.startsWith('all ')) {
    spec.quantifier = 'each';
    p = p.replace(/^(each|all) /, '');
  } else if (p.startsWith('other ')) {
    spec.quantifier = 'another_each';
    p = p.slice('other '.length);
  } else if (p.startsWith('another ')) {
    spec.quantifier = 'a';
    spec.other = 'another';
    p = p.slice('another '.length);
  } else if ((m = p.match(/^an? /))) {
    spec.quantifier = 'a';
    p = p.slice(m[0].length);
  } else if (/^(creatures|permanents|artifacts|lands|enchantments)\b/.test(p)) {
    spec.quantifier = 'each';
  } else {
    return null;
  }

  // Trailing controller / zone.
  const suffixes: [RegExp, (s: ObjectSpec) => void][] = [
    [/ you control$/, (s) => (s.controller = 'you')],
    [/ you don't control$/, (s) => (s.controller = 'opponent')],
    [/ (?:an opponent|your opponents) controls?$/, (s) => (s.controller = 'opponent')],
    [/ from your graveyard$/, (s) => ((s.zone = 'graveyard'), (s.controller = 'you'))],
    [/ in your graveyard$/, (s) => ((s.zone = 'graveyard'), (s.controller = 'you'))],
    [/ from a graveyard$| in a graveyard$/, (s) => (s.zone = 'graveyard')],
    [/ from your hand$| in your hand$/, (s) => ((s.zone = 'hand'), (s.controller = 'you'))],
  ];
  for (const [re, set] of suffixes) {
    if (re.test(p)) {
      set(spec);
      p = p.replace(re, '');
    }
  }

  // Type words: "nonland permanent", "artifact or enchantment", "creature or planeswalker", "creature card".
  const words = p.split(/\s+/);
  const not: string[] = [];
  const all: string[] = [];
  const any: string[] = [];
  let sawOr = false;
  for (const raw of words) {
    const w = raw.replace(/,$/, '').replace(/s$/, (s) => (raw.endsWith('ss') ? s : ''));
    if (w === 'or') {
      sawOr = true;
      continue;
    }
    if (w === 'and') continue;
    const non = w.match(/^non-?(\w+)$/);
    if (non && (CARD_TYPES.includes(non[1]) || non[1] === 'token' || non[1] === 'basic' || non[1] === 'legendary')) {
      not.push(non[1]);
    } else if (CARD_TYPES.includes(w)) {
      (sawOr ? any : all).push(w);
    } else if (NOUNS.includes(w)) {
      spec.noun = w as ObjectSpec['noun'];
    } else if (w === 'token') {
      spec.other = spec.other ? `${spec.other}, token` : 'token';
    } else if (/^[a-z]+$/.test(w) && raw === raw.toLowerCase() && words.length > 1 && ['legendary', 'basic', 'tapped', 'untapped', 'attacking', 'blocking'].includes(w)) {
      spec.other = spec.other ? `${spec.other}, ${w}` : w;
    } else {
      return null;
    }
  }
  if (sawOr) {
    // "artifact or enchantment": the first word went to `all` before we saw "or".
    spec.anyTypes = [...all, ...any];
  } else if (all.length) {
    spec.types = all;
  }
  if (not.length) spec.notTypes = not;
  if (!spec.types && !spec.anyTypes && !spec.noun) return null;
  return spec;
}

function who(phrase: string): Who | null {
  const p = phrase.toLowerCase().trim();
  const map: Record<string, Who> = {
    you: 'you', 'each opponent': 'each_opponent', 'each player': 'each_player',
    'target player': 'target_player', 'target opponent': 'target_opponent', 'its controller': 'controller_of_target',
    'that player': 'target_player',
  };
  return map[p] ?? null;
}

// ─── Effects ──────────────────────────────────────────────────────────────────

type Reader = (s: string) => Effect | null;

const KEYWORDS_GRANTABLE =
  'flying|first strike|double strike|deathtouch|haste|hexproof|indestructible|lifelink|menace|reach|trample|vigilance|shroud|ward \\{\\d+\\}';

const EFFECT_READERS: Reader[] = [
  (s) => {
    const m = s.match(/^(?:(you|target player|each player|each opponent|that player) )?draws? (\w+) cards?$/i);
    if (!m) return null;
    const amount = readNumber(m[2]);
    const w = m[1] ? who(m[1]) : 'you';
    return amount !== null && w ? { kind: 'draw', who: w, amount } : null;
  },
  (s) => {
    const m = s.match(/^this deals (\w+) damage to (.+)$/i);
    if (!m) return null;
    const amount = readNumber(m[1]);
    if (amount === null) return null;
    if (/^any target$/i.test(m[2])) return { kind: 'damage', to: 'any_target', amount };
    const w = who(m[2]);
    if (w) return { kind: 'damage', to: w, amount };
    const o = readObject(m[2]);
    return o ? { kind: 'damage', to: o, amount } : null;
  },
  (s) => {
    const m = s.match(/^(you|each opponent|target player|target opponent|each player|its controller) (gains?|loses?) (\w+) life$/i);
    if (!m) return null;
    const amount = readNumber(m[3]);
    const w = who(m[1]);
    if (amount === null || !w) return null;
    return { kind: m[2].startsWith('gain') ? 'gain_life' : 'lose_life', who: w, amount };
  },
  (s) => {
    const m = s.match(/^destroy (.+?)(?:\. (?:it|they) can't be regenerated)?$/i);
    const o = m && readObject(m[1]);
    return o ? { kind: 'destroy', what: o, ...(/regenerated/i.test(s) ? { noRegenerate: true } : {}) } : null;
  },
  (s) => {
    const m = s.match(/^exile (.+)$/i);
    const o = m && readObject(m[1]);
    return o ? { kind: 'exile', what: o } : null;
  },
  (s) => {
    const m = s.match(/^return (.+?) to (?:its owner's|their owners'|your) hand$/i);
    const o = m && readObject(m[1]);
    if (o && o.zone === 'graveyard') return { kind: 'return_from_graveyard', what: o, to: 'hand' };
    return o ? { kind: 'bounce', what: o, to: 'hand' } : null;
  },
  (s) => {
    const m = s.match(/^return (.+?) to the battlefield(?: under your control)?$/i);
    const o = m && readObject(m[1]);
    return o && o.zone === 'graveyard' ? { kind: 'return_from_graveyard', what: o, to: 'battlefield' } : null;
  },
  (s) => {
    const m = s.match(/^counter (target .+ spell|target spell)$/i);
    if (!m) return null;
    const o = readObject(m[1]);
    return o ? { kind: 'counter_spell', what: o } : null;
  },
  (s) => {
    const m = s.match(/^(tap|untap) (.+)$/i);
    const o = m && readObject(m[2]);
    return o ? { kind: m![1].toLowerCase() as 'tap' | 'untap', what: o } : null;
  },
  (s) => {
    const m = s.match(/^(.+?) gets? ([+-]\w+)\/([+-]\w+) until end of turn$/i);
    if (!m) return null;
    const o = readObject(m[1]);
    const pw = signed(m[2]);
    const t = signed(m[3]);
    return o && pw !== null && t !== null ? { kind: 'pump', what: o, power: pw, toughness: t, duration: 'end_of_turn' } : null;
  },
  (s) => {
    const m = s.match(new RegExp(`^(.+?) gains? ((?:${KEYWORDS_GRANTABLE})(?:(?:, | and | and )(?:${KEYWORDS_GRANTABLE}))*) until end of turn$`, 'i'));
    if (!m) return null;
    const o = readObject(m[1]);
    return o ? { kind: 'grant', what: o, keywords: m[2].toLowerCase().split(/, and |, | and /), duration: 'end_of_turn' } : null;
  },
  (s) => {
    const m = s.match(/^put (\w+) ([+-]1\/[+-]1|\w+) counters? on (.+)$/i);
    if (!m) return null;
    const amount = readNumber(m[1]);
    const o = readObject(m[3]);
    return amount !== null && o ? { kind: 'add_counters', what: o, counter: m[2], amount } : null;
  },
  (s) => {
    const COLOR = '(?:white|blue|black|red|green|colorless)';
    const m = s.match(new RegExp(`^(?:(its controller|you) )?creates? (\\w+) (\\d+|X)\\/(\\d+|X) ((?:${COLOR}(?:,? and |, | ))*)([A-Z][\\w ]*?) (artifact )?creature tokens?(?: with ([a-z ,]+))?$`, 'i'));
    if (!m) return null;
    m.shift();
    const owner: Who = m[0]?.toLowerCase() === 'its controller' ? 'controller_of_target' : 'you';
    m.shift();
    m.unshift('');
    const amount = readNumber(m[1]);
    if (amount === null) return null;
    return {
      kind: 'create_token', who: owner, amount,
      token: {
        name: m[5], power: m[2], toughness: m[3],
        ...(m[4].trim() ? { colors: m[4].trim().split(/,? and |, | /).filter(Boolean) } : {}),
        types: [...(m[6] ? ['artifact'] : []), 'creature', ...m[5].split(' ')],
        ...(m[7] ? { keywords: m[7].split(/, and |, | and /) } : {}),
      },
    };
  },
  (s) => {
    const m = s.match(/^(?:(its controller|you) )?creates? (\w+) (Treasure|Food|Clue|Blood|Map|Gold|Powerstone) tokens?$/i);
    const amount = m && readNumber(m[2]);
    if (!m || amount === null) return null;
    const owner: Who = m[1]?.toLowerCase() === 'its controller' ? 'controller_of_target' : 'you';
    const name = capitalFirst(m[3].toLowerCase());
    return { kind: 'create_token', who: owner, amount, token: { name, types: ['artifact', name] } };
  },
  (s) => {
    let m = s.match(/^add ((?:\{[WUBRGC]\})+)$/i);
    if (m) return { kind: 'add_mana', produces: m[1].match(/\{[WUBRGC]\}/gi)! };
    m = s.match(/^add ((?:\{[WUBRGC]\})+(?:, (?:\{[WUBRGC]\})+)*,? or (?:\{[WUBRGC]\})+)$/i);
    if (m) return { kind: 'add_mana', produces: m[1].split(/,? or |, /), choice: 'one_of' };
    m = s.match(/^add (\w+) mana of any (?:one )?color( in your commander's color identity)?$/i);
    if (m && readNumber(m[1]) !== null) {
      return { kind: 'add_mana', produces: [], amount: readNumber(m[1])!, choice: m[2] ? 'commander_identity' : 'any_color' };
    }
    return null;
  },
  (s) => {
    const IT = '(?:it|them|that card|those cards)';
    const m = s.match(new RegExp(`^search your library for (up to (\\w+) |an? )?(basic land|land|basic [A-Z]\\w+|[A-Z]\\w+ or [A-Z]\\w+|[A-Z]\\w+|creature|artifact|enchantment|instant or sorcery|[a-z ]+?) cards?(?: with [^,]+)?, (put ${IT} onto the battlefield( tapped)?|reveal ${IT}, put ${IT} into your hand|put ${IT} into your hand)(?:,|\\.)? then shuffle$`, 'i'));
    if (!m) return null;
    const count = m[2] ? readNumber(m[2]) : 1;
    if (count === null) return null;
    const kind = m[3].toLowerCase();
    const what: ObjectSpec = { quantifier: 'a', count: count as number, noun: 'card', zone: 'library', controller: 'you' };
    if (/land/.test(kind)) what.types = ['land'];
    else if (CARD_TYPES.includes(kind)) what.types = [kind];
    if (/basic/.test(kind)) what.other = kind;
    else if (!CARD_TYPES.includes(kind) && kind !== 'land') what.other = m[3];
    return {
      kind: 'search_library', who: 'you', what,
      to: /battlefield/.test(m[4]) ? 'battlefield' : 'hand',
      ...(m[5] ? { tapped: true } : {}),
      ...(/reveal/.test(m[4]) ? { reveal: true } : {}),
    };
  },
  (s) => {
    const m = s.match(/^(scry|surveil|mill) (\w+)$/i);
    const n = m && readNumber(m[2]);
    if (!m || n === null) return null;
    const k = m[1].toLowerCase();
    return k === 'mill' ? { kind: 'mill', who: 'you', amount: n } : { kind: k as 'scry' | 'surveil', who: 'you', amount: n };
  },
  (s) => {
    const m = s.match(/^(target player|target opponent|each player|each opponent) mills (\w+) cards?$/i);
    const n = m && readNumber(m[2]);
    return m && n !== null ? { kind: 'mill', who: who(m[1])!, amount: n } : null;
  },
  (s) => {
    const m = s.match(/^(target player|target opponent|each player|each opponent|you) (?:discards?|discard) (\w+) cards?( at random)?$/i);
    const n = m && readNumber(m[2]);
    return m && n !== null ? { kind: 'discard', who: who(m[1])!, amount: n, ...(m[3] ? { random: true } : {}) } : null;
  },
  (s) => {
    const m = s.match(/^(target player|target opponent|each player|each opponent) sacrifices (an? .+)$/i);
    const o = m && readObject(m[2]);
    return m && o ? { kind: 'sacrifice', who: who(m[1])!, what: o } : null;
  },
];

function signed(s: string): Amount | null {
  const m = s.match(/^([+-])(\w+)$/);
  if (!m) return null;
  const n = readNumber(m[2]);
  if (n === null) return null;
  return typeof n === 'number' ? (m[1] === '-' ? -n : n) : n;
}

function capitalFirst(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** One sentence → one effect, or null. */
export function readEffect(sentence: string): Effect | null {
  const s = sentence.trim().replace(/\.$/, '');
  for (const r of EFFECT_READERS) {
    // Token names are capitalised in card text, so try the sentence as written, then lower-cased first word.
    const e = r(s) ?? r(capitalFirst(s) === s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
    if (e) return e;
  }
  return null;
}

/**
 * Effect text, possibly several sentences ("Draw two cards. Then discard a card."),
 * "and"/"then" joins, and a leading "you may".
 */
export function readEffects(text: string): { effects: Effect[]; optional: boolean } {
  let t = text.trim();
  let optional = false;
  if (/^you may /i.test(t)) {
    optional = true;
    t = t.replace(/^you may /i, '');
  }
  const whole = readEffect(t);
  if (whole) return { effects: [whole], optional };
  const effects: Effect[] = [];
  for (const sentence of t.split(/\.\s+(?:Then,? )?|, then | and (?=(?:you |each |target |draw |create |put |exile |destroy |return |scry |gain |lose |tap |untap |add ))/i)) {
    if (!sentence.trim()) continue;
    // "Destroy … . It can't be regenerated." belongs to the destroy before it.
    const last = effects[effects.length - 1];
    if (/^(?:it|they) can't be regenerated\.?$/i.test(sentence.trim()) && last?.kind === 'destroy') {
      last.noRegenerate = true;
      continue;
    }
    effects.push(readEffect(sentence) ?? { kind: 'unparsed', text: sentence.trim() });
  }
  return { effects, optional };
}

// ─── Triggers, costs, statics ─────────────────────────────────────────────────

function readTrigger(head: string): TriggerEvent | null {
  const h = head.trim();
  let m: RegExpMatchArray | null;
  if ((m = h.match(/^(?:When|Whenever) (.+?) enters(?: the battlefield)?(?: under your control)?$/))) {
    if (/^a land you control$/i.test(m[1])) return { on: 'landfall', who: 'you' };
    const o = readObject(m[1]);
    return o ? { on: 'enters', what: o } : null;
  }
  if ((m = h.match(/^(?:When|Whenever) (.+?) dies$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'dies', what: o } : null;
  }
  if ((m = h.match(/^(?:When|Whenever) (.+?) leaves the battlefield$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'leaves', what: o } : null;
  }
  if ((m = h.match(/^Whenever (.+?) attacks$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'attacks', what: o } : null;
  }
  if ((m = h.match(/^Whenever (.+?) deals combat damage to a player$/))) {
    const o = readObject(m[1]);
    return o ? { on: 'deals_combat_damage_to_player', what: o } : null;
  }
  if ((m = h.match(/^Whenever (you|an opponent|a player) casts? (an? .+?|your first .+?)$/))) {
    const o = readObject(m[2].replace(/^your first /, 'a '));
    const w = m[1] === 'you' ? 'you' : m[1] === 'an opponent' ? 'opponent' : 'any';
    return o ? { on: 'cast', what: o, who: w } : null;
  }
  if ((m = h.match(/^At the beginning of (your|each|each opponent's) (upkeep|end step|draw step|combat on your turn)$/))) {
    const step = m[2] === 'end step' ? 'end' : m[2] === 'draw step' ? 'draw' : m[2].startsWith('combat') ? 'combat' : 'upkeep';
    const whose = m[1] === 'your' ? 'your' : m[1] === 'each' ? 'each' : 'opponent';
    return { on: 'step', step, whose };
  }
  if ((m = h.match(/^Whenever (you|an opponent) (gains? life|draws? a card)$/))) {
    const w = m[1] === 'you' ? 'you' : 'opponent';
    return m[2].startsWith('gain') ? { on: 'gains_life', who: w } : { on: 'draws', who: w };
  }
  return null;
}

function readCosts(text: string): Cost[] {
  return text.split(/, /).map((part): Cost => {
    const p = part.trim();
    if (p === '{T}') return { kind: 'tap' };
    if (p === '{Q}') return { kind: 'untap' };
    if (/^(\{[^}]+\})+$/.test(p)) return { kind: 'mana', mana: p };
    if (/^[+−-]?\d+$/.test(p)) return { kind: 'loyalty', amount: Number(p.replace('−', '-')) };
    let m = p.match(/^Sacrifice (.+)$/i);
    if (m) {
      const o = readObject(m[1]);
      if (o) return { kind: 'sacrifice', what: o };
    }
    m = p.match(/^Pay (\w+) life$/i);
    if (m && readNumber(m[1]) !== null) return { kind: 'pay_life', amount: readNumber(m[1])! };
    m = p.match(/^Discard (\w+) cards?$/i);
    if (m && readNumber(m[1]) !== null) return { kind: 'discard', amount: readNumber(m[1])! };
    return { kind: 'unparsed', text: p };
  });
}

function readStatic(line: string): StaticEffect | null {
  let m = line.match(/^(.+?) gets? ([+-]\d+)\/([+-]\d+)$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'pump_all', what: o, power: Number(m[2]), toughness: Number(m[3]), layer: '7c' };
  }
  m = line.match(new RegExp(`^(.+?) (?:have|has) ((?:${KEYWORDS_GRANTABLE})(?:(?:, | and |, and )(?:${KEYWORDS_GRANTABLE}))*)$`, 'i'));
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'grant_all', what: o, keywords: m[2].toLowerCase().split(/, and |, | and /), layer: '6' };
  }
  m = line.match(/^(.+?) can't (block|attack|be blocked|be countered)$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'cant', what: o, action: m[2].replace(' ', '_') as 'block' };
  }
  m = line.match(/^(.+?) doesn't untap during (?:your|its controller's) untap step$/);
  if (m) {
    const o = readObject(m[1]);
    if (o) return { kind: 'cant', what: o, action: 'untap' };
  }
  return null;
}

// ─── Lines and cards ──────────────────────────────────────────────────────────

/** Keyword abilities with an optional parameter: "Ward {2}", "Protection from red", "Equip {1}". */
function readKeywordLine(line: string, keywords: string[], rules: Map<string, string>): Ability[] | null {
  const out: Ability[] = [];
  for (const part of line.split(/[,;] /)) {
    const p = part.toLowerCase();
    const k = keywords.find((kw) => p === kw || p.startsWith(`${kw} `) || p.startsWith(`${kw}—`));
    if (!k) return null;
    const param = part.slice(k.length).replace(/^[ —]+/, '').trim();
    if (param.includes(':')) return null;
    const rule = rules.get(k);
    out.push({ kind: 'keyword', name: k, ...(param ? { param } : {}), ...(rule ? { rule } : {}) });
  }
  return out;
}

export interface ReaderContext {
  /** Lower-cased keyword abilities, longest first (keywordMatcher). */
  keywords: string[];
  /** Lower-cased keyword → CR rule number (from rules/data/keywords.json). */
  keywordRules?: Map<string, string>;
}

/** Group "Choose one —" with the "• mode" lines under it. */
function groupModes(lines: string[]): string[] {
  const out: string[] = [];
  for (const l of lines) {
    if (l.startsWith('•') && out.length && /—$|—\s*$/.test(out[out.length - 1].split('\n')[0])) {
      out[out.length - 1] += `\n${l}`;
    } else {
      out.push(l);
    }
  }
  return out;
}

export function readLine(rawLine: string, isSpell: boolean, ctx: ReaderContext): Ability[] {
  const line = dropAbilityWord(rawLine);
  const kw = readKeywordLine(line, ctx.keywords, ctx.keywordRules ?? new Map());
  if (kw) return kw;

  // Modal: "Choose one —\n• A\n• B"
  const modal = line.match(/^(?:(.+?), )?[Cc]hoose (one|two|one or both|one or more|any number) —\n([\s\S]+)$/);
  if (modal) {
    const modes = modal[3].split('\n').map((l) => readEffects(l.replace(/^•\s*/, '')).effects);
    const [min, max] = { one: [1, 1], two: [2, 2], 'one or both': [1, 2], 'one or more': [1, modes.length], 'any number': [0, modes.length] }[modal[2]] as [number, number];
    const effect: Effect = { kind: 'choose_modes', min, max, modes };
    if (!modal[1]) return [isSpell ? { kind: 'spell', effects: [effect] } : { kind: 'unparsed', text: rawLine }];
    const trig = readTrigger(modal[1]);
    return [trig ? { kind: 'triggered', event: trig, effects: [effect] } : { kind: 'unparsed', text: rawLine }];
  }

  // Triggered: "When/Whenever/At …, effect."
  const trig = line.match(/^((?:When|Whenever|At) [^,]+), (?:if ([^,]+), )?(.+)$/);
  if (trig) {
    const event = readTrigger(trig[1]);
    if (!event) return [{ kind: 'unparsed', text: rawLine }];
    const { effects, optional } = readEffects(trig[3]);
    return [{ kind: 'triggered', event, ...(trig[2] ? { condition: trig[2] } : {}), ...(optional ? { optional } : {}), effects }];
  }

  // Activated: "cost: effect."
  const colon = line.search(/: /);
  if (colon > 0 && !line.slice(0, colon).includes('"')) {
    const costs = readCosts(line.slice(0, colon));
    let rest = line.slice(colon + 2);
    let timing: 'sorcery' | undefined;
    if (/ Activate only as a sorcery\.$/.test(rest)) {
      timing = 'sorcery';
      rest = rest.replace(/ Activate only as a sorcery\.$/, '');
    }
    const { effects } = readEffects(rest);
    const isManaAbility = effects.length > 0 && effects.every((e) => e.kind === 'add_mana');
    return [{ kind: 'activated', costs, effects, isManaAbility, ...(timing ? { timing } : {}) }];
  }

  // Replacement: enters tapped.
  const tapped = line.match(/^this enters tapped(?: unless (.+))?\.$/i);
  if (tapped) return [{ kind: 'replacement', effect: { kind: 'enters_tapped', ...(tapped[1] ? { unless: tapped[1] } : {}) } }];

  if (isSpell) {
    const st = readStatic(line.replace(/\.$/, ''));
    if (st) return [{ kind: 'static', effect: st }];
    const extra = line.match(/^As an additional cost to cast this, (.+)\.$/i);
    if (extra) {
      const cost = readCosts(capitalFirst(extra[1]));
      return [{ kind: 'spell', effects: [], additionalCosts: cost }];
    }
    const { effects } = readEffects(line);
    return [{ kind: 'spell', effects }];
  }

  const st = readStatic(line.replace(/\.$/, ''));
  if (st) return [{ kind: 'static', effect: st }];
  return [{ kind: 'unparsed', text: rawLine }];
}

export interface ReaderCard {
  oracle_id: string;
  name: string;
  oracle_text?: string;
  type_line?: string;
  card_faces?: { name: string; oracle_text?: string; type_line?: string }[];
}

export function readCard(card: ReaderCard, ctx: ReaderContext): CardBehaviour {
  const faces = card.card_faces?.length
    ? card.card_faces.map((f) => ({ name: f.name, text: f.oracle_text, type: f.type_line ?? card.type_line }))
    : [{ name: card.name, text: card.oracle_text, type: card.type_line }];
  return {
    oracleId: card.oracle_id,
    name: card.name,
    faces: faces.map((f) => {
      const isSpell = /\b(Instant|Sorcery)\b/.test(f.type ?? '');
      const lines = groupModes(abilityLines(normaliseSelf(f.text ?? '', f.name)));
      return { name: f.name, abilities: lines.flatMap((l) => readLine(l, isSpell, ctx)) };
    }),
    source: 'reader',
    version: 1,
    schema: 1,
  };
}
