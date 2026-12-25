/**
 * LABS — AI match narration on the match detail screen.
 *
 * `useNarration` loads the recap and per-event causes, but only when the
 * Labs switch is on for this device, so nobody else's app makes the call.
 * `NarrationRecap` renders the recap card; `NarrationCause` renders the
 * one-line cause under a log entry.
 *
 * Review (RCP-003): players of the match long-press a paragraph, key moment,
 * rules debate or log cause to hide it for everyone, and approve the draft;
 * it publishes to the pod once everyone seated has approved.
 * Roast (RCP-005): a satirical retelling written on this phone with the
 * user's own Claude key, from the visible recap and causes only.
 *
 * English only and self-contained: delete components/labs to remove it.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Text, TouchableOpacity, View } from 'react-native';

import { useAuth } from '@clerk/clerk-expo';
import i18n, { type TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { RulesDebates } from '@/components/labs/RulesDebates';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { apiFetch } from '@/services/api';
import { isLabsEnabled } from '@/services/labs/aiKeys';
import { ensureAiConsent, hasAiConsent } from '@/services/aiConsent';
import { type DebateProposal, debateFix } from '@/services/labs/debateFix';
import type { Recording } from '@/services/labs/evidence';
import { type TellProposal, proposalFixes, withFixes } from '@/services/labs/recapFixes';
import { runDebateFix, runDerive, runRecapRewrite, runTell } from '@/services/labs/recapFixesRun';
import {
  ROAST_MODEL,
  type RoastIntensity,
  type RoastLogLine,
  type RoastSeat,
  runRoast,
} from '@/services/labs/roast';
import { DEFAULT_ROAST_INTENSITY, ROAST_INTENSITIES } from '@/services/labs/roastPrompt';
import type { ReportFailure } from '@/services/labs/statsReport';
import { checkContext } from '@/services/labs/rulesCheck';
import { runRulesCheck } from '@/services/labs/rulesCheckRun';
import type { TranscriptUtterance } from '@/db/schema';
import type { FixCheck, SentFix } from '@/services/recording/grounding';
import type { FlagKind, Narration, NarrationAnnotation, ReportKind, RoastLength } from '@/services/narration';
import type { RecapInput } from '@/services/recordings';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { FixSheet, type FixTarget, canFixRecap } from './FixSheet';
import { whyNot } from './FixCheckNote';

export type NarrationReview = {
  /** A review or roast request is in flight. */
  busy: boolean;
  /** Last failure, in words for the user; cleared by the next action. */
  error: string | null;
  flag: (kind: FlagKind, key: string) => void;
  unflagMine: () => void;
  setApproved: (approved: boolean) => void;
  /** M2: the recording player publishes 24 h after the draft was shared (review finished). */
  publish: () => void;
  roast: (length: RoastLength, log: RoastLogLine[], seats?: RoastSeat[], intensity?: RoastIntensity) => void;
  /** Fix facts (docs/ROAST_ACCURACY_DEC24.md): one tap may store a line fix and a voice fix together. */
  correct: (corrections: SentFix[], notice?: string) => void;
  /** Undo my last fix, or (with a line or debate id) the newest change of that one. */
  undoCorrection: (target?: string) => void;
  /** Change the parts of the recap text that contradict the fixes, with this phone's Claude key. */
  rewrite: (log: RoastLogLine[]) => void;
  /** "Tell it what really happened": the player's words → lines to confirm. Nothing is saved yet. */
  understand: (words: string, log: RoastLogLine[]) => Promise<{ proposal: TellProposal } | { error: string }>;
  /**
   * Save the confirmed lines and, in the same fix, the recap parts that contradicted them.
   * `rewritten` = how many parts changed; null = the lines are saved but the text could not be (`reason`).
   * `checks` = nothing was saved: the recording, the log or the decks say otherwise (then `insist`).
   */
  acceptTell: (
    proposal: TellProposal,
    log: RoastLogLine[],
    insist?: boolean,
  ) => Promise<{ rewritten: number | null; reason?: string } | { checks: Record<string, FixCheck> } | { error: string }>;
  /** "This isn't what we argued" (id), or a debate the recap missed (null): words → a debate to confirm. */
  understandDebate: (id: string | null, words: string) => Promise<{ proposal: DebateProposal | 'nothing' } | { error: string }>;
  /** Save the confirmed debate, then check it against the rules. */
  acceptDebate: (proposal: DebateProposal, insist?: boolean) => Promise<{ saved: true } | { check: FixCheck } | { error: string }>;
  /** "Break the recap into lines": for a recap that has none. */
  derive: (log: RoastLogLine[]) => void;
  /** A short confirmation after a fix ("Also fixed 3 other lines from the same voice."). */
  notice: string | null;
  /**
   * Ask what the official rules say about the debates that have no confirmed ruling yet, or about
   * one of them again with what a player told us was missing (usually the card).
   */
  checkRules: (one?: { id: string; told: string }) => void;
  deleteRoast: () => void;
  /** M2 (R-A4): report AI output to the developer (sends kind + key only, never text). */
  report: (kind: ReportKind, key: string) => void;
};

