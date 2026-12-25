/** LABS (M2) — the lines or debates players took out of a recap, who did it, and the way back. */
import { Text, TouchableOpacity, View } from 'react-native';

import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { Narration } from '@/services/narration';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import type { NarrationReview } from './MatchNarration';

/** What players took out, and who: nothing leaves the recap without the others seeing it. */
export function Removed({ narration, kind, review }: { narration: Narration; kind: 'play' | 'debate'; review: Pick<NarrationReview, 'busy' | 'undoCorrection'> }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const gone = (narration.removed ?? []).filter((r) => r.kind === kind);
  return (
    <>
      {gone.map((r) => (
        <View key={r.id} style={styles.row}>
          <Text style={styles.tag}>
            {t(r.follows ? 'fixes.removedAfter' : 'fixes.removedBy', {
              player: r.by || t('fixes.someone'),
              what: r.question ?? `${r.play?.actor ?? t('fixes.someone')} ${t(`fixes.actions.${r.play?.action}`)} ${r.play?.card ?? ''}`.trim(),
            })}
          </Text>
          {r.can_undo && !review.busy && (
            <TouchableOpacity onPress={() => review.undoCorrection(r.id)} hitSlop={8}>
              <Text style={styles.link}>{t('fixes.putBack')}</Text>
            </TouchableOpacity>
          )}
        </View>
      ))}
    </>
  );
}

const createStyles = (t: AppTheme) => ({
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: spacing[2] },
  tag: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  link: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
});
