/** The board's own words: the order of the options, where each is weak, and the recommendation. Filled in after the critic. */
export const ORDER = ['r-menu', 'r-line', 'r-thing'];
export const PICK = 'r-menu';
export const WEAK = {
  'r-menu': 'You never point at the thing itself: the sheet offers the last lines of the log, so a fault further back needs one more tap.',
  'r-line': 'A long press is invisible. Nothing on the table says the line can be pressed, so you have to be told once.',
  'r-thing': 'It only works when the fault has a card to point at. "I wasn’t asked" about something that never appeared has nothing to open.',
};
export const WHERE_LIST = {
  'r-menu': 'Your reports open from the same sheet ("Your reports ›"), and from the small link beside the confirmation.',
  'r-line': 'Your reports open from the sentence that appears after saving, and later from the top of the log.',
  'r-thing': 'Your reports open from a "Reports" row in the ••• menu, and from the sentence that appears after saving.',
};
