import * as SecureStore from 'expo-secure-store';

const BOARD_SHOW = 'labs_board_show';

export type BoardShowMode = 'off' | 'stops' | 'all';
const NEXT: Record<BoardShowMode, BoardShowMode> = { off: 'stops', stops: 'all', all: 'off' };
/** The setting after this one, as the table's menu goes round them. */
export const nextBoardShow = (m: BoardShowMode): BoardShowMode => NEXT[m];

/**
 * Virtual table, what the board acts out (components/table/showRule.ts; the table's "•••" menu):
 * 'off' (as it comes): nothing;
 * 'stops': what the game stops you for, before it happens, and one recap as a turn ends (a phone that had switched the first
 * version on, stored as 'on', gets this);
 * 'all': every trigger and hit as it happens.
 */
export async function getBoardShow(): Promise<BoardShowMode> {
  try {
    const v = await SecureStore.getItemAsync(BOARD_SHOW);
    return v === 'all' ? 'all' : v === 'stops' || v === 'on' ? 'stops' : 'off';
  } catch {
    return 'off';
  }
}

export async function setBoardShow(mode: BoardShowMode): Promise<void> {
  try {
    if (mode === 'off') await SecureStore.deleteItemAsync(BOARD_SHOW);
    else await SecureStore.setItemAsync(BOARD_SHOW, mode);
  } catch { /* It stays for this table; the phone just doesn't remember it. */ }
}

const AWAY_RECAP = 'labs_away_recap';

/** "Recap when I come back": the last moments and what changed, played once as this player returns to a table game. On until switched off. */
export async function getAwayRecap(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(AWAY_RECAP)) !== 'off';
  } catch {
    return true;
  }
}

export async function setAwayRecap(on: boolean): Promise<void> {
  try {
    if (on) await SecureStore.deleteItemAsync(AWAY_RECAP);
    else await SecureStore.setItemAsync(AWAY_RECAP, 'off');
  } catch { /* As above. */ }
}
