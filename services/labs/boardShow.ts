import * as SecureStore from 'expo-secure-store';

const BOARD_SHOW = 'labs_board_show';

/** Virtual table, "Show what happens": the board acts out triggers, deaths and life as they happen. Off until switched on at the table (its "•••" menu). */
export async function getBoardShow(): Promise<boolean> {
  try {
    return (await SecureStore.getItemAsync(BOARD_SHOW)) === 'on';
  } catch {
    return false;
  }
}

export async function setBoardShow(on: boolean): Promise<void> {
  try {
    if (on) await SecureStore.setItemAsync(BOARD_SHOW, 'on');
    else await SecureStore.deleteItemAsync(BOARD_SHOW);
  } catch { /* It stays for this table; the phone just doesn't remember it. */ }
}
