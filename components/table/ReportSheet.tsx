/**
 * "This was wrong" (faultReport.ts): the sheet a player flags a fault of the game in, and the list of their reports.
 * Opened from the table's More menu (the newest line of the log is ticked) or by a long press on a line of the log or on
 * the line at the bottom (that line is ticked). It only reads the table: nothing here dispatches, passes or answers, so
 * the game and whoever it waits for are as they were, and no other seat is told anything.
 */
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Platform, Pressable, Share, Text, TextInput, View } from 'react-native';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { LogLine } from '@/hooks/useGoldfish';

import {
  listReports, makeReport, markShared, parcelOf, parcelOfAll, REASONS, saveReport, type FaultReport, type Moment, type Parcel, type Reason,
} from './faultReport';
import { ManaText } from './ManaText';
import { bothClosed, Sheet, SheetAction, tableStyles, useTableColors } from './Sheet';
import { logWords } from './logWords';
import { tw } from './words';

/** Lines offered at first, and after "Something earlier". */
const FEW = 3;
const MORE = 12;

async function hand(parcel: Parcel | null): Promise<boolean> {
  if (!parcel) return false;
  try {
    const done = await Share.share(Platform.OS === 'ios' && parcel.uri ? { url: parcel.uri } : { message: parcel.text });
    return done.action !== Share.dismissedAction;
  } catch {
    return false;
  }
}

const day = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' })} · ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`; };

