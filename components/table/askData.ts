/**
 * The engine's questions as data (rules/stack/ask.ts, docs/ASK_DATA_DESIGN.md): a key and its values beside the English
 * sentence, so the phone writes the question in the player's language. A question from an engine that sent none (an
 * older table, a game saved before) is read back out of its sentence where this phone recognises it (`askOf`). A
 * question with no words here is shown in the engine's English.
 */
import { toYou } from '../../rules/stack/secondPerson';
import type { Ask, AskParam, EffectsParam } from '@/rules/stack/ask';
import { conditionEs, costsEs, effectsEs, specEs } from './askSpanish';
import { groupSymbols } from './manaAmount';
import { whyWords } from './refusalWords';
import { spanish, tw, twHas } from './words';

export type { Ask, AskParam };

/** `half`: words of the engine's this phone can't translate are left in English inside the sentence (what a target is for). */
function valueWords(v: AskParam, half = false): string | null {
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if ('w' in v) return twHas(`askq.w.${v.w}`) ? tw(`askq.w.${v.w}`) : null;
  if ('cost' in v) return costInWords(v.cost).words;
  if ('said' in v) {
    const all = v.said.map((a) => renderAsk(a, half));
    return all.some((x) => x === null) ? null : v.sep === undefined ? all.map((x) => ` ${x}`).join('') : all.join(v.sep);
  }
  if ('en' in v) {
    if (!spanish()) return v.en;
    const said = 'spec' in v ? specEs(v.spec, v.many, v.bare) : 'costs' in v ? costsEs(v.costs) : 'cond' in v ? conditionEs(v.cond) : effectsEs(v);
    return said ?? (half ? v.en : null);
  }
  const all = v.all.map((x) => valueWords(x, half));
  if (!all.length || all.some((x) => x === null)) return null;
  const last = tw(v.or ? 'askq.or' : 'askq.and');
  return all.length === 1 ? all[0] : `${all.slice(0, -1).join(', ')} ${last} ${all[all.length - 1]}`;
}

const upper = (s: string) => s.replace(/^(¿?)(\p{Ll})/u, (_, q: string, l: string) => q + l.toUpperCase());

/** A question whose last part (what the target is for) may stay in English when the rest can be said. */
const HALF = new Set(['target', 'targetFirst']);

/** The question in the app's language, or null when this phone doesn't know the key or one of its words (an older app, a newer engine): then the English is shown. */
export function renderAsk(ask: Ask, half = HALF.has(ask.key)): string | null {
  // (The parts a question may go without: what more there is to it, whom it is aimed at, what it is for, where a card found goes.)
  const vars: Record<string, string> = { more: '', aimed: '', for: '', goes: '', kind: '' };
  for (const [k, v] of Object.entries(ask.p ?? {})) {
    // (What follows from the answer may stay in the engine's words too: better than the whole question in English.)
    const s = valueWords(v, half || (k === 'do' && /^then(Also|After)$/.test(ask.key)));
    if (s === null) return null;
    // ("¿Puedes poner …?" would ask something else.)
    vars[k] = k === 'do' ? s.replace(/^puedes /, '') : s;
  }
  // (The combat questions and a few more have had their words under `table.ask` all along.)
  const key = [...(Number(ask.p?.n) === 1 ? [`askq.${ask.key}_one`] : []), `askq.${ask.key}`, `ask.${ask.key}`].find(twHas);
  if (!key) return null;
  const own = tw(key, vars);
  // (After the card's name the sentence goes on in small letters, unless it begins with a name itself.)
  const named = Object.values(ask.p ?? {}).some((v) => typeof v === 'string' && v && own.startsWith(v));
  let s = !ask.src ? own : tw('askq.from', { card: ask.src, ask: named ? own : own.replace(/^(¿?)(\p{Lu})(?!\p{Lu})/u, (_, q: string, l: string) => q + l.toLowerCase()) });
  if (ask.for) s = tw('askq.forPlayer', { ask: s, name: ask.for });
  if (ask.told) s = `${whyWords(withoutRules(ask.told))}. ${s}`;
  if (ask.refused) s = `${tw('pick.refused', { why: whyWords(withoutRules(ask.refused)) })}. ${s}`;
  return ask.who ? `${ask.who}: ${s}` : s;
}

