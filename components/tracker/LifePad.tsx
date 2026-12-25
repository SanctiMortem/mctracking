/** LifePad — type a player's new life total. The change from the old one is worked out and logged. */
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { HitPlayer } from '@/services/hitDrag';

import { createPadStyles, PadShell } from './PadShell';

interface LifePadProps {
  player: HitPlayer;
  bounds: { w: number; h: number };
  onCancel: () => void;
  onSet: (life: number) => void;
}

export function LifePad({ player, bounds, onCancel, onSet }: LifePadProps) {
  const { t } = useTranslation();
  const styles = useThemedStyles(createPadStyles);
  const [digits, setDigits] = useState('');
  const [negative, setNegative] = useState(false);

  const life = digits === '' ? null : Number(digits) * (negative ? -1 : 1);
  const change = life === null ? 0 : life - player.life;
  const changeText = change > 0 ? `+${change}` : `−${Math.abs(change)}`;
  const keys: { label: string; name?: string; on?: boolean; wide?: boolean; press: () => void }[] = [
    ...[1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((n) => ({
      label: String(n),
      press: () => setDigits((d) => (d.length >= 4 ? d : String(Number(d + n)))),
    })),
    { label: '−', name: t('trackerPlus.negative'), on: negative, wide: true, press: () => setNegative((v) => !v) },
    { label: '⌫', name: t('trackerPlus.backspace'), wide: true, press: () => setDigits((d) => d.slice(0, -1)) },
  ];

  return (
    <PadShell
      rotation={player.rotation}
      bounds={bounds}
      title={t('trackerPlus.lifeOf', { name: player.name })}
      onCancel={onCancel}
      summary={
        <Text style={styles.life}>
          {player.life} →{' '}
          <Text style={[styles.lifeAfter, life !== null && life <= 0 && styles.lethal]}>
            {life ?? (negative ? '−' : '…')}
          </Text>
        </Text>
      }
    >
      <View style={styles.keys}>
        {keys.map((k) => (
          <Pressable
            key={k.label}
            onPress={k.press}
            style={({ pressed }) => [styles.key, k.wide && styles.keyWide, (k.on || pressed) && styles.keyOn]}
            accessibilityRole="button"
            accessibilityLabel={k.name ?? k.label}
            accessibilityState={{ selected: !!k.on }}
          >
            <Text style={[styles.keyText, k.on && styles.keyTextOn]}>{k.label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        onPress={() => life !== null && change !== 0 && onSet(life)}
        disabled={change === 0}
        style={[styles.go, change === 0 && styles.goOff]}
        accessibilityRole="button"
      >
        <Text style={styles.goText}>
          {change === 0 ? t('trackerPlus.typeLife') : t('trackerPlus.setLife', { life, change: changeText })}
        </Text>
      </Pressable>
    </PadShell>
  );
}
