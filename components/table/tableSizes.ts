/** The size of a battlefield card in the table's world units (tableLayout.ts, fieldLayout.ts). */
import { CARD_WIDTH } from '@/game';

import { CARD_RATIO } from './BoardCard';

export const MAT_W = 1700;
/** Room for four lines on each side of the middle: the lines are packed (fieldLayout.ts), so this only spaces the mats. */
export const MAT_H = 1800;
/** 145 units: the width of Scryfall's `small` image, so a card zoomed to 1× is drawn at the image's own size. */
export const CARD_W = CARD_WIDTH * MAT_W;
export const CARD_H = CARD_W * CARD_RATIO;
