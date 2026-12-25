/**
 * Under a stack item's name (the stack card and the stack list): how it was cast as small chips (X, kicked,
 * flashback, from the graveyard…, with the Mana font's symbol where it has one), the modes chosen, and the
 * card that gave an ability to its source. Nothing when there is nothing to say. See stackInfo.ts.
 */
import { Feather } from '@expo/vector-icons';
import { Text, View } from 'react-native';

import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { StackItem } from '@/rules/stack/stack';
import type { AppTheme } from '@/styles/themes/types';
import { MANA_FONT } from './cardIcons';
import { ManaText } from './ManaText';
import { stackInfo, type StackInfo } from './stackInfo';
import { tw } from './words';

export function StackDetails({ state, rules, item, info: given, compact }: { state: TableState; rules: RulesControls; item: StackItem; /** Already worked out by the caller. */ info?: StackInfo; /** The stack card: fewer mode lines. */ compact?: boolean }) {
  const styles = useThemedStyles(createStyles);
  let info: StackInfo;
  try {
    info = given ?? stackInfo(state, rules.snap, rules.catalog.behaviourOf, item);
  } catch {
    return null;
  }
  if (!info.chips.length && !info.modes.length && !info.grantedBy) return null;
  const modes = compact ? info.modes.slice(0, 3) : info.modes;
  return (
    <View style={styles.wrap} testID={`stack-details-${item.id}`}>
      {info.chips.length ? (
        <View style={styles.chips}>
          {info.chips.map((c) => (
            <View key={c.key} style={styles.chip} accessibilityLabel={c.text} testID={`stack-chip-${c.key}`}>
              {c.glyph ? <Text style={styles.glyph}>{c.glyph}</Text> : c.key === 'from' ? <Feather name="corner-up-left" size={11} style={styles.icon} /> : null}
              <Text style={styles.chipText} numberOfLines={1}>{c.text}</Text>
            </View>
          ))}
        </View>
      ) : null}
      {modes.length ? (
        <View accessibilityLabel={`${tw('stackInfo.modes')}: ${info.modes.join('; ')}`} testID="stack-modes">
          {modes.map((m, i) => <ManaText key={i} style={styles.mode} numberOfLines={compact ? 2 : undefined}>{`• ${m}`}</ManaText>)}
          {modes.length < info.modes.length ? <Text style={styles.mode}>{`+${info.modes.length - modes.length}`}</Text> : null}
        </View>
      ) : null}
      {info.grantedBy ? <Text style={styles.given} testID="stack-given-by">{tw('stackInfo.givenBy', { name: info.grantedBy })}</Text> : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  wrap: { gap: 3, marginTop: 3 },
  chips: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 4 },
  chip: { maxWidth: '100%' as const, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 8, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.priority },
  glyph: { fontFamily: MANA_FONT, fontSize: 11, color: t.colors.text.primary },
  icon: { color: t.colors.text.primary },
  chipText: { flexShrink: 1, color: t.colors.text.primary, fontSize: 11, fontWeight: '600' as const },
  mode: { color: t.colors.text.primary, fontSize: 12, lineHeight: 16 },
  given: { color: t.colors.text.secondary, fontSize: 11, fontStyle: 'italic' as const },
});
