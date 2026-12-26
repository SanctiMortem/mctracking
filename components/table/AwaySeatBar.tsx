/**
 * The table waits on a player whose phone is closed (council audit 2026-12-22, A-11). Every phone reads
 * "Ana is away" with how long it has waited (counted from when the SERVER saw her leave, on the server's clock,
 * sent in its presence message); after the server's wait the HOST's phone (and only the host's)
 * offers one button: pass for her, let the engine answer for her (its plain choice), or take back her
 * unfinished cast. The server checks the same (rules/engine/actFor.ts) and says it in the notes for
 * everyone. The host never sees her question or her cards: the phone sends only "act for Ana".
 */
import { Feather } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useTheme } from '@/contexts/ThemeContext';
import type { SeatId, TableState } from '@/game';
import type { RulesControls } from '@/hooks/useRulesEngine';
import { useThemedStyles } from '@/hooks/useThemedStyles';
import { ACT_FOR_WAIT_MS, actForWhat, hostFrom } from '@/rules/engine/actFor';
import type { AppTheme } from '@/styles/themes/types';
import type { TableSeats } from './PlayersRow';
import { whoActs } from './RulesPanel';
import { tw } from './words';

const SEAT = 0;
/** The board's seat → the server's (the phone shows itself as seat 0). */
const toServer = (i: number, mySeat: number) => (i === 0 ? mySeat : i === mySeat ? 0 : i);

/** The seat the table waits on, when it is someone else's and their phone is away; else null. */
export function awaitedAwaySeat(state: TableState, snap: RulesControls['snap'] | null, seats: TableSeats): SeatId | null {
  const away = (seat: SeatId) => { const sv = toServer(seat, seats.mySeat); return !seats.connected.includes(sv) || (seats.away ?? []).includes(sv); };
  // Before turn 1, or with the engine off or stopped: a hand to keep, a turn to pass.
  if (!snap || snap.stuck) return state.players.find((p) => p.seat !== SEAT && away(p.seat) && actForWhat(snap, p.seat, state))?.seat ?? null;
  const t = whoActs(state, snap);
  if (t.seat === null || t.mine || t.seat < 0) return null;
  return away(t.seat) && actForWhat(snap, t.seat) ? t.seat : null;
}

/** When this phone's player becomes the host's stand-in (ms, this phone's clock; 0: is the host), or null: somebody before them is here. */
export function standInFrom(state: TableState, seats: TableSeats, waitMs: number): number | null {
  // (No word yet from the server about who is here.)
  if (seats.mySeat !== 0 && !seats.connected.includes(seats.mySeat)) return null;
  const server = { ...state, players: state.players.map((_, sv) => state.players[toServer(sv, seats.mySeat)]) };
  return hostFrom(server, seats.mySeat, (sv) => (seats.connected.includes(sv) && !(seats.away ?? []).includes(sv) ? undefined : awaySinceOnPhone(seats, sv) ?? Date.now()), waitMs);
}

/**
 * When the away seat left, on this phone's clock: the server's stamp (`awayAt`, moved over from the server's clock).
 * A seat with no phone and no stamp counts as away for long, as the server counts it; null when the server sent
 * no stamp (an older server: the phone counts from when it first saw the wait).
 */
export function awaySinceOnPhone(seats: TableSeats, serverSeat: number): number | null {
  const at = seats.awayAt?.[String(serverSeat)];
  if (typeof at === 'number') return at;
  if (seats.awayAt && !seats.connected.includes(serverSeat)) return 0;
  return null;
}

export function AwaySeatBar({ state, rules, act: send, seats, waitMs: waitProp }: { state: TableState; /** Null: the engine is off (or not on yet). */ rules: RulesControls | null; /** Where to send it (the engine's own when it is on). */ act?: RulesControls['act']; seats: TableSeats; waitMs?: number }) {
  const styles = useThemedStyles(createStyles);
  const { theme } = useTheme();
  const seat = awaitedAwaySeat(state, rules?.snap ?? null, seats);
  const what = seat !== null ? actForWhat(rules?.snap, seat, state) : null;
  // The wait is the server's: from when the server saw that seat leave, with the server's wait. Only shown here;
  // the server checks it again when the host acts (rules/engine/actFor.ts).
  const waitMs = waitProp ?? seats.awayWaitMs ?? ACT_FOR_WAIT_MS;
  const stamped = seat === null ? null : awaySinceOnPhone(seats, toServer(seat, seats.mySeat));
  // (An older server sends no stamp: counted from when this phone first saw the table waiting on that seat.)
  const key = seat === null ? null : `${seat}|${what}|${rules?.snap.pending?.text ?? ''}|${rules?.snap.stack.seq ?? state.turn}`;
  const since = useRef<{ key: string; at: number } | null>(null);
  if (key && stamped !== null) since.current = { key, at: stamped };
  else if (key && since.current?.key !== key) since.current = { key, at: Date.now() };
  if (!key) since.current = null;
  const [, tick] = useState(0);
  useEffect(() => {
    if (!key) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [key]);
  if (seat === null || !what || !since.current) return null;
  const name = state.players[seat]?.name ?? '';
  // The host, or the next in line when the host is away too.
  const from = standInFrom(state, seats, waitMs);
  const host = from !== null;
  const left = Math.max(0, Math.ceil((Math.max(since.current.at + waitMs, from ?? 0) - Date.now()) / 1000));
  const ready = host && left === 0;
  const act = () => (send ?? rules?.act)?.({ kind: 'act_for', seat: SEAT, for: seat });
  return (
    <View style={styles.bar} testID="away-bar" accessibilityRole="alert">
      <Feather name="wifi-off" size={16} color={theme.colors.text.secondary} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>{tw('away.title', { name })}</Text>
        <Text style={styles.sub} numberOfLines={2}>
          {ready ? tw(seats.mySeat === 0 ? 'away.hostHint' : 'away.standInHint') : host ? tw('away.hostWait', { s: left }) : left > 0 ? tw('away.othersWait', { s: left }) : tw('away.othersReady')}
        </Text>
      </View>
      {ready ? (
        <Pressable onPress={act} accessibilityRole="button" accessibilityLabel={tw(`away.do.${what}`, { name })} testID="away-act" style={({ pressed }) => [styles.btn, pressed && { opacity: 0.7 }]}>
          <Text style={styles.btnText} numberOfLines={2}>{tw(`away.do.${what}`, { name })}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const createStyles = (t: AppTheme) => ({
  bar: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: t.colors.background.secondary, borderBottomWidth: 1, borderBottomColor: t.colors.border.strong },
  title: { color: t.colors.text.primary, fontSize: 13, fontWeight: '700' as const },
  sub: { color: t.colors.text.secondary, fontSize: 12 },
  btn: { maxWidth: 170, minHeight: 40, paddingHorizontal: 10, borderRadius: 10, alignItems: 'center' as const, justifyContent: 'center' as const, backgroundColor: t.colors.background.elevated, borderWidth: 1, borderColor: t.colors.priority },
  btnText: { color: t.colors.text.primary, fontSize: 12, fontWeight: '700' as const, textAlign: 'center' as const },
});
