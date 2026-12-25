/** Whether the deck form holds anything that closing it would throw away. */
export interface DeckFormValues {
  name: string;
  description: string;
  moxfieldUrl: string;
  decklist: string;
  commander: string | null;
  partner: string | null;
  hasPartner: boolean;
  /** Text typed in a commander field without picking a card yet. */
  commanderText: string;
  partnerText: string;
}

export const EMPTY_DECK_FORM: DeckFormValues = {
  name: '',
  description: '',
  moxfieldUrl: '',
  decklist: '',
  commander: null,
  partner: null,
  hasPartner: false,
  commanderText: '',
  partnerText: '',
};

const same = (a: DeckFormValues[keyof DeckFormValues], b: DeckFormValues[keyof DeckFormValues]) =>
  typeof a === 'string' && typeof b === 'string' ? a.trim() === b.trim() : a === b;

export function deckFormChanged(now: DeckFormValues, opened: DeckFormValues): boolean {
  return (Object.keys(opened) as (keyof DeckFormValues)[]).some((k) => !same(now[k], opened[k]));
}
