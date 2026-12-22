/**
 * Virtual table — the top card of a library, when the viewer may see it:
 *  - "play with the top card of your library revealed" (401.5, `PlayerState.topRevealed`): everyone;
 *  - "you may look at the top card of your library any time" (the engine's `lookTop`, game/view.ts):
 *    that player alone (their phone gets the card, nobody else's does).
 * The pile then shows the card face up with a small eye (gold when only you see it).
 */
import { Feather } from '@expo/vector-icons';
import { memo } from 'react';
import { View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { looksAtOwnTop } from '@/game/view';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard } from './BoardCard';
import { tableStyles, useTableColors } from './Sheet';

export interface ShownTop {
  iid: string;
  /** Everyone sees it (revealed); otherwise only this phone (looking at its own top card). */
  revealed: boolean;
}

/** The top card of `seat`'s library as this view shows it face up, or null (a card back). */
export function shownTop(state: TableState, seat: number): ShownTop | null {
  const p = state.players[seat];
  const iid = p?.zones.library[0];
  if (!p || !iid || !state.cards[iid] || state.cards[iid].faceDown) return null;
  if (p.topRevealed) return { iid, revealed: true };
  // (The view holds the card only for the seat that may look; seat 0 is this phone.)
  if (seat === 0 && looksAtOwnTop(state, seat)) return { iid, revealed: false };
  return null;
}

/** The card on the pile, face up, with its eye mark. */
export const LibraryTopCard = memo(function LibraryTopCard({ state, top, width }: { state: TableState; top: ShownTop; width: number }) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const card = state.cards[top.iid];
  return (
    <View testID={top.revealed ? 'library-top-revealed' : 'library-top-mine'}>
      <BoardCard def={shownDef(state, card)} card={card} width={width} />
      <View style={[styles.eye, top.revealed ? null : styles.mine]} pointerEvents="none">
        <Feather name="eye" size={10} color={top.revealed ? T.text : T.accent} />
      </View>
    </View>
  );
});

const createStyles = tableStyles((T) => ({
  eye: { position: 'absolute' as const, left: -4, bottom: -4, width: 16, height: 16, borderRadius: 8, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: T.raised, borderWidth: 1, borderColor: T.line },
  mine: { borderColor: T.accent },
}));
