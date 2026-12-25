/** The table drawn as cards (the default) or as a list of rows (BoardList): the player's choice, kept on this phone. */
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';

const KEY = 'table_board_as_list';

export function useBoardView(): { list: boolean; setList: (on: boolean) => void; /** A screen reader is on: the table offers the list by itself. */ reader: boolean } {
  const [list, set] = useState(false);
  const [reader, setReader] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => { try { if ((await SecureStore.getItemAsync(KEY)) === '1' && live) set(true); } catch { /* the drawn table */ } })();
    void Promise.resolve(AccessibilityInfo.isScreenReaderEnabled?.()).then((on) => { if (live && on && Platform.OS !== 'web') setReader(true); /* (a browser always answers yes) */ }).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('screenReaderChanged', setReader);
    return () => { live = false; sub?.remove?.(); };
  }, []);
  const setList = useCallback((on: boolean) => {
    set(on);
    void (async () => { try { await SecureStore.setItemAsync(KEY, on ? '1' : '0'); } catch { /* not remembered: the drawn table next time */ } })();
  }, []);
  return { list, setList, reader };
}
