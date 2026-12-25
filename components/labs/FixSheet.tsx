/**
 * LABS (M2) — the one sheet behind every tap on a recap (docs/ROAST_ACCURACY_DEC24.md §3, §9).
 *
 *  - a line: why it says this (quote, voice, decks, the stack it belongs to), and the fix below it;
 *  - a paragraph or key moment: the lines and log causes behind it; tap one to fix it;
 *  - a stack: every line of it with its players, fixed together;
 *  - "Tell it what really happened": write it, check what was understood, save;
 *  - a rules debate: say what it really was, or that it never happened; or one the recap missed;
 *  - a new line, a log cause: the form alone. What is typed there is held against the recording too.
 *
 * One Modal whose content changes (`onTarget`): iOS does not open a second sheet over a closing one.
 * Someone who may not fix sees the "why" only.
 */
import { type ReactNode, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';

import { useTranslation } from 'react-i18next';

import { useThemedStyles } from '@/hooks/useThemedStyles';
import { type DebateProposal, MAX_DEBATE_CHARS } from '@/services/labs/debateFix';
import { MAX_TELL_CHARS, type TellLine, type TellProposal, isEmptyProposal, proposalFixes } from '@/services/labs/recapFixes';
import type { RoastLogLine } from '@/services/labs/roastPrompt';
import type { Narration, NarrationAnnotation } from '@/services/narration';
import type { FixCheck, SentFix } from '@/services/recording/grounding';
import {
  type Play,
  type PlayAction,
  type PlayPatch,
  type ShownPlay,
  playLine,
  actorFix,
  sameVoiceLines,
} from '@/services/recording/plays';
import { type Reason, type StackLine, behindPart, stackOf, whyLine } from '@/services/recording/why';
import { spacing } from '@/styles/tokens';
import type { AppTheme } from '@/styles/themes/types';

import { FixCheckNote } from './FixCheckNote';
import type { NarrationReview } from './MatchNarration';

type NewCorrection = SentFix;

/** Actions offered when adding a line: the common ones, the rest stay "used". */
const ADD_ACTIONS: PlayAction[] = ['cast', 'counter', 'token', 'attack', 'destroy', 'other'];
const RESULT_ACTIONS: ReadonlySet<PlayAction> = new Set(['token', 'steal', 'copy', 'return']);

export type FixTarget =
  | { type: 'play'; play: ShownPlay }
  | { type: 'add' }
  | { type: 'cause'; eventId: string; description: string; cause: NarrationAnnotation | undefined }
  /** `part` = "headline" | "paragraph:0" | "moment:2". */
  | { type: 'part'; part: string }
  | { type: 'stack'; id: string }
  /** `typed` = what a form was filled in with: read against the recording like any other words. */
  | { type: 'tell'; typed?: { words: string; fixes: NewCorrection[] } }
  /** `id` null = a debate the recap missed. */
  | { type: 'debate'; id: string | null };

/** What this person may do here. */
export const canFixRecap = (n: Narration | null) => !!n?.can_review && !!n.corrections_available;

type TFn = (key: string, opts?: Record<string, unknown>) => string;

/** "countered with Swan Song → Heroic Intervention · → Gabo gets it". */
export function describe(p: Play, t: TFn): string {
  const bits = [t(`fixes.actions.${p.action}`), p.card ?? ''].filter(Boolean).join(' ');
  const target = p.target_card ?? (p.target_players.length ? p.target_players.join(', ') : null);
  const out = [bits];
  if (target) out.push(t('fixes.aimedAt', { target }));
  if (p.result_owner && p.result_owner !== p.actor) out.push(t('fixes.resultTo', { player: p.result_owner }));
  return out.join(' ');
}

export function FixSheet({
  target,
  onTarget,
  narration,
  players,
  review,
  log,
  onRoast,
}: {
  target: FixTarget | null;
  /** Another view in the same sheet, or null to close it. */
  onTarget: (t: FixTarget | null) => void;
  narration: Narration | null;
  /** Everyone seated, guests included. */
  players: string[];
  review: NarrationReview;
  log: RoastLogLine[];
  /** Offered once the recap says what the player told it. */
  onRoast?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const close = () => onTarget(null);
  return (
    <Modal visible={!!target && !!narration} transparent animationType="slide" onRequestClose={close}>
      {target && narration ? (
        <KeyboardAvoidingView style={styles.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <View style={styles.sheet}>
            <ScrollView key={keyOf(target)} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetBody}>
              <SheetBody
                target={target}
                onTarget={onTarget}
                narration={narration}
                players={players}
                review={review}
                log={log}
                onRoast={onRoast}
                close={close}
              />
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      ) : null}
    </Modal>
  );
}

const keyOf = (t: FixTarget) =>
  t.type === 'play' ? `p:${t.play.id}` : t.type === 'cause' ? `c:${t.eventId}` : t.type === 'part' ? t.part : t.type === 'stack' ? `s:${t.id}` : t.type === 'debate' ? `d:${t.id}` : t.type === 'tell' && t.typed ? 'typed' : t.type;

type BodyProps = {
  narration: Narration;
  players: string[];
  review: NarrationReview;
  log: RoastLogLine[];
  onTarget: (t: FixTarget | null) => void;
  onRoast?: () => void;
  close: () => void;
};

function SheetBody({ target, ...props }: BodyProps & { target: FixTarget }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const { narration, players, review, close } = props;
  const plays = narration.plays ?? [];
  const canFix = canFixRecap(narration) && !review.busy;
  const form = (x: Extract<FixTarget, { type: 'play' | 'add' | 'cause' }>) =>
    canFix ? <FixForm target={x} players={players} plays={plays} review={review} onTarget={props.onTarget} onClose={close} /> : <CloseLink onPress={close} />;

  switch (target.type) {
    case 'tell':
      return canFixRecap(narration) ? <TellForm {...props} typed={target.typed} /> : <CloseLink onPress={close} />;
    case 'debate':
      return canFixRecap(narration) ? <DebateForm {...props} id={target.id} /> : <CloseLink onPress={close} />;
    case 'stack':
      return <StackForm {...props} id={target.id} />;
    case 'part':
      return <PartWhy {...props} part={target.part} />;
    case 'add':
      return form(target);
    case 'cause':
      return (
        <>
          <Text style={styles.sheetLine}>{target.description}</Text>
          {target.cause && (
            <Why
              reasons={[
                ...(target.cause.evidence_quote ? [{ key: 'heard', params: { quote: target.cause.evidence_quote } }] : [{ key: narration.transcript_gone ? 'gone' : 'noQuote' }]),
                { key: target.cause.confidence >= 0.8 ? 'sure' : 'fairlySure', params: { percent: Math.round(target.cause.confidence * 100) } },
              ]}
            />
          )}
          {form(target)}
        </>
      );
    case 'play': {
      const stack = stackOf(plays, target.play.id);
      return (
        <>
          <Text style={styles.sheetLine}>
            <Text style={styles.strong}>{target.play.actor ?? t('fixes.someone')}</Text> {describe(target.play, t)}
          </Text>
          <Why reasons={whyLine(target.play, narration)} was={target.play.was} />
          {target.play.can_undo && target.play.fixed_by !== narration.me && !review.busy && (
            <TouchableOpacity
              onPress={() => {
                review.undoCorrection(target.play.id);
                close();
              }}
              hitSlop={8}
            >
              <Text style={styles.link}>{t('fixes.undoOf', { player: target.play.fixed_by || t('fixes.someone') })}</Text>
            </TouchableOpacity>
          )}
          {stack.length > 1 && (
            <View style={styles.block}>
              <Text style={styles.label}>{t('why.stack')}</Text>
              <StackLines stack={stack} current={target.play.id} />
              {canFix && (
                <TouchableOpacity onPress={() => props.onTarget({ type: 'stack', id: target.play.id })} hitSlop={8}>
                  <Text style={styles.link}>{t('fixes.fixStack', { count: stack.length })}</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
          {form(target)}
        </>
      );
    }
  }
}

function CloseLink({ onPress }: { onPress: () => void }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  return (
    <TouchableOpacity onPress={onPress} hitSlop={8} style={styles.closeLink}>
      <Text style={styles.link}>{t('fixes.close')}</Text>
    </TouchableOpacity>
  );
}

// ─── Why does it say this? ───────────────────────────────────────────────────

function Why({ reasons, was }: { reasons: Reason[]; was?: ShownPlay['was'] }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      <Text style={styles.label}>{t('why.title')}</Text>
      {reasons.map((r) => (
        <Text key={r.key} style={styles.reason}>
          • {t(`why.${r.key}`, r.params)}
        </Text>
      ))}
      {was ? (
        <Text style={styles.reason}>
          • {t('why.was', { line: `${was.actor ?? t('fixes.someone')} ${describe({ ...was, target_card: null, target_players: [] } as unknown as Play, t)}` })}
        </Text>
      ) : null}
    </View>
  );
}

/** The chain, each answer under what it answers. */
export function StackLines({ stack, current, onPress }: { stack: StackLine[]; current?: string; onPress?: (p: ShownPlay) => void }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  return (
    <>
      {stack.map(({ play, depth }) => (
        <Pressable key={play.id} onPress={onPress ? () => onPress(play) : undefined} style={{ paddingLeft: Math.min(depth, 4) * spacing[4] }}>
          <Text style={[styles.reason, play.id === current && styles.strong]}>
            {depth > 0 ? '↳ ' : ''}
            <Text style={styles.strong}>{play.actor ?? t('fixes.someone')}</Text> {describe(play, t)}
          </Text>
        </Pressable>
      ))}
    </>
  );
}

function PartWhy({ part, narration, review, log, onTarget, close }: BodyProps & { part: string }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [kind, id] = part.split(':');
  const found =
    kind === 'headline'
      ? { text: narration.headline, original: narration.headline_original, edited_by: undefined }
      : (kind === 'paragraph' ? narration.paragraphs : narration.moments).find((p) => p.id === id);
  if (!found) return <CloseLink onPress={close} />;
  const { groups, causes } = behindPart(part, found.text, narration);
  const canFix = canFixRecap(narration) && !review.busy;
  const noLines = !narration.plays?.length;
  return (
    <>
      <Text style={styles.sheetLine}>{found.text}</Text>
      <Text style={styles.label}>{t('why.title')}</Text>
      {found.original !== undefined && (
        <Text style={styles.reason}>
          • {found.edited_by ? t('why.partEditedBy', { player: found.edited_by }) : t('why.partEdited')} {t('why.partWas', { text: found.original })}
        </Text>
      )}
      {groups.length > 0 && (
        <>
          <Text style={styles.reason}>{t(canFix ? 'why.linesTap' : 'why.lines')}</Text>
          {groups.map((g) => (
            <View key={g[0].play.id} style={styles.group}>
              <StackLines stack={g} onPress={(play) => onTarget({ type: 'play', play })} />
            </View>
          ))}
        </>
      )}
      {causes.map((c) => (
        <Text key={c.event_id} style={styles.reason}>
          • {t('why.cause', { cause: [c.source_player, c.source_card].filter(Boolean).join(' · ') })}
          {c.evidence_quote ? ` ${t('why.heard', { quote: c.evidence_quote })}` : ''}
        </Text>
      ))}
      {!groups.length && !causes.length && <Text style={styles.reason}>• {t(noLines ? 'why.noLines' : 'why.nothing')}</Text>}
      {narration.transcript_gone && <Text style={styles.reason}>• {t('why.gone')}</Text>}
      {canFix && (
        <View style={[styles.row, styles.actions]}>
          <TouchableOpacity style={styles.button} onPress={() => onTarget({ type: 'tell' })}>
            <Text style={styles.buttonText}>{t('tell.open')}</Text>
          </TouchableOpacity>
          {noLines && (
            <TouchableOpacity
              onPress={() => {
                review.derive(log);
                close();
              }}
              hitSlop={8}
            >
              <Text style={styles.link}>{t('fixes.breakUp')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      <CloseLink onPress={close} />
    </>
  );
}

// ─── One stack, fixed together ───────────────────────────────────────────────

function StackForm({ id, narration, players, review, onTarget, close }: BodyProps & { id: string }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  // Held from when it opened: a save elsewhere must not move the rows under the finger.
  const [stack] = useState(() => stackOf(narration.plays ?? [], id));
  const [actors, setActors] = useState<Record<string, string | null>>({});
  const [owners, setOwners] = useState<Record<string, string | null>>({});
  const actorOf = (p: ShownPlay) => (p.id in actors ? actors[p.id] : p.actor);
  const ownerOf = (p: ShownPlay) => (p.id in owners ? owners[p.id] : p.result_owner);

  const save = () => {
    const fixes = stackFixes(stack.map((l) => l.play), actors, owners);
    if (fixes.length) review.correct(fixes);
    close();
  };

  return (
    <>
      <Text style={styles.sheetLine}>{t('fixes.stackTitle')}</Text>
      {stack.map(({ play, depth }) => (
        <View key={play.id} style={[styles.group, { marginLeft: Math.min(depth, 3) * spacing[3] }]}>
          <Text style={styles.reason}>
            {depth > 0 ? '↳ ' : ''}
            <Text style={styles.strong}>{actorOf(play) ?? t('fixes.someone')}</Text> {describe({ ...play, actor: actorOf(play), result_owner: ownerOf(play) }, t)}
          </Text>
          <View style={styles.row}>
            {players.map((p) => (
              <Chip key={p} label={p} on={actorOf(play) === p} onPress={() => setActors((a) => ({ ...a, [play.id]: p }))} />
            ))}
          </View>
          {RESULT_ACTIONS.has(play.action) && (
            <>
              <Text style={styles.label}>{t('fixes.whoGotIt')}</Text>
              <View style={styles.row}>
                {players.map((p) => (
                  <Chip key={p} label={p} on={ownerOf(play) === p} onPress={() => setOwners((o) => ({ ...o, [play.id]: p }))} />
                ))}
              </View>
            </>
          )}
        </View>
      ))}
      <View style={[styles.row, styles.actions]}>
        <TouchableOpacity style={styles.button} onPress={save}>
          <Text style={styles.buttonText}>{t('fixes.save')}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={close} hitSlop={8}>
          <Text style={styles.link}>{t('fixes.cancel')}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onTarget({ type: 'tell' })} hitSlop={8}>
          <Text style={styles.link}>{t('tell.instead')}</Text>
        </TouchableOpacity>
      </View>
    </>
  );
}

/**
 * The fixes of a stack: only what changed. No voice is learned from here: several people talk over
 * each other in a stack, so its lines are the worst ones to tell voices apart by.
 */
export function stackFixes(plays: ShownPlay[], actors: Record<string, string | null>, owners: Record<string, string | null>): NewCorrection[] {
  return plays.flatMap((p) => {
    const patch: PlayPatch = {};
    if (p.id in actors && actors[p.id] !== p.actor) patch.actor = actors[p.id];
    if (p.id in owners && owners[p.id] !== p.result_owner) patch.result_owner = owners[p.id];
    return Object.keys(patch).length ? [{ kind: 'play' as const, target: p.id, patch }] : [];
  });
}

// ─── Tell it what really happened ────────────────────────────────────────────

function TellForm({ narration, players, review, log, onRoast, onTarget, close, typed }: BodyProps & { typed?: { words: string; fixes: NewCorrection[] } }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  const [words, setWords] = useState('');
  const [proposal, setProposal] = useState<TellProposal | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [step, setStep] = useState<'write' | 'reading' | 'check' | 'saving' | 'done'>(typed ? 'reading' : 'write');
  const [message, setMessage] = useState<string | null>(null);
  /** What a form was filled in with could not be read (no key, no connection): it may be saved as it is. */
  const [asTyped, setAsTyped] = useState(false);

  const read = async (words: string) => {
    setMessage(null);
    setStep('reading');
    const res = await review.understand(words, log);
    if ('error' in res) {
      setMessage(res.error);
      setAsTyped(!!typed);
      setStep('write');
    } else if (isEmptyProposal(res.proposal)) {
      setMessage(t('tell.notUnderstood'));
      setStep('write');
    } else {
      setProposal(res.proposal);
      setStep('check');
    }
  };
  const started = useRef(false);
  useEffect(() => {
    if (!typed || started.current) return;
    started.current = true;
    void read(typed.words);
  });
  const against = Object.values(proposal?.checks ?? {}).some((c) => c.status === 'contradicted');
  const accept = async () => {
    if (!proposal) return;
    setMessage(null);
    setStep('saving');
    const res = await (against ? review.acceptTell(proposal, log, true) : review.acceptTell(proposal, log));
    if ('error' in res) {
      setMessage(res.error);
      setStep('check');
    } else if ('checks' in res) {
      setProposal({ ...proposal, checks: { ...proposal.checks, ...res.checks } });
      setStep('check');
    } else {
      setMessage(
        res.rewritten === null ? t('tell.savedNoRewrite', { reason: res.reason ?? '' }) : res.rewritten === 0 ? t('tell.savedAgrees') : t('tell.saved', { count: res.rewritten }),
      );
      setStep('done');
    }
  };
  /** A line changed by hand is no longer what was looked up: it is checked again when it is saved. */
  const without = (checks: Record<string, FixCheck>, id: string) => Object.fromEntries(Object.entries(checks).filter(([k]) => k !== id));
  const change = (id: string, patch: Partial<TellLine>) =>
    setProposal((p) => p && { ...p, checks: without(p.checks, id), lines: p.lines.map((l) => (l.id === id ? { ...l, ...patch, ...('actor' in patch ? { deck_says: undefined } : {}) } : l)) });
  const drop = (id: string) => setProposal((p) => p && { ...p, checks: without(p.checks, id), lines: p.lines.filter((l) => l.id !== id) });

  if (step === 'done') {
    return (
      <>
        <Text style={styles.sheetLine}>{message}</Text>
        <View style={[styles.row, styles.actions]}>
          {onRoast && (
            <TouchableOpacity
              style={styles.button}
              onPress={() => {
                onRoast();
                close();
              }}
            >
              <Text style={styles.buttonText}>{t('tell.newRoast')}</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={close} hitSlop={8}>
            <Text style={styles.link}>{t('fixes.close')}</Text>
          </TouchableOpacity>
        </View>
      </>
    );
  }

  const busy = step === 'reading' || step === 'saving';
  if (typed && (step === 'write' || step === 'reading')) {
    return (
      <>
        {message ? <Text style={styles.warn}>{message}</Text> : null}
        {asTyped && <Text style={styles.reason}>{t('ground.asTypedHint')}</Text>}
        <Buttons
          busy={busy}
          busyText={t('ground.looking')}
          main={asTyped ? t('ground.asTyped') : t('tell.instead')}
          onMain={() => {
            if (!asTyped) return onTarget({ type: 'tell' });
            review.correct(typed.fixes);
            close();
          }}
          disabled={false}
          close={close}
        />
      </>
    );
  }
  if (step === 'write' || step === 'reading') {
    return (
      <>
        <Text style={styles.sheetLine}>{t('tell.title')}</Text>
        <Text style={styles.reason}>{t('tell.hint')}</Text>
        <TextInput
          style={[styles.input, styles.words]}
          value={words}
          onChangeText={setWords}
          placeholder={t('tell.placeholder')}
          placeholderTextColor={styles.meta.color}
          accessibilityLabel={t('tell.title')}
          multiline
          maxLength={MAX_TELL_CHARS}
          editable={!busy}
        />
        {message ? <Text style={styles.warn}>{message}</Text> : null}
        <Buttons busy={busy} busyText={t('tell.reading')} main={t('tell.send')} onMain={() => void read(words)} disabled={words.trim().length < 8} close={close} />
      </>
    );
  }

  const stack = proposalStack(proposal!);
  const { checks } = proposal!;
  return (
    <>
      <Text style={styles.sheetLine}>{t(Object.values(checks).some((c) => c.quote) ? 'ground.understoodWhere' : 'tell.understood')}</Text>
      <Text style={styles.meta}>{t('tell.tapToChange')}</Text>
      {stack.map(({ play, depth }) => (
        <View key={play.id} style={[styles.group, { marginLeft: Math.min(depth, 3) * spacing[3] }]}>
          <Pressable onPress={() => setOpen((o) => (o === play.id ? null : play.id))} disabled={busy} accessibilityRole="button">
            <Text style={styles.lineText}>
              {depth > 0 ? '↳ ' : ''}
              <Text style={styles.strong}>{play.actor ?? t('fixes.someone')}</Text> {describe(play, t)}
            </Text>
            {!play.actor && <Text style={styles.ask}>{t('fixes.whoDidThis')}</Text>}
            <FixCheckNote check={checks[play.id]} />
            {play.deck_says?.length && !checks[play.id]?.reason ? (
              <Text style={styles.ask}>{t('tell.deckSays', { players: play.deck_says.join(', '), card: play.card ?? '' })}</Text>
            ) : null}
          </Pressable>
          {open === play.id && (
            <LineEditor play={play} players={players} onChange={(patch) => change(play.id, patch)} onDrop={() => drop(play.id)} />
          )}
        </View>
      ))}
      {proposal!.remove.map((id) => {
        const p = narration.plays?.find((x) => x.id === id);
        return p ? (
          <View key={id}>
            <Text style={styles.reason}>{t('tell.willRemove', { line: `${p.actor ?? t('fixes.someone')} ${describe(p, t)}` })}</Text>
            <FixCheckNote check={checks[id]} />
          </View>
        ) : null;
      })}
      {proposal!.causes.map((c) => (
        <View key={c.event_id}>
          <Text style={styles.reason}>
            {t('tell.willCause', {
              entry: log.find((l) => l.event_id === c.event_id)?.description ?? '',
              cause: [c.source_player, c.source_card].filter(Boolean).join(' · '),
            })}
          </Text>
          <FixCheckNote check={checks[c.event_id]} />
        </View>
      ))}
      <Text style={styles.meta}>{t(narration.status === 'published' ? 'tell.acceptPublished' : 'tell.acceptDraft')}</Text>
      {against && <Text style={styles.warn}>{t('ground.insistNote')}</Text>}
      {message ? <Text style={styles.warn}>{message}</Text> : null}
      <Buttons
        busy={busy}
        busyText={t('tell.saving')}
        main={t(against ? 'ground.insist' : 'tell.accept')}
        onMain={() => void accept()}
        disabled={!proposalFixes(proposal!, narration.plays ?? []).length}
        second={typed ? undefined : { label: t('tell.back'), onPress: () => setStep('write') }}
        close={close}
      />
    </>
  );
}

// ─── This isn't what we argued ───────────────────────────────────────────────

function DebateForm({ id, narration, review, close }: BodyProps & { id: string | null }) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  // Held from when it opened: the saved version must not replace what the player is correcting.
  const [old] = useState(() => narration.debates.find((d) => d.id === id));
  const [words, setWords] = useState('');
  const [proposal, setProposal] = useState<DebateProposal | null>(null);
  const [step, setStep] = useState<'write' | 'reading' | 'check' | 'saving'>('write');
  const [message, setMessage] = useState<string | null>(null);
  const busy = step === 'reading' || step === 'saving';

  const read = async () => {
    setMessage(null);
    setStep('reading');
    const res = await review.understandDebate(id, words);
    if ('error' in res || res.proposal === 'nothing') {
      setMessage('error' in res ? res.error : t('debateFix.notUnderstood'));
      setStep('write');
    } else {
      setProposal(res.proposal);
      setStep('check');
    }
  };
  const against = proposal?.check?.status === 'contradicted';
  const accept = async () => {
    if (!proposal) return;
    setMessage(null);
    setStep('saving');
    const res = await review.acceptDebate(proposal, against);
    if ('saved' in res) return close();
    if ('error' in res) setMessage(res.error);
    else setProposal({ ...proposal, check: res.check });
    setStep('check');
  };

  if ((step === 'check' || step === 'saving') && proposal) {
    return (
      <>
        <Text style={styles.sheetLine}>{t(proposal.check?.quote ? 'ground.understoodWhere' : 'tell.understood')}</Text>
        <Text style={[styles.lineText, styles.strong]}>{proposal.question}</Text>
        {proposal.argued ? (
          <Text style={styles.lineText}>
            <Text style={styles.label}>{t('rulesCheck.argued')} </Text>
            {proposal.argued}
          </Text>
        ) : null}
        <Text style={styles.lineText}>
          <Text style={styles.label}>{t('rulesCheck.agreed')} </Text>
          {proposal.outcome}
        </Text>
        <FixCheckNote check={proposal.check} />
        <Text style={styles.meta}>{t('debateFix.then')}</Text>
        {against && <Text style={styles.warn}>{t('ground.insistNote')}</Text>}
        {message ? <Text style={styles.warn}>{message}</Text> : null}
        <Buttons
          busy={busy}
          busyText={t('debateFix.saving')}
          main={t(against ? 'ground.insist' : 'debateFix.accept')}
          onMain={() => void accept()}
          disabled={proposal.check?.status === 'refused'}
          second={{ label: t('tell.back'), onPress: () => setStep('write') }}
          close={close}
        />
      </>
    );
  }
  const title = t(old ? 'debateFix.title' : 'debateFix.addTitle');
  return (
    <>
      <Text style={styles.sheetLine}>{title}</Text>
      {old && <Text style={styles.reason}>{t('debateFix.was', { question: old.question, outcome: old.outcome })}</Text>}
      <Text style={styles.reason}>{t('debateFix.hint')}</Text>
      <TextInput
        style={[styles.input, styles.words]}
        value={words}
        onChangeText={setWords}
        placeholder={t('debateFix.placeholder')}
        placeholderTextColor={styles.meta.color}
        accessibilityLabel={title}
        multiline
        maxLength={MAX_DEBATE_CHARS}
        editable={!busy}
      />
      {message ? <Text style={styles.warn}>{message}</Text> : null}
      <Buttons busy={busy} busyText={t('ground.looking')} main={t('tell.send')} onMain={() => void read()} disabled={words.trim().length < 8} close={close} />
      {old && !busy && (
        <TouchableOpacity
          onPress={() => {
            review.correct([{ kind: 'debate_delete', target: old.id, patch: {} }]);
            close();
          }}
          hitSlop={8}
        >
          <Text style={styles.danger}>{t('debateFix.never')}</Text>
        </TouchableOpacity>
      )}
    </>
  );
}

/** The understood lines, drawn as stacks (a line may answer one that is already in the recap). */
function proposalStack(p: TellProposal): StackLine<TellLine>[] {
  const seen = new Map<string, number>();
  return p.lines.map((play) => {
    const depth = play.responds_to && seen.has(play.responds_to) ? seen.get(play.responds_to)! + 1 : 0;
    seen.set(play.id, depth);
    return { play, depth };
  });
}

function LineEditor({
  play,
  players,
  onChange,
  onDrop,
}: {
  play: TellLine;
  players: string[];
  onChange: (patch: Partial<TellLine>) => void;
  onDrop: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  return (
    <View style={styles.block}>
      <View style={styles.row}>
        {players.map((p) => (
          <Chip key={p} label={p} on={play.actor === p} onPress={() => onChange({ actor: p })} />
        ))}
      </View>
      {RESULT_ACTIONS.has(play.action) && (
        <>
          <Text style={styles.label}>{t('fixes.whoGotIt')}</Text>
          <View style={styles.row}>
            {players.map((p) => (
              <Chip key={p} label={p} on={play.result_owner === p} onPress={() => onChange({ result_owner: p })} />
            ))}
          </View>
        </>
      )}
      <TextInput
        style={styles.input}
        value={play.card ?? ''}
        onChangeText={(card) => onChange({ card: card || null, deck_says: undefined })}
        placeholder={t('fixes.cardPlaceholder')}
        placeholderTextColor={styles.meta.color}
        autoCorrect={false}
        maxLength={200}
      />
      <TouchableOpacity onPress={onDrop} hitSlop={8}>
        <Text style={styles.danger}>{t('fixes.deleteLine')}</Text>
      </TouchableOpacity>
    </View>
  );
}

function Buttons(p: {
  busy: boolean;
  busyText: string;
  main: string;
  onMain: () => void;
  disabled: boolean;
  second?: { label: string; onPress: () => void };
  close: () => void;
}): ReactNode {
  const styles = useThemedStyles(createStyles);
  const { t } = useTranslation();
  if (p.busy) {
    return (
      <View style={[styles.row, styles.actions]}>
        <ActivityIndicator />
        <Text style={styles.meta}>{p.busyText}</Text>
      </View>
    );
  }
  return (
    <View style={[styles.row, styles.actions]}>
      <TouchableOpacity style={[styles.button, p.disabled && styles.off]} onPress={p.onMain} disabled={p.disabled}>
        <Text style={styles.buttonText}>{p.main}</Text>
      </TouchableOpacity>
      {p.second && (
        <TouchableOpacity onPress={p.second.onPress} hitSlop={8}>
          <Text style={styles.link}>{p.second.label}</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity onPress={p.close} hitSlop={8}>
        <Text style={styles.link}>{t('fixes.cancel')}</Text>
      </TouchableOpacity>
    </View>
  );
}

// ─── The form for one line, a new line or a log cause ────────────────────────

function FixForm({
  target,
  players,
  plays,
  review,
  onTarget,
  onClose,
}: {
  target: Extract<FixTarget, { type: 'play' | 'add' | 'cause' }>;
  players: string[];
  plays: ShownPlay[];
  review: NarrationReview;
  onTarget: (t: FixTarget | null) => void;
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
    // A card typed in, or a whole new line, is held against the recording first, like any other words.
    const wrote = target.type !== 'cause' && cleanCard && cleanCard !== startCard;
    if (out.length && (target.type === 'add' || wrote)) {
      const patch = out[0].patch;
      const line = playLine({ ...(play ?? { id: '', at: null, target_card: null, target_players: [], result_owner: null, action }), ...patch } as Play);
      const words = play ? `The line [${play.id}] is wrong. It should say: ${line}. I know nothing else about it.` : `This play is missing: ${line}.`;
      return onTarget({ type: 'tell', typed: { words, fixes: out } });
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
    <>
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
    </>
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
    maxHeight: '88%' as const,
  },
  sheetBody: { padding: spacing[4], paddingBottom: spacing[8], gap: spacing[2] },
  reason: { color: t.colors.text.secondary, fontSize: t.typography.size['body-sm'], lineHeight: 20 },
  group: { gap: spacing[1], paddingVertical: spacing[1] },
  words: { minHeight: 130, textAlignVertical: 'top' as const },
  off: { opacity: 0.4 },
  closeLink: { marginTop: spacing[2], alignSelf: 'flex-start' as const },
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
