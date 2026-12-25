/**
 * What a card shown large (CardPeek: from the combat panel, the stack, the play feed, a linked card)
 * says about the card now, as the card details (FocusPanel) do: its power/toughness total, keywords
 * and where they come from, what it remembers or has on it, and its linked cards.
 */
import { Text, View } from 'react-native';

import type { TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { MANA_FONT, splitGlyph } from './cardIcons';
import { LinkedCards, LinkHolderLine } from './LinkedCards';
import { ManaText } from './ManaText';
import { tableStyles } from './Sheet';

const SEAT = 0;

export function PeekStatus({ state, iid, lines, onOpen, onHost }: { state: TableState; iid: string; lines: string[]; onOpen: (iid: string) => void; onHost?: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  const onField = state.players.some((p) => p.zones.battlefield.includes(iid));
  const inExile = state.players.some((p) => p.zones.exile.includes(iid));
  return (
    <View style={styles.wrap} testID="peek-status">
      {lines.length ? (
        <View style={styles.box}>
          {lines.map((l, i) => {
            const { glyph, rest } = splitGlyph(l);
            return <Text key={i} style={l.startsWith('=') ? styles.total : styles.line}>{glyph ? <Text style={{ fontFamily: MANA_FONT }}>{glyph}</Text> : null}{rest.includes('{') ? <ManaText style={styles.line}>{rest}</ManaText> : rest}</Text>;
          })}
        </View>
      ) : null}
      {onField ? <LinkedCards state={state} host={iid} viewer={SEAT} onOpen={onOpen} /> : null}
      {inExile && onHost ? <LinkHolderLine state={state} iid={iid} viewer={SEAT} onHost={onHost} /> : null}
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  wrap: { gap: 6, marginBottom: 6 },
  box: { gap: 1, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: T.raised },
  line: { fontFamily: T.font, color: T.text, fontSize: 12 },
  total: { fontFamily: T.fontTitle, color: T.accent, fontSize: 14 },
}));
