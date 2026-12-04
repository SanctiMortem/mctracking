/**
 * useRulesEngine — the rules engine on a board game (Labs "Rules engine").
 *
 * Wraps a `BoardGame` (solo on this phone, or a table game whose server runs the engine): moves made by hand still go through, but the engine
 * settles what follows (state-based actions, triggers); casting, activating, passing and
 * answering questions become engine steps. Every step is ordinary table events applied with the
 * game's own `dispatch`, so undo and the log work as before. Without a catalog (engine off or
 * still loading) the game passes through untouched.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import type { BoardGame } from '@/components/table/GoldfishTable';
import type { TableEvent } from '@/game';
import type { TableCatalog } from '@/rules/engine/catalog';
import type { CardBehaviour } from '@/rules/behaviour/types';
import { rulesStep, snapshotOf, type RulesAction, type RulesSnapshot } from '@/rules/engine/live';
import { timingProblem, type TimedAction } from '@/rules/engine/timing';
import { groupOf } from '@/components/table/tokenGroups';

export interface CardAction {
  label: string;
  hint?: string;
  onPress: () => void;
  /** Not allowed now: why, in one line (the timing rules); the row shows greyed out. */
  disabled?: string;
}

export interface RulesControls {
  snap: RulesSnapshot;
  catalog: TableCatalog;
  /** The last thing the engine refused, in words (cleared by the next step). */
  error: string | null;
  clearError: () => void;
  act: (action: RulesAction) => boolean;
  /** What the engine can do with this card from where it is (Cast, Activate …). */
  cardActions: (iid: string) => CardAction[];
  /** "Put a trigger on the stack": the card whose abilities are being picked, or null. */
  abilityPicker: string | null;
  pickAbility: (iid: string | null) => void;
  /** A card's triggered and activated abilities, as its text says them, for the picker. */
  abilitiesOf: (iid: string) => { label: string; index: number; face: number; kind: 'triggered' | 'activated' }[];
  /** Long-press on a card with {T} abilities: "Just tap" or one of them. The card, or null. */
  tapPicker: string | null;
  pickTap: (iid: string | null) => void;
  /** The card's untapped-able abilities with {T} in their cost (mana ones too), with their words. */
  tapAbilities: (iid: string) => { label: string; index: number; face: number; mana: boolean; disabled?: string }[];
  /** "How many?" for a group of identical tokens (sacrifice some, activate ×N), or null. */
  countAsk: CountAsk | null;
  askCount: (ask: CountAsk | null) => void;
  /** Do it to `n` of the group the card stands for. */
  doCount: (ask: CountAsk, n: number) => void;
  /** What the last engine step left to you ("do it by hand"), until dismissed. */
  recent: string[];
  dismissRecent: () => void;
  /** The question sheet was closed without answering; the bar reopens it. */
  promptHidden: boolean;
  showPrompt: (show: boolean) => void;
}

const SEAT = 0;

export interface CountAsk {
  iid: string;
  max: number;
  what: 'sacrifice' | 'activate';
  /** For 'activate': the ability (index in the card's record) and its words. */
  index?: number;
  label?: string;
}

/** Triggered abilities' lines in the card's text, in order ("When … / Whenever … / At …"). */
function triggeredLines(text: string | null | undefined): string[] {
  return (text ?? '').split('\n').map((l) => l.replace(/\([^)]*\)/g, '').trim()).filter((l) => /^(When|Whenever|At)\b/.test(l) || /—\s*(When|Whenever|At)\b/.test(l));
}

/**
 * The words for each activated ability of a record, in order: its line of the card's text, or for
 * a mana ability without one (a basic land type's, 305.6) "Add {G}".
 */
function abilityWords(abilities: CardBehaviour['faces'][number]['abilities'], text: string | null | undefined): Map<number, string> {
  const lines = activatedLines(text);
  const out = new Map<number, string>();
  let k = 0;
  abilities.forEach((a, index) => {
    if (a.kind !== 'activated') return;
    const intrinsic = a.isManaAbility && !(lines[k] ?? '').includes('Add');
    if (intrinsic) {
      const mana = a.effects.flatMap((e) => (e.kind === 'add_mana' ? e.produces : []));
      out.set(index, `{T}: Add ${mana.join(' or ')}`);
    } else out.set(index, lines[k++] ?? `Ability ${k}`);
  });
  return out;
}

