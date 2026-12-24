/**
 * LABS (M2) — "What happened": the plays the AI heard, one line each, and the one- or two-tap
 * fixes (docs/ROAST_ACCURACY_DEC24.md §3).
 *
 *  - Tap a line → the fix sheet: who did it (the players at the table as chips), who got the
 *    result, the card, delete the line. Save.
 *  - Lines the AI was not sure about are highlighted with "Who did this?".
 *  - Fixing who did a first-person line ("I cast…") also says "that voice is X": every other line
 *    from that voice follows, and the screen says how many.
 *  - Add a missing line, undo my last fix, rewrite the recap with the fixes.
 *  - Press and hold a line to hide it for everyone (like the rest of the recap).
 *
 * Fixes are an overlay on the server; the AI's original is never changed.
 */
import { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';

import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import type { RoastLogLine } from '@/services/labs/roastPrompt';
import type { Narration, NarrationAnnotation } from '@/services/narration';
import {
  type Correction,
  type PlayAction,
  type PlayPatch,
  type ShownPlay,
  actorFix,
  sameVoiceLines,
} from '@/services/recording/plays';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { type NarrationReview, confirmHide } from './MatchNarration';

type NewCorrection = Pick<Correction, 'kind' | 'target' | 'patch'>;

/** Actions offered when adding a line: the common ones, the rest stay "used". */
const ADD_ACTIONS: PlayAction[] = ['cast', 'counter', 'token', 'attack', 'destroy', 'other'];
const RESULT_ACTIONS: ReadonlySet<PlayAction> = new Set(['token', 'steal', 'copy', 'return']);

export type FixTarget =
  | { type: 'play'; play: ShownPlay }
  | { type: 'add' }
  | { type: 'cause'; eventId: string; description: string; cause: NarrationAnnotation | undefined };

export function WhatHappened({
  narration,
  review,
  players,
  log,
}: {
  narration: Narration | null;
  review: NarrationReview;
  /** Everyone seated, guests included: the choices for "Who did this?". */
  players: string[];
  log: RoastLogLine[];
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [fix, setFix] = useState<FixTarget | null>(null);
  const plays = narration?.plays;
  if (!narration || !plays || (!plays.length && !narration.can_review)) return null;

  const canFix = narration.can_review && !!narration.corrections_available && !review.busy;
  const unsure = plays.filter((p) => p.needs_review).length;
  const isDraft = narration.status === 'draft';

  return (
    <View style={styles.section}>
      <Text style={styles.title}>{t('fixes.title')}</Text>
      <View style={styles.card}>
        {narration.can_review && <Text style={styles.meta}>{t('fixes.intro')}</Text>}
        {unsure > 0 && <Text style={styles.warn}>{t('fixes.reviewHint', { count: unsure })}</Text>}

        {plays.map((p) => (
          <Pressable
            key={p.id}
            style={[styles.line, p.needs_review && styles.lineUnsure]}
            onPress={canFix ? () => setFix({ type: 'play', play: p }) : undefined}
            onLongPress={canFix ? () => confirmHide(() => review.flag('play', p.id)) : undefined}
            delayLongPress={450}
            accessibilityRole={canFix ? 'button' : undefined}
          >
            <Text style={styles.lineText}>
              <Text style={styles.strong}>{p.actor ?? t('fixes.someone')}</Text> {describe(p, t)}
            </Text>
            <View style={styles.tags}>
              {p.needs_review && canFix ? <Text style={styles.ask}>{t('fixes.whoDidThis')}</Text> : null}
              {p.corrected ? <Text style={styles.tag}>✓ {t('fixes.edited')}</Text> : null}
              {p.learned ? <Text style={styles.tag}>✓ {t('fixes.learnedVoice')}</Text> : null}
              {p.deck_fixed && !p.corrected ? <Text style={styles.tag}>{t('fixes.fromDeck')}</Text> : null}
            </View>
          </Pressable>
        ))}

        {review.notice ? <Text style={styles.notice}>{review.notice}</Text> : null}
        {canFix && (
          <View style={styles.row}>
            <TouchableOpacity style={[styles.button, styles.buttonQuiet]} onPress={() => setFix({ type: 'add' })}>
              <Text style={styles.buttonTextQuiet}>+ {t('fixes.addLine')}</Text>
            </TouchableOpacity>
            {narration.can_undo_correction && (
              <TouchableOpacity onPress={review.undoCorrection} hitSlop={8}>
                <Text style={styles.link}>{t('fixes.undo')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
        {canFix && isDraft && ((narration.corrections_count ?? 0) > 0 || plays.some((p) => p.deck_fixed)) && (
          <View style={styles.block}>
            <TouchableOpacity
              style={styles.button}
              onPress={() =>
                Alert.alert(t('fixes.rewrite'), t('fixes.rewriteHint'), [
                  { text: t('fixes.cancel'), style: 'cancel' },
                  { text: t('fixes.rewrite'), onPress: () => review.rewrite(log) },
                ])
              }
            >
              <Text style={styles.buttonText}>{t('fixes.rewrite')}</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>

      <FixSheet target={fix} players={players} plays={plays} review={review} onClose={() => setFix(null)} />
    </View>
  );
}

type TFn = (key: string, opts?: Record<string, unknown>) => string;

/** "countered with Swan Song → Heroic Intervention · → Gabo gets it". */
export function describe(p: ShownPlay, t: TFn): string {
  const bits = [t(`fixes.actions.${p.action}`), p.card ?? ''].filter(Boolean).join(' ');
  const target = p.target_card ?? (p.target_players.length ? p.target_players.join(', ') : null);
  const out = [bits];
  if (target) out.push(t('fixes.aimedAt', { target }));
  if (p.result_owner && p.result_owner !== p.actor) out.push(t('fixes.resultTo', { player: p.result_owner }));
  return out.join(' ');
}

/** The sheet for one fix: a line, a new line, or a log cause. Also used by the event log. */
export function FixSheet({
  target,
  players,
  plays,
  review,
  onClose,
}: {
  target: FixTarget | null;
  players: string[];
  plays: ShownPlay[];
  review: NarrationReview;
  onClose: () => void;
}) {
  return (
    <Modal visible={!!target} transparent animationType="slide" onRequestClose={onClose}>
      {target ? (
        <FixForm key={keyOf(target)} target={target} players={players} plays={plays} review={review} onClose={onClose} />
      ) : null}
    </Modal>
  );
}

const keyOf = (t: FixTarget) => (t.type === 'play' ? `p:${t.play.id}` : t.type === 'cause' ? `c:${t.eventId}` : 'add');

function FixForm({
  target,
  players,
  plays,
  review,
  onClose,
}: {
  target: FixTarget;
  players: string[];
  plays: ShownPlay[];
  review: NarrationReview;
  onClose: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const play = target.type === 'play' ? target.play : null;
  const cause = target.type === 'cause' ? target.cause : undefined;
  const startActor = play ? play.actor : cause ? cause.source_player : null;
  const startCard = play ? play.card : cause ? cause.source_card : null;
  const [actor, setActor] = useState<string | null>(startActor);
  const [owner, setOwner] = useState<string | null>(play?.result_owner ?? null);
  const [card, setCard] = useState(startCard ?? '');
  const [action, setAction] = useState<PlayAction>(play?.action ?? 'cast');

  const showOwner = target.type === 'add' ? RESULT_ACTIONS.has(action) : !!play && (RESULT_ACTIONS.has(play.action) || !!play.result_owner);
  const cleanCard = card.trim() || null;

  const save = () => {
    const out: NewCorrection[] = [];
    let message: string | undefined;
    if (target.type === 'cause') {
      const patch: Record<string, string | null> = {};
      if (actor !== startActor) patch.source_player = actor;
      if (cleanCard !== (startCard ?? null)) patch.source_card = cleanCard;
      if (Object.keys(patch).length) out.push({ kind: 'cause', target: target.eventId, patch });
    } else if (target.type === 'add') {
      const patch: PlayPatch = { action, actor, card: cleanCard };
      if (showOwner && owner) patch.result_owner = owner;
      if (actor || cleanCard) out.push({ kind: 'add', target: '', patch });
    } else if (play) {
      const rest: PlayPatch = {};
      if (cleanCard !== play.card) rest.card = cleanCard;
      if (showOwner && owner !== play.result_owner) rest.result_owner = owner;
      if (actor !== play.actor) {
        const [line, voice] = actorFix(play, actor);
        out.push({ ...line, patch: { ...line.patch, ...rest } });
        if (voice) {
          out.push(voice);
          const n = sameVoiceLines(plays, play, actor);
          if (n > 0) message = t('fixes.sameVoice', { count: n });
        }
      } else if (Object.keys(rest).length) {
        out.push({ kind: 'play', target: play.id, patch: rest });
      }
    }
    if (out.length) review.correct(out, message);
    onClose();
  };

  const remove = () => {
    if (!play) return;
    review.correct([{ kind: 'delete', target: play.id, patch: {} }]);
    onClose();
  };

  return (
    <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.sheet}>
        {play && (
          <Text style={styles.sheetLine}>
            <Text style={styles.strong}>{play.actor ?? t('fixes.someone')}</Text> {describe(play, t)}
          </Text>
        )}
        {target.type === 'cause' && <Text style={styles.sheetLine}>{target.description}</Text>}

        {target.type === 'add' && (
          <>
            <Text style={styles.label}>{t('fixes.whatHappened')}</Text>
            <View style={styles.row}>
              {ADD_ACTIONS.map((a) => (
                <Chip key={a} label={t(`fixes.actions.${a}`)} on={action === a} onPress={() => setAction(a)} />
              ))}
            </View>
          </>
        )}

        <Text style={styles.label}>{target.type === 'cause' ? t('fixes.fixCause') : t('fixes.whoDidThis')}</Text>
        <View style={styles.row}>
          {players.map((p) => (
            <Chip key={p} label={p} on={actor === p} onPress={() => setActor(p)} />
          ))}
          <Chip label={t('fixes.notSure')} on={actor === null} onPress={() => setActor(null)} />
        </View>

        {showOwner && (
          <>
            <Text style={styles.label}>{t('fixes.whoGotIt')}</Text>
            <View style={styles.row}>
              {players.map((p) => (
                <Chip key={p} label={p} on={owner === p} onPress={() => setOwner(p)} />
              ))}
            </View>
          </>
        )}

        <Text style={styles.label}>{t('fixes.card')}</Text>
        <TextInput
          style={styles.input}
          value={card}
          onChangeText={setCard}
          placeholder={t('fixes.cardPlaceholder')}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="done"
        />

        <View style={[styles.row, styles.actions]}>
          <TouchableOpacity style={styles.button} onPress={save}>
            <Text style={styles.buttonText}>{t('fixes.save')}</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} hitSlop={8}>
            <Text style={styles.link}>{t('fixes.cancel')}</Text>
          </TouchableOpacity>
          {play && (
            <TouchableOpacity onPress={remove} hitSlop={8} style={styles.deleteBtn}>
              <Text style={styles.danger}>{t('fixes.deleteLine')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const styles = useThemedStyles(createStyles);
  return (
    <TouchableOpacity style={[styles.chip, on && styles.chipOn]} onPress={onPress} accessibilityState={{ selected: on }}>
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </TouchableOpacity>
  );
}

const createStyles = (t: AppTheme) => ({
  section: { gap: spacing[3] },
  title: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.label,
    fontWeight: t.typography.weight.semibold,
    letterSpacing: 1,
    textTransform: 'uppercase' as const,
  },
  card: {
    gap: spacing[2],
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  meta: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  warn: { color: t.colors.status.warning, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  notice: { color: t.colors.status.success, fontSize: t.typography.size['body-sm'] },
  line: {
    paddingVertical: spacing[2],
    paddingHorizontal: spacing[2],
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    gap: 2,
  },
  lineUnsure: { borderColor: t.colors.status.warning, backgroundColor: t.colors.background.elevated },
  lineText: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], lineHeight: 22 },
  strong: { fontWeight: t.typography.weight.semibold },
  tags: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, gap: spacing[2] },
  tag: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  ask: { color: t.colors.status.warning, fontSize: t.typography.size.caption, fontWeight: t.typography.weight.semibold },
  block: { gap: spacing[1] },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: spacing[2] },
  actions: { marginTop: spacing[3], gap: spacing[4] },
  button: {
    alignSelf: 'flex-start' as const,
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.sm,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  buttonQuiet: { backgroundColor: 'transparent', borderWidth: 1, borderColor: t.colors.border.default },
  buttonText: { color: t.colors.background.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  buttonTextQuiet: { color: t.colors.text.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  link: { color: t.colors.accent.primary, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  danger: { color: t.colors.status.error, fontSize: t.typography.size['body-sm'], fontWeight: t.typography.weight.semibold },
  deleteBtn: { marginLeft: 'auto' as const },
  backdrop: { flex: 1, justifyContent: 'flex-end' as const, backgroundColor: t.colors.background.overlay },
  sheet: {
    backgroundColor: t.colors.background.surface,
    borderTopLeftRadius: t.radius.lg,
    borderTopRightRadius: t.radius.lg,
    padding: spacing[4],
    paddingBottom: spacing[8],
    gap: spacing[2],
  },
  sheetLine: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], marginBottom: spacing[2] },
  label: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
    fontWeight: t.typography.weight.semibold,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
    marginTop: spacing[2],
  },
  input: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['body-md'],
    borderWidth: 1,
    borderColor: t.colors.border.default,
    borderRadius: t.radius.sm,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  chip: {
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  chipOn: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  chipText: { color: t.colors.text.primary, fontSize: t.typography.size['body-sm'] },
  chipTextOn: { color: t.colors.background.primary, fontWeight: t.typography.weight.semibold },
});