/** What effects do, in the app's language when it isn't the engine's; null: the engine's own words. */
export const doingWords = (v: Omit<EffectsParam, 'en' | 'actor'> & { actor?: string }): string | null => (spanish() ? effectsEs(v) : null);

/** The question as the title of its sheet: its first letter a capital. */
export const askTitle = (ask: Ask): string | null => { const s = renderAsk(ask); return s && upper(s); };
/** "(603.3b)", "508.1h": rule numbers are for us, not for the player. */
function withoutRules(said: string): string {
  const s = toYou(said);
  const N = '\\d{3}(?:\\.\\d+[a-z]*)?';
  return s.replace(new RegExp(`\\s*\\((?:${N})(?:,\\s*${N})*\\)`, 'g'), '').replace(new RegExp(`,\\s*${N}(?=[,)])`, 'g'), '').trim();
}
export { withoutRules as plainWords };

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
  [/^(.+?) — keep which mana floating\?$/, 'keepMana', ['card']],
  [/^(.+), choose a colour$/, 'colourFor', ['card']],
  [/^(.+?) — pay which\?$/, 'payWhich', ['card']],
  [/^untap (\d+) for (.+)$/, 'untapFor', ['n', 'card']],
  [/^remove which counter for (.+)\?$/, 'counterFor', ['card']],
  [/^unlock which door of (.+)\?$/, 'unlockDoor', ['card']],
  [/^cast which (door|part|half|face) of (.+)\?$/, 'castWhich', ['w:side', 'card']],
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
  // "Add which mana?": the answer is an amount of mana.
  if (/^(\{[WUBRGC]\})+$/.test(label)) return groupSymbols(label);
  const known = ask ?? read(label, OPTIONS);
  const words = known && renderAsk(known);
  if (!words) return changeWords(label);
  return /^[A-Z]/.test(label) ? upper(words) : words;
}

/** What each effect does in "which applies first?" ("Shield (prevent all)", "A (+1) then B (×2): 3 Treasure"), and the part of a card to cast: names stay, the rest is the app's. */
const CHANGES: [RegExp, string][] = [
  [/\(prevent all\)/g, 'prevAll'], [/\(prevent the next (\d+)\)/g, 'prevNext'], [/\(prevent (\d+)\)/g, 'prevN'],
  [/\(prevent half, rounded up\)/g, 'halfUp'], [/\(prevent half, rounded down\)/g, 'halfDown'], [/\(at least (\d+)\)/g, 'atLeast'],
  [/\(prevent it this once\)/g, 'once'], [/\(dredge (\d+)\)/g, 'dredge'], [/\(([^()]+) instead\)/g, 'instead'], [/\) then /g, 'then'], [/^a prevention effect$/g, 'anEffect'],
  [/\(adventure\)$/g, 'adventure'], [/^Both \(fused\)/g, 'both'],
];
const changeWords = (label: string): string => (spanish() ? CHANGES.reduce((s, [re, key]) => s.replace(re, (_, n) => tw(`sa.order.${key}`, { n: typeof n === 'string' ? n : '' })), label) : label);

/** What the button for choosing nothing says, when the engine names it ("Don't cast it"). */
const NONE: Record<string, string> = {
  'No one': 'noOne', "Don't bargain": 'bargain', 'No gift': 'gift', 'No conspire': 'conspire', 'No offering': 'offering', 'Pay with mana': 'mana', None: 'none', 'No blocks': 'blocks', "Don't reveal it": 'reveal',
  'Sacrifice nothing': 'sacrifice', 'No land': 'land', "Don't cast it": 'cast', 'Put it into your hand': 'hand', 'Keep the target': 'target', 'Leave it as it is': 'leave',
};
export const noneWords = (none: string): string => (NONE[none] ? tw(`sa.none.${NONE[none]}`) : none);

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
