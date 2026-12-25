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

import { createPadStyles, PadShell } from './PadShell';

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
  const styles = useThemedStyles(createPadStyles);
  const [amount, setAmount] = useState(0);
  const [typing, setTyping] = useState(false);
  const [commanderId, setCommanderId] = useState<string | null>(null);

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
    <PadShell
      rotation={attacker.rotation}
      bounds={bounds}
      title={t('trackerPlus.hits', { attacker: attacker.name, victim: victim.name })}
      onCancel={onCancel}
      summary={
        <Text style={styles.life}>
          {victim.life} → <Text style={[styles.lifeAfter, after <= 0 && styles.lethal]}>{after}</Text>
        </Text>
      }
    >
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
    </PadShell>
  );
}
