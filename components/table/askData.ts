/**
 * The engine's questions as data (docs/ASK_DATA_DESIGN.md): a key and its values beside the English sentence, so the
 * phone writes the question in the player's language. The engine does not send them yet; until it does, `askOf` reads the
 * key and values back out of the sentences it can recognise. A question with no key is shown in the engine's English.
 */
import { tw, twHas } from './words';

/**
 * A value in a question: a number or a name as it is (card names and mana stay as they are), a word with a translation
 * (`w`: "table.askq.w.<w>"), or several joined ("a, b and c").
 */
export type AskParam = string | number | { w: string } | { all: AskParam[]; or?: boolean };

export interface Ask {
  /** "table.askq.<key>"; with `n` = 1, "<key>_one" when there is one. */
  key: string;
  p?: Record<string, AskParam>;
  /** The seat asked, when it isn't simply the seat the question is for. */
  who?: string;
  /** The card that asks, in front ("Lab Looter — discard a card"). */
  src?: string;
}

function valueWords(v: AskParam): string | null {
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if ('w' in v) return twHas(`askq.w.${v.w}`) ? tw(`askq.w.${v.w}`) : null;
  const all = v.all.map(valueWords);
  if (!all.length || all.some((x) => x === null)) return null;
  const last = tw(v.or ? 'askq.or' : 'askq.and');
  return all.length === 1 ? all[0] : `${all.slice(0, -1).join(', ')} ${last} ${all[all.length - 1]}`;
}

/** The question in the app's language, or null when this phone doesn't know the key or one of its words (an older app, a newer engine): then the English is shown. */
export function renderAsk(ask: Ask): string | null {
  const vars: Record<string, string> = {};
  for (const [k, v] of Object.entries(ask.p ?? {})) {
    const s = valueWords(v);
    if (s === null) return null;
    vars[k] = s;
  }
  const one = `askq.${ask.key}_one`;
  const key = Number(ask.p?.n) === 1 && twHas(one) ? one : `askq.${ask.key}`;
  if (!twHas(key)) return null;
  const own = tw(key, vars);
  // (After the card's name the sentence goes on in small letters, unless it begins with a name itself.)
  const s = !ask.src ? own : tw('askq.from', { card: ask.src, ask: Object.values(vars).some((v) => v && own.startsWith(v)) ? own : own.replace(/^(¿?)(\p{Lu})/u, (_, q: string, l: string) => q + l.toLowerCase()) });
  return ask.who ? `${ask.who}: ${s}` : s;
}

