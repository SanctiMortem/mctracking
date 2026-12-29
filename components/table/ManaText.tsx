/**
 * A line of words with its mana symbols drawn ("{2}{W}: Level 2" → ② ☀ : Level 2), as on the cards. Words with
 * no symbol are a plain Text. A screen reader gets the line as it was written.
 */
import { Platform, StyleSheet, Text, type TextProps, View } from 'react-native';

import { Pip } from './ManaPips';

const SYMBOL = /\{([0-9]+|[WUBRGCXYZSTQE]|[0-9WUBRGC]+(?:\/[WUBRGCP])+)\}/g;

/**
 * How far a symbol is pushed down to stand in the middle of the letters. On a phone it stands on the baseline and needs it; a
 * browser hangs it by the letter inside it, as low already: pushed further it was cut along the bottom wherever lines are limited.
 */
const DROP = Platform.OS === 'web' ? 0 : 3;

export function ManaText({ children, style, ...rest }: Omit<TextProps, 'children'> & { children: string }) {
  if (children.search(SYMBOL) < 0) return <Text style={style} {...rest}>{children}</Text>;
  const size = Math.round((StyleSheet.flatten(style)?.fontSize ?? 14) * 1.15);
  const parts: (string | string[])[] = [];
  let at = 0;
  for (const m of children.matchAll(SYMBOL)) {
    if (m.index > at) parts.push(children.slice(at, m.index));
    parts.push(m[1].split('/'));
    at = m.index + m[0].length;
  }
  if (at < children.length) parts.push(children.slice(at));
  return (
    <Text style={style} accessibilityLabel={children} {...rest}>
      {parts.map((p, i) => (typeof p === 'string' ? p : (
        <View key={i} style={{ flexDirection: 'row', width: size * (p.length > 1 ? 1.4 : 1) + 2, height: size, paddingRight: 2, transform: [{ translateY: DROP }] }}>
          {p.map((k, j) => <Pip key={j} k={k} size={p.length > 1 ? size * 0.7 : size} />)}
        </View>
      )))}
    </Text>
  );
}
