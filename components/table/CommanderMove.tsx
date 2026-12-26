/**
 * Virtual table — "Move your commander?": asked before a move by hand puts a commander into a graveyard or a
 * library (game/commanderMove.ts decides which moves). `useCommanderMove` stands between every by-hand control of
 * the board and the game: a move that needs no question goes straight through; the others wait here for "command
 * zone instead", "Move it anyway" or Cancel. Undo doesn't come through here, so it never asks.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Text } from 'react-native';

import { commandersToAsk, toCommandZoneInstead, type CommanderMove, type SeatId, type TableEvent, type TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { useThemedStyles } from '@/hooks/useThemedStyles';

import { seenName } from './linked';
import { Sheet, SheetAction, tableStyles } from './Sheet';
import { tw } from './words';

const SEAT = 0;
type Send = (events: TableEvent[]) => boolean;
/** How the question ended: `moved`, something was sent to the table. */
type Done = (moved: boolean) => void;

export interface CommanderAsk {
  events: TableEvent[];
  moves: CommanderMove[];
  /** Answers. */
  instead: () => void;
  anyway: () => void;
  cancel: () => void;
}

/**
 * `onAsk`: the question comes up (the board closes its open sheet, which would lie over it) and returns what to do
 * when it has been answered.
 */
export function useCommanderMove(state: TableState, dispatch: (e: TableEvent | TableEvent[] | null) => boolean, rules: RulesControls | null, onAsk: () => Done) {
  const [held, setHeld] = useState<{ events: TableEvent[]; send: Send; done: Done } | null>(null);
  const now = useRef({ state, dispatch, rules, onAsk });
  now.current = { state, dispatch, rules, onAsk };

  /** Send the events, or hold them for the question. True: sent, or being asked. */
  const run = useCallback((events: TableEvent[], send: Send) => {
    if (!commandersToAsk(now.current.state, events, SEAT).length) return send(events);
    setHeld({ events, send, done: now.current.onAsk() });
    return true;
  }, []);
  const guarded = useCallback((input: TableEvent | TableEvent[] | null) => {
    if (!input) return now.current.dispatch(input);
    const list = Array.isArray(input) ? input : [input];
    return run(list, (events) => now.current.dispatch(events === list ? input : events));
  }, [run]);
  // The by-hand sheets go through the engine's own action (rules/engine/byHand.ts).
  const act = useCallback<RulesControls['act']>((action) => {
    const send = (a: typeof action) => now.current.rules?.act(a) ?? false;
    if (action.kind !== 'by_hand' || !action.events?.length) return send(action);
    return run(action.events, (events) => (events === action.events ? send(action) : send({ ...action, events })));
  }, [run]);
  const guardedRules = useMemo(() => (rules ? { ...rules, act } : null), [rules, act]);

  // Read again from the table as it is now: someone else may have moved the commander meanwhile, and then there is nothing to ask.
  const moves = useMemo(() => (held ? commandersToAsk(state, held.events, SEAT) : []), [held, state]);
  const gone = !!held && !moves.length;
  useEffect(() => { if (gone) { held!.done(false); setHeld(null); } }, [gone]); // eslint-disable-line react-hooks/exhaustive-deps

  const ask = useMemo<CommanderAsk | null>(() => {
    if (!held || !moves.length) return null;
    const end = (events: TableEvent[] | null) => {
      setHeld(null);
      held.done(!!events?.length && held.send(events));
    };
    return {
      events: held.events, moves,
      instead: () => end(toCommandZoneInstead(now.current.state, held.events, SEAT)),
      anyway: () => end(held.events),
      cancel: () => end(null),
    };
  }, [held, moves]);
  return { dispatch: guarded, rules: guardedRules, ask };
}

const joined = (names: string[]) => (names.length < 2 ? names[0] ?? '' : tw('cmdrMove.and', { a: names.slice(0, -1).join(', '), b: names[names.length - 1] }));

export function CommanderMoveSheet({ state, ask, visible }: { state: TableState; ask: CommanderAsk | null; visible: boolean }) {
  const styles = useThemedStyles(createStyles);
  if (!ask || !visible) return null;
  const { moves } = ask;
  const names = (list: CommanderMove[]) => joined(list.map((m) => seenName(state, m.iid, SEAT)));
  // One line for each place they go (two commanders may go to different ones).
  const places = [...new Set(moves.map((m) => `${m.to}|${m.where ?? ''}|${m.owner}`))].map((k) => moves.filter((m) => `${m.to}|${m.where ?? ''}|${m.owner}` === k));
  const line = (list: CommanderMove[]) => {
    const { to, where, owner } = list[0];
    const place = to === 'library' ? (where === 'bottom' ? 'libraryBottom' : 'libraryTop') : to;
    return tw(`cmdrMove.${owner === SEAT ? 'mine' : 'theirs'}.${place}`, { names: names(list), owner: state.players[owner]?.name ?? '' });
  };
  const many = moves.length > 1 ? 'Many' : '';
  const cards = ask.events.reduce((n, e) => n + (e.type === 'move' ? e.iids.length : e.type === 'mill' ? e.count : 0), 0);
  const theirs = moves.length === 1 && moves[0].owner !== SEAT ? state.players[moves[0].owner]?.name : undefined;
  const stays = moves.every((m) => m.from === 'command');
  return (
    <Sheet visible title={tw('cmdrMove.title', { names: names(moves) })} onClose={ask.cancel}>
      {places.map((list) => <Text key={list[0].iid} style={styles.text}>{line(list)}</Text>)}
      {cards > moves.length ? <Text style={styles.text}>{tw('cmdrMove.others')}</Text> : null}
      <SheetAction primary label={tw(`cmdrMove.${stays ? 'stay' : 'instead'}${many}`)} hint={theirs ? tw('cmdrMove.zoneOf', { owner: theirs }) : undefined} onPress={ask.instead} />
      <SheetAction danger label={tw(`cmdrMove.anyway${many}`)} onPress={ask.anyway} />
      <SheetAction label={tw('cmdrMove.cancel')} onPress={ask.cancel} />
    </Sheet>
  );
}

const createStyles = tableStyles((T) => ({
  text: { fontFamily: T.font, color: T.text, fontSize: 15, lineHeight: 21 },
}));
