/**
 * The cards linked to a permanent, as small cards you can open (one tap each): the hideaway card under
 * it (702.75a) and the cards exiled with it (607.2a). A face-down card is a card back for everyone the
 * view doesn't let look; its controller sees the face. And, for an exiled card, the permanent it is
 * linked to ("Hidden under Mosswort Bridge"), a tap away.
 */
import { Feather } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';

import type { SeatId, TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { ManaText } from './ManaText';
import { BoardCard } from './BoardCard';
import { hostName, linkedCards, linkedName, linkHolder, seesFace } from './linked';
import { tableStyles, useTableColors } from './Sheet';
import { tw } from './words';

const THUMB_W = 40;

/** One linked card, small: its face for a seat that may look, else a back. */
export function LinkedThumb({ state, iid, viewer, width = THUMB_W, onOpen }: { state: TableState; iid: string; viewer: SeatId; width?: number; onOpen?: (iid: string) => void }) {
  const card = state.cards[iid];
  if (!card) return null;
  const sees = seesFace(state, iid, viewer);
  const name = linkedName(state, iid, viewer);
  return (
    <Pressable onPress={onOpen ? () => onOpen(iid) : undefined} disabled={!onOpen} accessibilityRole={onOpen ? 'button' : undefined} accessibilityLabel={tw('linked.open', { name })} testID={`linked-${iid}`} hitSlop={4}>
      {sees ? <BoardCard def={shownDef(state, card)} card={card} width={width} peek /> : <BoardCard def={undefined} card={{ ...card, faceDown: true }} width={width} />}
    </Pressable>
  );
}

/** "Hidden under it" / "Exiled with it": the permanent's linked cards in a row. Nothing when it has none. */
export function LinkedCards({ state, host, viewer, onOpen }: { state: TableState; host: string; viewer: SeatId; onOpen: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const links = linkedCards(state, host);
  if (!links.length) return null;
  const hidden = links.filter((l) => l.kind === 'hidden');
  const exiled = links.filter((l) => l.kind === 'exiled');
  const mine = state.cards[host]?.controller === viewer;
  const group = (title: string, hint: string, ids: string[], key: string) => (
    <View key={key} style={styles.box} testID={`linked-${key}`}>
      <View style={styles.titleRow}>
        <Feather name={key === 'hidden' ? 'eye-off' : 'layers'} size={12} color={T.muted} />
        <Text style={styles.title}>{title}</Text>
      </View>
      <View style={styles.row}>
        {ids.map((x) => <LinkedThumb key={x} state={state} iid={x} viewer={viewer} onOpen={onOpen} />)}
        <ManaText style={styles.hint} numberOfLines={3}>{hint}</ManaText>
      </View>
    </View>
  );
  return (
    <>
      {hidden.length ? group(tw('linked.hiddenTitle'), mine && seesFace(state, hidden[0].iid, viewer) ? tw('linked.hiddenMine', { name: linkedName(state, hidden[0].iid, viewer) }) : tw('linked.hiddenTheirs'), hidden.map((l) => l.iid), 'hidden') : null}
      {exiled.length ? group(tw('linked.exiledTitle', { n: exiled.length }), exiled.map((l) => linkedName(state, l.iid, viewer)).join(', '), exiled.map((l) => l.iid), 'exiled') : null}
    </>
  );
}

/** On an exiled card: "Hidden under Mosswort Bridge" / "Exiled with Oblivion Ring", a tap opens that permanent. */
export function LinkHolderLine({ state, iid, viewer, onHost }: { state: TableState; iid: string; viewer: SeatId; onHost: (host: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const h = linkHolder(state, iid);
  if (!h) return null;
  const name = hostName(state, h.host, viewer);
  const words = h.kind === 'hidden' ? tw('linked.under', { name }) : tw('status.exiledWith', { name });
  return (
    <Pressable onPress={() => onHost(h.host)} accessibilityRole="button" accessibilityLabel={`${words}: ${tw('linked.showHost')}`} testID="link-holder" style={({ pressed }) => [styles.holder, pressed && { opacity: 0.6 }]}>
      <Feather name={h.kind === 'hidden' ? 'eye-off' : 'link'} size={13} color={T.accent} />
      <ManaText style={styles.holderText} numberOfLines={2}>{words}</ManaText>
      <Feather name="chevron-right" size={14} color={T.accent} />
    </Pressable>
  );
}

const createStyles = tableStyles((T) => ({
  box: { gap: 4, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: T.raised },
  titleRow: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4 },
  title: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11 },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, flexWrap: 'wrap' as const },
  hint: { flex: 1, minWidth: 80, fontFamily: T.font, color: T.text, fontSize: 12 },
  holder: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, minHeight: 32, paddingHorizontal: 8, borderRadius: 8, borderWidth: 1, borderColor: T.accentDim },
  holderText: { flex: 1, fontFamily: T.fontMedium, color: T.accent, fontSize: 12 },
}));