/** Activated abilities' lines in the card's text, in order ("{T}: Add {G}."). */
function activatedLines(text: string | null | undefined): string[] {
  return (text ?? '').split('\n').map((l) => l.replace(/\([^)]*\)/g, '').trim()).filter((l) => /^[^"“]*?:\s/.test(l) && !/^(Whenever|When|At)\b/.test(l));
}

export function useRulesEngine(game: BoardGame, catalog: TableCatalog | null): { game: BoardGame; rules: RulesControls | null } {
  const [error, setError] = useState<string | null>(null);
  const [promptHidden, setPromptHidden] = useState(false);
  const [abilityPicker, setAbilityPicker] = useState<string | null>(null);
  const [countAsk, setCountAsk] = useState<CountAsk | null>(null);
  const [tapPicker, setTapPicker] = useState<string | null>(null);
  // The step whose notes were dismissed (the snapshot object identifies the step).
  const [dismissed, setDismissed] = useState<unknown>(null);
  const gameRef = useRef(game);
  gameRef.current = game;
  // A table game has no state until it connects.
  const state = game.state as typeof game.state | null;
  const snap = catalog && state ? snapshotOf(state) : null;
  const pendingKey = snap?.pending ? JSON.stringify([snap.pending.kind, snap.pending.seat, snap.pending.text]) : null;
  useEffect(() => setPromptHidden(false), [pendingKey]);

  const act = useCallback((action: RulesAction) => {
    if (!catalog) return false;
    // A table game: the server runs the engine; refusals come back as the table's message.
    const remote = gameRef.current.rules;
    if (remote) return remote(action);
    const r = rulesStep(gameRef.current.state, action, catalog.behaviourOf);
    if (r.error) { setError(r.error); return false; }
    setError(null);
    return gameRef.current.dispatch(r.events);
  }, [catalog]);

  // Switch the engine on once the game is under way (after the mulligans).
  const started = useRef(false);
  useEffect(() => {
    if (!catalog || started.current || state?.phase !== 'playing' || state.rules) return;
    // At a table game only the host's phone switches it on, for everyone.
    if (game.rules && !game.rulesHost) return;
    started.current = true;
    act({ kind: 'start' });
  }, [catalog, state?.phase, state?.rules, game.rules, game.rulesHost, act]);

  // Moves made by hand: applied as they are; the engine settles what follows.
  const dispatch = useCallback((input: TableEvent | TableEvent[] | null) => {
    const g = gameRef.current;
    if (!catalog || !snapshotOf(g.state) || !input) return g.dispatch(input);
    const events = Array.isArray(input) ? input : [input];
    // "Next turn" by hand: the engine walks through the turn's steps instead.
    if (events.length === 1 && events[0].type === 'next_turn') return act({ kind: 'advance', seat: SEAT, until: 'next_turn' });
    if (g.rules) return g.rules({ kind: 'manual', seat: SEAT, events });
    const r = rulesStep(g.state, { kind: 'manual', seat: SEAT, events }, catalog.behaviourOf);
    if (r.error) {
      // An instant or sorcery dragged onto the battlefield is cast; when it can't be cast now, it doesn't land there.
      const e = events[0];
      const tl = e?.type === 'move' && e.to === 'battlefield' && e.iids.length === 1 ? (g.state.defs[g.state.cards[e.iids[0]]?.defId]?.typeLine ?? '') : '';
      if (events.length === 1 && /\b(Instant|Sorcery)\b/.test(tl.split(' — ')[0]) && !/\b(Creature|Artifact|Enchantment|Planeswalker|Land|Battle)\b/.test(tl)) {
        setError(`${r.error}. An instant or sorcery isn't a permanent: cast it, or move it to the graveyard by hand.`);
        return false;
      }
      return g.dispatch(input); // the engine can't follow: the move still happens
    }
    return g.dispatch(r.events);
  }, [catalog, act]);

  const abilitiesOf = useCallback((iid: string) => {
    const g = gameRef.current;
    const card = g.state.cards[iid];
    if (!catalog || !card) return [];
    const def = g.state.defs[card.defId];
    const b = catalog.behaviourOf(card.copyOf ?? card.defId);
    const face = b?.faces[card.faceIndex] ? card.faceIndex : 0;
    const text = def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText;
    const tl = triggeredLines(text);
    const words = abilityWords(b?.faces[face]?.abilities ?? [], text);
    let t = 0;
    const out: { label: string; index: number; face: number; kind: 'triggered' | 'activated' }[] = [];
    (b?.faces[face]?.abilities ?? []).forEach((ab, index) => {
      if (ab.kind === 'triggered') out.push({ label: tl[t++] ?? `Triggered ability ${t}`, index, face, kind: 'triggered' });
      else if (ab.kind === 'activated' && !ab.isManaAbility) out.push({ label: words.get(index) ?? 'Activated ability', index, face, kind: 'activated' });
    });
    return out;
  }, [catalog]);

  const tapAbilities = useCallback((iid: string) => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    const card = g.state.cards[iid];
    if (!catalog || !s || !card || card.controller !== SEAT) return [];
    const def = g.state.defs[card.defId];
    const b = catalog.behaviourOf(card.copyOf ?? card.defId);
    const face = b?.faces[card.faceIndex] ? card.faceIndex : 0;
    const abilities = b?.faces[face]?.abilities ?? [];
    const words = abilityWords(abilities, def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText);
    return abilities.flatMap((a, index) => (a.kind === 'activated' && a.costs.some((c) => c.kind === 'tap')
      ? [{ label: words.get(index) ?? 'Ability', index, face, mana: a.isManaAbility,
          disabled: timingProblem({ table: g.state, overlay: s.overlay }, { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }, catalog.behaviourOf, SEAT, iid, { kind: 'activate', index, face }) ?? undefined }]
      : []));
  }, [catalog]);

  const cardActions = useCallback((iid: string): CardAction[] => {
    const g = gameRef.current;
    const s = snapshotOf(g.state);
    if (!catalog || !s) return [];
    const card = g.state.cards[iid];
    if (!card || card.controller !== SEAT) return [];
    const me = g.state.players[SEAT];
    const zone = (Object.keys(me.zones) as (keyof typeof me.zones)[]).find((z) => me.zones[z].includes(iid));
    const def = g.state.defs[card.defId];
    const b = catalog.behaviourOf(card.copyOf ?? card.defId);
    const out: CardAction[] = [];
    const onStack = s.stack.items.some((i) => i.source.iid === iid && i.kind === 'spell');
    const isLand = /\bLand\b/.test((def?.typeLine ?? '').split(' — ')[0]);
    const why = (what: TimedAction) => timingProblem({ table: g.state, overlay: s.overlay }, { stack: s.stack, pending: s.pending, cleanupAgain: s.cleanupAgain }, catalog.behaviourOf, SEAT, iid, what) ?? undefined;
    if (zone && zone !== 'battlefield' && zone !== 'library' && !onStack) {
      if (isLand && zone === 'hand') { const d = why({ kind: 'land' }); out.push({ label: 'Play land', hint: d ?? 'your land for the turn', disabled: d, onPress: () => { act({ kind: 'play_land', seat: SEAT, iid }); } }); }
      else if (!isLand) { const d = why({ kind: 'cast' }); out.push({ label: 'Cast', hint: d ?? 'onto the stack', disabled: d, onPress: () => { act({ kind: 'cast', seat: SEAT, iid }); } }); }
    }
    if (zone === 'battlefield' && b) {
      const face = b.faces[card.faceIndex] ?? b.faces[0];
      const words = abilityWords(face.abilities, def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText);
      face.abilities.forEach((a, index) => {
        if (a.kind !== 'activated') return;
        const text = words.get(index) ?? 'Ability';
        const d = why({ kind: 'activate', index, face: card.faceIndex });
        out.push({ label: a.isManaAbility ? 'Mana' : 'Activate', hint: d ?? (text.length > 60 ? `${text.slice(0, 57)}…` : text), disabled: d, onPress: () => { act({ kind: 'activate', seat: SEAT, iid, index, face: card.faceIndex }); } });
      });
    }
    // A group of identical tokens (shown as one card): act on several at once.
    const group = zone === 'battlefield' ? groupOf(g.state, iid) : [iid];
    if (group.length > 1) {
      const untapped = group.filter((x) => !g.state.cards[x].tapped);
      const tapped = group.filter((x) => g.state.cards[x].tapped);
      if (untapped.length) out.push({ label: `Tap all ${untapped.length}`, hint: `${group.length} identical tokens`, onPress: () => { dispatch({ type: 'tap', seat: SEAT, iids: untapped, tapped: true }); } });
      if (tapped.length) out.push({ label: `Untap all ${tapped.length}`, onPress: () => { dispatch({ type: 'tap', seat: SEAT, iids: tapped, tapped: false }); } });
      out.push({ label: 'Sacrifice some…', hint: 'how many', onPress: () => setCountAsk({ iid, max: group.length, what: 'sacrifice' }) });
      // "Activate ×N": the same ability of several of them (Treasures: tap, sacrifice, add mana each).
      const face = b?.faces[card.faceIndex] ?? b?.faces[0];
      const words = abilityWords(face?.abilities ?? [], def?.faces?.[card.faceIndex]?.oracleText ?? def?.oracleText);
      face?.abilities.forEach((a, index) => {
        if (a.kind !== 'activated') return;
        const text = words.get(index) ?? 'Ability';
        const ready = a.costs.some((c) => c.kind === 'tap') ? untapped.length : group.length;
        if (ready > 0) out.push({ label: `Activate ×N`, hint: text.length > 60 ? `${text.slice(0, 57)}…` : text, onPress: () => setCountAsk({ iid, max: ready, what: 'activate', index, label: text }) });
      });
    }
    // The escape hatch: any of its abilities (or free text) onto the stack, for what the engine missed.
    if (zone === 'battlefield') out.push({ label: 'Put a trigger on the stack', hint: 'for anything the engine missed', onPress: () => setAbilityPicker(iid) });
    return out;
  }, [catalog, act, dispatch]);

  const doCount = useCallback((ask: CountAsk, n: number) => {
    const g = gameRef.current;
    const group = groupOf(g.state, ask.iid);
    if (ask.what === 'sacrifice') {
      const some = group.slice(0, Math.max(0, Math.min(n, group.length)));
      if (some.length) dispatch({ type: 'move', seat: SEAT, iids: some, to: 'graveyard', sacrifice: true });
    } else if (ask.index !== undefined) {
      act({ kind: 'activate_many', seat: SEAT, iids: group.filter((x) => !g.state.cards[x].tapped).slice(0, n), index: ask.index });
    }
    setCountAsk(null);
  }, [act, dispatch]);

  const wrapped = useMemo<BoardGame>(() => ({ ...game, dispatch }), [game, dispatch]);
  const rules = useMemo<RulesControls | null>(
    () => (catalog && snap ? { snap, catalog, error, clearError: () => setError(null), act, cardActions, recent: snap.recent && dismissed !== snap ? snap.recent : [], dismissRecent: () => setDismissed(snap), tapPicker, pickTap: setTapPicker, tapAbilities, countAsk, askCount: setCountAsk, doCount, abilityPicker, pickAbility: setAbilityPicker, abilitiesOf, promptHidden, showPrompt: (v: boolean) => setPromptHidden(!v) } : null),
    [catalog, snap, error, dismissed, act, cardActions, tapPicker, tapAbilities, countAsk, doCount, abilityPicker, abilitiesOf, promptHidden],
  );
  return { game: catalog ? wrapped : game, rules };
}
