/**
 * The game log's lines in the app's language. The log is written in English where the game is kept (game/describe.ts,
 * the table's server, rules/engine/byHand.ts), and is saved, sent and reported as it was written; this reads a line as
 * it is DRAWN and says it with the words of `table.logSays`. Card names and players' names are kept as they come, and a
 * line (or a piece of one) that it does not know stays as it was written.
 */
import { costInWords } from './askData';
import { counterKind } from './stateWords';
import { spanish, tw, twHas } from './words';

const ZONES: Record<string, string> = { library: 'library', hand: 'hand', battlefield: 'battlefield', graveyard: 'graveyard', exile: 'exile', 'command zone': 'command' };
/** " la biblioteca", "exilio": a zone in the middle of a line. */
const zone = (z: string): string => (ZONES[z] ? tw(`logSays.zone.${ZONES[z]}`) : z);
/** "battlefield → exile": a zone on its own. */
const place = (z: string): string => (ZONES[z] ? tw(`byHand.zone.${ZONES[z]}`).toLowerCase() : z);
const cards = (n: string): string => tw(n === '1' ? 'logSays.aCard' : 'logSays.nCards', { n });

/** One thing of a list: "a card", "3 Egg tokens", "Face-down creature 2"; else a name, as it is. */
function thing(x: string): string {
  const more = x.match(/^(.+) and (\d+) more$/);
  if (more) return tw('logSays.andMore', { what: thing(more[1]), n: more[2] });
  if (x === 'a card') return cards('1');
  if (x === 'a face-down card') return tw('logSays.aFaceDown');
  let m = x.match(/^(\d+) cards$/);
  if (m) return cards(m[1]);
  if ((m = x.match(/^(\d+) face-down cards$/))) return tw('logSays.nFaceDown', { n: m[1] });
  if ((m = x.match(/^(\d+) (.+) tokens$/))) return tw('logSays.nTokens', { n: m[1], name: m[2] });
  if ((m = x.match(/^[Ff]ace-down (creature|land|card|spell|commander)( \d+)?$/))) return `${tw(`logSays.down.${m[1]}`)}${m[2] ?? ''}`;
  return x;
}
/** The things a line names. (A name with a comma in it comes out as it went in.) */
const things = (list: string): string => list.split(', ').map(thing).join(', ');
const capital = (s: string): string => `${s.charAt(0).toUpperCase()}${s.slice(1)}`;
const step = (s: string): string => { const key = `logSays.step.${s.toLowerCase().replace(/ /g, '_')}`; return twHas(key) ? tw(key) : s; };
const lost = (why: string): string => { const key = `logSays.lost.${why.replace(/[^a-z0-9]+/gi, '_')}`; return twHas(key) ? tw(key) : why; };

/** How a spell was cast, bit by bit: "kicked, from the graveyard, tax 2". */
const how = (bits: string): string => bits.split(', ').map((b) => {
  const kicked = b.match(/^kicked( ×\d+)?$/), from = b.match(/^from (?:the )?(.+)$/), tax = b.match(/^tax (\d+)$/);
  if (kicked) return `${tw('logSays.kicked')}${kicked[1] ?? ''}`;
  if (b === 'without paying its mana cost') return tw('logSays.free');
  if (from && ZONES[from[1]]) return tw('logSays.from', { zone: zone(from[1]) });
  return tax ? tw('logSays.tax', { n: tax[1] }) : b;
}).join(', ');

/** What a piece of a line is, and so how it is said. */
type As = 'what' | 'What' | 'zone' | 'place' | 'cards' | 'how' | 'step' | 'lost' | 'counter' | 'rounds' | 'as';
const SAY: Record<As, (s: string) => string> = {
  what: things, What: (s) => capital(things(s)), zone, place, cards, how, step, lost, counter: counterKind, as: (s) => s,
  rounds: (s) => s.replace(/Tie, rolled again: /g, `${tw('logSays.tie')} `).replace(/^Rolls: /, `${tw('logSays.rolls')} `),
};

