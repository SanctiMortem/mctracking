/**
 * The card details' "as it is now" box: each difference from the printed card with what causes it,
 * the cause a tap away ("Can't attack · from [Pacifism]").
 */
import { Pressable, Text, View } from 'react-native';

import { useThemedStyles } from '@/hooks/useThemedStyles';

import { MANA_FONT, splitGlyph } from './cardIcons';
import type { SourcedLine } from './layered';
import { ManaText } from './ManaText';
import { tableStyles } from './Sheet';
import { tw } from './words';

export function SourcedLines({ lines, onSource }: { lines: SourcedLine[]; onSource: (iid: string) => void }) {
  const styles = useThemedStyles(createStyles);
  if (!lines.length) return null;
  return (
    <View style={styles.box} accessibilityLabel={tw('layered.title')} testID="sourced-lines">
      <Text style={styles.title}>{tw('layered.title')}</Text>
      {lines.map((l) => {
        const { glyph, rest } = splitGlyph(l.text);
        return (
          <View key={l.key} style={styles.row}>
            <Text style={styles.line}>{glyph ? <Text style={{ fontFamily: MANA_FONT }}>{glyph}</Text> : null}{rest.includes('{') ? <ManaText style={styles.line}>{rest}</ManaText> : rest}{l.sources.length ? ' · ' : ''}</Text>
            {l.sources.map((s, k) => (s.iid ? (
              <Pressable key={`${s.iid}-${k}`} onPress={() => onSource(s.iid!)} hitSlop={6} accessibilityRole="button" accessibilityLabel={tw('layered.openSource', { name: s.name })} testID={`source-${l.key}-${s.iid}`}>
                <Text style={styles.source}>{tw('status.from', { name: s.name })}</Text>
              </Pressable>
            ) : <Text key={`${s.name}-${k}`} style={styles.line}>{tw('status.from', { name: s.name })}</Text>))}
          </View>
        );
      })}
    </View>
  );
}

const createStyles = tableStyles((T) => ({
  box: { gap: 2, paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8, backgroundColor: T.raised },
  title: { fontFamily: T.fontMedium, color: T.muted, fontSize: 11 },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, columnGap: 4 },
  line: { fontFamily: T.font, color: T.text, fontSize: 12 },
  source: { fontFamily: T.fontMedium, color: T.accent, fontSize: 12, textDecorationLine: 'underline' as const },
}));
