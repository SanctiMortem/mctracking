/**
 * "Coming up": every delayed trigger waiting at the table (603.7), with its source card and who
 * controls it, in one short list reached from the turn label (Gabo: what the engine will do later
 * must be visible, so a player can catch a mistake before it happens).
 */
import { Feather } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';

import type { TableState } from '@/game';
import { shownDef } from '@/game/faceDown';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { BoardCard } from './BoardCard';
import { pendingAll } from './pending';
import { Sheet, tableStyles, useTableColors } from './Sheet';
import { tw } from './words';

const SEAT = 0;

export function ComingUpSheet({ visible, state, onClose, onOpen }: { visible: boolean; state: TableState; onClose: () => void; onOpen: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  if (!visible) return <Sheet visible={false} onClose={onClose}>{null}</Sheet>;
  const items = pendingAll(state, SEAT);
  return (
    <Sheet visible title={tw('pending.title')} subtitle={items.length ? tw('pending.subtitle', { n: items.length }) : tw('pending.none')} onClose={onClose}>
      {items.map((p) => {
        const iid = p.objects[0] ?? p.sourceIid;
        const card = iid ? state.cards[iid] : undefined;
        const who = p.controller === SEAT ? tw('status.you') : state.players[p.controller]?.name ?? tw('status.aPlayer');
        return (
          <Pressable key={p.id} onPress={iid ? () => { onClose(); onOpen(iid); } : undefined} accessibilityRole={iid ? 'button' : undefined} testID={`coming-${p.id}`} style={({ pressed }) => [styles.row, pressed && { opacity: 0.6 }]}>
            {card ? <BoardCard def={card.faceDown ? undefined : shownDef(state, card)} card={card} width={40} /> : <Feather name="clock" size={22} color={T.muted} />}
            <View style={styles.words}>
              <Text style={styles.line}>⏳ {p.names.length ? `${p.names.join(', ')}: ` : ''}{p.line}</Text>
              <Text style={styles.hint}>{tw('pending.byWhom', { name: p.sourceName, who })}</Text>
            </View>
          </Pressable>
        );
      })}
    </Sheet>
  );
}

/** The small pill under the turn label: how many things are coming up (none: nothing drawn). */
export function ComingUpPill({ state, onPress }: { state: TableState; onPress: () => void }) {
  const styles = useThemedStyles(createStyles);
  const n = pendingAll(state, SEAT).length;
  if (!n) return null;
  return (
    <Pressable onPress={onPress} hitSlop={{ top: 9, bottom: 9, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel={tw('pending.pillLabel', { n })} testID="coming-up-pill" style={({ pressed }) => [styles.pill, pressed && { opacity: 0.6 }]}>
      <Text style={styles.pillText}>⏳ {tw('pending.pill', { n })}</Text>
    </Pressable>
  );
}

const createStyles = tableStyles((T) => ({
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.line },
  words: { flex: 1, gap: 2 },
  line: { fontFamily: T.fontMedium, color: T.text, fontSize: 14 },
  hint: { fontFamily: T.font, color: T.muted, fontSize: 12 },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: T.panel, borderWidth: 1, borderColor: T.accentDim },
  pillText: { fontFamily: T.fontMedium, fontSize: 13, color: T.accent },
}));