export const ReportSheet = memo(function ReportSheet({ visible, moment, line, list: startList, onClose, onSaved }: {
  visible: boolean;
  moment: Moment;
  /** The line the player pressed; else the newest is ticked. */
  line?: LogLine | null;
  /** Open on the list of reports. */
  list?: boolean;
  onClose: () => void;
  /** A report was kept (`ok`), or the phone couldn't keep it. */
  onSaved: (ok: boolean) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const T = useTableColors();
  const [more, setMore] = useState(false);
  const [picked, setPicked] = useState<LogLine | null>(null);
  const [reason, setReason] = useState<Reason>('shouldnt');
  const [note, setNote] = useState('');
  const [listing, setListing] = useState(false);
  const [reports, setReports] = useState<FaultReport[]>([]);
  const [problem, setProblem] = useState<string | null>(null);

  // Each opening starts fresh, on the table as it is at that moment.
  useEffect(() => {
    if (!visible) return;
    setMore(false); setPicked(line ?? null); setReason('shouldnt'); setNote(''); setListing(!!startList); setProblem(null);
    setReports(listReports());
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  // Newest first; a line pressed further back than the few shown comes first, so what was pressed is always in sight.
  const lines = useMemo(() => {
    const shown = moment.log.filter((l) => !(l as { undone?: boolean }).undone).slice(-(more ? MORE : FEW)).reverse();
    return line && !shown.some((l) => l.seq === line.seq && l.text === line.text) ? [line, ...shown] : shown;
  }, [moment.log, more, line]);
  const chosen = picked ?? lines[0] ?? null;
  const fresh = reports.filter((r) => !r.shared);

  const save = () => {
    const about = chosen ? { kind: 'line' as const, text: chosen.text, seq: chosen.seq, turn: chosen.turn } : { kind: 'moment' as const, text: '' };
    const ok = saveReport(makeReport(moment, about, reason, note), moment);
    onSaved(ok);
    onClose();
  };
  const share = async (ids: string[]) => {
    setProblem(null);
    const parcel = ids.length === 1 ? parcelOf(ids[0], Platform.OS, moment.soloLog) : parcelOfAll(ids, Platform.OS);
    if (!parcel) { setProblem(tw('report.shareFailed')); return; }
    if (await hand(parcel)) { ids.forEach((id) => markShared(id)); setReports(listReports()); }
  };

  if (listing) {
    return (
      <Sheet visible={visible} title={tw('report.listTitle')} subtitle={problem ?? tw('report.listHint')} onClose={onClose}>
        {reports.length === 0 ? <Text style={styles.empty}>{tw('report.none')}</Text> : null}
        {reports.map((r) => (
          <View key={r.id} style={styles.item} testID="report-item">
            <View style={styles.itemWords}>
              {r.about.text ? <ManaText style={styles.itemAbout} numberOfLines={3}>{logWords(r.about.text)}</ManaText> : null}
              <Text style={styles.itemReason}>{tw(`report.reason.${r.reason}`)}</Text>
              {r.note ? <Text style={styles.itemNote} numberOfLines={3}>“{r.note}”</Text> : null}
              <Text style={styles.itemState}>{r.shared ? `✓ ${tw('report.shared')}` : tw('report.onPhone')} · {day(r.at)}</Text>
            </View>
            <Pressable onPress={() => void share([r.id])} accessibilityRole="button" accessibilityLabel={tw(r.shared ? 'report.shareAgain' : 'report.share')} hitSlop={8} style={({ pressed }) => [styles.link, pressed && styles.pressed]} testID="report-share">
              <Text style={[styles.linkText, r.shared && styles.linkQuiet]}>{tw(r.shared ? 'report.shareAgain' : 'report.share')} ›</Text>
            </Pressable>
          </View>
        ))}
        {fresh.length > 1 ? <SheetAction primary label={tw('report.shareNew', { n: fresh.length })} hint={tw('report.shareNewHint')} onPress={() => void share(fresh.map((r) => r.id))} /> : null}
      </Sheet>
    );
  }

  return (
    <Sheet visible={visible} title={tw('report.title')} subtitle={tw('report.private')} onClose={onClose}>
      <View accessibilityRole="radiogroup" accessibilityLabel={tw('report.which')}>
        {lines.map((l, i) => {
          const on = chosen === l || (!!chosen && chosen.seq === l.seq && chosen.text === l.text);
          return (
            <Pressable key={`${l.seq}-${i}`} onPress={() => setPicked(l)} accessibilityRole="radio" accessibilityState={{ checked: on }} style={({ pressed }) => [styles.row, pressed && styles.pressed]} testID="report-line">
              <View style={[styles.dot, on && styles.dotOn]}>{on ? <Text style={styles.tick}>✓</Text> : null}</View>
              <Text style={styles.turn}>{l.turn > 0 ? `T${l.turn}` : '—'}</Text>
              <ManaText style={[styles.lineText, on && styles.lineOn]}>{logWords(l.text)}</ManaText>
            </Pressable>
          );
        })}
        {!more && moment.log.length > FEW ? (
          <Pressable onPress={() => setMore(true)} accessibilityRole="button" style={({ pressed }) => [styles.earlier, pressed && styles.pressed]} testID="report-earlier">
            <Text style={styles.quiet}>{tw('report.earlier')} ›</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={styles.reasons} accessibilityRole="radiogroup" accessibilityLabel={tw('report.why')}>
        {REASONS.map((r) => (
          <Pressable key={r} onPress={() => setReason(r)} accessibilityRole="radio" accessibilityState={{ checked: reason === r }} style={({ pressed }) => [styles.reason, pressed && styles.pressed]} testID={`report-reason-${r}`}>
            <View style={[styles.mark, reason === r && styles.markOn]} />
            <Text style={[styles.reasonText, reason === r && styles.reasonOn]}>{tw(`report.reason.${r}`)}</Text>
          </Pressable>
        ))}
      </View>

      {/* One remark that wraps: the keyboard's own key is Done and puts it away. */}
      <TextInput value={note} onChangeText={setNote} placeholder={tw('report.note')} placeholderTextColor={T.muted} style={styles.note} maxLength={600} multiline submitBehavior="blurAndSubmit" returnKeyType="done" accessibilityLabel={tw('report.note')} testID="report-note" />

      <SheetAction primary label={tw('report.save')} hint={tw('report.saveHint')} onPress={save} />
      {reports.length ? (
        <Pressable onPress={() => setListing(true)} accessibilityRole="button" style={({ pressed }) => [styles.toList, pressed && styles.pressed]} testID="report-list">
          <Text style={styles.quiet}>{tw('report.listLink', { n: reports.length })} ›</Text>
        </Pressable>
      ) : null}
    </Sheet>
  );
}, bothClosed);

/** How long the sentence stays after a report is kept. */
export const NOTE_MS = 4500;

/**
 * "Saved on this phone.": one sentence resting just above the line between the boards after a report is kept, with the way
 * to the list beside it; it goes by itself. Only this phone draws it. `box`: this player's side of the table.
 */
export function ReportNote({ ok, box, onList, onDone }: { ok: boolean; box: { x: number; y: number; width: number } | null; onList: () => void; onDone: () => void }) {
  const styles = useThemedStyles(createStyles);
  const t = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(tw(ok ? 'report.saved' : 'report.notSaved'));
    const show = Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.delay(NOTE_MS),
      Animated.timing(t, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]);
    show.start(({ finished }) => { if (finished) done.current(); });
    return () => show.stop();
  }, [ok, t]);
  if (!box) return null;
  return (
    <Animated.View pointerEvents="box-none" testID="report-note" style={[styles.noteRow, { left: box.x, width: box.width, top: box.y - 30, opacity: t }]}>
      <Text style={styles.noteText} numberOfLines={1}>{ok ? `✓ ${tw('report.saved')}` : tw('report.notSaved')}</Text>
      {ok ? (
        <Pressable onPress={onList} hitSlop={12} accessibilityRole="button" style={({ pressed }) => pressed && styles.pressed} testID="report-note-list">
          <Text style={styles.noteLink}>{tw('report.listTitle')} ›</Text>
        </Pressable>
      ) : null}
    </Animated.View>
  );
}

/**
 * One quiet sentence with a link, resting just above the line between the boards for a few seconds, then gone by itself:
 * something the player may do and may as well ignore (choosing a new token's art). The game is not stopped.
 */
export function QuietOffer({ text, link, box, onOpen, onDone }: { text: string; link: string; box: { x: number; y: number; width: number } | null; onOpen: () => void; onDone: () => void }) {
  const styles = useThemedStyles(createStyles);
  const t = useRef(new Animated.Value(0)).current;
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const show = Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.delay(OFFER_MS),
      Animated.timing(t, { toValue: 0, duration: 400, useNativeDriver: true }),
    ]);
    show.start(({ finished }) => { if (finished) done.current(); });
    return () => show.stop();
  }, [t]);
  if (!box) return null;
  return (
    <Animated.View pointerEvents="box-none" testID="quiet-offer" style={[styles.noteRow, { left: box.x, width: box.width, top: box.y - 30, opacity: t }]}>
      <Text style={styles.noteText} numberOfLines={1}>{text}</Text>
      <Pressable onPress={onOpen} hitSlop={12} accessibilityRole="button" accessibilityLabel={`${text}. ${link}`} style={({ pressed }) => pressed && styles.pressed} testID="quiet-offer-link">
        <Text style={styles.noteLink}>{link} ›</Text>
      </Pressable>
    </Animated.View>
  );
}
/** How long an offer stays. */
export const OFFER_MS = 6000;

