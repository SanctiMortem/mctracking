/**
 * "Game log for debugging" (Labs): shares the log of a solo game against the computer (soloLog.ts) with the
 * system's share sheet. In the table's More menu, and under "You won / You lost" (`over`: the table, shown only
 * once the game is over). Nothing at any other game: only a game against the computer has a log.
 *
 * iOS shares the file. Android's share takes text only, so there it is the log's text, when it isn't too long.
 */
import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, Text } from 'react-native';

import type { TableState } from '@/game';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { isAiOpponentEnabled } from '@/services/labs/aiKeys';

import { SheetAction, tableStyles } from './Sheet';
import type { SoloRecorder } from './soloLog';
import { soloFinished } from './soloSave';
import { tw } from './words';

/** What Android passes between apps is held to about 1 MB, two bytes a character. */
const MAX_SHARED_TEXT = 400_000;

/** Open the share sheet with the log; words to show when it can't. */
async function shareLog(log: SoloRecorder): Promise<string | null> {
  try {
    const file = log.share();
    if (!file) return tw('soloLog.none');
    if (Platform.OS === 'ios') await Share.share({ url: file.uri });
    else if (file.text.length > MAX_SHARED_TEXT) return tw('soloLog.tooLong');
    else await Share.share({ message: file.text });
    return null;
  } catch {
    return tw('soloLog.failed');
  }
}

export function SoloLogEntry({ log, over }: { log?: SoloRecorder | null; over?: TableState }) {
  const styles = useThemedStyles(createStyles);
  const [labs, setLabs] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const has = !!log;
  useEffect(() => {
    if (!has) return;
    let gone = false;
    Promise.resolve().then(isAiOpponentEnabled).then((on) => { if (!gone) setLabs(on); }, () => {});
    return () => { gone = true; };
  }, [has]);
  if (!log || !labs || (over && !soloFinished(over))) return null;

  // (The menu stays open under the share sheet: iOS drops a sheet opened while another is closing.)
  const share = () => { setProblem(null); void shareLog(log).then(setProblem); };
  const hint = problem ?? tw('soloLog.hint');
  if (!over) return <SheetAction label={tw('soloLog.label')} hint={hint} onPress={share} />;
  return (
    <Pressable onPress={share} accessibilityRole="button" testID="solo-log-over" style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={styles.label}>{tw('soloLog.label')}</Text>
      <Text style={styles.hint}>{hint}</Text>
    </Pressable>
  );
}

const createStyles = tableStyles((T) => ({
  row: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 6, backgroundColor: T.panel, borderBottomWidth: 1, borderBottomColor: T.line },
  pressed: { opacity: 0.7 },
  label: { fontFamily: T.fontMedium, color: T.accent, fontSize: 14 },
  hint: { fontFamily: T.font, color: T.muted, fontSize: 12 },
}));
