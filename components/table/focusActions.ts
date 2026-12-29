/**
 * Which of a card's engine actions the tap panel (FocusPanel) shows as buttons, not behind More (council audit
 * 2026-12-22, A-16): the main one (Cast, also "Cast <face>" for a modal double-faced card or a Room, an MDFC
 * commander included; Play land), and up to three more: Turn face up, Unlock a door, Equip, Crew, a Class level,
 * its other abilities, an alternative cost (Dash, Overload…). In a graveyard or exile the rules' own actions
 * (flashback, escape, unearth, a card you may play) come before the by-hand "To hand / To battlefield".
 * Pure: it only sorts the rows `cardActions` already makes.
 */
import type { Feather } from '@expo/vector-icons';

import type { CardAction } from '@/hooks/useRulesEngine';
import { actionWords, wayWords, hintWords } from './actionWords';
import { tw } from './words';

/** How many engine buttons besides the main one. */
export const FOCUS_EXTRA = 3;

/** Rows that are never a button here: the escape hatch, group tools and Mana (it has its own way in). */
const NOT_BUTTON = /^(Add a missed trigger or ability|Tap all|Untap all|Sacrifice some|Activate ×N|Mana)\b/;

/** A pile of identical tokens' own rows, in its menu. */
export const GROUP_ROW = /^(Tap all|Untap all|Sacrifice some|Activate ×N)/;

const isMain = (label: string) => label === 'Cast' || label === 'Play land' || label.startsWith('Play as land') || (/^Cast /.test(label) && !label.startsWith('Cast ·') && !label.startsWith('Cast face down') && !label.startsWith('Cast fused'));

/** The main engine action: plain Cast first, then a named face or door ("Cast Brightclimb Pathway"), then Play land. */
export function mainEngineAction(actions: CardAction[]): CardAction | null {
  const main = actions.find((a) => a.label === 'Cast') ?? actions.find((a) => isMain(a.label) && a.label.startsWith('Cast')) ?? actions.find((a) => isMain(a.label)) ?? null;
  // In combat a Ninja's Cast waits for a main phase while its ninjutsu (or a sneak cast) can be used now: that is the
  // button (702.49a, 702.190a; Goro-Goro playtest 2026-12-22, it was behind More).
  if (!main || main.disabled) {
    const swap = actions.find((a) => !a.disabled && (a.label === 'Ninjutsu' || /^Cast · Sneak/i.test(a.label)));
    if (swap) return swap;
  }
  return main;
}

/** A button's words: an "Activate" row is named by what it does ("Equip {2}", "{2}{W}: Level 2"). */
export function buttonLabel(a: CardAction): string {
  if (a.label === 'Activate' && a.hint) return a.hint;
  return actionWords(a.label);
}

/** A row in a menu: its words, and under them why it is off. An ability that is off keeps its name ("Equip {2}", "Crew 1"). */
export function rowWords(a: Pick<CardAction, 'label' | 'hint' | 'disabled'>): { label: string; hint?: string } {
  if (!a.disabled) return { label: actionWords(a.label), hint: hintWords(a.hint) };
  const why = hintWords(a.disabled);
  if (a.label === 'Activate ×N' && a.hint) return { label: actionWords(a.label), hint: `${a.hint} · ${why}` };
  return { label: a.label === 'Activate' && a.hint ? a.hint : actionWords(a.label), hint: why };
}

/** The icon for a row. */
export function actionIcon(label: string): keyof typeof Feather.glyphMap {
  if (/^Turn face up/.test(label)) return 'eye';
  if (/^Unlock/.test(label)) return 'unlock';
  if (/^Play/.test(label)) return 'download';
  if (/^Cast/.test(label)) return 'play';
  if (/^Ninjutsu/.test(label)) return 'shuffle';
  return 'zap';
}

/**
 * A graveyard or exile card: what the card or another card lets you do from there (flashback, escape, unearth,
 * a "you may cast it" permission) first; a plain Cast with no permission the engine sees ("the engine will ask") last.
 */
export function fromElsewhereFirst(actions: CardAction[]): CardAction[] {
  const unsure = (a: CardAction) => a.hint === tw('cast.needsPermission');
  return [...actions.filter((a) => !unsure(a)), ...actions.filter(unsure)];
}

/**
 * The engine buttons after the main one, in the order the rows came (the card's own first), up to `max`; the
 * rest stay under More. Rows with a reason they can't be done now are kept (greyed, with the reason) so the
 * player sees they exist.
 */
export function extraEngineActions(actions: CardAction[], main: CardAction | null, max = FOCUS_EXTRA): CardAction[] {
  return actions.filter((a) => a !== main && !NOT_BUTTON.test(a.label)).slice(0, max);
}

/**
 * The ways a card can be cast now: plain Cast, an alternative cost (Overload, Dash, Flashback…), the other half or face,
 * fused, face down. When there are two or more, Cast opens the mana sheet with all of them to choose from (Gabo,
 * 2026-12-28: "have the cast button open the two or more options on how to cast it.. within the mana menu").
 */
export function castWays<A extends Pick<CardAction, 'label'>>(actions: A[]): A[] {
  return actions.filter((a) => /^Cast( |$)/.test(a.label));
}

/** A way's words on the mana sheet: "Cast", or what sets it apart ("Overload {6}{U}", "Cast Stomp"). */
export function wayLabel(a: Pick<CardAction, 'label'>): string {
  return a.label.startsWith('Cast · ') ? wayWords(a.label.slice('Cast · '.length)) : actionWords(a.label);
}

