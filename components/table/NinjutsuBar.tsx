/**
 * "Ninjutsu: Fallen Shinobi can swap in" (702.49a, Goro-Goro playtest 2026-12-22): while you have priority after
 * blocks with an unblocked attacker and a Ninja you could activate, said above the hand. A tap opens the hand with
 * that card lifted (its main button is then Ninjutsu); a commander in the command zone opens its card menu. Only
 * your own cards, on your own phone. In the layout's flow, never over the table or the buttons (like MayPlayBar).
 */
import { useMemo } from 'react';
import { Pressable, Text } from 'react-native';

import type { TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { ManaText } from './ManaText';
import { ninjutsuReady, type NinjutsuReady } from './ninjutsu';
import { tw } from './words';

const SEAT = 0;

export function useNinjutsuReady(state: TableState, rules: RulesControls | null): NinjutsuReady[] {
  const behaviourOf = rules?.catalog.behaviourOf;
  const snap = rules?.snap ?? null;
  return useMemo(() => (behaviourOf ? ninjutsuReady(state, snap, behaviourOf, SEAT) : []), [state, snap, behaviourOf]);
}

export function NinjutsuBar({ state, items, onOpen, atTop }: { state: TableState; items: NinjutsuReady[]; onOpen: (n: NinjutsuReady | null) => void; atTop?: boolean }) {
  const styles = useThemedStyles(createStyles);
  if (!items.length) return null;
  const one = items.length === 1 ? items[0] : null;
  const name = one ? state.defs[state.cards[one.iid]?.defId]?.name ?? '' : '';
  const title = one ? tw('ninjutsu.barOne', { name }) : tw('ninjutsu.barMany', { n: items.length });
  const sub = one ? tw('ninjutsu.barSub', { cost: one.cost }) : tw('ninjutsu.barSubMany');
  return (
    <Pressable
      style={({ pressed }) => [styles.bar, atTop && styles.barTop, pressed && styles.pressed]}
      onPress={() => onOpen(one ?? items.find((x) => x.from === 'hand') ?? items[0])}
      testID="ninjutsu-bar"
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${sub}`}
    >
      <Text style={styles.title} numberOfLines={1}>{title}</Text>
      <ManaText style={styles.sub} numberOfLines={1}>{sub}</ManaText>
    </Pressable>
  );
}

const createStyles = (t: AppTheme) => ({
  bar: { marginHorizontal: 8, marginBottom: 6, minHeight: 44, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, justifyContent: 'center' as const, backgroundColor: t.colors.background.surface, borderWidth: 2, borderColor: t.colors.accent.primary },
  barTop: { marginTop: 6, marginBottom: 0 },
  title: { color: t.colors.accent.primary, fontSize: 14, fontWeight: '700' as const },
  sub: { color: t.colors.text.secondary, fontSize: 12 },
  pressed: { opacity: 0.7 },
});
