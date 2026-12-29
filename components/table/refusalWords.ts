/**
 * Why a move isn't possible now, and the short hints beside an action, in the app's language. The engine says
 * them as English sentences (rules/engine/timing.ts, live.ts); this reads the ones players meet and gives them
 * the words of `table.whyNot`. Like the questions (askData.ts) it changes only what is DRAWN, and a sentence it
 * does not know stays as the engine wrote it. Card names and the condition of an "activate only if …" are kept as they come.
 */
import { tw, twHas } from './words';

const SHAPES: [RegExp, string, string[]][] = [
  [/^that ability works only while it is on the battlefield$/, 'onlyBattlefield', []],
  [/^activate only once each turn$/, 'onceTurn', []],
  [/^activate only (\d+) times each turn$/, 'timesTurn', ['n']],
  [/^activate only if (.+)$/, 'onlyIf', ['what']],
  [/^an exhaust ability can be activated only once$/, 'exhaust', []],
  [/^a power-up ability can be activated only once$/, 'powerUp', []],
  [/^power-up abilities can't be activated this turn$/, 'powerUpTurn', []],
  [/^A face-down permanent has no abilities: turn it face up first$/, 'faceDown', []],
  [/^Activate only as a sorcery: your main phase, with the stack empty$/, 'sorceryMana', []],
  [/^Nobody gets priority in the cleanup step$/, 'cleanup', []],
  [/^(.+) has split second: no spells or abilities until it resolves$/, 'split', ['name']],
  [/^(.+) has already used a loyalty ability this turn$/, 'loyaltyUsed', ['name']],
  [/^(.+) has already used (\d+) loyalty abilities this turn$/, 'loyaltyUsedN', ['name', 'n']],
  [/^.+ can't be turned face up: it has no morph or disguise, and it isn't a creature card that was manifested or cloaked$/, 'noFaceUp', []],
  [/^It can't be turned face up \((.+)\)$/, 'faceUpStopped', ['name']],
  [/^Only the top card of your library can be played from there, when a card lets you$/, 'topOnly', []],
  [/^(.+) lets you do that only once each turn$/, 'onceByCard', ['name']],
  [/^no player it can target — (.+)$/, 'noTargets', ['what']],
  [/^that is not a legal target for it$/, 'illegalTarget', []],
  [/^the same target can't be chosen twice for one "target"$/, 'sameTarget', []],
  [/^choose (\d+) targets?$/, 'chooseTargets', ['n']],
  [/^choose (\d+) to (\d+) targets?$/, 'chooseTargetsTo', ['n', 'm']],
  [/^\{S\} is paid only with mana from a snow source, and (?:not enough|none) of the mana paid is$/, 'snowShort', []],
  [/^\{S\} is paid only with mana from a snow source, and you control none$/, 'snow', []],
  [/^the mana you chose \((.+)\) doesn't pay (.+): choose other sources, or don't pay$/, 'manaShort', ['have', 'cost']],
  [/^(.+) is a land: play it, don't cast it$/, 'isLand', ['name']],
  [/^It is already on the stack$/, 'onStack', []],
  [/^it was exiled by warp this turn — its owner may cast it once this turn has ended$/, 'warpWait', []],
  [/^a plotted card is cast in your own main phase with an empty stack, on a later turn than it became plotted$/, 'plotWait', []],
  [/^you need (\d+) life to pay for it$/, 'needLife', ['n']],
  [/^you can't pay (\d+) life — (.+)$/, 'cantPayLife', ['n', 'what']],
  [/^it was exiled on an adventure, so only (.+) can be cast from there$/, 'adventureOnly', ['name']],
  [/^it has no mana cost, so it can't be cast by paying one.*$/, 'noManaCost', []],
  [/^aftermath — cast this half only from your graveyard$/, 'aftermath', []],
  [/^every mode needs a legal target and none has one$/, 'noModes', []],
  [/^the same mode can't be chosen twice$/, 'modeTwice', []],
  [/^choose (\d+) modes?$/, 'modesN', ['n']],
  [/^choose (\d+) to (\d+) modes?$/, 'modesTo', ['n', 'm']],
  [/^X can't be 0$/, 'xZero', []],
  [/^it was foretold this turn — it can be cast for its foretell cost only on a later turn$/, 'foretoldWait', []],
  [/^it can't be cast that way now$/, 'notThatWay', []],
  [/^you need an unblocked attacker to return$/, 'unblocked', []],
  [/^the engine doesn't know this spell yet — cast it by hand$/, 'byHandSpell', []],
  [/^(.+)'s library is empty$/, 'emptyLibrary', ['name']],
  [/^Unlock a door in a main phase of your turn, with priority and an empty stack$/, 'room', []],
  [/^it is already tapped$/, 'tapped', []],
  [/^it is already untapped$/, 'untapped', []],
  [/^(?:(?!: ).)+ has summoning sickness, so it can't use (\{[TQ]\}) abilities yet$/, 'sick', ['t']],
  [/^(.+) can't be sacrificed \((.+)\)$/, 'cantSacrifice', ['name', 'what']],
  [/^(.+) can't have (.+) counters put on (?:it|them)$/, 'noCountersOn', ['name', 'what']],
  [/^nothing to sacrifice for it$/, 'noSacrifice', []],
  [/^choose at least one to sacrifice$/, 'sacrificeOne', []],
  [/^you are asked to sacrifice (\d+), not (\d+): nothing was moved$/i, 'sacrificeAsked', ['n', 'm']],
  [/^you are asked to discard (\d+), not (\d+): nothing was moved$/i, 'discardAsked', ['n', 'm']],
  [/^you are asked to choose (\d+), not (\d+): nothing was moved$/i, 'chooseAsked', ['n', 'm']],
  [/^not enough cards to discard$/, 'noDiscard', []],
  [/^(?:not enough cards|nothing) to exile(?: for it)?$/, 'noExile', []],
  [/^nothing has (\d+) (.*?)counters? to remove$/, 'noCounters', ['n', 'what']],
  [/^it hasn't (\d+) (.+?) counters$/, 'hasntCounters', ['n', 'what']],
  [/^not enough loyalty$/, 'noLoyalty', []],
  [/^not enough untapped permanents to tap$/, 'noTap', []],
  [/^only (\d+) cards? in the library, (\d+) can't be milled to pay for it$/, 'noMill', ['n', 'm']],
  [/^you control nothing to choose for it$/, 'noChoose', []],
  [/^nothing to return to your hand for it$/, 'noReturn', []],
  [/^not enough tapped permanents to untap$/, 'noUntap', []],
  [/^none of the ways to pay its cost can be paid$/, 'noWay', []],
  [/^you need untapped creatures with total power (\d+) or more to (\w+) it$/, 'crewNeeds', ['n', 'what']],
  [/^those creatures have total power (-?\d+), (\w+) needs (\d+)$/, 'crewShort', ['n', 'what', 'm']],
  [/^station — tap one other untapped creature you control$/, 'station', []],
  [/^only its controller can activate its abilities$/, 'controllerOnly', []],
  [/^that door is locked$/, 'doorLocked', []],
  [/^it is level (\d+); level (\d+) comes after level (\d+)$/, 'levelFirst', ['n', 'm', 'k']],
  [/^that ability works from level (\d+)$/, 'levelNeeds', ['n']],
  [/^Foretell only during your own turn$/, 'foretellTurn', []],
  [/^Play a land from your hand$/, 'fromHand', []],
  [/^The game is over$/, 'gameOver', []],
  [/^That question is for another player$/, 'otherQuestion', []],
  [/^a card is cast from (.+) only when something lets you$/, 'onlyWhenLets', []],
  [/^from your (hand|graveyard|exile|command zone)$/, 'fromZone', ['zone']],
  [/^from (?:the top of )?your (library|graveyard|exile|command) \((.+)\)$/, 'fromZoneBy', ['zone', 'name']],
  [/^instead of its mana cost$/, 'insteadOfCost', []],
  [/^no targets: each one$/, 'allTargets', []],
  [/^haste; back to your hand at the end step$/, 'dash', []],
  [/^exiled at the next end step; cast it from exile on a later turn$/, 'warp', []],
  [/^haste; draw a card when it dies; sacrificed at the next end step$/, 'blitz', []],
  [/^a 2\/2 with no name; turn it face up for (.+)$/, 'faceDownHint', ['cost']],
  [/^pay \{2\}: exile it face down; cast it on a later turn for its foretell cost$/, 'foretell', []],
  [/^(\d+) identical tokens$/, 'identical', ['n']],
  [/^how many$/, 'howMany', []],
  [/^for anything the engine missed$/, 'missed', []],
  [/^into your floating mana · (.+)$/, 'floating', ['what']],
  [/^no legal target(?: for it)?$/, 'noTarget', []],
  [/^it needs (\d+) legal targets? and there are only (\d+)$/, 'fewTargets', ['n', 'm']],
  [/^it needs (\d+) legal targets? and there is only (\d+)$/, 'oneTarget', ['n', 'm']],
  [/^[Tt]hat doesn't cover (.+)$/, 'short', ['cost']],
  [/^no mode has a legal target$/, 'noMode', []],
  [/^every mode was already chosen this turn$/, 'modesUsed', []],
  [/^every mode was already chosen$/, 'modesEver', []],
  [/^already chosen this turn$/, 'modeUsed', []],
  [/^already chosen$/, 'modeEver', []],
  [/^the modes not chosen before have no legal target$/, 'modesEverLeft', []],
  [/^the modes left were chosen this turn or have no legal target$/, 'modesLeft', []],
  [/^that ability belongs to (.+), which wasn't chosen for it$/, 'otherChoice', ['name']],
  [/^you need another untapped creature to tap$/, 'tapAnother', []],
  [/^it needs (\d+) to sacrifice with different names$/, 'sacrificeNames', ['n']],
  [/^you have no (.+) in hand to reveal$/, 'noReveal', ['what']],
];

/**
 * Combat: why a creature can't attack or block, must, or a declaration was refused (rules/engine/combat.ts), and what the
 * engine changed in one (rules/engine/live.ts). Words under `table.sp`; `src`: the card that says so, in brackets at the end.
 */
const SRC = '(?: \\((.+)\\))?$';
const COMBAT: [RegExp, string, string[]][] = [
  [/^(.+) is tapped$/, 'tapped', ['name']],
  [/^(.+) has summoning sickness: it hasn't been yours since your turn began$/, 'sick', ['name']],
  [/^(.+) has defender$/, 'defender', ['name']],
  [/^(.+) is goaded: it must attack a player other than (.+) if able$/, 'goadedOther', ['name', 'whom']],
  [/^(.+) is goaded: it must attack if able$/, 'goaded', ['name']],
  [/^(.+) has menace: it needs two or more blockers$/, 'menace', ['name']],
  [new RegExp(`^(.+) attacks each combat if able${SRC}`), 'attacksEach', ['name', 'src']],
  [new RegExp(`^(.+) attacks this combat if able${SRC}`), 'attacksThis', ['name', 'src']],
  [new RegExp(`^(.+) must attack an opponent of (.+) if able${SRC}`), 'mustAttackOpp', ['name', 'whom', 'src']],
  [new RegExp(`^(.+) must attack one of (.+) \\(most life among (.+)'s opponents\\) if able${SRC}`), 'mustAttackOne', ['name', 'whom', 'of', 'src']],
  [new RegExp(`^(.+) must attack (.+) \\(most life among (.+)'s opponents\\) if able${SRC}`), 'mustAttackMost', ['name', 'whom', 'of', 'src']],
  [/^(.+) must attack if able: it attacks (.+)$/, 'mustAttackNow', ['name', 'whom']],
  [new RegExp(`^(.+) must attack (.+) if able${SRC}`), 'mustAttack', ['name', 'whom', 'src']],
  [new RegExp(`^(.+) blocks each combat if able${SRC}`), 'blocksEach', ['name', 'src']],
  [new RegExp(`^(.+) must be blocked if able${SRC}`), 'mustBeBlocked', ['name', 'src']],
  [new RegExp(`^(.+) must block (.+) if able${SRC}`), 'mustBlock', ['name', 'whom', 'src']],
  [new RegExp(`^No more than (\\d+) creatures? can attack this combat${SRC}`), 'capAttack', ['n', 'src']],
  [new RegExp(`^No more than (\\d+) creatures? can attack (.+) this combat${SRC}`), 'capAttackWhom', ['n', 'whom', 'src']],
  [new RegExp(`^(.+) can't block with more than (\\d+) creatures? this combat${SRC}`), 'capBlock', ['name', 'n', 'src']],
  [/^(.+) can block only 1 creature$/, 'blocksOnlyOne', ['name']],
  [/^(.+) can block only (\d+) creatures$/, 'blocksOnly', ['name', 'n']],
  [new RegExp(`^(.+) can't attack alone${SRC}`), 'attackAlone', ['name', 'src']],
  [new RegExp(`^(.+) can only attack alone${SRC}`), 'attackOnlyAlone', ['name', 'src']],
  [new RegExp(`^(.+) can't attack its owner${SRC}`), 'attackOwner', ['name', 'src']],
  [new RegExp(`^(.+) can't attack (.+) again this turn${SRC}`), 'attackAgain', ['name', 'whom', 'src']],
  [new RegExp(`^(.+) can't attack in this combat phase: only (.+) can${SRC}`), 'cantAttackPhase', ['name', 'what', 'src']],
  [new RegExp(`^(.+) can't be attacked${SRC}`), 'cantBeAttacked', ['name', 'src']],
  [/^(.+) can't attack \((.+)\)$/, 'cantAttack', ['name', 'src']],
  [new RegExp(`^(.+) can't attack (.+) or their planeswalkers${SRC}`), 'cantAttackPw', ['name', 'whom', 'src']],
  [/^(.+) can't attack (.+) \((.+)\)$/, 'cantAttackWhom', ['name', 'whom', 'src']],
  [/^(.+) can't block: it has decayed$/, 'decayed', ['name']],
  [/^(.+) can't block (.+): it has flying$/, 'flying', ['name', 'whom']],
  [/^(.+) can't block (.+): it isn't attacking (.+) or their planeswalker$/, 'notAttackingYou', ['name', 'whom', 'who']],
  [/^(.+) can't block (.+): (shadow|horsemanship|fear|intimidate|skulk|\w*walk|protection from .+)$/, 'cantBlockFor', ['name', 'whom', 'what']],
  [new RegExp(`^(.+) can't be blocked except by creatures with (.+), and (.+) has no .+?${SRC}`), 'blockExcept', ['name', 'kw', 'whom', 'src']],
  [new RegExp(`^(.+) can't be blocked by more than one creature${SRC}`), 'blockOne', ['name', 'src']],
  [/^(.+) can't be blocked by (.+) \((.+)\)$/, 'cantBeBlockedBy', ['name', 'whom', 'src']],
  [/^(.+) can't be blocked \((.+)\)$/, 'cantBeBlocked', ['name', 'src']],
  [new RegExp(`^(.+) can't block alone${SRC}`), 'blockAlone', ['name', 'src']],
  [new RegExp(`^(.+) can only block alone${SRC}`), 'blockOnlyAlone', ['name', 'src']],
  [/^(.+) can't block \((.+)\)$/, 'cantBlock', ['name', 'src']],
  [/^(.+) can't block (.+) \((.+)\)$/, 'cantBlockWhom', ['name', 'whom', 'src']],
];
/** The parts of "Changed by the engine: …". */
const CHANGED: [RegExp, string, string[]][] = [
  [/^(.+) doesn't attack$/, 'noAttack', ['name']],
  [/^(.+) attacks (.+) instead of (.+)$/, 'attacksInstead', ['name', 'whom', 'other']],
  [/^(.+) attacks (.+)$/, 'attacks', ['name', 'whom']],
  [/^(.+) doesn't block (.+)$/, 'noBlockOf', ['name', 'whom']],
  [/^(.+) blocks (.+)$/, 'blocksIt', ['name', 'whom']],
];
function inCombat(s: string, shapes = COMBAT): string | null {
  for (const [re, key, names] of shapes) {
    const m = s.match(re);
    if (!m) continue;
    const vars: Record<string, string> = {};
    names.forEach((n, i) => { const v = m[i + 1] ?? ''; vars[n] = v === 'the goldfish' ? tw('sp.goldfish') : v; });
    return `${tw(`sp.${vars.n === '1' && twHas(`sp.${key}One`) ? `${key}One` : key}`, vars)}${vars.src ? ` (${vars.src})` : ''}`;
  }
  return null;
}

/** Several reasons in one line ("Bear has defender; Elf is goaded: …"), each in the app's language. Rule numbers already off. */
export function whyWords(s: string): string {
  const parts = s.split('; ').map((x) => refusalWords(x));
  return parts.some(Boolean) ? s.split('; ').map((x, i) => parts[i] ?? x).join('; ') : refusalWords(s) ?? s;
}

/** A note about something the engine changed or skipped by itself, in the app's language; null: it is about something else. */
export function changedWords(note: string): string | null {
  const c = /^Changed by the engine: (.+)$/.exec(note);
  if (c) return tw('sp.changed', { what: c[1].split('; ').map((x) => inCombat(x, CHANGED) ?? x).join('; ') });
  const unpaid = /^(.+) doesn't attack: the cost wasn't paid$/.exec(note);
  if (unpaid) return tw('sp.unpaid', { name: unpaid[1] });
  if (/ must attack if able: it attacks /.test(note)) return inCombat(note);
  const idle = /^(.+?): ([^:]+), so the trigger is removed(?: and does nothing)?$/.exec(note);
  if (idle) return tw('sq.idleTrigger', { name: idle[1], why: known(idle[2]) ?? idle[2] });
  const bare = /^(.+?): (.+) has no creature token to copy, so populate does nothing$/.exec(note);
  if (bare) return tw('sp.noPopulate', { name: bare[1], who: bare[2] });
  // 614.17: counters a card keeps from being put, on a permanent or on a player.
  const barred = /^(.+) can't have (.+) counters put on (?:it|them) \((.+?)\)(?:: none are moved, they stay on (.+))?$/.exec(note);
  if (barred) return tw(barred[4] ? 'sp.countersNotMoved' : 'sp.countersNotPut', { name: barred[1], what: barred[2], src: barred[3], from: barred[4] ?? '' });
  const none = /^(.+) can't get (.+) counters \((.+)\)$/.exec(note);
  if (none) return tw('sp.countersNotGot', { name: none[1] === 'the goldfish' ? tw('sp.goldfish') : none[1], what: none[2], src: none[3] });
  const skip = /^(.+) skips? this (upkeep step|draw step|untap step|combat phase|turn)$/.exec(note);
  return skip ? tw('sp.skipsThis', { name: skip[1], what: tw(`sp.step.${skip[2]}`) }) : null;
}

function known(s: string): string | null {
  for (const [re, key, names] of SHAPES) {
    const m = s.match(re);
    if (!m) continue;
    const vars: Record<string, string> = {};
    names.forEach((n, i) => { const v = m[i + 1] ?? ''; vars[n] = n === 'zone' && twHas(`whyNot.zone.${v}`) ? tw(`whyNot.zone.${v}`) : v; });
    return tw(`whyNot.${key}`, vars);
  }
  return inCombat(s);
}

/** The sentence in the app's language, "Card name: " in front kept; null when it isn't one of these. Rule numbers already off. */
export function refusalWords(s: string): string | null {
  const whole = known(s);
  if (whole) return whole;
  // "Card: why". A card's own name can hold ": ", so every split is tried, the longest name last.
  for (let at = s.indexOf(': '); at > 0; at = s.indexOf(': ', at + 1)) {
    const rest = known(s.slice(at + 2));
    if (rest) return s.slice(0, at) === 'This ability' ? rest.charAt(0).toUpperCase() + rest.slice(1) : `${s.slice(0, at)}: ${rest}`;
  }
  return null;
}
