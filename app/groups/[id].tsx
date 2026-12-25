/**
 * SCR-017b — Pod page: the pod's own home (docs/APP_IMPROVEMENTS.md, idea 8).
 * Members and Invite, Start a match, the standings, the last games. Leave and delete are under "⋯".
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, BackHandler, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Stack, useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { errorText } from '@/services/errorText';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PodTableGames } from '@/components/groups/PodTableGames';
import { GoldButton } from '@/components/home/GoldButton';
import { SectionHead } from '@/components/home/SectionHead';
import { MatchCard, MatchCardSkeleton } from '@/components/match/MatchCard';
import { InviteSheet } from '@/components/pod/InviteSheet';
import { PodMembersRow } from '@/components/pod/PodMembersRow';
import { PodStandings } from '@/components/pod/PodStandings';
import { useAccountPlayer } from '@/contexts/AccountPlayerContext';
import { useGroupContext } from '@/contexts/GroupContext';
import { useTheme } from '@/contexts/ThemeContext';
import { useGroups } from '@/hooks/useGroups';
import { usePodMembers } from '@/hooks/usePodMembers';
import { usePodOverview } from '@/hooks/usePodOverview';
import { useResponsive } from '@/hooks/useResponsive';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { AppTheme } from '@/styles/themes/types';
import { spacing } from '@/styles/tokens';

export default function PodDetailScreen() {
  const { theme } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { contentMaxWidth, contentPadding } = useResponsive();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { t } = useTranslation();
  const router = useRouter();
  const { accountPlayer } = useAccountPlayer();
  const { activeContext, setActiveContext } = useGroupContext();
  const { members, loading: loadingMembers, error: membersError, refresh: refreshMembers } = usePodMembers(id ?? null);
  const { groups, loading: loadingGroups, error: groupsError, refreshQuietly, getInvite, leaveGroup, archiveGroup } = useGroups();
  const { standings, games, refresh: refreshOverview } = usePodOverview(id ?? null);

  const [busy, setBusy] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [pulling, setPulling] = useState(false);

  const entry = groups.find((g) => g.group.id === id);
  const name = entry?.group.name ?? '';
  const isOwner = entry?.role === 'owner';

  useFocusEffect(useCallback(() => { void refreshOverview(); }, [refreshOverview]));

  const refreshAll = async () => {
    setPulling(true);
    await Promise.all([refreshOverview(), refreshMembers(), refreshQuietly()]);
    setPulling(false);
  };

  // Android's back button closes the menu first.
  useEffect(() => {
    if (!menuOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setMenuOpen(false);
      return true;
    });
    return () => sub.remove();
  }, [menuOpen]);

  // Match setup and History take their pod from the app-wide choice.
  const choosePod = () => { if (id) setActiveContext(id); };
  const startMatch = () => {
    choosePod();
    router.push('/match/setup');
  };
  const allGames = () => {
    choosePod();
    router.dismissTo('/(tabs)/history');
  };

  async function run(action: (podId: string) => Promise<void>, failure: string) {
    if (!id) return;
    setBusy(true);
    try {
      await action(id);
      if (activeContext === id) setActiveContext('personal');
      if (router.canGoBack()) router.back();
      else router.replace('/groups');
    } catch (e: unknown) {
      Alert.alert(t('common.error'), errorText(e, t, { fallback: failure }));
    } finally {
      setBusy(false);
    }
  }

  function handleLeave() {
    setMenuOpen(false);
    Alert.alert(t('groups.leaveConfirmTitle'), t('groups.leaveConfirmMessage', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('groups.leavePod'), style: 'destructive', onPress: () => void run(leaveGroup, t('groups.leaveError')) },
    ]);
  }

  function handleDelete() {
    setMenuOpen(false);
    Alert.alert(t('groups.deleteConfirmTitle'), t('groups.deleteConfirmMessage', { name }), [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('groups.deletePod'), style: 'destructive', onPress: () => void run(archiveGroup, t('groups.deleteError')) },
    ]);
  }

  const retryLine = (message: string, onPress: () => void) => (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.retry, pressed && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={message}
    >
      <Text style={styles.note}>{message}</Text>
    </Pressable>
  );

  const header = (
    <Stack.Screen
      options={{
        title: name || t('groups.podDetail'),
        // The role decides what the menu offers, so it waits for it.
        headerRight: entry
          ? () => (
              <Pressable
                onPress={() => setMenuOpen((open) => !open)}
                disabled={busy}
                style={styles.menuButton}
                accessibilityRole="button"
                accessibilityLabel={t('podPage.menuA11y')}
                accessibilityState={{ expanded: menuOpen, disabled: busy }}
              >
                {busy ? (
                  <ActivityIndicator color={theme.colors.accent.primary} size="small" />
                ) : (
                  <Ionicons name="ellipsis-horizontal" size={22} color={theme.colors.text.primary} />
                )}
              </Pressable>
            )
          : undefined,
      }}
    />
  );

  // Left, deleted, or a link to somebody else's pod.
  if (!entry && !loadingGroups && !groupsError && !busy) {
    return (
      <SafeAreaView style={[styles.safe, styles.center]} edges={['left', 'right', 'bottom']}>
        {header}
        <Text style={[styles.note, styles.centered]}>{t('podPage.notYours')}</Text>
        <Pressable onPress={() => router.replace('/groups')} style={styles.retry} accessibilityRole="button">
          <Text style={styles.link}>{t('home.myPods')}</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const hasStandings = !!standings.data && standings.data.ranked.length + standings.data.unranked.length > 0;

  return (
    <SafeAreaView style={styles.safe} edges={['left', 'right', 'bottom']}>
      {header}
      <ScrollView
        contentContainerStyle={[
          styles.scroll,
          contentMaxWidth ? { maxWidth: contentMaxWidth, alignSelf: 'center' as const, width: '100%' as const } : undefined,
        ]}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={refreshAll} tintColor={theme.colors.text.secondary} />}
      >
        <View style={[styles.page, { paddingHorizontal: contentPadding }]}>
          {members.length > 0 || (!loadingMembers && !membersError) ? (
            <>
              {members.length === 0 ? <Text style={styles.note}>{t('groups.noMembers')}</Text> : null}
              <PodMembersRow
                members={members}
                myPlayerId={accountPlayer?.id ?? null}
                onMember={(playerId) => router.push(`/players/${playerId}`)}
                // Only the owner can get an invite code (BR-GROUP-04).
                onInvite={isOwner ? () => setInviting(true) : undefined}
                inset={contentPadding}
              />
            </>
          ) : membersError ? (
            retryLine(t('podPage.membersError'), refreshMembers)
          ) : (
            <ActivityIndicator color={theme.colors.accent.primary} style={styles.membersWaiting} />
          )}

          <GoldButton big label={t('podPage.startMatch')} onPress={startMatch} />

          <View>
            <SectionHead
              title={t('podPage.standings')}
              link={hasStandings ? t('podPage.allStats') : undefined}
              onLink={() => router.push({ pathname: '/stats/players', params: { group_id: id } })}
            />
            {standings.failed ? retryLine(t('podPage.standingsError'), refreshOverview) : null}
            {hasStandings ? (
              <PodStandings standings={standings.data!} onPlayer={(playerId) => router.push(`/players/${playerId}`)} />
            ) : standings.data ? (
              <Text style={styles.note}>{t('podPage.noStandings')}</Text>
            ) : standings.failed ? null : (
              <ActivityIndicator color={theme.colors.accent.primary} style={styles.waiting} />
            )}
          </View>

          <View style={styles.games}>
            <SectionHead
              title={t('home.lastGames')}
              link={games.data && games.data.total > 0 ? t('podPage.allGames') : undefined}
              onLink={allGames}
            />
            {games.failed ? retryLine(t('podPage.gamesError'), refreshOverview) : null}
            {games.data ? (
              games.data.matches.length > 0 ? (
                games.data.matches.map((s) => (
                  <MatchCard key={s.match.id} summary={s} onPress={() => router.push(`/match/${s.match.id}`)} />
                ))
              ) : (
                <Text style={styles.note}>{t('podPage.noGames')}</Text>
              )
            ) : games.failed ? null : (
              <>
                <MatchCardSkeleton />
                <MatchCardSkeleton />
              </>
            )}
          </View>
        </View>

        {/* Labs "Virtual table" only: nothing at all (no row, no request) with it off. */}
        {id ? <PodTableGames groupId={id} /> : null}
      </ScrollView>

      {menuOpen ? (
        <>
          <Pressable
            style={styles.menuBackdrop}
            onPress={() => setMenuOpen(false)}
            accessibilityRole="button"
            accessibilityLabel={t('common.close')}
          />
          <View style={styles.menu}>
            <Pressable
              onPress={isOwner ? handleDelete : handleLeave}
              style={({ pressed }) => [styles.menuItem, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
            >
              <Ionicons name={isOwner ? 'trash-outline' : 'exit-outline'} size={18} color={theme.colors.status.error} />
              <Text style={styles.menuDanger}>{isOwner ? t('groups.deletePod') : t('groups.leavePod')}</Text>
            </Pressable>
          </View>
        </>
      ) : null}

      <InviteSheet pod={inviting && id ? { id, name } : null} getInvite={getInvite} onClose={() => setInviting(false)} />
    </SafeAreaView>
  );
}