/** Each: the engine's sentence (rule numbers and the player's name already off), its key, and what the brackets hold. */
const SHAPES: [RegExp, string, string[]][] = [
  // Casting and paying
  [/^kick (.+)\? \(kicked, it may have more of its modes\)$/, 'kickModes', ['card']],
  [/^how many times is (.+) kicked\?$/, 'kickTimes', ['card']],
  [/^what was X for (.+)\?$/, 'whatX', ['card']],
  [/^how much mana did you spend to cast (.+)\?$/, 'manaSpent', ['card']],
  [/^bargain (.+)\? Sacrifice an artifact, enchantment or token$/, 'bargain', ['card']],
  [/^(.+?) — promise which opponent the gift\?$/, 'gift', ['card']],
  [/^(.+?) — add which mana\?$/, 'whichMana', ['card']],
  [/^(.+), choose a colour$/, 'colourFor', ['card']],
  [/^(.+?) — pay which\?$/, 'payWhich', ['card']],
  [/^untap (\d+) for (.+)$/, 'untapFor', ['n', 'card']],
  [/^remove which counter for (.+)\?$/, 'counterFor', ['card']],
  [/^unlock which door of (.+)\?$/, 'unlockDoor', ['card']],
  [/^cast which (door|part|half) of (.+)\?$/, 'castWhich', ['w:side', 'card']],
  [/^turn (.+) face up — pay which cost\?$/, 'faceUpCost', ['card']],
  [/^(.+?) — pay (\{.+\})\?$/, 'payFor', ['card', 'cost']],
  [/^madness — cast (.+) for (\{.+\})\?$/, 'madness', ['card', 'cost']],
  // Entering (before the plain "X — choose …" below, which would take "X enters" for a name)
  [/^pay (.+) to have (.+) enter untapped\?$/, 'enterUntapped', ['cost', 'card']],
  [/^(.+) enters — choose a number$/, 'entersNumber', ['card']],
  [/^(.+) enters — choose an opponent$/, 'entersOpponent', ['card']],
  [/^(.+) enters — choose a player$/, 'entersPlayer', ['card']],
  [/^(.+) enters — choose one$/, 'entersOne', ['card']],
  [/^(.+) enters — choose a colou?r$/, 'entersColour', ['card']],
  [/^(.+) enters — choose a creature type$/, 'entersType', ['card']],
  [/^(.+) enters as a copy of which permanent\?$/, 'entersCopy', ['card']],
  [/^riot — (.+) enters with a \+1\/\+1 counter or with haste\?$/, 'riot', ['card']],
  // Targets and choices
  [/^choose (\d+) for (.+)'s trigger$/, 'modesTrigger', ['n', 'card']],
  [/^choose (\d+) for (.+)$/, 'modes', ['n', 'card']],
  [/^choose (\d+) to (\d+) for (.+)$/, 'modesRange', ['n', 'max', 'card']],
  [/^(.+?) — choose one$/, 'chooseOne', ['card']],
  [/^(.+?) — choose a creature type$/, 'creatureType', ['card']],
  [/^(.+?) — choose a colou?r$/, 'chooseColour', ['card']],
  [/^(.+?) — choose an opponent$/, 'chooseOpponent', ['card']],
  [/^(.+?) — choose a player$/, 'choosePlayer', ['card']],
  [/^populate — choose a creature token to copy$/, 'populate', []],
  [/^proliferate — choose any number of permanents and players with counters\b.*$/, 'proliferate', []],
  [/^the legend rule\. Keep which (.+)\? The others go to the graveyard$/, 'legend', ['card']],
  // Moving cards
  [/^put (.+) in the command zone instead\?$/, 'commandInstead', ['card']],
  [/^move (.+) from your (graveyard|exile) to the command zone\?$/, 'commandFrom', ['card', 'w:zone']],
  [/^discard (\d+)$/, 'discard', ['n']],
  [/^discard a card$/, 'discardCard', []],
  [/^discard (\d+) cards$/, 'discardCards', ['n']],
  [/^connive — discard (\d+)$/, 'connive', ['n']],
  [/^(.+?) — discard (\d+)$/, 'discardFor', ['card', 'n']],
  [/^scry (\d+)$/, 'scry', ['n']],
  [/^surveil (\d+)$/, 'surveil', ['n']],
  [/^explore — put (.+) into your graveyard\?$/, 'explore', ['card']],
  [/^order the rest for the bottom$/, 'orderBottom', []],
  [/^(.+?) — put them back on top in which order\? \(the first ends on top\)$/, 'orderTop', ['card']],
  [/^manifest dread — choose the card to manifest \(the other goes to your graveyard\)$/, 'manifestDread', []],
  [/^cast (.+) from exile without paying its mana cost\?$/, 'castExileFree', ['card']],
  [/^cast one of these without paying its mana cost\?$/, 'castOneFree', []],
  [/^cast (.+) without paying its mana cost\?$/, 'castFree', ['card']],
  [/^play (.+) without paying its mana cost\?$/, 'playFree', ['card']],
  // Combat
  [/^attack whom\?$/, 'attackWhom', []],
  [/^(\d+) (.+) attack — how many at each\?$/, 'attackSplit', ['n', 'card']],
  [/^(\d+) (.+) block — how many block each attacker\?$/, 'blockSplit', ['n', 'card']],
  [/^(.+) blocks which attackers\? \(up to (\d+)\)$/, 'blocksMany', ['card', 'max']],
  [/^pay (.+) for (.+) to attack (.+)\? \((.+)\)$/, 'attackCost', ['cost', 'card', 'whom', 'source']],
  // Dice
  [/^roll a d(\d+)$/, 'roll', ['sides']],
  [/^discard a card at random \(1 of (\d+)\)$/, 'discardRandom', ['of']],
];

/** Answers the engine words itself (choose_option), the same way. */
const OPTIONS: [RegExp, string, string[]][] = [
  [/^All attack (.+)$/, 'opt.allAttack', ['whom']],
  [/^Split them up$/, 'opt.splitUp', []],
  [/^All (\d+) attack there$/, 'opt.allThere', ['n']],
  [/^Choose for each token$/, 'opt.eachToken', []],
  [/^Deal combat damage$/, 'opt.dealDamage', []],
  [/^A \+1\/\+1 counter$/, 'opt.plusCounter', []],
  [/^Haste$/, 'opt.haste', []],
  [/^(white|blue|black|red|green|colorless|colourless)$/i, 'opt.colour', ['w:colour']],
];

function read(text: string, shapes: typeof SHAPES): Ask | null {
  for (const [re, key, names] of shapes) {
    const m = text.match(re);
    if (!m) continue;
    const p: Record<string, AskParam> = {};
    names.forEach((name, i) => {
      if (name.startsWith('w:')) p[name.slice(2)] = { w: m[i + 1].toLowerCase().replace('colourless', 'colorless') };
      else p[name] = /^(n|max|of|sides)$/.test(name) ? Number(m[i + 1]) : m[i + 1];
    });
    return { key, ...(names.length ? { p } : {}) };
  }
  return null;
}

/** The key and values of a sentence of the engine's this phone recognises, or null. A question asked as something resolves may have its card's name in front (rules/stack/resolve.ts, `named`). */
export function askOf(text: string): Ask | null {
  const whole = read(text, SHAPES);
  if (whole) return whole;
  const from = /^(.+?) — (.+)$/.exec(text);
  const rest = from && read(from[2], SHAPES);
  return rest ? { ...rest, src: from[1] } : null;
}

/** An answer's words in the app's language: from its data, else recognised, else as the engine wrote it. */
export function optionWords(label: string, ask?: Ask | null): string {
  const known = ask ?? read(label, OPTIONS);
  const words = known && renderAsk(known);
  if (!words) return label;
  return /^[A-Z]/.test(label) ? words.charAt(0).toUpperCase() + words.slice(1) : words;
}

/** What a cost asks besides mana, piece by piece ("2 life", "discard a card"), as the engine words it. */
const COSTS: typeof SHAPES = [
  [/^(\d+) life$/, 'cost.life', ['n']],
  [/^discard a card$/, 'cost.discard', []],
  [/^discard (\d+) cards$/, 'cost.discardMany', ['n']],
  [/^mill a card$/, 'cost.mill', []],
  [/^mill (\d+) cards$/, 'cost.millMany', ['n']],
  [/^sacrifice it$/, 'cost.sacrificeIt', []],
  [/^sacrifice an? (creature|land|artifact|enchantment|permanent|token)$/, 'cost.sacrifice', ['w:thing']],
];

/**
 * A cost in the app's language, and whether it is something done ("sacrifice a land") rather than an amount to pay
 * ("{2}", "3 life"). All of it or none: with a piece this phone doesn't know, the engine's own words.
 */
export function costInWords(cost: string): { words: string; act: boolean } {
  const plain = cost.replace(/^pay /, '');
  const act = /^(sacrifice|discard|return|exile|tap|untap|mill|remove|reveal|put)\b/i.test(plain);
  const pieces = plain.split(/, | and /).map((x) => {
    if (/^(\{[^}]+\})+$/.test(x)) return x;
    const known = read(x, COSTS);
    return known && renderAsk(known);
  });
  return { words: pieces.every((x): x is string => !!x) ? valueWords({ all: pieces as string[] }) ?? plain : plain, act };
}
