/**
 * The engine's action rows as they are DRAWN, in the app's language. Their English labels ("Cast",
 * "Play as land: Foo") double as ids: focusActions.ts, the board and the hook tell actions apart by them,
 * so they never change with the language (UX-12: a translated label cost Spanish players the Play button
 * of two-sided lands).
 */
import { costInWords } from './askData';
import { plainWords } from './askWords';
import { refusalWords } from './refusalWords';
import { tw } from './words';

const EXACT: Record<string, string> = {
  Cast: 'card.cast', Play: 'card.play', 'Play land': 'card.playLand', Activate: 'card.activate', Mana: 'card.mana', 'Cast fused': 'card.castFused',
  'Turn face up': 'card.faceUp', 'Use {T} ability': 'card.useTap', Tap: 'card.tap', Untap: 'card.untap', 'Just tap': 'card.justTap', 'Sacrifice some…': 'card.sacrificeSome', 'Add a missed trigger or ability…': 'card.putTrigger',
};
const SHAPES: [RegExp, string][] = [
  [/^Play as land: (.+)$/, 'cast.playAsLand'],
  [/^Cast face down · (.+)$/, 'card.castFaceDown'],
  [/^Cast · (.+)$/, 'card.castVia'],
  [/^Cast (.+)$/, 'cast.castFace'],
  [/^Turn face up · (.+)$/, 'card.faceUpFor'],
  [/^Unlock (.+)$/, 'card.unlock'],
  [/^Tap all (\d+)$/, 'card.tapAll'],
  [/^Untap all (\d+)$/, 'card.untapAll'],
];

/** What sets a way to cast apart ("Without paying its mana cost (…)", "For {W} and pay 2 life (…)"), rules/engine/altCosts.ts: the card that says so keeps its name. */
export function wayWords(way: string): string {
  const free = way.match(/^Without paying its mana cost(?: \((.+?)(, once each turn)?\))?$/);
  if (free) return `${tw('cast.wayFree')}${free[1] ? ` (${free[1]}${free[2] ? `, ${tw('cast.wayOnce')}` : ''})` : ''}`;
  const mana = way.match(/^For ((?:\{[^}]+\})+)(?: and (.+?))?( \([^()]+\))?$/);
  if (mana) return `${tw(!mana[2] ? 'cast.wayFor' : mana[2].startsWith('pay ') ? 'cast.wayForPay' : 'cast.wayForAnd', { mana: mana[1], cost: mana[2] ? costInWords(mana[2]).words : '' })}${mana[3] ?? ''}`;
  return way;
}

export function actionWords(label: string): string {
  if (EXACT[label]) return tw(EXACT[label]);
  for (const [re, key] of SHAPES) {
    const m = label.match(re);
    if (m) return tw(key, { name: key === 'card.castVia' ? wayWords(m[1]) : m[1] });
  }
  return label;
}

/** The hints and the "why not now" lines players meet most (rules/engine/timing.ts), without rule numbers. */
const HINTS: Record<string, string> = {
  'your land for the turn': 'why.landForTurn', 'onto the stack': 'why.ontoStack', 'a special action: no stack': 'why.special',
  'Answer the question first': 'why.question', 'Choose your blocks first, or declare none; you can respond after': 'why.blocksFirst',
  'Choose your attackers first, or attack with nobody; you can respond after': 'why.attackersFirst', 'Wait until you have priority': 'why.priority', 'Only on your turn': 'why.yourTurn',
  'Only in a main phase': 'why.mainPhase', 'Only when the stack is empty': 'why.emptyStack', 'You already played your land this turn': 'why.landPlayed', 'You already played all the lands you may play this turn': 'why.landsPlayed',
  'Nothing lets you cast that card now': 'why.noPermission',
  'Nobody gets priority in the untap step': 'why.untap', 'Only after blockers are declared': 'why.blockers', 'You need an unblocked attacker to return': 'why.unblocked',
};

export function hintWords(hint: string | undefined): string | undefined {
  if (!hint) return undefined;
  const plain = plainWords(hint);
  return HINTS[plain] ? tw(HINTS[plain]) : refusalWords(plain) ?? plain;
}