const createStyles = (t: AppTheme) => ({
  safe: { flex: 1, backgroundColor: t.colors.background.primary },
  center: { alignItems: 'center' as const, justifyContent: 'center' as const, padding: spacing[6] },
  scroll: { paddingTop: spacing[2], paddingBottom: spacing[8] },
  page: { gap: spacing[3] },
  games: { gap: spacing[2] },
  membersWaiting: { height: 76 },
  waiting: { paddingVertical: spacing[6] },
  note: {
    color: t.colors.text.secondary,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.body,
  },
  centered: { textAlign: 'center' as const },
  link: { color: t.colors.text.link, fontSize: t.typography.size['body-md'], fontFamily: t.typography.fontFamily.bodyMedium },
  retry: { minHeight: 44, justifyContent: 'center' as const },

  menuButton: { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  menuBackdrop: { position: 'absolute' as const, top: 0, left: 0, right: 0, bottom: 0 },
  menu: {
    position: 'absolute' as const,
    top: spacing[1],
    right: spacing[3],
    minWidth: 190,
    borderRadius: t.radius.lg,
    borderWidth: 1,
    borderColor: t.colors.border.strong,
    backgroundColor: t.colors.background.elevated,
    ...t.shadows.md,
  },
  menuItem: {
    minHeight: 48,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: spacing[3],
    paddingHorizontal: spacing[4],
  },
  menuDanger: {
    color: t.colors.status.error,
    fontSize: t.typography.size['body-md'],
    fontFamily: t.typography.fontFamily.bodyMedium,
  },
});
