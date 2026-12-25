/** Who is in the pod, side by side, with Invite as the last one (for whoever can invite). */
import { Pressable, ScrollView, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';

import { PlayerAvatar } from '@/components/pod/PlayerAvatar';
import { useTheme } from '@/contexts/ThemeContext';
import type { PodMemberData } from '@/hooks/usePodMembers';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

interface PodMembersRowProps {
  members: PodMemberData[];
  myPlayerId: string | null;
  onMember: (playerId: string) => void;
  onInvite?: () => void;
  /** Side padding of the page: the row scrolls edge to edge. */
  inset: number;
}

export function PodMembersRow({ members, myPlayerId, onMember, onInvite, inset }: PodMembersRowProps) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ marginHorizontal: -inset, flexGrow: 0 }}
      contentContainerStyle={[styles.row, { paddingHorizontal: inset - 6 }]}
    >
      {members.map(({ member, player }) => {
        const owner = member.role === 'owner';
        const name = player.id === myPlayerId ? t('groups.you') : player.name;
        return (
          <Pressable
            key={member.id}
            onPress={() => onMember(player.id)}
            style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={owner ? `${name}, ${t('groups.owner')}` : name}
          >
            <PlayerAvatar name={player.name} />
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            {owner ? <Text style={styles.role} numberOfLines={1}>{t('groups.owner')}</Text> : null}
          </Pressable>
        );
      })}
      {onInvite ? (
        <Pressable
          onPress={onInvite}
          style={({ pressed }) => [styles.cell, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel={t('groups.invite')}
        >
          <View style={styles.add}>
            <Ionicons name="add" size={22} color={theme.colors.accent.primary} />
          </View>
          <Text style={styles.name} numberOfLines={1}>{t('groups.invite')}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const createStyles = (t: AppTheme) => ({
  row: { flexGrow: 1, justifyContent: 'space-between' as const, gap: spacing[1] },
  cell: { width: 68, alignItems: 'center' as const, gap: 5, paddingVertical: spacing[1] },
  add: {
    width: 44,
    height: 44,
    borderRadius: t.radius.round,
    borderWidth: 1.5,
    borderStyle: 'dashed' as const,
    borderColor: t.colors.accent.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  name: {
    maxWidth: '100%',
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-sm'],
    fontFamily: t.typography.fontFamily.body,
  },
  role: {
    maxWidth: '100%',
    marginTop: -4,
    color: t.colors.onSurfaceVariant,
    fontSize: t.typography.size.caption,
    fontFamily: t.typography.fontFamily.body,
  },
});
