/**
 * On a card's details: the rules engine can't run (all of) this card, so what it says is done by hand
 * (rules/engine/unknown.ts). Never drawn for a face-down card: that would say something about what it is.
 */
import { Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { tableStyles, useTableColors } from './Sheet';
import { tw } from './words';

export function NotKnownLine() {
  const T = useTableColors();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row} testID="card-not-known">
      <Feather name="alert-triangle" size={15} color={T.danger} />
      <Text style={styles.text}>{tw('card.notKnown')}</Text>
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  row: { flexDirection: 'row' as const, alignItems: 'flex-start' as const, gap: 6, marginBottom: 6 },
  text: { flex: 1, minWidth: 0, fontFamily: T.fontMedium, color: T.text, fontSize: 13 },
}));