export type NarrationState = {
  narration: Narration | null;
  /** event id → cause, for quick lookup while rendering the log. */
  causes: Map<string, NarrationAnnotation>;
  review: NarrationReview;
  /** Read the narration again (M2: the recording phone just saved a draft). */
  reload: () => void;
};

const NO_CAUSES = new Map<string, NarrationAnnotation>();

type NarrationResponse = { success: true; data: Narration | null };

export function useNarration(matchId: string | undefined): NarrationState {
  const { getToken } = useAuth();
  const { i18n } = useTranslation();
  // Clerk's getToken identity is unstable — hold it in a ref, never in deps.
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;
  const [narration, setNarration] = useState<Narration | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const narrationRef = useRef(narration);
  narrationRef.current = narration;
  const language = i18n.language.startsWith('es') ? 'es' : 'en';
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    if (!matchId) return;
    let cancelled = false;
    (async () => {
      try {
        if (!(await isLabsEnabled())) return;
        const token = await getTokenRef.current();
        const res = await apiFetch<NarrationResponse>(
          `/api/matches/${matchId}/narration`,
          'GET',
          undefined,
          token ?? undefined,
        );
        if (!cancelled) setNarration(res.data);
      } catch {
        // Experimental and optional: a failure just means no narration shown.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [matchId, version]);

  /** One write; every route answers with the fresh narration. */
  const send = useCallback(
    async (path: 'narration' | 'roast', method: 'POST' | 'PUT' | 'DELETE', body?: unknown) => {
      const token = await getTokenRef.current();
      const res = await apiFetch<NarrationResponse>(
        `/api/matches/${matchId}/${path}`,
        method,
        body,
        token ?? undefined,
      );
      setNarration(res.data);
      return res.data;
    },
    [matchId],
  );

  /** Decks, commanders and result: what a fix is read against. */
  const fetchInput = useCallback(async () => {
    const token = await getTokenRef.current();
    return (await apiFetch<{ data: RecapInput }>(`/api/matches/${matchId}/recap-input`, 'GET', undefined, token ?? undefined)).data;
  }, [matchId]);

  /** The recording's text: only while the review is open, and only on the phone that recorded. */
  const fetchRecording = useCallback(async (): Promise<Recording> => {
    if (narrationRef.current?.transcript_gone) return { talk: [], state: 'gone' };
    try {
      const token = await getTokenRef.current();
      const res = await apiFetch<{ data: { utterances: TranscriptUtterance[] } }>(`/api/matches/${matchId}/transcripts`, 'GET', undefined, token ?? undefined);
      return { talk: res.data.utterances, state: res.data.utterances.length ? 'read' : 'gone' };
    } catch (e) {
      if ((e as { status?: number }).status === 403) return { talk: [], state: 'none' };
      throw e;
    }
  }, [matchId]);

  /** What the server finds about fixes that are not saved yet, by target. An older server: nothing. */
  const checkFixes = useCallback(
    async (fixes: SentFix[]): Promise<Record<string, FixCheck>> => {
      if (!fixes.length) return {};
      try {
        const token = await getTokenRef.current();
        const res = await apiFetch<{ data: { checks: (FixCheck | null)[] } }>(`/api/matches/${matchId}/narration`, 'POST', { action: 'check_fixes', correction: fixes }, token ?? undefined);
        return byTarget(fixes, res.data.checks);
      } catch (e) {
        if ((e as { status?: number }).status === 400) return {};
        throw e;
      }
    },
    [matchId],
  );

  /** One review action whose answer is only the fresh recap. */
  const act = useCallback(async (body: unknown) => void (await send('narration', 'POST', body)), [send]);

  const correct = useCallback(
    (fixes: SentFix[], insist?: boolean) => send('narration', 'POST', { action: 'correct', correction: fixes, asks: true, ...(insist ? { insist: true } : {}) }),
    [send],
  );

  const run = useCallback(async (work: () => Promise<string | null | void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const failure = await work();
      if (failure) setError(failure);
    } catch (e) {
      const status = (e as { status?: number }).status;
      setError(status === 409 ? i18n.t('fixes.unavailable') : i18n.t('fixes.saveFailed'));
    } finally {
      setBusy(false);
    }
  }, []);

  /** The rules on these debates of `current`. Returns the failure in words, or null. */
  const checkDebates = useCallback(
    async (current: Narration, debates: Narration['debates']): Promise<string | null> => {
      if (!debates.length) return null;
      // Without the decks it still works, from the cards the recap names.
      const match = await fetchInput().catch(() => null);
      const context = checkContext(match, current.plays ?? [], current.annotations);
      const outcome = await runRulesCheck(debates, context, language, () => getTokenRef.current());
      if (!outcome.ok) return outcome.reason === 'rules_unavailable' ? i18n.t('rulesCheck.unavailable') : failText(outcome.reason);
      await send('narration', 'POST', {
        action: 'rulings',
        rulings: debates.map((d, i) => ({ id: d.id, question: d.question, ruling: outcome.rulings[i] })),
      });
      return null;
    },
    [fetchInput, language, send],
  );

  /**
   * After a fix: the debates about those plays are written again from the fixed lines (unless the same
   * fix already did) and checked against the rules again. The server already dropped their old rulings.
   */
  const refreshDebates = useCallback(
    async (saved: Narration | null, rewrite: boolean, also: string[] = []): Promise<string | null> => {
      let current = saved;
      const ids = new Set([...also, ...(current?.debates ?? []).filter((d) => d.stale).map((d) => d.id)]);
      if (!current || !ids.size || !(await hasAiConsent())) return null;
      if (rewrite) {
        const about = { ...current, debates: current.debates.filter((d) => ids.has(d.id)) };
        const outcome = await runRecapRewrite(about, [], language, 'debates');
        if (!outcome.ok) return failText(outcome.reason);
        if (outcome.fixes.length) current = await correct(outcome.fixes);
      }
      if (!current) return null;
      return checkDebates(current, current.debates.filter((d) => ids.has(d.id) && (!d.ruling || d.ruling.verdict === 'unconfirmed')));
    },
    [checkDebates, correct, language],
  );

  /** Store fixes; when something says otherwise, show it and store only if the player insists. */
  const store = useCallback(
    async (fixes: SentFix[], message?: string, insist?: boolean): Promise<string | null> => {
      try {
        const saved = await correct(fixes, insist);
        if (message) setNotice(message);
        return await refreshDebates(saved, true);
      } catch (e) {
        const checks = contradictions(e);
        if (!checks) throw e;
        const reasons = checks.filter((c) => c.status === 'refused' || c.status === 'contradicted').map((c) => whyNot(c, i18n.t));
        if (checks.some((c) => c.status === 'refused')) return reasons.join('\n');
        Alert.alert(i18n.t('ground.alertTitle'), `${reasons.join('\n')}\n\n${i18n.t('ground.insistNote')}`, [
          { text: i18n.t('fixes.cancel'), style: 'cancel' },
          { text: i18n.t('ground.insist'), onPress: () => void run(() => store(fixes, message, true)) },
        ]);
        return null;
      }
    },
    [correct, refreshDebates, run],
  );

  const review = useMemo<NarrationReview>(
    () => ({
      busy,
      error,
      flag: (kind, key) => void run(() => act({ action: 'flag', kind, key })),
      unflagMine: () => void run(() => act({ action: 'unflag_mine' })),
      setApproved: (approved) => void run(() => act({ action: approved ? 'approve' : 'unapprove' })),
      publish: () => void run(() => act({ action: 'publish' })),
      notice,
      correct: (corrections, message) =>
        void run(() => store(corrections, message)),
      undoCorrection: (target) => void run(() => act({ action: 'undo_correction', ...(target ? { target } : {}) })),
      rewrite: (log) =>
        void run(async () => {
          const current = narrationRef.current;
          if (!current) return null;
          if (!(await ensureAiConsent())) return failText('no_consent');
          const outcome = await runRecapRewrite(current, log, language);
          if (!outcome.ok) return failText(outcome.reason);
          const saved = outcome.fixes.length ? await correct(outcome.fixes) : current;
          setNotice(outcome.fixes.length ? i18n.t('fixes.rewritten', { count: outcome.fixes.length }) : i18n.t('fixes.rewriteNothing'));
          return refreshDebates(saved, false, outcome.fixes.filter((f) => f.kind === 'debate').map((f) => f.target));
        }),
      understand: async (words, log) => {
        const current = narrationRef.current;
        if (!current) return { error: failText('bad_answer') };
        if (!(await ensureAiConsent())) return { error: failText('no_consent') };
        try {
          const [input, recording] = await Promise.all([fetchInput(), fetchRecording()]);
          const outcome = await runTell(current, log, input, words, recording, language);
          if (!outcome.ok) return { error: failText(outcome.reason) };
          const { proposal } = outcome;
          return { proposal: { ...proposal, checks: { ...proposal.checks, ...(await checkFixes(proposalFixes(proposal, current.plays ?? []))) } } };
        } catch {
          return { error: i18n.t('fixes.loadFailed') };
        }
      },
      acceptTell: async (proposal, log, insist) => {
        const current = narrationRef.current;
        if (!current) return { error: failText('bad_answer') };
        const fixes = proposalFixes(proposal, current.plays ?? []);
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          if (!insist) {
            const checks = await checkFixes(fixes);
            if (Object.values(checks).some((c) => c.status === 'contradicted' || c.status === 'refused')) return { checks };
          }
          // The text is written from the confirmed lines before anything is saved, so one undo takes both back.
          const next = withFixes(current, log, fixes, causeLabel);
          const rewrite = await runRecapRewrite(next.narration, next.log, language);
          const parts = rewrite.ok ? rewrite.fixes : [];
          const saved = await correct([...fixes, ...parts], insist);
          // The debates it changed are checked against the rules while the player reads "Saved".
          setTimeout(() => void run(() => refreshDebates(saved, false, parts.filter((f) => f.kind === 'debate').map((f) => f.target))), 0);
          return rewrite.ok ? { rewritten: rewrite.fixes.length } : { rewritten: null, reason: failText(rewrite.reason) };
        } catch (e) {
          const checks = contradictions(e);
          return checks ? { checks: byTarget(fixes, checks) } : { error: saveError(e) };
        } finally {
          setBusy(false);
        }
      },
      understandDebate: async (id, words) => {
        const current = narrationRef.current;
        if (!current) return { error: failText('bad_answer') };
        if (!(await ensureAiConsent())) return { error: failText('no_consent') };
        try {
          const [input, recording] = await Promise.all([fetchInput(), fetchRecording()]);
          const outcome = await runDebateFix(current, id, input, words, recording, language);
          if (!outcome.ok) return { error: failText(outcome.reason) };
          const { proposal } = outcome;
          if (proposal === 'nothing' || proposal.check?.status === 'refused') return { proposal };
          const fix = debateFix(proposal, 'new');
          return { proposal: { ...proposal, check: (await checkFixes([fix]))[fix.target] ?? proposal.check } };
        } catch {
          return { error: i18n.t('fixes.loadFailed') };
        }
      },
      acceptDebate: async (proposal, insist) => {
        const fix = debateFix(proposal, Date.now().toString(36));
        setBusy(true);
        setError(null);
        setNotice(null);
        try {
          const saved = await correct([fix], insist);
          setTimeout(() => void run(() => refreshDebates(saved, false, [fix.target])), 0);
          return { saved: true };
        } catch (e) {
          const check = contradictions(e)?.[0];
          return check ? { check } : { error: saveError(e) };
        } finally {
          setBusy(false);
        }
      },
      derive: (log) =>
        void run(async () => {
          const current = narrationRef.current;
          if (!current) return null;
          if (!(await ensureAiConsent())) return failText('no_consent');
          const outcome = await runDerive(current, log, await fetchInput());
          if (!outcome.ok) return failText(outcome.reason);
          if (!outcome.plays.length) return i18n.t('fixes.breakUpNothing');
          await send('narration', 'POST', { action: 'derive', plays: outcome.plays });
          setNotice(i18n.t('fixes.brokenUp', { count: outcome.plays.length }));
          return null;
        }),
      roast: (length, log, seats, intensity) =>
        void run(async () => {
          const current = narrationRef.current;
          if (!current) return null;
          if (!(await ensureAiConsent())) return failText('no_consent');
          const outcome = await runRoast(current, log, length, language, seats, intensity);
          if (!outcome.ok) return outcome.reason === 'cut_off' ? i18n.t('recap.roastCutOff') : failText(outcome.reason);
          await send('roast', 'PUT', { length, content: outcome.roast, model: ROAST_MODEL });
          return null;
        }),
      checkRules: (one) =>
        void run(async () => {
          const current = narrationRef.current;
          const debates = (current?.debates ?? [])
            .filter((d) => (!d.ruling || d.ruling.verdict === 'unconfirmed') && (!one || d.id === one.id))
            .map((d) => (one && d.ruling ? { ...d, ruling: { ...d.ruling, told: one.told } } : d));
          if (!current || !debates.length) return null;
          if (!(await ensureAiConsent())) return failText('no_consent');
          return checkDebates(current, debates);
        }),
      deleteRoast: () => void run(async () => void (await send('roast', 'DELETE'))),
      report: (kind, key) =>
        void run(async () => {
          await send('narration', 'POST', { action: 'report', kind, key });
          Alert.alert(i18n.t('recording.reportSent'));
        }),
    }),
    [act, busy, checkDebates, checkFixes, correct, error, fetchInput, fetchRecording, language, notice, refreshDebates, run, send, store],
  );

  return useMemo(
    () => ({
      narration,
      causes: narration ? new Map(narration.annotations.map((a) => [a.event_id, a])) : NO_CAUSES,
      review,
      reload,
    }),
    [narration, review, reload],
  );
}

const failText = (reason: ReportFailure) => i18n.t(`fixes.fail.${reason}`);

const saveError = (e: unknown) => i18n.t((e as { status?: number }).status === 409 ? 'fixes.unavailable' : 'fixes.saveFailed');

/** The server kept nothing: one check per fix sent. Null = another kind of failure. */
function contradictions(e: unknown): FixCheck[] | null {
  const { code, details } = e as { code?: string; details?: { checks?: FixCheck[] } };
  return code === 'CONTRADICTED' ? (details?.checks ?? []) : null;
}

const byTarget = (fixes: SentFix[], checks: (FixCheck | null)[]): Record<string, FixCheck> =>
  Object.fromEntries(fixes.flatMap((f, i) => (checks[i] ? [[f.target, checks[i]] as const] : [])));

const DAMAGE_LABELS: Record<string, string> = {
  combat: 'combat',
  commander: 'commander damage',
  spell: 'spell',
  ability: 'ability',
  lifegain: 'life gain',
  other: 'other',
};

/** "Faisan · Temple Garden · other", in English: what Claude is told about a log entry. On screen: causeText. */
export function causeLabel(cause: NarrationAnnotation): string {
  return [cause.source_player, cause.source_card, DAMAGE_LABELS[cause.damage_type] ?? cause.damage_type]
    .filter(Boolean)
    .join(' · ');
}

/** The same cause, in the app's language. */
function causeText(cause: NarrationAnnotation, t: TFunction): string {
  const damage = DAMAGE_LABELS[cause.damage_type] ? t(`recap.damage.${cause.damage_type}`) : cause.damage_type;
  return [cause.source_player, cause.source_card, damage].filter(Boolean).join(' · ');
}

export function confirmHide(onConfirm: () => void, onReport?: () => void) {
  Alert.alert(
    i18n.t('recap.hideTitle'),
    i18n.t('recap.hideBody'),
    [
      { text: i18n.t('common.cancel'), style: 'cancel' },
      ...(onReport ? [{ text: i18n.t('recording.reportPart'), onPress: () => confirmReport(onReport) }] : []),
      { text: i18n.t('recap.hide'), style: 'destructive' as const, onPress: onConfirm },
    ],
  );
}

/** M2 (R-A4): what a report sends, said before it is sent. */
function confirmReport(onConfirm: () => void) {
  Alert.alert(i18n.t('recording.reportTitle'), i18n.t('recording.reportBody'), [
    { text: i18n.t('common.cancel'), style: 'cancel' },
    { text: i18n.t('recording.reportPart'), onPress: onConfirm },
  ]);
}

export function NarrationRecap({
  narration,
  review,
  log,
  seats = [],
  players = [],
  showRoast = true,
}: {
  narration: Narration | null;
  review: NarrationReview;
  /** Log entries that have a visible cause, in order — the roast's second input. */
  log: RoastLogLine[];
  /** Deck, result and turn times per seat — material for the roast. */
  seats?: RoastSeat[];
  /** Everyone seated, guests included: the choices when fixing who did something. */
  players?: string[];
  /** Off where the screen shows the roast itself. */
  showRoast?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [showSpeakers, setShowSpeakers] = useState(false);
  const [intensity, setIntensity] = useState<RoastIntensity>(DEFAULT_ROAST_INTENSITY);
  const [sheet, setSheet] = useState<FixTarget | null>(null);
  if (!narration) return null;

  const canFlag = narration.can_review && !review.busy;
  const flaggable = (kind: FlagKind, key: string) =>
    canFlag
      ? { onLongPress: () => confirmHide(() => review.flag(kind, key), () => review.report(kind, key)), delayLongPress: 450 }
      : {};
  const isDraft = narration.status === 'draft';
  const iHaveAVote = narration.can_review && narration.approvals.length > 0;

  return (
    <View style={styles.section}>
      <Text style={styles.title}>
        {t('recap.title')}{isDraft ? `  ·  ${t('recap.draft')}` : ''}
      </Text>
      {/* M2 (R-A5): label AI-written content as such. */}
      <Text style={styles.meta}>{t('recording.recapAiLabel')}</Text>
      <View style={styles.card}>
        <Pressable onPress={() => setSheet({ type: 'part', part: 'headline' })}>
          <Text style={styles.headline}>{narration.headline}</Text>
        </Pressable>
        {narration.edited ? (
          <Text style={styles.meta}>
            ✎ {narration.edited.by ? t('fixes.editedBy', { player: narration.edited.by }) : t('fixes.editedBySomeone')} ·{' '}
            {new Date(narration.edited.at).toLocaleDateString(i18n.language)}
          </Text>
        ) : null}
        {narration.paragraphs.map((p) => (
          <Pressable key={p.id} onPress={() => setSheet({ type: 'part', part: `paragraph:${p.id}` })} {...flaggable('paragraph', p.id)}>
            <Text style={styles.body}>{p.text}</Text>
          </Pressable>
        ))}

        {narration.moments.length > 0 && (
          <View style={styles.block}>
            <Text style={styles.blockTitle}>{t('recap.keyMoments')}</Text>
            {narration.moments.map((m) => (
              <Pressable key={m.id} onPress={() => setSheet({ type: 'part', part: `moment:${m.id}` })} {...flaggable('moment', m.id)}>
                <Text style={styles.body}>• {m.text}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <Text style={styles.meta}>{t('why.tapHint')}</Text>
        {canFixRecap(narration) && !review.busy && (
          <TouchableOpacity style={[styles.button, styles.buttonQuiet]} onPress={() => setSheet({ type: 'tell' })}>
            <Text style={[styles.buttonText, styles.buttonTextQuiet]}>{t('tell.open')}</Text>
          </TouchableOpacity>
        )}

        <RulesDebates
          narration={narration}
          review={review}
          onFix={canFixRecap(narration) && !review.busy ? (id) => setSheet({ type: 'debate', id }) : undefined}
          onHide={canFlag ? (id) => confirmHide(() => review.flag('debate', id), () => review.report('debate', id)) : undefined}
        />

        <Text style={styles.meta}>
          {t('recap.explained', { count: narration.annotations.length })}
          {narration.model ? `  ·  ${narration.model}` : ''}
        </Text>

        <TouchableOpacity onPress={() => confirmReport(() => review.report('recap', 'all'))} disabled={review.busy} hitSlop={8}>
          <Text style={styles.link}>{t('recording.reportRecap')}</Text>
        </TouchableOpacity>

        {narration.speakers.length > 0 && (
          <View style={styles.block}>
            <TouchableOpacity onPress={() => setShowSpeakers((v) => !v)} hitSlop={8}>
              <Text style={styles.link}>{t(showSpeakers ? 'recap.hideHeard' : 'recap.showHeard')}</Text>
            </TouchableOpacity>
            {showSpeakers &&
              narration.speakers.map((s) => (
                <Text key={s.label} style={styles.meta}>
                  {s.label} → {s.player ?? t('recap.unknownVoice')} ({Math.round(s.confidence * 100)}%) — {s.evidence}
                </Text>
              ))}
          </View>
        )}

        {/* ── Review: hide parts, approve the draft ── */}
        {(narration.can_review || narration.hidden_count > 0) && (
          <View style={[styles.block, styles.divided]}>
            <Text style={styles.blockTitle}>{t('recap.review')}</Text>
            {narration.can_review && (
              <Text style={styles.meta}>
                {t('recap.reviewHint')}
              </Text>
            )}
            {/* M2 (D1, D2): what goes when the review ends, and what stays. */}
            {isDraft && <Text style={styles.meta}>{t('recording.recapKeptNote')}</Text>}
            {narration.hidden_count > 0 && (
              <View style={styles.row}>
                <Text style={styles.meta}>
                  {t('recap.hidden', { count: narration.hidden_count })}
                </Text>
                {narration.my_flags.length > 0 && (
                  <TouchableOpacity onPress={review.unflagMine} disabled={review.busy} hitSlop={8}>
                    <Text style={styles.link}>{t('recap.bringBack', { n: narration.my_flags.length })}</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            {narration.approvals.length > 0 && (
              <Text style={styles.meta}>
                {narration.approvals.map((a) => `${a.approved ? '✓' : '…'} ${a.player}`).join('    ')}
              </Text>
            )}
            {isDraft && iHaveAVote && (
              <>
                <TouchableOpacity
                  style={[styles.button, narration.i_approved && styles.buttonQuiet]}
                  onPress={() => review.setApproved(!narration.i_approved)}
                  disabled={review.busy}
                >
                  <Text style={[styles.buttonText, narration.i_approved && styles.buttonTextQuiet]}>
                    {t(narration.i_approved ? 'recap.approved' : 'recap.approve')}
                  </Text>
                </TouchableOpacity>
                <Text style={styles.meta}>
                  {t('recap.draftNote')}
                </Text>
              </>
            )}
            {isDraft && narration.publish_from && (
              narration.can_publish ? (
                <TouchableOpacity
                  style={[styles.button, styles.buttonQuiet]}
                  onPress={() =>
                    Alert.alert(i18n.t('recording.publishTitle'), i18n.t('recording.publishBody'), [
                      { text: i18n.t('common.cancel'), style: 'cancel' },
                      { text: i18n.t('recording.publishNow'), onPress: review.publish },
                    ])
                  }
                  disabled={review.busy}
                >
                  <Text style={[styles.buttonText, styles.buttonTextQuiet]}>{i18n.t('recording.publishNow')}</Text>
                </TouchableOpacity>
              ) : (
                <Text style={styles.meta}>
                  {i18n.t('recording.publishFrom', { time: new Date(narration.publish_from).toLocaleString(i18n.language) })}
                </Text>
              )
            )}
          </View>
        )}

        {/* ── Roast ── (the match page shows it on its own, above the recap) */}
        {showRoast && (
        <View style={[styles.block, styles.divided]}>
          <Text style={styles.blockTitle}>{t('story.roast.title')}</Text>
          {narration.roast ? (
            <>
              {narration.roast.content.split(/\n\s*\n/).map((p, i) => (
                <Text key={i} style={styles.body}>{p.trim()}</Text>
              ))}
              <Text style={styles.meta}>
                {t(`story.roast.made.${narration.roast.length}`)}{narration.roast.model ? `  ·  ${narration.roast.model}` : ''}
              </Text>
            </>
          ) : (
            <Text style={styles.meta}>
              {t('story.roast.about')}
            </Text>
          )}
          {narration.roast && narration.corrected_at && narration.corrected_at > narration.roast.created_at ? (
            <Text style={styles.meta}>{t('fixes.roastStale')}</Text>
          ) : null}
          <View style={styles.row}>
            <Text style={styles.meta}>{t('fixes.intensity')}</Text>
            {ROAST_INTENSITIES.map((level) => (
              <TouchableOpacity
                key={level}
                style={[styles.chip, intensity === level && styles.chipOn]}
                onPress={() => setIntensity(level)}
                accessibilityState={{ selected: intensity === level }}
              >
                <Text style={[styles.chipText, intensity === level && styles.chipTextOn]}>
                  {t(`fixes.intensityLevels.${level}`)}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
          {review.busy ? (
            <ActivityIndicator style={styles.spinner} />
          ) : (
            <View style={styles.row}>
              <TouchableOpacity style={styles.button} onPress={() => review.roast('short', log, seats, intensity)}>
                <Text style={styles.buttonText}>{t(narration.roast ? 'story.roast.again.short' : 'story.roast.make.short')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.button} onPress={() => review.roast('long', log, seats, intensity)}>
                <Text style={styles.buttonText}>{t(narration.roast ? 'story.roast.again.long' : 'story.roast.make.long')}</Text>
              </TouchableOpacity>
              {narration.roast && (
                <TouchableOpacity onPress={review.deleteRoast} hitSlop={8}>
                  <Text style={styles.link}>{t('story.roast.delete')}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>
        )}
        {showRoast && review.error ? <Text style={styles.error}>{review.error}</Text> : null}
      </View>
      <FixSheet
        target={sheet}
        onTarget={setSheet}
        narration={narration}
        players={players}
        review={review}
        log={log}
        onRoast={() => review.roast('short', log, seats, intensity)}
      />
    </View>
  );
}

export function NarrationCause({
  cause,
  onFlag,
  onFix,
}: {
  cause: NarrationAnnotation | undefined;
  /** Given when the viewer may hide this cause (a player of the match). */
  onFlag?: () => void;
  /** Given when the viewer may fix who / which card caused it: a tap opens the fix sheet. */
  onFix?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  if (!cause) return null;

  return (
    <Pressable
      style={styles.cause}
      onPress={onFix}
      onLongPress={onFlag ? () => confirmHide(onFlag) : undefined}
      delayLongPress={450}
    >
      <Text style={styles.causeText}>
        ↳ {causeText(cause, t)}
        <Text style={styles.causeConfidence}>{`  ${Math.round(cause.confidence * 100)}%`}</Text>
      </Text>
      {cause.evidence_quote ? <Text style={styles.causeQuote}>“{cause.evidence_quote}”</Text> : null}
    </Pressable>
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
    gap: spacing[3],
    backgroundColor: t.colors.background.surface,
    borderRadius: t.radius.lg,
    padding: spacing[4],
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  headline: {
    color: t.colors.text.primary,
    fontSize: t.typography.size['heading-lg'],
    fontWeight: t.typography.weight.semibold,
  },
  body: { color: t.colors.text.primary, fontSize: t.typography.size['body-md'], lineHeight: 22 },
  strong: { fontWeight: t.typography.weight.semibold },
  block: { gap: spacing[1] },
  blockTitle: {
    color: t.colors.text.muted,
    fontSize: t.typography.size.caption,
    fontWeight: t.typography.weight.semibold,
    textTransform: 'uppercase' as const,
    letterSpacing: 0.5,
  },
  meta: { color: t.colors.text.muted, fontSize: t.typography.size.caption },
  link: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: t.colors.border.default,
    paddingTop: spacing[3],
    gap: spacing[2],
  },
  row: { flexDirection: 'row' as const, flexWrap: 'wrap' as const, alignItems: 'center' as const, gap: spacing[3] },
  button: {
    alignSelf: 'flex-start' as const,
    backgroundColor: t.colors.accent.primary,
    borderRadius: t.radius.sm,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  buttonQuiet: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: t.colors.border.default,
  },
  buttonText: {
    color: t.colors.background.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  buttonTextQuiet: { color: t.colors.text.primary },
  spinner: { alignSelf: 'flex-start' as const, paddingVertical: spacing[2] },
  error: { color: t.colors.lifeTotal.critical, fontSize: t.typography.size.caption },
  cause: { paddingLeft: spacing[4], paddingBottom: spacing[2], gap: 2 },
  causeText: {
    color: t.colors.accent.primary,
    fontSize: t.typography.size['body-sm'],
    fontWeight: t.typography.weight.semibold,
  },
  causeConfidence: { color: t.colors.text.muted, fontWeight: t.typography.weight.regular },
  causeQuote: { color: t.colors.text.muted, fontSize: t.typography.size.caption, fontStyle: 'italic' as const },
  chip: {
    borderRadius: t.radius.sm,
    borderWidth: 1,
    borderColor: t.colors.border.default,
    paddingHorizontal: spacing[2],
    paddingVertical: spacing[1],
  },
  chipOn: { backgroundColor: t.colors.accent.primary, borderColor: t.colors.accent.primary },
  chipText: { color: t.colors.text.primary, fontSize: t.typography.size.caption },
  chipTextOn: { color: t.colors.background.primary, fontWeight: t.typography.weight.semibold },
});