const createStyles = tableStyles((T) => ({
  noteRow: { position: 'absolute' as const, height: 26, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingHorizontal: 12 },
  noteText: { flexShrink: 1, fontFamily: T.fontTitle, color: T.text, fontSize: 14, textShadowColor: T.bg, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } },
  noteLink: { fontFamily: T.font, color: T.muted, fontSize: 13, textShadowColor: T.bg, textShadowRadius: 6, textShadowOffset: { width: 0, height: 0 } },
  row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, minHeight: 46, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: T.line },
  turn: { fontFamily: T.font, color: T.muted, fontSize: 13, width: 28 },
  lineText: { flex: 1, fontFamily: T.font, color: T.muted, fontSize: 14, lineHeight: 19 },
  lineOn: { fontFamily: T.fontTitle, color: T.text, fontSize: 15, lineHeight: 21 },
  dot: { width: 20, height: 20, borderRadius: 10, borderWidth: 1, borderColor: T.line, alignItems: 'center' as const, justifyContent: 'center' as const },
  dotOn: { backgroundColor: T.accent, borderColor: T.accent },
  tick: { fontFamily: T.fontMedium, color: T.onAccent, fontSize: 12, lineHeight: 14 },
  earlier: { minHeight: 44, justifyContent: 'center' as const, paddingLeft: 30 },
  quiet: { fontFamily: T.font, color: T.muted, fontSize: 14 },
  reasons: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, marginTop: 4 },
  reason: { width: '50%' as const, minHeight: 44, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 10, paddingRight: 8 },
  mark: { width: 16, height: 16, borderRadius: 8, borderWidth: 1, borderColor: T.muted },
  markOn: { backgroundColor: T.accent, borderColor: T.accent },
  reasonText: { flex: 1, fontFamily: T.font, color: T.muted, fontSize: 14 },
  reasonOn: { fontFamily: T.fontMedium, color: T.text },
  note: { fontFamily: T.font, color: T.text, fontSize: 15, minHeight: 44, maxHeight: 96, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: T.line, marginBottom: 6 },
  toList: { minHeight: 44, alignItems: 'center' as const, justifyContent: 'center' as const },
  pressed: { opacity: 0.6 },
  empty: { fontFamily: T.font, color: T.muted, fontSize: 14, paddingVertical: 12 },
  item: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: T.line },
  itemWords: { flex: 1, gap: 2 },
  itemAbout: { fontFamily: T.fontTitle, color: T.text, fontSize: 15, lineHeight: 21 },
  itemReason: { fontFamily: T.font, color: T.text, fontSize: 14 },
  itemNote: { fontFamily: T.font, fontStyle: 'italic' as const, color: T.muted, fontSize: 14 },
  itemState: { fontFamily: T.font, color: T.muted, fontSize: 12, marginTop: 2 },
  link: { minHeight: 44, minWidth: 64, alignItems: 'flex-end' as const, justifyContent: 'center' as const },
  linkText: { fontFamily: T.fontMedium, color: T.accent, fontSize: 14 },
  linkQuiet: { color: T.muted },
}));