/** Each line the log writes: its shape, its words, and what its pieces are, by name. The first that fits is it. */
const SHAPES: [RegExp, string, (readonly [string, As])[]][] = [
  [/^Shuffled and drew 7$/, 'start', []],
  [/^Resumed the saved game$/, 'resumed', []],
  [/^(.+) goes first\. (Rolls: .+)$/, 'goesFirst', [['name', 'as'], ['rolls', 'rounds']]],
  [/^Shuffled the library$/, 'shuffled', []],
  [/^Shuffled (.+) into the library$/, 'shuffledIn', [['what', 'what']]],
  [/^Couldn't draw: the library is empty$/, 'noDraw', []],
  [/^Drew (?:a card|(\d+) cards)(?: \((.+?)\))?, and the library is empty$/, 'drewLast', [['cards', 'cards'], ['who', 'as']]],
  [/^Drew (?:a card|(\d+) cards)$/, 'drew', [['cards', 'cards']]],
  [/^Drew (?:a card|(\d+) cards)(?: \((.+?)\))? with (.+)$/, 'drewWith', [['cards', 'cards'], ['who', 'as'], ['what', 'what']]],
  [/^Milled (\d+) cards?$/, 'milled', [['cards', 'cards']]],
  [/^(.+) enters the battlefield tapped$/, 'entersTapped', [['what', 'What']]],
  [/^(.+) enters the battlefield$/, 'enters', [['what', 'What']]],
  [/^(.+) enters? tapped$/, 'entersTapped', [['what', 'What']]],
  [/^Cast (.+) from the command zone$/, 'castCommand', [['what', 'what']]],
  [/^Cast (.+?) \((.+)\)$/, 'castHow', [['what', 'what'], ['how', 'how']]],
  [/^Cast (.+)$/, 'cast', [['what', 'what']]],
  [/^Moved (.+)$/, 'moved', [['what', 'what']]],
  [/^Put (.+) onto the battlefield from (?:the )?(library|graveyard|exile|command zone)( \(enters? tapped\))?$/, 'putFrom', [['what', 'what'], ['zone', 'zone'], ['tapped', 'as']]],
  [/^Put (.+) onto the battlefield( \(enters? tapped\))?$/, 'put', [['what', 'what'], ['tapped', 'as']]],
  [/^Played (.+?)( \(enters? tapped\))?$/, 'played', [['what', 'what'], ['tapped', 'as']]],
  [/^(\d+) cards? in hand left the game$/, 'handLeft', [['cards', 'cards']]],
  [/^(.+) left the game$/, 'left', [['what', 'What']]],
  [/^(Scry|Surveil) (\d+): kept (?:it|them all) on top$/, 'keptAll', [['how', 'as'], ['n', 'as']]],
  [/^(Scry|Surveil) (\d+): kept (\d+) of the \d+ on top$/, 'kept', [['how', 'as'], ['n', 'as'], ['k', 'as']]],
  [/^Put (.+) on the (?:top) of the library in a random order$/, 'topRandom', [['what', 'what']]],
  [/^Put (.+) on the (?:bottom) of the library in a random order$/, 'bottomRandom', [['what', 'what']]],
  [/^Put (.+) into the library, (\d+) cards? below the top$/, 'under', [['what', 'what'], ['cards', 'cards']]],
  [/^Put (.+) on the top of the library$/, 'top', [['what', 'what']]],
  [/^Put (.+) on the bottom of the library$/, 'bottom', [['what', 'what']]],
  [/^Discarded (.+?)( \([^()]+\))? → (.+)$/, 'discardedTo', [['what', 'what'], ['who', 'as'], ['zone', 'place']]],
  [/^Discarded (.+)$/, 'discarded', [['what', 'what']]],
  [/^(.+) (?:was|were) sacrificed(?: \((\d+) of (\d+)\))?$/, 'sacrificed', [['what', 'what'], ['n', 'as'], ['of', 'as']]],
  [/^(.+) died$/, 'died', [['what', 'what']]],
  [/^(.+): stack → (.+)$/, 'fromStack', [['what', 'What'], ['zone', 'place']]],
  [/^(.+) stays? in exile$/, 'staysExile', [['what', 'What']]],
  [/^(.+): (library|hand|battlefield|graveyard|exile|command zone) → (library|hand|battlefield|graveyard|exile|command zone)$/, 'fromTo', [['what', 'What'], ['from', 'place'], ['zone', 'place']]],
  [/^Tapped (.+)$/, 'tapped', [['what', 'what']]],
  [/^Untapped everything$/, 'untappedAll', []],
  [/^Untapped (.+)$/, 'untapped', [['what', 'what']]],
  [/^Put back (.+) as before$/, 'putBack', [['what', 'what']]],
  [/^Turned (.+) face up: (.+)$/, 'faceUpWas', [['what', 'what'], ['name', 'what']]],
  [/^Turned (.+) face up$/, 'faceUp', [['what', 'what']]],
  [/^Turned (.+) face down$/, 'faceDown', [['what', 'what']]],
  [/^(.+): (.+) is face up$/, 'otherFace', [['what', 'What'], ['name', 'as']]],
  [/^Transformed (.+)$/, 'transformed', [['what', 'what']]],
  [/^([+−]\d+) (\S.*?) on (.+)$/, 'counters', [['n', 'as'], ['kind', 'counter'], ['what', 'what']]],
  [/^Attached (.+) to (.+)$/, 'attached', [['what', 'what'], ['to', 'what']]],
  [/^Unattached (.+)$/, 'unattached', [['what', 'what']]],
  [/^(.+): got (?:an?|the emblem) (.+)$/, 'emblem', [['who', 'as'], ['name', 'as']]],
  [/^(.+): the copy became a token$/, 'copyToken', [['what', 'what']]],
  [/^Created an? (.+) token( \(tapped\))?$/, 'token', [['name', 'as'], ['tapped', 'as']]],
  [/^Created (\d+) (.+) tokens( \(tapped\))?$/, 'tokens', [['n', 'as'], ['name', 'as'], ['tapped', 'as']]],
  [/^Copied (.+)$/, 'copied', [['what', 'what']]],
  [/^Playing with the top card revealed$/, 'topShown', []],
  [/^Stopped revealing the top card$/, 'topHidden', []],
  [/^Shows their hand to (.+)$/, 'handShown', [['who', 'as']]],
  [/^Stopped showing their hand$/, 'handHidden', []],
  [/^Turn (\d+) begins$/, 'turn', [['n', 'as']]],
  [/^Turn (\d+): untapped and drew$/, 'turnDrew', [['n', 'as']]],
  [/^(Untap step|Upkeep|Draw step|First main phase|Beginning of combat|Declare attackers|Declare blockers|Combat damage|End of combat|Second main phase|End step|Cleanup)$/, 'stepIs', [['step', 'step']]],
  [/^Revealed (.+)$/, 'revealed', [['what', 'what']]],
  [/^(.+) is no longer a copy$/, 'noCopy', [['what', 'What']]],
  [/^(.+) became a copy of (.+)$/, 'becameCopy', [['what', 'What'], ['name', 'what']]],
  [/^Searched their library and found nothing$/, 'foundNothing', []],
  [/^Searched their library for (.+) \(to (.+?)( tapped)?\)$/, 'foundWhat', [['what', 'what'], ['zone', 'place'], ['tapped', 'as']]],
  [/^Searched their library and put (\d+) cards? into their (.+?)( tapped)?$/, 'foundHow', [['cards', 'cards'], ['zone', 'place'], ['tapped', 'as']]],
  [/^Searched the library$/, 'searched', []],
  [/^Looked at the top (\d+) cards? of the library$/, 'lookedTop', [['cards', 'cards']]],
  [/^(.+) now controls (.+)$/, 'controls', [['who', 'as'], ['what', 'what']]],
  [/^(.+) is now level (\d+)$/, 'level', [['what', 'What'], ['n', 'as']]],
  [/^(.+) is no longer suspected$/, 'notSuspected', [['what', 'What']]],
  [/^(.+) is suspected$/, 'suspected', [['what', 'What']]],
  [/^(.+) becomes renowned$/, 'renowned', [['what', 'What']]],
  [/^(.+) is the Ring-bearer$/, 'ringBearer', [['what', 'What']]],
  [/^(.+) becomes prepared$/, 'prepared', [['what', 'What']]],
  [/^(.+) is saddled$/, 'saddled', [['what', 'What']]],
  [/^(.+) is exerted$/, 'exerted', [['what', 'What']]],
  [/^(.+) is exiled with (.+)$/, 'exiledWith', [['what', 'What'], ['name', 'what']]],
  [/^(.+) was made by (.+)$/, 'madeBy', [['what', 'What'], ['name', 'what']]],
  [/^(.+) protects (.+)$/, 'protects', [['who', 'as'], ['what', 'what']]],
  [/^Chose (.+) for (.+)$/, 'chose', [['value', 'as'], ['what', 'what']]],
  [/^(.+) phased out$/, 'phasedOut', [['what', 'What']]],
  [/^(.+) phased in$/, 'phasedIn', [['what', 'What']]],
  [/^No longer goaded: (.+)$/, 'notGoaded', [['what', 'what']]],
  [/^Goaded (.+)$/, 'goaded', [['what', 'what']]],
  [/^(.+) is no longer monstrous$/, 'notMonstrous', [['what', 'What']]],
  [/^(.+) became monstrous$/, 'monstrous', [['what', 'What']]],
  [/^Became the monarch$/, 'monarch', []],
  [/^(.+) (?:became|becomes) the monarch$/, 'monarchWho', [['who', 'as']]],
  [/^Took the initiative$/, 'initiative', []],
  [/^(.+) (?:took|takes) the initiative$/, 'initiativeWho', [['who', 'as']]],
  [/^Ventured into (.+)$/, 'ventured', [['name', 'as']]],
  [/^Completed (.+)$/, 'completed', [['name', 'as']]],
  [/^Conceded$/, 'conceded', []],
  [/^Lost the game \((.+)\)$/, 'lostGame', [['why', 'lost']]],
  [/^(.+) lost the game \((.+)\)$/, 'lostWho', [['who', 'as'], ['why', 'lost']]],
  [/^(\S.*) conceded$/, 'concededWho', [['who', 'as']]],
  [/^Life ([+−]\d+)$/, 'life', [['n', 'as']]],
  [/^Poison ([+−]\d+)$/, 'poison', [['n', 'as']]],
  [/^(\S+) counters ([+−]\d+)$/, 'playerCounters', [['kind', 'as'], ['n', 'as']]],
  [/^(.+): commander damage from (.+) ([+−]\d+)$/, 'commanderDamage', [['who', 'as'], ['what', 'what'], ['n', 'as']]],
  [/^Commander tax of (.+) set by hand: (\d+)$/, 'commanderTax', [['what', 'what'], ['n', 'as']]],
  [/^Took a mulligan$/, 'mulligan', []],
  [/^Kept the hand$/, 'keptHand', []],
  [/^Kept the hand: (\d+) cards? after (\d+) mulligans? \(the first is free\)$/, 'keptAfter', [['cards', 'cards'], ['n', 'as']]],
  [/^Picked at random: (\d+) of (\d+)$/, 'picked', [['n', 'as'], ['of', 'as']]],
  [/^Flipped a coin: heads$/, 'heads', []],
  [/^Flipped a coin: tails$/, 'tails', []],
  [/^Rolled a d(\d+): (\d+)$/, 'rolled', [['of', 'as'], ['n', 'as']]],
  [/^(.+): no target chosen, so it is taken back; what was paid for it is returned$/, 'takenBack', [['what', 'What']]],
];
/** Pieces that are a remark of their own when they are there: " (enters tapped)", " tapped". */
const TAPPED = /^ \(?(?:enters? )?tapped\)?$/;

function known(line: string): string | null {
  for (const [re, key, parts] of SHAPES) {
    const m = line.match(re);
    if (!m) continue;
    const vars: Record<string, string> = {};
    parts.forEach(([name, as], k) => {
      const got = m[k + 1];
      if (name === 'tapped') vars.tapped = got && TAPPED.test(got) ? ` (${tw('logSays.isTapped')})` : '';
      else if (name === 'cards') vars.cards = cards(got ?? '1');
      else if (name === 'who' && key !== 'discardedTo') vars.who = key === 'drewWith' || key === 'drewLast' ? (got ? ` (${got})` : '') : got ?? '';
      else vars[name] = got === undefined ? '' : SAY[as](got);
    });
    if (key === 'sacrificed') return tw(vars.n ? 'logSays.sacrificedOf' : 'logSays.sacrificed', vars);
    return tw(`logSays.${key}`, vars);
  }
  return null;
}

/** "Drew a card (Ana)": whose it was follows the line, in every line that can say it. */
function said(line: string): string | null {
  const whose = line.match(/^(.+?)( \([^()]+\))$/);
  // (What a shape says between brackets itself comes first: "Lost the game (…)", "Cast Bear (kicked)".)
  return known(line) ?? (whose ? ((x) => (x === null ? null : `${x}${whose[2]}`))(known(whose[1])) : null);
}

/** One move of "By hand: …": as the log says it, or in the words only a move by hand has. */
function byHand(piece: string): string {
  const own: [RegExp, string][] = [
    [/^(.+?)'s life ([+−]\d+)$/, 'handLife'], [/^(.+?)'s poison ([+−]\d+)$/, 'handPoison'],
    [/^(.+) takes an extra turn after this one$/, 'handTurn'], [/^an additional combat phase this turn$/, 'handCombat'], [/^removed an extra combat phase$/, 'handNoCombat'],
  ];
  for (const [re, key] of own) { const m = piece.match(re); if (m) return tw(`logSays.${key}`, { who: m[1] ?? '', n: m[2] ?? '' }); }
  const line = said(capital(piece));
  return line === null ? piece : `${line.charAt(0).toLowerCase()}${line.slice(1)}`;
}

const KEPT = 600;
const read = new Map<string, string>();

/** A line of the log as it is drawn on this phone. */
export function logWords(line: string): string {
  if (!spanish()) return line;
  const had = read.get(line);
  if (had !== undefined) return had;
  const hand = line.match(/^(?:([^:]+): )?By hand: (.+)$/);
  let out: string | null = null;
  if (hand) out = `${hand[1] ? `${hand[1]}: ` : ''}${tw('logSays.byHand')}: ${hand[2].split('; ').map(byHand).join('; ')}`;
  else {
    out = said(line);
    // "Ana: Drew a card", "Ana cast Bear (kicked)": who did it, in front.
    const actor = out === null ? line.match(/^([^:]+): (.+)$/) ?? line.match(/^(.+?) (cast .+)$/) : null;
    const did = actor && said(capital(actor[2]));
    if (actor && did) out = `${actor[1]}: ${did}`;
  }
  if (read.size >= KEPT) read.clear();
  read.set(line, out ?? line);
  return out ?? line;
}

// ─── An ability's words under a mana row ─────────────────────────────────────

const MANA = '(?:\\{[^}]+\\})+';
const ADDS: [RegExp, string][] = [
  [new RegExp(`^Add (${MANA})$`), 'add'],
  [/^Add one mana of any color$/, 'addAny'],
  [/^Add one mana of any color in your commander's color identity$/, 'addIdentity'],
  [/^Add (two|three|four|five) mana of any one color$/, 'addAnyOne'],
  [/^Add (two|three|four|five) mana in any combination of colors$/, 'addMix'],
];
/** What is given up or paid for it, besides symbols: "Sacrifice this artifact", "Pay 1 life". */
function price(x: string): string | null {
  if (new RegExp(`^${MANA}$`).test(x)) return x;
  if (/^Sacrifice this (?:artifact|creature|land|enchantment|token|permanent)$/.test(x)) return tw('logSays.mana.sacrificeIt');
  if (x === 'Pay 1 life') return tw('logSays.mana.payLife');
  const asked = x.replace(/^Pay /, '').replace(/^[A-Z]/, (c) => c.toLowerCase()), said = costInWords(asked).words;
  return said === asked ? null : /^Pay /.test(x) ? tw('logSays.mana.pay', { cost: said }) : said;
}

/**
 * What a mana ability does, under its row of the pay sheet. The words come from the card's own text, in English:
 * said in the app's language when all of it is a price and the mana it makes, and otherwise left as the card has it.
 */
export function manaWords(label: string): string {
  if (!spanish()) return label;
  const m = label.match(/^([^:]+): (Add .+?)\.?$/);
  if (!m) return label;
  const cost = m[1].split(', ').map(price);
  if (cost.some((x) => x === null)) return label;
  const choice = m[2].match(new RegExp(`^Add (${MANA}(?:(?:, | or |, or )${MANA})+)$`));
  let does = choice ? tw('logSays.mana.add', { mana: choice[1].replace(/,? or /, ` ${tw('logSays.mana.or')} `) }) : null;
  for (const [re, key] of ADDS) {
    const got = does === null ? m[2].match(re) : null;
    if (got) does = tw(`logSays.mana.${key}`, { mana: got[1] ?? '', n: got[1] && twHas(`logSays.mana.${got[1]}`) ? tw(`logSays.mana.${got[1]}`) : '' });
  }
  return does === null ? label : `${cost.join(', ')}: ${does}.`;
}
