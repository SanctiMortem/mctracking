/**
 * How wide the large card view (CardPeek) draws its card. Gabo, 2026-12-28: "nearly full and on iPad the same size as a
 * nearly full on iPhone".
 */
import { CARD_RATIO } from './BoardCard';

/** A tablet's: as wide as on a large iPhone held upright, not larger. */
export const TABLET_CARD_W = 360;
/** Never narrower: a phone held sideways has no height for the card and its words, which start further down and scroll. */
export const LEAST_CARD_W = 220;
/** The sheet's own side margins. */
const MARGINS = 32;
/** Table left above the sheet: a tap there closes it. */
const ABOVE = 16;
/** The sheet around the picture: its top edge, the title with one line under it and the ✕, its foot. */
const HEAD = 12 + 47;
const FOOT = 12;
/** The first lines of what is written under the picture, with the gap before them. */
const FIRST_LINES = 48;
const LINE = 15, TITLE_LINE = 20;

export interface PeekRoom {
  width: number;
  height: number;
  top?: number;
  bottom?: number;
  title?: string;
  /** Under the title: how it was cast, what it answers. */
  caption?: string;
}

/** The sheet's greatest height: all but a strip above it. */
export const peekSheetHeight = ({ height, top = 0 }: PeekRoom) => height - top - ABOVE;

/** Across the screen but for the margins; less where the first lines would leave the screen, but never under LEAST_CARD_W. */
export function peekCardWidth(room: PeekRoom): number {
  const { width, height, bottom = 0, title = '', caption = '' } = room;
  // (About how many lines the title and the caption take beside the ✕.)
  const beside = Math.min(width, 640) - 80;
  const more = (text: string, letter: number, line: number) => Math.max(0, Math.ceil((text.length * letter) / beside) - 1) * line;
  const tall = peekSheetHeight(room) - HEAD - more(title, 8.5, TITLE_LINE) - more(caption, 6, LINE) - FOOT - bottom - FIRST_LINES;
  const across = Math.min(width, height) >= 600 ? TABLET_CARD_W : width - MARGINS;
  return Math.floor(Math.min(across, Math.max(LEAST_CARD_W, tall / CARD_RATIO)));
}
