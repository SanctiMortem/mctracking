/** PREVIEW ONLY, never merged: the real Stats page with a stand-in for the server's answers (preview/stats.mjs gives them). /auth?combat=stats */
import { useEffect, useMemo, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

import StatsScreen from '@/app/(tabs)/stats';
import i18n from '@/constants/i18n';

export function StatsPreview() {
  const params = useMemo(() => new URLSearchParams(window.location.search), []);
  const [ready, setReady] = useState(false);
  useEffect(() => { void i18n.changeLanguage(params.get('lang') ?? 'en').then(() => setReady(true)); }, [params]);
  const insets = useMemo(() => ({ top: Number((params.get('insets') ?? '44,34').split(',')[0]), bottom: 0, left: 0, right: 0 }), [params]);
  if (!ready) return null;
  return <SafeAreaInsetsContext.Provider value={insets}><View style={{ flex: 1 }}><StatsScreen /></View></SafeAreaInsetsContext.Provider>;
}
