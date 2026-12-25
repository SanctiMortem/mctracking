/**
 * useQuickSetup — state and actions of the new match setup (Labs).
 * The rules live in services/quickSetup.ts; this holds the form and talks to the API.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useAuth } from '@clerk/clerk-expo';

import { useGroupContext } from '@/contexts/GroupContext';
import type { Player } from '@/db/index';
import { useDecks } from '@/hooks/useDecks';
import { DEFAULT_SLOT_ROTATIONS, LAYOUT_VARIANTS, postMatch } from '@/hooks/useMatchSetup';
import { usePlayers } from '@/hooks/usePlayers';
import { usePodDecks } from '@/hooks/usePodDecks';
import { usePodMembers } from '@/hooks/usePodMembers';
import { useSettings } from '@/hooks/useSettings';
import { apiFetch } from '@/services/api';
import type { DeckWithCommanders } from '@/services/decks';
import {
  createMissing,
  deckCommanders,
  emptyRow,
  findMissing,
  isEmptyRow,
  MAX_SEATS,
  MIN_SEATS,
  newMemory,
  PartnerNeededError,
  prefillFromMatch,
  recentPlay,
  type SeatRow,
  type SetupApi,
  type SetupMatch,
} from '@/services/quickSetup';

export type FormDeck = DeckWithCommanders & { ownerName?: string };
export type SetupProblem =
  | { kind: 'partner'; key: string; card: string }
  | { kind: 'deckBusy'; commander: string }
  | { kind: 'failed' };

export type StartedMatch = {
  matchId: string;
  rotations: Record<string, number>;
  playerOrder: string[];
  layoutVariant: string;
};

const HISTORY = 20;

export function useQuickSetup(again: SetupMatch | null) {
  const { getToken, userId } = useAuth();
  const getTokenRef = useRef(getToken);
  getTokenRef.current = getToken;

  const { activeContext } = useGroupContext();
  const groupId = activeContext === 'personal' ? null : activeContext;

  // ── Players and decks, as in the current setup ──
  const mine = usePlayers();
  const myDecks = useDecks();
  const pod = usePodMembers(groupId);
  const podDecks = usePodDecks(groupId);
  const { settings } = useSettings();

  const players: Player[] = useMemo(
    () => (groupId ? [...pod.members.map((m) => m.player), ...mine.players.filter((p) => !p.accountUserId)] : mine.players),
    [groupId, pod.members, mine.players],
  );
  const decks: FormDeck[] = groupId ? podDecks.podDecks : myDecks.decks;
  const loading = mine.loading || (groupId ? pod.loading || podDecks.loading : myDecks.loading);
  const loadError = !!(mine.error || (groupId ? pod.error || podDecks.error : myDecks.error));
  const reload = () => {
    void mine.refresh();
    if (groupId) {
      void pod.refresh();
      void podDecks.refresh();
    } else {
      void myDecks.refresh();
    }
  };

  // ── Recent matches: "same table as last time" and the order of suggestions ──
  const [history, setHistory] = useState<SetupMatch[]>([]);
  const [historyError, setHistoryError] = useState(false);
  const [historyAttempt, setHistoryAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setHistory([]);
    setHistoryError(false);
    (async () => {
      try {
        const token = (await getTokenRef.current()) ?? undefined;
        const qs = `?limit=${HISTORY}${groupId ? `&group_id=${groupId}` : ''}`;
        const res = await apiFetch<{ data: { matches: SetupMatch[] } }>(`/api/matches${qs}`, 'GET', undefined, token);
        if (!cancelled) setHistory(res.data.matches);
      } catch {
        if (!cancelled) setHistoryError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [groupId, historyAttempt]);
  const recent = useMemo(() => recentPlay(history), [history]);
  // "Personal" history also lists pod matches you played in; those belong to their pod.
  const lastMatch = useMemo(() => history.find((m) => (m.match.groupId ?? null) === groupId) ?? null, [history, groupId]);

  // ── Seats ──
  const nextKey = useRef(0);
  const newKey = () => `seat-${nextKey.current++}`;
  const [rows, setRows] = useState<SeatRow[]>(() => Array.from({ length: MAX_SEATS }, () => emptyRow(newKey())));
  const [problem, setProblem] = useState<SetupProblem | null>(null);
  /** Cards the server refused without a partner: their partner field stays open. */
  const [needsPartner, setNeedsPartner] = useState<string[]>([]);

  const patchRow = useCallback((key: string, patch: Partial<SeatRow>) => {
    setProblem(null);
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }, []);
  const addSeat = () => setRows((prev) => (prev.length < MAX_SEATS ? [...prev, emptyRow(newKey())] : prev));
  /** The seat "Remove" takes away: the last empty one, or else the last one. */
  const removable = [...rows].reverse().find(isEmptyRow) ?? rows[rows.length - 1];
  const removeSeat = () => {
    setProblem(null);
    setRows((prev) => (prev.length > MIN_SEATS ? prev.filter((r) => r.key !== removable.key) : prev));
  };
  const reorder = (keys: string[]) =>
    setRows((prev) => keys.map((k) => prev.find((r) => r.key === k)).filter((r): r is SeatRow => !!r));

  // ── Options ──
  const [lifeChoice, setLife] = useState<number | null>(null);
  const life = lifeChoice ?? settings?.defaultLifeTotal ?? 40;
  const [tracksTurns, setTracksTurns] = useState(true);
  const [recordConsentedAt, setRecordConsentedAt] = useState<number | null>(null);
  const [layoutChoice, setLayoutChoice] = useState('');
  const variants = LAYOUT_VARIANTS[rows.length] ?? [];
  const layoutVariant = variants.includes(layoutChoice) ? layoutChoice : (variants[0] ?? '');
  // Facing belongs to the seat, not the player. Changed facings are kept per layout.
  const [facings, setFacings] = useState<Record<string, number[]>>({});
  const slotRotations = facings[layoutVariant] ?? DEFAULT_SLOT_ROTATIONS[layoutVariant] ?? [];
  const setLayoutVariant = (v: string) => {
    // As in the current setup, choosing a layout goes back to its own facings.
    setFacings(({ [v]: _, ...rest }) => rest);
    setLayoutChoice(v);
  };
  const setRotation = (key: string, degrees: number) => {
    const slot = rows.findIndex((r) => r.key === key);
    setFacings((prev) => ({
      ...prev,
      [layoutVariant]: rows.map((_, i) => (i === slot ? degrees : (slotRotations[i] ?? 0))),
    }));
  };

  // ── Fill from an earlier match ──
  const [filledFrom, setFilledFrom] = useState<string | null>(null);
  const [incomplete, setIncomplete] = useState(false);
  const fill = useCallback(
    (m: SetupMatch) => {
      const p = prefillFromMatch(m, players, decks);
      const next = p.seats.map((s): SeatRow => {
        const row = emptyRow(newKey());
        const player = players.find((x) => x.id === s.playerId);
        const deck = decks.find((x) => x.id === s.deckId);
        if (player) Object.assign(row, { playerId: player.id, playerText: player.name });
        if (deck) Object.assign(row, { pick: { kind: 'deck', deckId: deck.id }, commanderText: deckCommanders(deck) });
        return row;
      });
      while (next.length < MIN_SEATS) next.push(emptyRow(newKey()));
      setRows(next);
      setLayoutChoice(p.layoutVariant ?? '');
      setFacings(p.layoutVariant && p.slotRotations ? { [p.layoutVariant]: p.slotRotations } : {});
      setTracksTurns(p.tracksTurns);
      if (p.startingLife !== null) setLife(p.startingLife);
      setIncomplete(p.incomplete);
      setFilledFrom(m.match.id);
      setProblem(null);
    },
    [players, decks],
  );
  const againDone = useRef(false);
  useEffect(() => {
    if (!again || againDone.current || loading || loadError) return;
    againDone.current = true;
    fill(again);
  }, [again, loading, loadError, fill]);

  const [sameTable, setSameTable] = useState<'idle' | 'loading' | 'error'>('idle');
  const applySameTable = async () => {
    if (!lastMatch || sameTable === 'loading') return;
    setSameTable('loading');
    try {
      // The full match also has its events, which tell the starting life.
      const token = (await getTokenRef.current()) ?? undefined;
      const res = await apiFetch<{ data: SetupMatch }>(`/api/matches/${lastMatch.match.id}`, 'GET', undefined, token);
      fill(res.data);
      setSameTable('idle');
    } catch {
      setSameTable('error');
    }
  };

  // ── Start ──
  const missing = findMissing(rows, players, decks);
  const [submitting, setSubmitting] = useState(false);
  const busyRef = useRef(false);
  const memory = useRef(newMemory());
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Creates what is new, then the match. Null when it failed or the form was closed meanwhile. */
  const start = async (): Promise<StartedMatch | null> => {
    if (missing || busyRef.current) return null;
    busyRef.current = true;
    setSubmitting(true);
    setProblem(null);
    let deckIds: string[] = [];
    try {
      const call = async <T,>(path: string, method: 'GET' | 'POST', body?: unknown) =>
        apiFetch<T>(path, method, body, (await getTokenRef.current()) ?? undefined);
      const api: SetupApi = {
        listPlayers: () => call<Player[]>('/api/players', 'GET'),
        createPlayer: (name) => call<Player>('/api/players', 'POST', { name }),
        listDecks: () => call<DeckWithCommanders[]>('/api/decks', 'GET'),
        createCommander: (card, isPartner) =>
          call<{ id: string }>('/api/commanders', 'POST', {
            scryfall_id: card.id,
            name: card.name,
            color_identity: card.colorIdentity,
            art_crop: card.artCrop,
            is_partner: isPartner,
          }),
        createDeck: (d) =>
          call<{ id: string }>('/api/decks', 'POST', {
            name: d.name,
            commander_id: d.commanderId,
            commander_id_2: d.commanderId2,
          }),
      };
      const seats = await createMissing(rows, players, userId ?? null, api, memory.current);
      deckIds = seats.map((s) => s.deckId);
      const playerOrder = seats.map((s) => s.playerId);
      const rotations = Object.fromEntries(playerOrder.map((id, i) => [id, slotRotations[i] ?? 0]));
      const matchId = await postMatch(
        {
          participants: seats.map((s) => ({ player_id: s.playerId, deck_id: s.deckId })),
          groupId,
          startingLife: life,
          tracksTurns,
          layout: layoutVariant ? { rotations, playerOrder, layoutVariant } : null,
        },
        (await getTokenRef.current()) ?? undefined,
      );
      return mounted.current ? { matchId, rotations, playerOrder, layoutVariant } : null;
    } catch (e) {
      if (!mounted.current) return null;
      const err = e as Error & { code?: string };
      if (e instanceof PartnerNeededError) {
        setProblem({ kind: 'partner', key: e.rowKey, card: e.cardName });
        setNeedsPartner((prev) => [...prev, e.cardName]);
      } else if (err.code === 'DECK_IN_ACTIVE_MATCH') {
        // The server names the deck by id; show its commander.
        const seat = deckIds.findIndex((id) => err.message.includes(id));
        setProblem({ kind: 'deckBusy', commander: rows[seat]?.commanderText ?? '' });
      } else {
        setProblem({ kind: 'failed' });
      }
      return null;
    } finally {
      busyRef.current = false;
      if (mounted.current) setSubmitting(false);
    }
  };

  return {
    userId: userId ?? null,
    groupId,
    players,
    podPlayerIds: useMemo(() => new Set(pod.members.map((m) => m.player.id)), [pod.members]),
    decks,
    loading,
    loadError,
    reload,
    recent,
    lastMatch: lastMatch && lastMatch.match.id !== filledFrom ? lastMatch : null,
    historyError,
    retryHistory: () => setHistoryAttempt((n) => n + 1),
    sameTable,
    applySameTable,
    incomplete,
    rows,
    patchRow,
    addSeat,
    removeSeat,
    removable,
    reorder,
    life,
    setLife,
    tracksTurns,
    setTracksTurns,
    recordConsentedAt,
    setRecordConsentedAt,
    layoutVariant,
    setLayoutVariant,
    slotRotations,
    setRotation,
    missing,
    problem,
    needsPartner,
    submitting,
    start,
  };
}
