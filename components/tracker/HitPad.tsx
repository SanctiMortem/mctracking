/**
 * HitPad — how much a dragged hit is for. Turned toward the attacker and
 * scaled to fit, so it reads right from any seat. 1–9 in one tap; "10+"
 * switches the same keys to typing the number.
 */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { shortName, typeDigit, type HitPlayer } from '@/services/hitDrag';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

const PAD_W = 336;
const LETHAL = 21;

interface HitPadProps {
  attacker: HitPlayer;
  victim: HitPlayer;
  bounds: { w: number; h: number };
  onCancel: () => void;
  onHit: (amount: number, commanderId: string | null) => void;
}

export function HitPad({ attacker, victim, bounds, onCancel, onHit }: HitPadProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createStyles);
  const [amount, setAmount] = useState(0);
  const [typing, setTyping] = useState(false);
  const [commanderId, setCommanderId] = useState<string | null>(null);
  const [height, setHeight] = useState(300);

  const rotation = ((Math.round(attacker.rotation / 90) * 90) % 360 + 360) % 360;
  const sideways = rotation === 90 || rotation === 270;
  const scale = Math.min(
    1,
    (bounds.w - 16) / (sideways ? height : PAD_W),
    (bounds.h - 16) / (sideways ? PAD_W : height),
  );

  const after = victim.life - amount;
  const keys = typing ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 0] : [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const press = (n: number) => {
    if (typing) setAmount((a) => typeDigit(a, n));
    else if (n === 10) {
      setTyping(true);
      setAmount(0);
    } else setAmount(n);
  };

  return (
    <View style={styles.root}>
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel={t('common.cancel')} />
      <View
        onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
        style={[styles.pad, { transform: [{ rotate: `${rotation}deg` }, { scale }] }]}
      >
        <View style={styles.head}>
          <Text style={styles.title} numberOfLines={1}>
            {t('trackerPlus.hits', { attacker: attacker.name, victim: victim.name })}
          </Text>
          <Text style={styles.life}>
            {victim.life} → <Text style={[styles.lifeAfter, after <= 0 && styles.lethal]}>{after}</Text>
          </Text>
          <Pressable onPress={onCancel} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('common.cancel')}>
            <Text style={styles.closeText}>✕</Text>
          </Pressable>
        </View>

        <View style={styles.keys}>
          {keys.map((n) => {
            const on = !typing && n === amount;
            return (
              <Pressable
                key={n}
                onPress={() => press(n)}
                style={({ pressed }) => [styles.key, (on || pressed) && styles.keyOn]}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
              >
                <Text style={[styles.keyText, on && styles.keyTextOn]}>{n === 10 ? '10+' : n}</Text>
              </Pressable>
            );
          })}
        </View>
        {typing && (
          <View style={styles.typed}>
            <Text style={styles.typedText}>{amount || t('trackerPlus.typeAmount')}</Text>
            <Pressable
              onPress={() => (amount > 0 ? setAmount(Math.floor(amount / 10)) : setTyping(false))}
              hitSlop={8}
              style={styles.back}
              accessibilityRole="button"
              accessibilityLabel={t('trackerPlus.backspace')}
            >
              <Text style={styles.closeText}>⌫</Text>
            </Pressable>
          </View>
        )}

        {attacker.commanders.map((c) => {
          const on = commanderId === c.id;
          const taken = victim.commanderDamage[c.id] ?? 0;
          const total = taken + (on ? amount : 0);
          return (
            <Pressable
              key={c.id}
              onPress={() => setCommanderId(on ? null : c.id)}
              style={[styles.with, on && styles.withOn]}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: on }}
            >
              <Text style={[styles.withText, on && styles.withTextOn]} numberOfLines={1}>
                {on ? '✓ ' : ''}⚔ {t('trackerPlus.withCommander', { name: shortName(c.name) })}
              </Text>
              <Text style={[styles.withTotal, total >= LETHAL && styles.lethal]}>
                {on && amount > 0 ? `${taken} → ` : ''}{total}/{LETHAL}
              </Text>
            </Pressable>
          );
        })}

        <Pressable
          onPress={() => amount > 0 && onHit(amount, commanderId)}
          disabled={amount === 0}
          style={[styles.go, amount === 0 && styles.goOff]}
          accessibilityRole="button"
        >
          <Text style={styles.goText}>
            {amount === 0 ? t('trackerPlus.pickAmount') : t('trackerPlus.hitFor', { amount })}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  root: {
    position: 'absolute' as const,
    top: 0, left: 0, right: 0, bottom: 0,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  backdrop: {
    position: 'absolute' as const,
    top: 0, left: 0, right: 0, bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  pad: {
    width: PAD_W,
    padding: spacing[4],
    gap: spacing[3],
    borderRadius: 14,
    borderWidth: 1,
    borderColor: t.colors.accent.primary + '88',
    backgroundColor: t.colors.background.elevated,
  },
  head: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: spacing[2] },
  title: {
    flex: 1,
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.semibold,
  },
  life: {
    color: t.colors.text.secondary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
    fontVariant: ['tabular-nums' as const],
  },
  lifeAfter: { color: t.colors.accent.primary, fontWeight: t.typography.weight.bold },
  lethal: { color: t.colors.status.error },
  close: { width: 28, height: 28, alignItems: 'center' as const, justifyContent: 'center' as const },
  closeText: { color: t.colors.text.secondary, fontSize: t.typography.size['body-lg'] },
  keys: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: 6 },
  key: {
    width: 55,
    height: 48,
    borderRadius: 8,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: t.colors.background.secondary,
  },
  keyOn: { backgroundColor: t.colors.accent.primary },
  keyText: {
    color: t.colors.text.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  keyTextOn: { color: t.colors.accent.onPrimary },
  typed: { flexDirection: 'row' as const, alignItems: 'center' as const, justifyContent: 'space-between' as const },
  typedText: {
    color: t.colors.accent.primary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['heading-md'],
    fontWeight: t.typography.weight.bold,
  },
  back: { width: 44, height: 36, alignItems: 'center' as const, justifyContent: 'center' as const },
  with: {
    minHeight: 44,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: spacing[2],
    paddingHorizontal: spacing[3],
    borderRadius: 8,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
  },
  withOn: { borderColor: t.colors.accent.primary, backgroundColor: t.colors.accent.primary + '1a' },
  withText: { flexShrink: 1, color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'] },
  withTextOn: { color: t.colors.text.primary },
  withTotal: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontVariant: ['tabular-nums' as const],
  },
  go: {
    minHeight: 48,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderRadius: 8,
    backgroundColor: t.colors.accent.primary,
  },
  goOff: { opacity: 0.45 },
  goText: {
    color: t.colors.accent.onPrimary,
    fontFamily: t.typography.fontFamily.headline,
    fontSize: t.typography.size['body-md'],
    fontWeight: t.typography.weight.bold,
  },
});
